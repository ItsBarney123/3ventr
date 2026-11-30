import { NextResponse } from "next/server";
import { inferEventCategories, inferEventTopics } from "@/lib/csv-events";
import { budapestDateKey, dateKeysForFilter, eventMatchesDateFilter, isDateKey, type DateFilter } from "@/lib/date-filters";
import type { EventAgeGroup, EventEvidenceSource, EventItem, EventPriceOption } from "@/lib/events";
import { enrichEventIntegrity, eventCanonicalKey, hasForeignLocationSignal } from "@/lib/event-integrity";
import { ACTIVE_REGION, isWithinRegion, REGIONS, type RegionDefinition } from "@/lib/regions";
import { approximateCoordinates, geocodeLocation } from "@/lib/server-geocode";
import { findPersistedEvents, stabilizeAndPersistEvents } from "@/lib/server-events";
import { enforceRateLimit } from "@/lib/server-rate-limit";
import { getCurrentUserId, getDatabase } from "@/lib/server-state";

export const dynamic = "force-dynamic";

type Database = ReturnType<typeof getDatabase>;
type PriceSummary = {
  min?: number;
  max?: number;
  note?: string;
  options?: EventPriceOption[];
};
type Candidate = { url: string; kind: string; tags: string; index: number; pricing?: PriceSummary };
type MappedEvent = { event: EventItem; exactLocation: boolean; locationQuery: string };
type SourceRow = { id: string; label: string; url: string; focus: string };
type SourceClue = {
  title: string;
  description: string;
  startAt?: string;
  venue: string;
  address: string;
  url: string;
  label: string;
};
type SourceResolutionStatus = "pending" | "accepted" | "failed";
type SourceResolutionReport = {
  sourceId: string;
  status: SourceResolutionStatus;
  confidence?: number;
  message: string;
  evidence: EventEvidenceSource[];
  eventIds: string[];
};
type WatchedFetchResult = {
  events: MappedEvent[];
  reports: SourceResolutionReport[];
};
type StructuredSource = { id: string; label: string; url: string; limit: number; kind?: string; tags?: string };
type ProgramRadarEvent = {
  id?: unknown;
  title?: unknown;
  start?: unknown;
  end?: unknown;
  time?: unknown;
  loc?: unknown;
  city?: unknown;
  url?: unknown;
  img?: unknown;
  kerulet?: unknown;
  lead?: unknown;
  cat?: unknown;
  kind?: unknown;
  cost?: unknown;
  src?: unknown;
  organizer?: unknown;
  p?: unknown;
};
type ProgramRadarPayload = {
  points?: unknown;
  events?: unknown;
};
type CachedPayload = {
  events: EventItem[];
  fetchedAt: number;
  sourceCount: number;
  warnings: string[];
  status?: "success" | "partial" | "stale";
};

const MAX_LIVE_EVENTS = 360;
const MAX_DENSE_WINDOW_EVENTS = 420;
const MAX_SEARCH_FALLBACK_SOURCES = 8;
const CACHE_MAX_AGE = 15 * 60 * 1000;
const BUILT_IN_SOURCES: Record<string, StructuredSource[]> = {
  budapest: [
    {
      id: "eventbrite",
      label: "Eventbrite Budapest",
      url: "https://www.eventbrite.com/d/hungary--budapest/events/",
      limit: 55,
    },
    {
      id: "meetup",
      label: "Meetup Budapest",
      url: "https://www.meetup.com/find/?location=hu--Budapest&source=EVENTS",
      limit: 30,
      tags: "meetup|community|networking",
    },
    {
      id: "eventland",
      label: "Eventland Budapest",
      url: "https://eventland.eu/hu/budapest-hu/",
      limit: 45,
    },
    {
      id: "budappest",
      label: "BudAPPest",
      url: "https://budappest.hu/budapest-programok/",
      limit: 45,
    },
    {
      id: "today-in-budapest",
      label: "Today in Budapest",
      url: "https://todayinbudapest.com/hu",
      limit: 55,
      tags: "party|concert|community",
    },
    {
      id: "oneticket",
      label: "OneTicket",
      url: "https://www.oneticket.hu/events",
      limit: 45,
    },
    {
      id: "tixa",
      label: "Tixa",
      url: "https://www.tixa.hu/",
      limit: 45,
    },
    {
      id: "mupa",
      label: "Müpa Budapest",
      url: "https://mupa.hu/programok/naptar",
      limit: 45,
      tags: "culture|performance|family",
    },
    {
      id: "mta",
      label: "MTA eseménynaptár",
      url: "https://mta.hu/esemenynaptar",
      limit: 35,
      tags: "lecture|science|networking",
    },
    {
      id: "akvarium",
      label: "Akvárium Klub",
      url: "https://akvariumklub.hu/programok/",
      limit: 40,
      tags: "party|concert|community",
    },
    {
      id: "a38",
      label: "A38 Hajó",
      url: "https://www.a38.hu/hu/program",
      limit: 40,
      tags: "concert|culture|party",
    },
    {
      id: "trafo",
      label: "Trafó",
      url: "https://trafo.hu/programok",
      limit: 45,
      tags: "performance|film|workshop|culture",
    },
    {
      id: "bmc",
      label: "Budapest Music Center",
      url: "https://bmc.hu/programok",
      limit: 55,
      tags: "concert|jazz|culture",
    },
    {
      id: "budapest-jazz-club",
      label: "Budapest Jazz Club",
      url: "https://www.bjc.hu/",
      limit: 45,
      tags: "jazz|concert|party",
    },
    {
      id: "fono",
      label: "Fonó Budai Zeneház",
      url: "https://www.fono.hu/hu/programok/",
      limit: 45,
      tags: "concert|dance|community",
    },
    {
      id: "zenehaza",
      label: "Magyar Zene Háza",
      url: "https://www.zenehaza.hu/naptar",
      limit: 55,
      tags: "concert|workshop|family|film",
    },
    {
      id: "ludevent",
      label: "NKE LudEvent",
      url: "https://ludevent.uni-nke.hu/",
      limit: 45,
      tags: "lecture|workshop|community|networking",
    },
    {
      id: "corvinus",
      label: "Budapesti Corvinus Egyetem",
      url: "https://www.uni-corvinus.hu/esemenyek/?sort=date_asc",
      limit: 45,
      tags: "lecture|workshop|business|networking",
    },
    {
      id: "zeneakademia",
      label: "Zeneakadémia",
      url: "https://concert.lisztacademy.hu/programs",
      limit: 45,
      tags: "concert|culture",
    },
    {
      id: "national-gallery",
      label: "Magyar Nemzeti Galéria",
      url: "https://mng.hu/programok/",
      limit: 40,
      tags: "culture|sightseeing|family",
    },
    {
      id: "budapest-park",
      label: "Budapest Park",
      url: "https://www.budapestpark.hu/events",
      limit: 40,
      tags: "concert|party|community",
    },
  ],
};

function cleanText(value: unknown, max = 800) {
  if (typeof value !== "string") return "";
  return decodeHtml(value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()).slice(0, max);
}

function decodeHtml(value: string) {
  const named: Record<string, string> = {
    amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", ndash: "–", mdash: "—",
    aacute: "á", eacute: "é", iacute: "í", oacute: "ó", ouml: "ö", odblac: "ő",
    uacute: "ú", uuml: "ü", udblac: "ű", Aacute: "Á", Eacute: "É", Ouml: "Ö", Uuml: "Ü",
  };
  return value.replace(/&(#x?[\da-f]+|[a-z]+);/gi, (match, entity: string) => {
    if (entity.startsWith("#x")) return String.fromCodePoint(Number.parseInt(entity.slice(2), 16));
    if (entity.startsWith("#")) return String.fromCodePoint(Number.parseInt(entity.slice(1), 10));
    return named[entity] ?? match;
  });
}

function stableHash(value: string) {
  let hash = 2166136261;
  for (const character of value) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function eventProvider(event: EventItem) {
  try {
    return event.sourceUrl ? new URL(event.sourceUrl).hostname.replace(/^www\./, "") : event.source;
  } catch {
    return event.source;
  }
}

function isDateFilter(value: unknown): value is DateFilter {
  return ["all", "today", "tomorrow", "weekend", "week", "later", "custom"].includes(String(value));
}

function isSafePublicUrl(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return false;
    const host = url.hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".local") || host === "0.0.0.0" || host === "::1") return false;
    if (/^(10|127)\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host)) return false;
    const private172 = host.match(/^172\.(\d+)\./)?.[1];
    return !(private172 && Number(private172) >= 16 && Number(private172) <= 31);
  } catch {
    return false;
  }
}

async function fetchPublicPage(initialUrl: string, timeoutMs = 8_000, maxBytes = 2_500_000) {
  let url = new URL(initialUrl);
  for (let redirect = 0; redirect < 4; redirect += 1) {
    if (!isSafePublicUrl(url.toString())) throw new Error("unsafe source URL");
    const response = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        Accept: "text/html,application/xhtml+xml,text/calendar,application/ld+json,application/json",
        "Accept-Language": "hu,en;q=0.8",
        "User-Agent": "3VENTR/4.0 (+https://app-3ventr-budapest.tasty-dog-2354.chatgpt.site)",
      },
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) throw new Error("redirect without location");
      url = new URL(location, url);
      continue;
    }
    if (!response.ok) throw new Error(`source returned ${response.status}`);
    const contentLength = Number(response.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > maxBytes) throw new Error("source page is too large");
    return (await response.text()).slice(0, maxBytes);
  }
  throw new Error("too many redirects");
}

function collectSchemaEvents(value: unknown, result: Record<string, unknown>[] = []) {
  if (Array.isArray(value)) {
    value.forEach((item) => collectSchemaEvents(item, result));
    return result;
  }
  if (!value || typeof value !== "object") return result;
  const object = value as Record<string, unknown>;
  const type = object["@type"];
  const types = (Array.isArray(type) ? type : [type]).map((item) => String(item ?? ""));
  if (types.some((item) => item === "Event" || /Event(?:Markup)?$/i.test(item))) result.push(object);
  if (object["@graph"]) collectSchemaEvents(object["@graph"], result);
  if (object.itemListElement) collectSchemaEvents(object.itemListElement, result);
  if (object.item) collectSchemaEvents(object.item, result);
  return result;
}

function schemaEventsFromHtml(html: string) {
  const events: Record<string, unknown>[] = [];
  const pattern = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const match of html.matchAll(pattern)) {
    try {
      collectSchemaEvents(JSON.parse(match[1].trim()), events);
    } catch {
      // Invalid structured data from one source must not discard its other valid blocks.
    }
  }
  return events;
}

function schemaAddress(location: Record<string, unknown>) {
  const address = location.address;
  if (typeof address === "string") return cleanText(address, 220);
  if (!address || typeof address !== "object") return "";
  const record = address as Record<string, unknown>;
  const country = record.addressCountry && typeof record.addressCountry === "object"
    ? (record.addressCountry as Record<string, unknown>).name
      ?? (record.addressCountry as Record<string, unknown>).addressCountry
      ?? (record.addressCountry as Record<string, unknown>)["@id"]
    : record.addressCountry;
  return [record.address, record.streetAddress, record.postalCode, record.addressLocality, country]
    .map((part) => cleanText(part, 100))
    .filter(Boolean)
    .join(", ");
}

function normalizePrice(value: unknown) {
  const price = Number(String(value ?? "").replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(price) && price >= 0 && price <= 1_000_000 ? Math.round(price) : undefined;
}

function schemaPricing(offers: unknown): PriceSummary {
  const records = (Array.isArray(offers) ? offers : [offers])
    .filter((offer): offer is Record<string, unknown> => Boolean(offer) && typeof offer === "object")
    .filter((offer) => {
      const currency = cleanText(offer.priceCurrency, 10).toUpperCase();
      return !currency || currency === "HUF" || currency === "FT";
    });
  const values = records.flatMap((offer) => {
    const freeSignal = /\b(?:ingyenes|díjmentes|free)\b/i.test(cleanText(offer.name ?? offer.category, 160));
    return [offer.lowPrice, offer.highPrice, offer.price]
      .map(normalizePrice)
      .filter((price): price is number => price !== undefined && (price > 0 || freeSignal));
  });
  const options = records.flatMap((offer) => {
    const price = normalizePrice(offer.price ?? offer.lowPrice);
    const label = cleanText(offer.name ?? offer.category, 100);
    if (price === undefined || !label || (price === 0 && !/\b(?:ingyenes|díjmentes|free)\b/i.test(label))) return [];
    const validThrough = cleanText(offer.validThrough, 40);
    return [{
      label,
      priceHuf: price,
      condition: validThrough ? `Érvényes eddig: ${validThrough}` : undefined,
    } satisfies EventPriceOption];
  });
  return {
    min: values.length ? Math.min(...values) : undefined,
    max: values.length ? Math.max(...values) : undefined,
    note: values.includes(0) ? "A jegyajánlat szerint ingyenes." : undefined,
    options: options.length ? options : undefined,
  };
}

function schemaImage(value: unknown, baseUrl: string) {
  const values = Array.isArray(value) ? value : [value];
  for (const item of values) {
    const candidate = typeof item === "string"
      ? item
      : item && typeof item === "object"
        ? String((item as Record<string, unknown>).url ?? (item as Record<string, unknown>).contentUrl ?? "")
        : "";
    const cleaned = cleanText(candidate, 800);
    if (!cleaned) continue;
    try {
      const resolved = new URL(cleaned, baseUrl).toString();
      if (isSafePublicUrl(resolved)) return resolved;
    } catch {
      // Ignore malformed image URLs from external sources.
    }
  }
  return undefined;
}

function textPricing(value: string): PriceSummary {
  const prices = Array.from(value.matchAll(/\b(\d[\d .]{0,12})\s*(?:Ft|forint)\b/gi))
    .map((match) => Number(match[1].replace(/\D/g, "")))
    .filter((price) => Number.isFinite(price) && price > 0 && price <= 1_000_000);
  const free = /\b(?:ingyenes|díjmentes|dijmentes|free admission|admission free|free entry)\b/i.test(value);
  const freeUntilMidnight = /(?:free entry[^.!?]{0,50}until midnight|ingyenes[^.!?]{0,50}éjfélig|éjfélig[^.!?]{0,50}ingyenes)/i.test(value);
  const freeAllNight = /(?:free entry[^.!?]{0,50}all night|egész éjjel[^.!?]{0,50}ingyenes)/i.test(value);
  const ageDependent = /\b(?:diák|student|nyugdíjas|senior|gyerek|gyermek|child|felnőtt|adult|éves korig|év alatt)\b/i.test(value);
  const timeDependent = /\b(?:early bird|elővétel|elovetel|helyszíni|door price|presale|kapunyitásig|éjfélig|midnight)\b/i.test(value);
  const min = free ? 0 : prices.length ? Math.min(...prices) : undefined;
  const max = prices.length ? Math.max(...prices) : free ? 0 : undefined;
  let note: string | undefined;
  if (freeUntilMidnight) note = "Ingyenes belépés éjfélig; utána az ár változhat.";
  else if (freeAllNight) note = "A forrás szerint egész éjjel ingyenes.";
  else if (ageDependent && timeDependent) note = "Az ár kor, jogosultság vagy vásárlási időpont szerint változhat.";
  else if (ageDependent) note = "Kor vagy jogosultság szerint eltérő árak.";
  else if (timeDependent) note = "Időpont vagy jegytípus szerint eltérő árak.";
  else if (free) note = "A forrás szerint ingyenes.";
  return { min, max, note };
}

function mergePricing(...summaries: PriceSummary[]): PriceSummary {
  const mins = summaries.map((summary) => summary.min).filter((price): price is number => price !== undefined);
  const maxes = summaries.map((summary) => summary.max).filter((price): price is number => price !== undefined);
  const notes = Array.from(new Set(summaries.map((summary) => summary.note).filter(Boolean)));
  const options = Array.from(new Map(
    summaries.flatMap((summary) => summary.options ?? []).map((option) => [`${option.label}-${option.priceHuf}`, option]),
  ).values());
  return {
    min: mins.length ? Math.min(...mins) : undefined,
    max: maxes.length ? Math.max(...maxes) : undefined,
    note: notes.length ? notes.join(" ") : undefined,
    options: options.length ? options : undefined,
  };
}

function parseLooseJson(value: string) {
  const withoutBrokenSurrogates = value
    .replace(/\\u(d[89ab][0-9a-f]{2})(?!\\u(d[c-f][0-9a-f]{2}))/gi, "")
    .replace(/(?<!\\u(d[89ab][0-9a-f]{2}))\\u(d[c-f][0-9a-f]{2})/gi, "");
  return JSON.parse(withoutBrokenSurrogates) as unknown;
}

function programRadarSourceLabel(value: unknown) {
  const source = cleanText(value, 120).replace(/^auto:/i, "");
  const known: Record<string, string> = {
    porthu: "PORT.hu",
    cooltix: "Cooltix",
    tixa: "Tixa",
    koncerthu: "Koncert.hu",
    museumhu: "Museum.hu",
    fesztival: "Fesztivál Portál",
    jegyhu: "Jegy.hu",
  };
  if (known[source.toLocaleLowerCase("hu-HU")]) return known[source.toLocaleLowerCase("hu-HU")];
  return source
    ? source.replace(/^www\./, "").replace(/\.hu$/i, "").replace(/(^|[.\s-])\p{L}/gu, (letter) => letter.toLocaleUpperCase("hu-HU"))
    : "Programradar";
}

function programRadarPoint(points: unknown, index: unknown) {
  if (!Array.isArray(points)) return null;
  const point = points[Number(index)];
  if (!Array.isArray(point) || point.length < 2) return null;
  const lat = Number(point[0]);
  const lng = Number(point[1]);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

function mapProgramRadarEvent(
  row: ProgramRadarEvent,
  points: unknown,
  index: number,
  region: RegionDefinition,
): MappedEvent | null {
  const id = cleanText(row.id, 100);
  const title = cleanText(row.title, 180);
  const startDate = cleanText(row.start, 20);
  if (!id || !title || !isDateKey(startDate)) return null;
  const time = cleanText(row.time, 8).match(/^\d{1,2}:\d{2}$/)?.[0];
  const start = normalizeExternalDate(time ? `${startDate}T${time}:00` : startDate);
  if (!start) return null;

  const endDate = cleanText(row.end, 20);
  const end = isDateKey(endDate) && endDate > startDate
    ? normalizeExternalDate(`${endDate}T23:59:00`)?.iso
    : undefined;
  const locationText = cleanText(row.loc, 300);
  if (!locationText || /^online\b/i.test(locationText)) return null;
  const explicitlyForeign = hasForeignLocationSignal(locationText);
  const locationParts = locationText.split(/\s*,\s*/).filter(Boolean);
  const venue = locationParts[0] && locationParts[0].toLocaleLowerCase("hu-HU") !== region.city.toLocaleLowerCase("hu-HU")
    ? locationParts[0]
    : `${region.city} helyszín`;
  const address = locationParts.length > 1 ? locationParts.slice(1).join(", ") : locationText;
  const description = cleanText(row.lead, 900);
  const taxonomy = `${title} ${description} ${venue} ${locationText}`;
  const taxonomyTags = `${cleanText(row.cat, 80)}|${cleanText(row.kind, 80)}`;
  const categories = inferEventCategories(taxonomyTags, taxonomy, title);
  const topics = inferEventTopics(taxonomyTags, taxonomy);
  const point = programRadarPoint(points, row.p);
  const genericCityPoint = point
    ? Math.abs(point.lat - 47.4984) < 0.0012 && Math.abs(point.lng - 19.0404) < 0.0012
    : true;
  const validPoint = Boolean(point && !genericCityPoint && !explicitlyForeign && isWithinRegion(point.lat, point.lng, region));
  const known = approximateCoordinates(`${venue} ${address}`, "", `${title}-${venue}`);
  const exactLocation = !explicitlyForeign && (validPoint || (known.exact && isWithinRegion(known.lat, known.lng, region)));
  const lat = validPoint && point ? point.lat : known.lat;
  const lng = validPoint && point ? point.lng : known.lng;
  const originalUrl = cleanText(row.url, 700);
  const programRadarUrl = `https://programradar.hu/e/${encodeURIComponent(id)}`;
  const sourceUrl = isSafePublicUrl(originalUrl) ? originalUrl : programRadarUrl;
  const imageUrl = schemaImage(row.img, programRadarUrl);
  const pricing = textPricing(cleanText(row.cost, 240));
  const districtNumber = Number(row.kerulet);
  const district = districtNumber >= 1 && districtNumber <= 23 ? `${districtNumber}.` : "";
  const source = cleanText(row.organizer, 120) || programRadarSourceLabel(row.src);
  const evidenceSources: EventEvidenceSource[] = [
    {
      label: source,
      url: sourceUrl,
      matchedFields: ["cím", "dátum", "helyszín"],
    },
  ];
  if (sourceUrl !== programRadarUrl) {
    evidenceSources.push({
      label: "Programradar",
      url: programRadarUrl,
      matchedFields: ["cím", "dátum", "helyszín", "eredeti link"],
    });
  }

  return {
    event: {
      id: `radar-${id}`,
      title,
      description,
      venue,
      address,
      district,
      lat,
      lng,
      startAt: start.iso,
      endAt: end,
      timeKnown: Boolean(time),
      endTimeKnown: false,
      priceHuf: pricing.min,
      priceMaxHuf: pricing.max,
      priceNote: pricing.note,
      category: categories[0] ?? "leisure",
      categories,
      topics,
      source,
      sourceUrl,
      evidenceSources,
      imageUrl,
      isCurated: true,
      isLive: true,
      sourceRank: index,
      locationVerified: exactLocation,
      locationStatus: exactLocation ? "verified" : "unverified",
      locationSource: validPoint ? "Programradar koordináta" : known.exact ? "Ellenőrzött helyszíntár" : undefined,
      countryCode: explicitlyForeign ? undefined : region.countryCode,
      verificationStatus: explicitlyForeign ? "rejected" : exactLocation ? "verified" : "pending",
      regionId: region.id,
    },
    exactLocation,
    locationQuery: [venue, address, region.city].filter(Boolean).join(", "),
  };
}

function localDateTimeToIso(value: string, timeZone: string) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!match) return null;
  const desiredUtc = Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
    Number(match[6] ?? 0),
  );
  let candidate = desiredUtc;
  for (let pass = 0; pass < 2; pass += 1) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(candidate));
    const record = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    const representedUtc = Date.UTC(
      Number(record.year),
      Number(record.month) - 1,
      Number(record.day),
      Number(record.hour),
      Number(record.minute),
      Number(record.second),
    );
    candidate += desiredUtc - representedUtc;
  }
  return new Date(candidate).toISOString();
}

function normalizeExternalDate(value: unknown) {
  const cleaned = cleanText(value, 60);
  if (!cleaned) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) {
    return { iso: new Date(`${cleaned}T12:00:00Z`).toISOString(), timeKnown: false };
  }
  const hasExplicitZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(cleaned);
  const iso = hasExplicitZone
    ? Number.isFinite(Date.parse(cleaned)) ? new Date(cleaned).toISOString() : null
    : localDateTimeToIso(cleaned, "Europe/Budapest");
  return iso ? { iso, timeKnown: /[ T]\d{1,2}:\d{2}/.test(cleaned) } : null;
}

function mapSchemaEvent(
  schema: Record<string, unknown>,
  sourceUrl: string,
  kind = "",
  tags = "",
  index = 0,
  listedPricing?: PriceSummary,
  sourceLabel?: string,
  region: RegionDefinition = ACTIVE_REGION,
): MappedEvent | null {
  const title = cleanText(schema.name, 180);
  const start = normalizeExternalDate(schema.startDate);
  if (!title || !start) return null;
  const description = cleanText(schema.description, 900);
  const locations = (Array.isArray(schema.location) ? schema.location : [schema.location])
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object");
  const rawLocation = locations.find((item) => String(item["@type"] ?? "") !== "VirtualLocation") ?? locations[0];
  if (!rawLocation || String(rawLocation["@type"] ?? "") === "VirtualLocation") return null;
  const location = rawLocation && typeof rawLocation === "object"
    ? rawLocation as Record<string, unknown>
    : {};
  const venue = cleanText(location.name, 180) || `${region.city} helyszín`;
  const address = schemaAddress(location);
  const explicitlyForeign = hasForeignLocationSignal(`${venue} ${address}`);
  const geo = location.geo && typeof location.geo === "object"
    ? location.geo as Record<string, unknown>
    : {};
  const schemaLat = Number(geo.latitude);
  const schemaLng = Number(geo.longitude);
  const approximate = approximateCoordinates(`${venue} ${address}`, "", `${title}-${venue}`);
  const validSchemaCoordinates = !explicitlyForeign && isWithinRegion(schemaLat, schemaLng, region);
  const exactLocation = validSchemaCoordinates
    || (!explicitlyForeign && approximate.exact && isWithinRegion(approximate.lat, approximate.lng, region));
  const lat = validSchemaCoordinates ? schemaLat : approximate.lat;
  const lng = validSchemaCoordinates ? schemaLng : approximate.lng;
  const taxonomyText = `${title} ${description} ${venue}`;
  const categories = inferEventCategories(`${kind}|${tags}`, taxonomyText, title);
  const topics = inferEventTopics(tags, taxonomyText);
  const organizer = schema.organizer && typeof schema.organizer === "object"
    ? schema.organizer as Record<string, unknown>
    : {};
  const canonicalUrl = cleanText(schema.url, 500);
  const finalSourceUrl = isSafePublicUrl(canonicalUrl) ? canonicalUrl : sourceUrl;
  const normalizedEnd = normalizeExternalDate(schema.endDate);
  const postalCode = address.match(/\b1(\d{2})\d\b/)?.[1];
  const district = postalCode ? `${Number(postalCode)}.` : "";
  const startIso = start.iso;
  const endAt = normalizedEnd?.iso && Date.parse(normalizedEnd.iso) > Date.parse(startIso)
    ? normalizedEnd.iso
    : undefined;
  const source = cleanText(organizer.name, 120) || sourceLabel || new URL(finalSourceUrl).hostname.replace(/^www\./, "");
  const detailPricing = textPricing(`${title} ${description}`);
  const supplementalPricing = mergePricing(listedPricing ?? {}, schemaPricing(schema.offers));
  const genericFreeConflict = detailPricing.min !== undefined
    && detailPricing.min > 0
    && supplementalPricing.min === 0
    && (!supplementalPricing.note || supplementalPricing.note === "A forrás szerint ingyenes.");
  const cleanedSupplemental = genericFreeConflict
    ? {
        ...supplementalPricing,
        min: supplementalPricing.max && supplementalPricing.max > 0 ? supplementalPricing.max : undefined,
        note: undefined,
        options: supplementalPricing.options?.filter((option) => option.priceHuf > 0),
      }
    : supplementalPricing;
  const pricing = mergePricing(detailPricing, cleanedSupplemental);
  return {
    event: {
      id: `live-${stableHash(`${finalSourceUrl}-${startIso}-${title}`)}`,
      title,
      description,
      venue,
      address,
      district,
      lat,
      lng,
      startAt: startIso,
      endAt,
      timeKnown: start.timeKnown,
      endTimeKnown: normalizedEnd?.timeKnown,
      priceHuf: pricing.min,
      priceMaxHuf: pricing.max,
      priceNote: pricing.note,
      priceOptions: pricing.options,
      category: categories[0] ?? "leisure",
      categories,
      topics,
      source,
      sourceUrl: finalSourceUrl,
      imageUrl: schemaImage(schema.image, finalSourceUrl),
      isCurated: true,
      isLive: true,
      sourceRank: index,
      locationVerified: exactLocation,
      locationStatus: exactLocation ? "verified" : "unverified",
      locationSource: validSchemaCoordinates ? "Forrás koordinátája" : approximate.exact ? "Ellenőrzött helyszíntár" : undefined,
      countryCode: explicitlyForeign ? undefined : region.countryCode,
      verificationStatus: explicitlyForeign ? "rejected" : exactLocation ? "verified" : "pending",
      regionId: region.id,
    },
    exactLocation,
    locationQuery: [venue, address, region.city].filter(Boolean).join(", "),
  };
}

function extractMindenProgramCandidates(html: string) {
  const candidates: Candidate[] = [];
  const pattern = /<article\b([^>]*)>([\s\S]*?)<\/article>/gi;
  for (const [index, match] of Array.from(html.matchAll(pattern)).entries()) {
    const attributes = match[1];
    if (!/\bvote-card\b/.test(attributes) || !/data-city="Budapest"/i.test(attributes)) continue;
    const path = match[2].match(/href="([^"]*\/esemeny\/\d+\/?)"/i)?.[1];
    if (!path) continue;
    const articleText = cleanText(match[2], 2_000);
    candidates.push({
      url: new URL(decodeHtml(path), "https://mindenprogram.hu").toString(),
      kind: decodeHtml(attributes.match(/data-kind="([^"]*)"/i)?.[1] ?? ""),
      tags: decodeHtml(attributes.match(/data-tags="([^"]*)"/i)?.[1] ?? ""),
      index,
      pricing: textPricing(articleText),
    });
  }
  return candidates;
}

function attributeValue(tag: string, name: string) {
  return decodeHtml(tag.match(new RegExp(`\\b${name}=["']([^"']*)["']`, "i"))?.[1] ?? "");
}

function metaContent(html: string, property: string) {
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = match[0];
    if (attributeValue(tag, "property") === property || attributeValue(tag, "name") === property) {
      return cleanText(attributeValue(tag, "content"), 900);
    }
  }
  return "";
}

function embeddedEventStart(html: string) {
  const iso = html.match(/"(?:start_time|startDate|start_time_iso)"\s*:\s*"([^"\\]{8,60})"/i)?.[1];
  if (iso && Number.isFinite(Date.parse(iso))) return iso;
  const rawTimestamp = html.match(/"(?:start_timestamp|event_start_timestamp|startTimestamp)"\s*:\s*"?(\d{10,13})"?/i)?.[1];
  if (!rawTimestamp) return "";
  const timestamp = Number(rawTimestamp);
  const milliseconds = rawTimestamp.length <= 10 ? timestamp * 1000 : timestamp;
  return Number.isFinite(milliseconds) ? new Date(milliseconds).toISOString() : "";
}

function openGraphEventFromHtml(
  html: string,
  sourceUrl: string,
  sourceLabel: string,
  region: RegionDefinition,
) {
  const startDate = metaContent(html, "event:start_time")
    || metaContent(html, "event:startDate")
    || embeddedEventStart(html);
  const title = metaContent(html, "og:title");
  if (!title || !startDate) return null;
  const latitude = Number(metaContent(html, "place:location:latitude"));
  const longitude = Number(metaContent(html, "place:location:longitude"));
  return mapSchemaEvent({
    "@type": "Event",
    name: title,
    description: metaContent(html, "og:description"),
    startDate,
    endDate: metaContent(html, "event:end_time"),
    url: metaContent(html, "og:url") || sourceUrl,
    image: metaContent(html, "og:image"),
    location: {
      "@type": "Place",
      name: metaContent(html, "event:location"),
      geo: Number.isFinite(latitude) && Number.isFinite(longitude)
        ? { latitude, longitude }
        : undefined,
    },
  }, sourceUrl, "", "", 0, undefined, sourceLabel, region);
}

function meaningfulSourceTitle(value: string) {
  const title = cleanText(value, 180)
    .replace(/\s*[|·–—-]\s*(?:Facebook|Instagram|Events?)\s*$/i, "")
    .trim();
  if (title.length < 5) return "";
  if (/^(?:facebook(?: event)?|log in|bejelentkezés|jelentkezz be|content not available|page not found|események?)$/i.test(title)) {
    return "";
  }
  return title;
}

function documentTitle(html: string) {
  return meaningfulSourceTitle(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
}

function sourceClueFromSchema(
  schema: Record<string, unknown>,
  sourceUrl: string,
  sourceLabel: string,
): SourceClue {
  const locations = (Array.isArray(schema.location) ? schema.location : [schema.location])
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object");
  const location = locations.find((item) => String(item["@type"] ?? "") !== "VirtualLocation") ?? locations[0];
  const start = normalizeExternalDate(schema.startDate);
  return {
    title: meaningfulSourceTitle(cleanText(schema.name, 180)),
    description: cleanText(schema.description, 900),
    startAt: start?.iso,
    venue: location ? cleanText(location.name, 180) : "",
    address: location ? schemaAddress(location) : "",
    url: sourceUrl,
    label: sourceLabel,
  };
}

function sourceClueFromHtml(html: string, source: SourceRow) {
  const schema = schemaEventsFromHtml(html)[0];
  if (schema) {
    const clue = sourceClueFromSchema(schema, source.url, source.label);
    if (clue.title) return clue;
  }
  const start = normalizeExternalDate(
    metaContent(html, "event:start_time")
      || metaContent(html, "event:startDate")
      || embeddedEventStart(html),
  );
  return {
    title: meaningfulSourceTitle(metaContent(html, "og:title") || documentTitle(html) || source.label),
    description: metaContent(html, "og:description"),
    startAt: start?.iso,
    venue: cleanText(metaContent(html, "event:location"), 180),
    address: "",
    url: source.url,
    label: source.label,
  } satisfies SourceClue;
}

const MATCH_STOP_WORDS = new Set([
  "a", "az", "egy", "es", "és", "the", "and", "event", "esemeny", "esemény", "program",
  "budapest", "budapesti", "facebook", "official", "hivatalos",
]);

function normalizedMatchTokens(value: string) {
  return Array.from(new Set(value
    .toLocaleLowerCase("hu-HU")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(/\s+/)
    .filter((token) => token.length >= 2 && !MATCH_STOP_WORDS.has(token))));
}

function textSimilarity(leftValue: string, rightValue: string) {
  const left = normalizedMatchTokens(leftValue);
  const right = normalizedMatchTokens(rightValue);
  if (!left.length || !right.length) return 0;
  const rightSet = new Set(right);
  const intersection = left.filter((token) => rightSet.has(token)).length;
  const containment = intersection / Math.min(left.length, right.length);
  const dice = (2 * intersection) / (left.length + right.length);
  return Math.max(containment * 0.72 + dice * 0.28, left.join(" ") === right.join(" ") ? 1 : 0);
}

function sourceHost(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLocaleLowerCase("hu-HU");
  } catch {
    return "";
  }
}

function canonicalSourceUrl(value: string) {
  try {
    const url = new URL(value);
    url.hash = "";
    ["fbclid", "utm_source", "utm_medium", "utm_campaign", "utm_content"].forEach((key) => url.searchParams.delete(key));
    return `${url.hostname.replace(/^www\./, "").toLocaleLowerCase("hu-HU")}${url.pathname.replace(/\/+$/, "")}${url.search}`;
  } catch {
    return "";
  }
}

function compareClueToEvent(clue: SourceClue, event: EventItem) {
  const title = textSimilarity(clue.title, event.title);
  const clueDate = clue.startAt ? budapestDateKey(clue.startAt) : "";
  const eventDate = budapestDateKey(event.startAt);
  const date = clueDate ? (clueDate === eventDate ? 1 : 0) : 0;
  const cluePlace = `${clue.venue} ${clue.address}`.trim();
  const eventPlace = `${event.venue} ${event.address}`.trim();
  const place = cluePlace ? textSimilarity(cluePlace, eventPlace) : 0;
  const clueUrl = canonicalSourceUrl(clue.url);
  const eventUrl = canonicalSourceUrl(event.sourceUrl ?? "");
  const sameUrl = Boolean(clueUrl && eventUrl && clueUrl === eventUrl);
  const matchedFields = [
    title >= 0.72 ? "cím" : "",
    date === 1 ? "dátum" : "",
    place >= 0.5 ? "helyszín" : "",
    sameUrl ? "azonos hivatkozás" : "",
  ].filter(Boolean);
  const confidence = Math.min(99, Math.round(title * 55 + date * 28 + place * 17 + (sameUrl ? 24 : 0)));
  return { title, date, place, sameUrl, matchedFields, confidence };
}

function dedupeEvidence(items: EventEvidenceSource[]) {
  return Array.from(new Map(items
    .filter((item) => isSafePublicUrl(item.url))
    .map((item) => [item.url, item])).values()).slice(0, 8);
}

function mappedWithEvidence(
  mapped: MappedEvent,
  source: SourceRow,
  confidence: number,
  evidence: EventEvidenceSource[],
) {
  const verifiedEvidence = dedupeEvidence(evidence);
  return {
    ...mapped,
    event: {
      ...mapped.event,
      id: `verified-${stableHash(`${source.id}-${mapped.event.id}`)}`,
      evidenceSources: verifiedEvidence,
      sourceConfidence: confidence,
      isCurated: true,
      isLive: true,
    },
  } satisfies MappedEvent;
}

function searchResultUrls(html: string, sourceUrl: string) {
  const sourceDomain = sourceHost(sourceUrl);
  const blocked = /(?:^|\.)(?:duckduckgo\.com|facebook\.com|instagram\.com|tiktok\.com)$/i;
  const urls: string[] = [];
  for (const match of html.matchAll(/<a\b[^>]*class=["'][^"']*\bresult__a\b[^"']*["'][^>]*>/gi)) {
    const href = attributeValue(match[0], "href");
    if (!href) continue;
    try {
      const redirect = new URL(href, "https://html.duckduckgo.com");
      const decoded = redirect.searchParams.get("uddg");
      const finalUrl = decoded ? new URL(decoded).toString() : redirect.toString();
      const host = sourceHost(finalUrl);
      if (!isSafePublicUrl(finalUrl) || !host || host === sourceDomain || blocked.test(host)) continue;
      urls.push(finalUrl);
    } catch {
      // Ignore malformed search-result links.
    }
  }
  return Array.from(new Set(urls)).slice(0, 5);
}

async function discoverPublicEventMatches(
  source: SourceRow,
  clue: SourceClue,
  region: RegionDefinition,
) {
  const searchTitle = meaningfulSourceTitle(clue.title || source.label);
  if (!searchTitle) return [];
  const date = clue.startAt ? budapestDateKey(clue.startAt) : "";
  const query = [`"${searchTitle}"`, date, region.city, "esemény program jegy"].filter(Boolean).join(" ");
  try {
    const resultsHtml = await fetchPublicPage(
      `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`,
      8_000,
      1_500_000,
    );
    const resultUrls = searchResultUrls(resultsHtml, source.url);
    const pages = await mapWithConcurrency(resultUrls, 4, async (url) => {
      try {
        const html = await fetchPublicPage(url, 7_000, 2_000_000);
        const schemaMatches = schemaEventsFromHtml(html)
          .slice(0, 8)
          .map((event, index) => mapSchemaEvent(event, url, "", "", index, undefined, sourceHost(url), region))
          .filter((event): event is MappedEvent => Boolean(event));
        if (schemaMatches.length) return schemaMatches;
        const openGraphMatch = openGraphEventFromHtml(html, url, sourceHost(url), region);
        return openGraphMatch ? [openGraphMatch] : [];
      } catch {
        return [];
      }
    });
    return pages.flat();
  } catch {
    return [];
  }
}

function selectConfidentMatch(
  clue: SourceClue,
  candidates: MappedEvent[],
  originalUrl: string,
) {
  const scored = candidates.map((candidate) => {
    const comparison = compareClueToEvent(clue, candidate.event);
    const candidateHost = sourceHost(candidate.event.sourceUrl ?? "");
    const corroborators = candidates.filter((other) => {
      const otherHost = sourceHost(other.event.sourceUrl ?? "");
      return other.event.id !== candidate.event.id
        && candidateHost
        && otherHost
        && candidateHost !== otherHost
        && textSimilarity(candidate.event.title, other.event.title) >= 0.86
        && budapestDateKey(candidate.event.startAt) === budapestDateKey(other.event.startAt);
    });
    const corroboration = corroborators.length > 0;
    const confidence = Math.min(99, comparison.confidence + (corroboration ? 14 : 0));
    const accepted = comparison.title >= 0.72
      && (
        comparison.date === 1
        || comparison.place >= 0.58
        || (comparison.sameUrl && candidate.event.locationVerified === true)
        || (comparison.title >= 0.9 && corroboration)
      )
      && confidence >= 72;
    return { candidate, comparison, corroborators, confidence, accepted };
  }).sort((left, right) => right.confidence - left.confidence);
  const best = scored[0];
  if (!best) return null;
  const evidence = dedupeEvidence([
    {
      label: clue.label,
      url: originalUrl,
      matchedFields: best.comparison.matchedFields,
    },
    ...(best.candidate.event.evidenceSources?.length
      ? best.candidate.event.evidenceSources
      : [{
          label: best.candidate.event.source,
          url: best.candidate.event.sourceUrl ?? "",
          matchedFields: ["cím", "dátum", "helyszín"],
        }]),
    ...best.corroborators.slice(0, 3).map((item) => ({
      label: item.event.source,
      url: item.event.sourceUrl ?? "",
      matchedFields: ["cím", "dátum"],
    })),
  ]);
  return { ...best, evidence };
}

function parseIcsDate(value: string) {
  const clean = value.trim();
  if (/^\d{8}$/.test(clean)) {
    return `${clean.slice(0, 4)}-${clean.slice(4, 6)}-${clean.slice(6, 8)}`;
  }
  const match = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/);
  if (!match) return clean;
  const local = `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6] ?? "00"}`;
  return match[7] ? `${local}Z` : local;
}

function extractIcsEvents(
  text: string,
  sourceUrl: string,
  sourceLabel: string,
  region: RegionDefinition,
) {
  if (!/BEGIN:VEVENT/i.test(text)) return [];
  const unfolded = text.replace(/\r?\n[ \t]/g, "");
  return Array.from(unfolded.matchAll(/BEGIN:VEVENT([\s\S]*?)END:VEVENT/gi)).flatMap((match, index) => {
    const properties = new Map<string, string>();
    match[1].split(/\r?\n/).forEach((line) => {
      const separator = line.indexOf(":");
      if (separator < 0) return;
      const key = line.slice(0, separator).split(";")[0].toUpperCase();
      const value = line.slice(separator + 1).replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1");
      if (!properties.has(key)) properties.set(key, value);
    });
    const geo = properties.get("GEO")?.split(";").map(Number);
    const mapped = mapSchemaEvent({
      "@type": "Event",
      name: properties.get("SUMMARY"),
      description: properties.get("DESCRIPTION"),
      startDate: parseIcsDate(properties.get("DTSTART") ?? ""),
      endDate: parseIcsDate(properties.get("DTEND") ?? ""),
      url: properties.get("URL") || sourceUrl,
      location: {
        "@type": "Place",
        name: properties.get("LOCATION"),
        address: properties.get("LOCATION"),
        geo: geo?.length === 2 ? { latitude: geo[0], longitude: geo[1] } : undefined,
      },
    }, sourceUrl, "", "", index, undefined, sourceLabel, region);
    return mapped ? [mapped] : [];
  });
}

function itempropContent(html: string, property: string) {
  const tag = html.match(new RegExp(`<[^>]+itemprop=["']${property}["'][^>]*>`, "i"))?.[0] ?? "";
  return attributeValue(tag, "content");
}

function extractJegyEvents(html: string, region: RegionDefinition) {
  const chunks = html.split(/<div\b[^>]*class=["'][^"']*\bprogramBox\b[^"']*["'][^>]*itemscope[^>]*itemtype=["']https?:\/\/schema\.org\/Event["'][^>]*>/i).slice(1);
  return chunks.slice(0, 48).flatMap((chunk, index) => {
    const sourceUrlValue = chunk.match(/href=["']([^"']*\/program\/[^"']+)["']/i)?.[1];
    const sourceUrl = sourceUrlValue ? new URL(decodeHtml(sourceUrlValue), "https://www.jegy.hu").toString() : "https://www.jegy.hu/city/budapest/grid";
    const venueMatch = chunk.match(/class=["'][^"']*\bplace\b[^"']*["'][^>]*>([\s\S]*?)<\/a>/i)?.[1];
    const descriptionMatch = chunk.match(/class=["'][^"']*\bdescription\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1];
    const mapped = mapSchemaEvent({
      "@type": "Event",
      name: itempropContent(chunk, "name"),
      description: itempropContent(chunk, "description") || cleanText(descriptionMatch, 900),
      startDate: itempropContent(chunk, "startDate"),
      endDate: itempropContent(chunk, "endDate"),
      image: itempropContent(chunk, "image"),
      url: sourceUrl,
      location: {
        "@type": "Place",
        name: cleanText(venueMatch, 180) || itempropContent(chunk, "location"),
        address: itempropContent(chunk, "address"),
      },
    }, sourceUrl, "", "culture", index, undefined, "Jegy.hu", region);
    return mapped ? [mapped] : [];
  });
}

function chooseDiverseCandidates(candidates: Candidate[], limit: number) {
  const unique = Array.from(new Map(candidates.map((candidate) => [candidate.url, candidate])).values());
  const groups = new Map<string, Candidate[]>();
  unique.forEach((candidate) => {
    const key = candidate.kind || "unclassified";
    groups.set(key, [...(groups.get(key) ?? []), candidate]);
  });
  const result: Candidate[] = [];
  while (result.length < limit && Array.from(groups.values()).some((group) => group.length)) {
    for (const group of groups.values()) {
      const next = group.shift();
      if (next) result.push(next);
      if (result.length >= limit) break;
    }
  }
  return result;
}

async function mapWithConcurrency<T, R>(values: T[], limit: number, mapper: (value: T) => Promise<R>) {
  const result = new Array<R>(values.length);
  let nextIndex = 0;
  async function worker() {
    while (nextIndex < values.length) {
      const index = nextIndex;
      nextIndex += 1;
      result[index] = await mapper(values[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, values.length) }, () => worker()));
  return result;
}

const UNIVERSITY_AGE_GROUPS: EventAgeGroup[] = ["18-25", "25-40"];
const PUBLIC_UNIVERSITY_AGE_GROUPS: EventAgeGroup[] = ["18-25", "25-40", "40-60", "60+"];

function universityAgeGroups(value: string): EventAgeGroup[] {
  const text = value.toLocaleLowerCase("hu-HU");
  if (/középiskol|kozepiskol|felvételi|felveteli|nyílt nap|nyilt nap|tehetségnap|tehetsegnap/.test(text)) {
    return ["12-18", "18-25"];
  }
  if (/hallgat|diák|diak|gólya|golya|campus|szakkoll|hök|hok|tdk|hackathon|meetup/.test(text)) {
    return UNIVERSITY_AGE_GROUPS;
  }
  return PUBLIC_UNIVERSITY_AGE_GROUPS;
}

function withUniversityEvidence(
  mapped: MappedEvent,
  label: string,
  url: string,
  index: number,
) {
  mapped.event.ageGroups = universityAgeGroups(`${mapped.event.title} ${mapped.event.description} ${mapped.event.venue}`);
  mapped.event.sourceRank = index;
  mapped.event.sourceConfidence = Math.max(mapped.event.sourceConfidence ?? 0, 92);
  mapped.event.evidenceSources = dedupeEvidence([
    ...(mapped.event.evidenceSources ?? []),
    { label, url, matchedFields: ["cím", "dátum", "helyszín"] },
  ]);
  return mapped;
}

function htmlClassContent(html: string, className: string) {
  return html.match(new RegExp(
    `<([a-z][\\w:-]*)[^>]+class=["'][^"']*\\b${className}\\b[^"']*["'][^>]*>([\\s\\S]*?)<\\/\\1>`,
    "i",
  ))?.[2] ?? "";
}

function bmeCalendarCandidates(html: string, dateKeys: string[]) {
  const allowedDates = new Set(dateKeys);
  const candidates: Array<{ url: string; title: string; dateKey: string }> = [];
  for (const cell of html.matchAll(/<td\b[^>]*data-calendar-view-day=["'][^"']+["'][^>]*>([\s\S]*?)<\/td>/gi)) {
    const dateKey = cell[1].match(/<time\b[^>]*datetime=["'](\d{4}-\d{2}-\d{2})/i)?.[1] ?? "";
    if (!allowedDates.has(dateKey)) continue;
    for (const link of cell[1].matchAll(/<a\b[^>]*href=["']([^"']*\/esemenyek\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
      const url = new URL(decodeHtml(link[1]), "https://www.bme.hu").toString();
      const title = cleanText(link[2], 180);
      if (title) candidates.push({ url, title, dateKey });
    }
  }
  return Array.from(new Map(candidates.map((candidate) => [candidate.url, candidate])).values()).slice(0, 70);
}

function dottedDateKey(value: RegExpMatchArray | undefined) {
  if (!value) return "";
  return `${value[1]}-${String(Number(value[2])).padStart(2, "0")}-${String(Number(value[3])).padStart(2, "0")}`;
}

async function fetchBmeEvents(dateKeys: string[], region: RegionDefinition) {
  if (region.id !== "budapest") return [];
  try {
    const listing = await fetchPublicPage("https://www.bme.hu/esemenyek", 10_000);
    const candidates = bmeCalendarCandidates(listing, dateKeys);
    const details = await mapWithConcurrency(candidates, 6, async (candidate) => {
      try {
        const html = await fetchPublicPage(candidate.url, 8_000);
        const eventStart = html.search(/class=["'][^"']*\bevent-header\b/i);
        const eventEnd = html.indexOf("field--name-field-paragraphs", Math.max(0, eventStart));
        const headerHtml = eventStart >= 0
          ? html.slice(eventStart, eventEnd > eventStart ? eventEnd : eventStart + 18_000)
          : html;
        const headerText = cleanText(headerHtml, 4_000);
        const dates = Array.from(headerText.matchAll(/(20\d{2})\.\s*(\d{1,2})\.\s*(\d{1,2})\./g));
        const times = Array.from(headerText.matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g));
        const startDate = dottedDateKey(dates[0]) || candidate.dateKey;
        const endDate = dottedDateKey(dates[1]) || startDate;
        const startValue = times[0]
          ? `${startDate}T${times[0][1].padStart(2, "0")}:${times[0][2]}:00`
          : startDate;
        const endValue = times[1]
          ? `${endDate}T${times[1][1].padStart(2, "0")}:${times[1][2]}:00`
          : endDate !== startDate ? endDate : undefined;
        const title = cleanText(
          html.match(/field--name-title[^>]*>([\s\S]*?)<\/span>/i)?.[1],
          180,
        ) || candidate.title;
        const venue = cleanText(htmlClassContent(headerHtml, "field--name-field-se-event-location"), 180);
        const bodyStart = eventEnd > 0 ? html.slice(eventEnd) : html;
        const description = cleanText(htmlClassContent(bodyStart, "field--name-field-formatted-text"), 900);
        const mapped = mapSchemaEvent({
          "@type": "Event",
          name: title,
          description,
          startDate: startValue,
          endDate: endValue,
          url: candidate.url,
          image: metaContent(html, "og:image"),
          organizer: { name: "Budapesti Műszaki és Gazdaságtudományi Egyetem" },
          location: {
            "@type": "Place",
            name: venue,
            address: venue,
          },
        }, candidate.url, "university", "student|lecture|workshop|community|networking", 0, undefined, "BME", region);
        if (!mapped || !dateKeys.includes(budapestDateKey(mapped.event.startAt))) return null;
        return withUniversityEvidence(mapped, "BME", candidate.url, candidates.indexOf(candidate));
      } catch {
        return null;
      }
    });
    return details.filter((event): event is MappedEvent => Boolean(event));
  } catch {
    return [];
  }
}

const MONTH_ABBREVIATIONS: Record<string, string> = {
  JAN: "01", FEB: "02", MAR: "03", APR: "04", MAJ: "05", JUN: "06",
  JUL: "07", AUG: "08", SZE: "09", OKT: "10", NOV: "11", DEC: "12",
};

function normalizedMonthToken(value: string) {
  return value.toLocaleUpperCase("hu-HU").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function elteListingCandidates(html: string, dateKeys: string[]) {
  const allowed = new Set(dateKeys.map((dateKey) => dateKey.slice(5)));
  const candidates: Array<{ url: string; title: string }> = [];
  const chunks = html.split(/<article\s+class=["']node node--type-event node--view-mode-teaser["']>/i).slice(1);
  for (const chunk of chunks) {
    const dateLabel = cleanText(htmlClassContent(chunk, "pseudo-date-short"), 80);
    const month = MONTH_ABBREVIATIONS[normalizedMonthToken(dateLabel).match(/\b[A-Z]{3}\b/)?.[0] ?? ""];
    const days = Array.from(dateLabel.matchAll(/\b(\d{1,2})\b/g)).map((match) => String(Number(match[1])).padStart(2, "0"));
    if (!month || !days.some((day) => allowed.has(`${month}-${day}`))) continue;
    const path = chunk.match(/<a\b[^>]*href=["']([^"']+)["'][^>]*class=["'][^"']*\bfield-group-link\b/i)?.[1];
    if (!path) continue;
    const title = cleanText(htmlClassContent(chunk, "title"), 180);
    candidates.push({ url: new URL(decodeHtml(path), "https://www.elte.hu").toString(), title });
  }
  return Array.from(new Map(candidates.map((candidate) => [candidate.url, candidate])).values()).slice(0, 70);
}

async function fetchElteEvents(dateKeys: string[], region: RegionDefinition) {
  if (region.id !== "budapest") return [];
  try {
    const listing = await fetchPublicPage("https://www.elte.hu/esemeny-lista", 12_000);
    const candidates = elteListingCandidates(listing, dateKeys);
    const details = await mapWithConcurrency(candidates, 6, async (candidate) => {
      try {
        const html = await fetchPublicPage(candidate.url, 8_000);
        const datetimes = Array.from(html.matchAll(/<time\b[^>]*datetime=["']([^"']+)["'][^>]*class=["'][^"']*\bdatetime\b/gi))
          .map((match) => match[1])
          .filter((value) => Number.isFinite(Date.parse(value)));
        if (!datetimes.length) return null;
        const locationText = cleanText(htmlClassContent(html, "field--name-field-location"), 260);
        const address = locationText.match(/\(([^()]*(?:Budapest|\b1\d{3}\b)[^()]*)\)\s*$/i)?.[1] ?? locationText;
        const venue = locationText.replace(/\s*\([^()]+\)\s*$/, "").trim() || locationText;
        const title = cleanText(
          html.match(/<h1\b[^>]*>[\s\S]*?field--name-title[^>]*>([\s\S]*?)<\//i)?.[1],
          180,
        ) || meaningfulSourceTitle(metaContent(html, "og:title")) || candidate.title;
        const mapped = mapSchemaEvent({
          "@type": "Event",
          name: title,
          description: metaContent(html, "og:description"),
          startDate: datetimes[0],
          endDate: datetimes[1],
          url: candidate.url,
          image: metaContent(html, "og:image"),
          organizer: { name: "Eötvös Loránd Tudományegyetem" },
          location: {
            "@type": "Place",
            name: venue,
            address,
          },
        }, candidate.url, "university", "student|lecture|workshop|culture|community", 0, undefined, "ELTE", region);
        if (!mapped || !dateKeys.some((dateKey) => (
          budapestDateKey(mapped.event.startAt) <= dateKey
          && budapestDateKey(mapped.event.endAt ?? mapped.event.startAt) >= dateKey
        ))) return null;
        const registrationUrl = html.match(/<a\b[^>]*href=["']([^"']+)["'][^>]*>\s*(?:Jegyvásárlás|Regisztráció)/i)?.[1];
        if (registrationUrl) mapped.event.registrationUrl = new URL(decodeHtml(registrationUrl), candidate.url).toString();
        return withUniversityEvidence(mapped, "ELTE", candidate.url, candidates.indexOf(candidate));
      } catch {
        return null;
      }
    });
    return details.filter((event): event is MappedEvent => Boolean(event));
  } catch {
    return [];
  }
}

type TribeVenue = {
  venue?: unknown;
  address?: unknown;
  city?: unknown;
  zip?: unknown;
};

type TribeEvent = {
  id?: unknown;
  title?: unknown;
  description?: unknown;
  start_date?: unknown;
  end_date?: unknown;
  all_day?: unknown;
  url?: unknown;
  cost?: unknown;
  image?: { url?: unknown };
  venue?: TribeVenue;
};

async function fetchObudaUniversityEvents(dateKeys: string[], region: RegionDefinition) {
  if (region.id !== "budapest" || !dateKeys.length) return [];
  try {
    const endpoint = new URL("https://uni-obuda.hu/wp-json/tribe/events/v1/events");
    endpoint.searchParams.set("start_date", `${dateKeys[0]}T00:00:00`);
    endpoint.searchParams.set("end_date", `${dateKeys.at(-1)}T23:59:59`);
    endpoint.searchParams.set("per_page", "100");
    const text = await fetchPublicPage(endpoint.toString(), 12_000, 4_500_000);
    const payload = JSON.parse(text) as { events?: TribeEvent[] };
    return (payload.events ?? []).flatMap((row, index) => {
      const venueRecord = row.venue ?? {};
      const city = cleanText(venueRecord.city, 100).replace(/,+$/, "");
      const venue = cleanText(venueRecord.venue, 180);
      const address = [venueRecord.zip, venueRecord.city, venueRecord.address]
        .map((part) => cleanText(part, 120).replace(/,+$/, ""))
        .filter(Boolean)
        .join(", ");
      if (!/budapest/i.test(`${city} ${venue} ${address}`)) return [];
      const sourceUrl = cleanText(row.url, 700);
      if (!isSafePublicUrl(sourceUrl)) return [];
      const startDate = cleanText(row.start_date, 60);
      const endDate = cleanText(row.end_date, 60);
      const mapped = mapSchemaEvent({
        "@type": "Event",
        name: row.title,
        description: row.description,
        startDate: row.all_day ? startDate.slice(0, 10) : startDate,
        endDate: row.all_day ? endDate.slice(0, 10) : endDate,
        url: sourceUrl,
        image: row.image?.url,
        offers: cleanText(row.cost, 200) ? { name: row.cost, priceCurrency: "HUF" } : undefined,
        organizer: { name: "Óbudai Egyetem" },
        location: {
          "@type": "Place",
          name: venue,
          address,
        },
      }, sourceUrl, "university", "student|lecture|workshop|community|networking", index, textPricing(cleanText(row.cost, 200)), "Óbudai Egyetem", region);
      if (!mapped) return [];
      return [withUniversityEvidence(mapped, "Óbudai Egyetem", sourceUrl, index)];
    });
  } catch {
    return [];
  }
}

const HUNGARIAN_MONTHS: Record<string, string> = {
  január: "01", februar: "02", február: "02", március: "03", marcius: "03",
  április: "04", aprilis: "04", május: "05", majus: "05", június: "06", junius: "06",
  július: "07", julius: "07", augusztus: "08", szeptember: "09", október: "10",
  oktober: "10", november: "11", december: "12",
};

function hungarianDateTime(value: string) {
  const match = value.match(/(20\d{2})\.\s*([\p{L}]+)\s*(\d{1,2})\..*?\b([01]?\d|2[0-3]):([0-5]\d)\b/iu);
  const month = match ? HUNGARIAN_MONTHS[match[2].toLocaleLowerCase("hu-HU")] : undefined;
  if (!match || !month) return null;
  const dateKey = `${match[1]}-${month}-${String(Number(match[3])).padStart(2, "0")}`;
  return {
    dateKey,
    value: match[4] === "00" && match[5] === "00"
      ? dateKey
      : `${dateKey}T${match[4].padStart(2, "0")}:${match[5]}:00`,
  };
}

async function fetchSemmelweisEvents(dateKeys: string[], region: RegionDefinition) {
  if (region.id !== "budapest" || !dateKeys.length) return [];
  const months = Array.from(new Set(dateKeys.map((dateKey) => dateKey.slice(0, 7))));
  const pages = await mapWithConcurrency(months, 2, async (monthKey) => {
    const [year, month] = monthKey.split("-");
    try {
      return await fetchPublicPage(`https://semmelweis.hu/hirek/esemenyek?ey=${year}&em=${Number(month)}`, 12_000);
    } catch {
      return "";
    }
  });
  const allowed = new Set(dateKeys);
  const mappedEvents: MappedEvent[] = [];
  for (const html of pages) {
    const chunks = html.split(/<div\s+class=["']event-day["']>/i).slice(1);
    for (const chunk of chunks) {
      const eventData = chunk;
      const nameHtml = htmlClassContent(eventData, "event-name");
      const link = nameHtml.match(/<a\b[^>]*href=["']([^"']+)["']/i)?.[1];
      const title = cleanText(nameHtml, 180);
      const startText = cleanText(htmlClassContent(eventData, "event-start"), 260);
      const start = hungarianDateTime(startText);
      if (!link || !title || !start || !allowed.has(start.dateKey)) continue;
      const sourceUrl = new URL(decodeHtml(link), "https://semmelweis.hu").toString();
      if (!isSafePublicUrl(sourceUrl)) continue;
      const locationHtml = htmlClassContent(eventData, "event-location");
      const address = cleanText(locationHtml.match(/<strong>([\s\S]*?)<\/strong>/i)?.[1], 220);
      const venue = cleanText(locationHtml.replace(/<strong>[\s\S]*?<\/strong>/i, ""), 180)
        .replace(/,\s*$/, "");
      const mapped = mapSchemaEvent({
        "@type": "Event",
        name: title,
        startDate: start.value,
        url: sourceUrl,
        organizer: { name: "Semmelweis Egyetem" },
        location: {
          "@type": "Place",
          name: venue,
          address,
        },
      }, sourceUrl, "university", "student|lecture|health|workshop|community", mappedEvents.length, undefined, "Semmelweis Egyetem", region);
      if (!mapped) continue;
      mappedEvents.push(withUniversityEvidence(mapped, "Semmelweis Egyetem", sourceUrl, mappedEvents.length));
    }
  }
  return mappedEvents.slice(0, 100);
}

const TICKETSWAP_WORDS: Record<string, string> = {
  a38: "A38", akvarium: "Akvárium", bme: "BME", bmc: "BMC", dj: "DJ", mta: "MTA",
  mvm: "MVM", otkert: "ÖTKERT", kozgaz: "Közgáz", golyabal: "gólyabál",
  golyatabor: "gólyatábor", szinhaz: "színház", muhelyhaz: "műhelyház",
};

const TICKETSWAP_KNOWN_VENUES = [
  "papp-laszlo-budapest-sportarena",
  "mvm-dome-budapesti-multifunkcionalis-sportcsarnok",
  "magyar-allami-operahaz-hungarian-state-opera",
  "magyar-tudomanyos-akademia-hungarian-academy-of-sciences",
  "turbina-kulturalis-kozpont",
  "budapest-kongresszusi-kozpont",
  "budapest-babszinhaz",
  "orkeny-istvan-szinhaz",
  "akvarium-klub",
  "barba-negra",
  "corvin-mozi",
  "erkel-szinhaz",
  "vigszinhaz",
  "eiffel-muhelyhaz",
  "fesztival-szinhaz",
  "nemzeti-szinhaz",
  "a38-hajo",
  "durer-kert",
  "toldi-klub",
  "godor-klub",
  "momkult",
  "hungexpo",
  "arzenal",
  "mupa",
  "otkert",
];

function humanizeTicketSwapSlug(value: string) {
  const words = value
    .replace(/\b20\d{6}\b/g, "")
    .split("-")
    .filter(Boolean)
    .map((word) => TICKETSWAP_WORDS[word] ?? word);
  const result = words.join(" ").trim();
  return result ? `${result[0].toLocaleUpperCase("hu-HU")}${result.slice(1)}` : "";
}

function ticketSwapTags(kind: string) {
  if (["club", "concert", "festival"].includes(kind)) return "party|concert|music|nightlife|student";
  if (["theatre", "comedy-show"].includes(kind)) return "performance|culture|community";
  if (kind === "sport") return "sport|community";
  if (kind === "museum") return "culture|sightseeing";
  return "leisure|community";
}

function ticketSwapUrlEvent(url: string, dateKeys: Set<string>) {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname.split("/").filter(Boolean);
    const kind = path[0]?.replace(/-tickets$/, "") ?? "event";
    const slug = path[1] ?? "";
    const tail = slug.match(/-(\d{4}-\d{2}-\d{2})-([A-Za-z0-9]+)$/);
    if (!tail || !dateKeys.has(tail[1])) return null;
    const eventAndPlace = slug.slice(0, tail.index);
    const knownVenue = TICKETSWAP_KNOWN_VENUES.find((venue) => eventAndPlace.endsWith(`-budapest-${venue}`));
    const markerIndex = knownVenue
      ? eventAndPlace.length - knownVenue.length - "-budapest-".length
      : eventAndPlace.lastIndexOf("-budapest-");
    if (markerIndex < 1) return null;
    const title = humanizeTicketSwapSlug(eventAndPlace.slice(0, markerIndex));
    const venue = humanizeTicketSwapSlug(knownVenue ?? eventAndPlace.slice(markerIndex + "-budapest-".length));
    if (!title || !venue) return null;
    return { url, kind, title, venue, dateKey: tail[1] };
  } catch {
    return null;
  }
}

async function fetchTicketSwapEvents(
  dateKeys: string[],
  region: RegionDefinition,
  corroboratingEvents: MappedEvent[],
) {
  if (region.id !== "budapest" || !dateKeys.length) return [];
  const sitemapPages = await mapWithConcurrency([0, 1, 2, 3], 4, async (index) => {
    try {
      return await fetchPublicPage(`https://www.ticketswap.hu/sitemap/event_${index}.xml`, 12_000, 1_300_000);
    } catch {
      return "";
    }
  });
  const allowedDates = new Set(dateKeys);
  const parsedEvents = sitemapPages.flatMap((xml) => Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/gi))
    .map((match) => ticketSwapUrlEvent(decodeHtml(match[1]), allowedDates))
    .filter((event): event is NonNullable<ReturnType<typeof ticketSwapUrlEvent>> => Boolean(event)));
  const uniqueEvents = Array.from(new Map(parsedEvents.map((event) => [event.url, event])).values()).slice(0, 180);
  return uniqueEvents.flatMap((item, index) => {
    const sameDay = corroboratingEvents.filter((candidate) => budapestDateKey(candidate.event.startAt) === item.dateKey);
    const rankedMatches = sameDay.map((candidate) => {
      const title = textSimilarity(item.title, candidate.event.title);
      const place = textSimilarity(item.venue, `${candidate.event.venue} ${candidate.event.address}`);
      return { candidate, title, place, score: title * 0.82 + place * 0.18 };
    }).sort((left, right) => right.score - left.score);
    const best = rankedMatches[0];
    if (best && (best.title >= 0.66 || (best.title >= 0.56 && best.place >= 0.55))) {
      return [{
        ...best.candidate,
        event: {
          ...best.candidate.event,
          registrationUrl: best.candidate.event.registrationUrl ?? item.url,
          ageGroups: best.candidate.event.ageGroups ?? (
            ["club", "concert", "festival"].includes(item.kind)
              ? ["18-25", "25-40"]
              : ["12-18", "18-25", "25-40", "40-60", "60+"]
          ),
          evidenceSources: dedupeEvidence([
            ...(best.candidate.event.evidenceSources ?? []),
            { label: "TicketSwap", url: item.url, matchedFields: ["cím", "dátum", "helyszín"] },
          ]),
          sourceConfidence: Math.max(best.candidate.event.sourceConfidence ?? 0, 94),
          sourceRank: index,
        },
      }];
    }
    const mapped = mapSchemaEvent({
      "@type": "Event",
      name: item.title,
      description: "A TicketSwap nyilvános budapesti eseménylistáján meghirdetett event.",
      startDate: item.dateKey,
      url: item.url,
      organizer: { name: "TicketSwap" },
      location: {
        "@type": "Place",
        name: item.venue,
        address: item.venue,
      },
    }, item.url, item.kind, ticketSwapTags(item.kind), index, undefined, "TicketSwap", region);
    if (!mapped) return [];
    mapped.event.registrationUrl = item.url;
    mapped.event.ageGroups = ["club", "concert", "festival"].includes(item.kind)
      ? ["18-25", "25-40"]
      : ["12-18", "18-25", "25-40", "40-60", "60+"];
    mapped.event.sourceConfidence = 90;
    mapped.event.evidenceSources = [{
      label: "TicketSwap",
      url: item.url,
      matchedFields: ["cím", "dátum", "helyszín"],
    }];
    return [mapped];
  });
}

async function fetchProgramRadarEvents(
  dateKeys: string[],
  region: RegionDefinition,
  eventLimit = MAX_LIVE_EVENTS,
) {
  if (region.id !== "budapest" || !dateKeys.length) return [];
  const todayKey = dateKeysForFilter("today", Date.now())[0];
  const furthestDay = Math.max(...dateKeys.map((dateKey) => (
    Math.ceil((Date.parse(`${dateKey}T12:00:00Z`) - Date.parse(`${todayKey}T12:00:00Z`)) / 86_400_000)
  )));
  const days = Math.max(7, Math.min(30, furthestDay + 1));
  try {
    const text = await fetchPublicPage(
      `https://programradar.hu/api/events?days=${days}`,
      12_000,
      4_500_000,
    );
    const payload = parseLooseJson(text) as ProgramRadarPayload;
    const rows = Array.isArray(payload.events) ? payload.events : [];
    const mapped = rows.flatMap((value, index) => {
      if (!value || typeof value !== "object") return [];
      const row = value as ProgramRadarEvent;
      const city = cleanText(row.city, 80);
      const start = cleanText(row.start, 20);
      const end = cleanText(row.end, 20) || start;
      const location = cleanText(row.loc, 300);
      const dateMatch = dateKeys.some((dateKey) => start <= dateKey && end >= dateKey);
      const looksLikeRemoteListing = /^[^,]{2,60}\s+-\s+/.test(location) && !/^budapest\s+-/i.test(location);
      if (!dateMatch || city.toLocaleLowerCase("hu-HU") !== "budapest" || looksLikeRemoteListing) return [];
      const event = mapProgramRadarEvent(row, payload.points, index, region);
      return event ? [event] : [];
    });
    return mapped
      .sort((left, right) => {
        const leftStartsInWindow = dateKeys.includes(left.event.startAt.slice(0, 10)) ? 0 : 1;
        const rightStartsInWindow = dateKeys.includes(right.event.startAt.slice(0, 10)) ? 0 : 1;
        return leftStartsInWindow - rightStartsInWindow
          || Number(right.exactLocation) - Number(left.exactLocation)
          || left.event.startAt.localeCompare(right.event.startAt)
          || (left.event.sourceRank ?? 0) - (right.event.sourceRank ?? 0);
      })
      .slice(0, eventLimit * 2)
      .map((item, index) => {
        item.event.sourceRank = index;
        return item;
      });
  } catch {
    return [];
  }
}

async function fetchMindenProgramEvents(
  dateKeys: string[],
  region: RegionDefinition,
  eventLimit = MAX_LIVE_EVENTS,
) {
  if (region.id !== "budapest") return [];
  const pages = await mapWithConcurrency(dateKeys, 6, async (date) => {
    try {
      return await fetchPublicPage(`https://mindenprogram.hu/nap/${date}/`, 10_000);
    } catch {
      return "";
    }
  });
  const candidates = pages.flatMap((page) => page ? extractMindenProgramCandidates(page) : []);
  const selected = chooseDiverseCandidates(candidates, Math.min(eventLimit + 12, 180));
  const details = await mapWithConcurrency(selected, 10, async (candidate) => {
    try {
      const html = await fetchPublicPage(candidate.url, 7_000);
      const schema = schemaEventsFromHtml(html)[0];
      return schema
        ? mapSchemaEvent(schema, candidate.url, candidate.kind, candidate.tags, candidate.index, candidate.pricing, "MindenProgram", region)
        : null;
    } catch {
      return null;
    }
  });
  return details.filter((event): event is MappedEvent => Boolean(event));
}

async function fetchStructuredEvents(
  source: StructuredSource,
  region: RegionDefinition,
  limitMultiplier = 1,
) {
  try {
    const html = await fetchPublicPage(source.url, 10_000);
    return schemaEventsFromHtml(html)
      .slice(0, source.limit * limitMultiplier)
      .map((event, index) => mapSchemaEvent(
        event,
        source.url,
        source.kind ?? "",
        source.tags ?? "",
        index,
        undefined,
        source.label,
        region,
      ))
      .filter((event): event is MappedEvent => Boolean(event));
  } catch {
    return [];
  }
}

async function fetchJegyEvents(region: RegionDefinition) {
  if (region.id !== "budapest") return [];
  try {
    const html = await fetchPublicPage("https://www.jegy.hu/city/budapest/grid", 10_000);
    return extractJegyEvents(html, region);
  } catch {
    return [];
  }
}

async function fetchBroadEvents(
  dateKeys: string[],
  region: RegionDefinition,
  eventLimit = MAX_LIVE_EVENTS,
  denseWindow = false,
) {
  const providers = BUILT_IN_SOURCES[region.id] ?? [];
  const results = await Promise.all([
    fetchProgramRadarEvents(dateKeys, region, eventLimit),
    fetchMindenProgramEvents(dateKeys, region, eventLimit),
    fetchJegyEvents(region),
    fetchBmeEvents(dateKeys, region),
    fetchElteEvents(dateKeys, region),
    fetchObudaUniversityEvents(dateKeys, region),
    fetchSemmelweisEvents(dateKeys, region),
    ...providers.map((source) => fetchStructuredEvents(source, region, denseWindow ? 2 : 1)),
  ]);
  const corroboratingEvents = results.flat();
  const ticketSwapEvents = await fetchTicketSwapEvents(dateKeys, region, corroboratingEvents);
  return [...corroboratingEvents, ...ticketSwapEvents];
}

async function fetchWatchedEvents(
  sources: SourceRow[],
  region: RegionDefinition,
  broadEvents: MappedEvent[],
): Promise<WatchedFetchResult> {
  let searchFallbacksUsed = 0;
  const results = await mapWithConcurrency(sources.slice(0, 25), 5, async (source) => {
    let html = "";
    let originalFetchFailed = false;
    try {
      html = await fetchPublicPage(source.url);
    } catch {
      originalFetchFailed = true;
    }

    if (html) {
      const calendarEvents = extractIcsEvents(html, source.url, source.label, region).slice(0, 40);
      const schemaEvents = calendarEvents.length ? [] : schemaEventsFromHtml(html)
        .slice(0, 30)
        .map((event, index) => mapSchemaEvent(event, source.url, "", "", index, undefined, source.label, region))
        .filter((event): event is MappedEvent => Boolean(event));
      const openGraphEvent = calendarEvents.length || schemaEvents.length
        ? null
        : openGraphEventFromHtml(html, source.url, source.label, region);
      const directEvents = calendarEvents.length
        ? calendarEvents
        : schemaEvents.length
          ? schemaEvents
          : openGraphEvent
            ? [openGraphEvent]
            : [];
      if (directEvents.length) {
        const evidence = [{
          label: source.label,
          url: source.url,
          matchedFields: ["cím", "dátum", "helyszín"],
        } satisfies EventEvidenceSource];
        const events = directEvents.map((event) => mappedWithEvidence(event, source, 96, evidence));
        return {
          events,
          report: {
            sourceId: source.id,
            status: "accepted" as const,
            confidence: 96,
            message: `${events.length} event közvetlen, strukturált adatokból azonosítva.`,
            evidence,
            eventIds: events.map((event) => event.event.id),
          },
        };
      }
    }

    const clue = html
      ? sourceClueFromHtml(html, source)
      : {
          title: meaningfulSourceTitle(source.label),
          description: source.focus,
          venue: "",
          address: "",
          url: source.url,
          label: source.label,
        } satisfies SourceClue;
    let candidates = broadEvents;
    let match = selectConfidentMatch(clue, candidates, source.url);

    if (!match?.accepted && searchFallbacksUsed < MAX_SEARCH_FALLBACK_SOURCES) {
      searchFallbacksUsed += 1;
      const discovered = await discoverPublicEventMatches(source, clue, region);
      candidates = [...broadEvents, ...discovered];
      match = selectConfidentMatch(clue, candidates, source.url);
    }

    if (match?.accepted) {
      const event = mappedWithEvidence(match.candidate, source, match.confidence, match.evidence);
      return {
        events: [event],
        report: {
          sourceId: source.id,
          status: "accepted" as const,
          confidence: match.confidence,
          message: `Az event ${match.comparison.matchedFields.join(", ")} alapján más nyilvános forrással egyezik.`,
          evidence: match.evidence,
          eventIds: [event.event.id],
        },
      };
    }

    const hasUsableClue = Boolean(clue.title && (clue.startAt || clue.venue || clue.description));
    const credibleCandidate = Boolean(
      match?.candidate.event.sourceUrl
      && match.comparison.title >= 0.65
      && match.confidence >= 45,
    );
    const bestEvidence = credibleCandidate && match?.candidate.event.sourceUrl
      ? dedupeEvidence([
          { label: source.label, url: source.url },
          { label: match.candidate.event.source, url: match.candidate.event.sourceUrl },
        ])
      : [{ label: source.label, url: source.url }];
    return {
      events: [] as MappedEvent[],
      report: {
        sourceId: source.id,
        status: hasUsableClue ? "pending" as const : "failed" as const,
        confidence: (match?.confidence ?? 0) >= 45 ? match?.confidence : undefined,
        message: hasUsableClue
          ? "Találtunk részadatokat, de nincs még elég egyező bizonyíték a térképes megjelenítéshez."
          : originalFetchFailed
            ? "Az eredeti oldal nem volt olvasható, és más forrásból sem sikerült biztonságosan azonosítani az eventet."
            : "Az oldalból nem nyerhető ki elég adat az event biztonságos azonosításához.",
        evidence: bestEvidence,
        eventIds: [],
      },
    };
  });
  return {
    events: results.flatMap((result) => result.events),
    reports: results.map((result) => result.report),
  };
}

function hasSpecificLocation(query: string, region: RegionDefinition) {
  const remainder = query
    .toLocaleLowerCase("hu-HU")
    .replaceAll(region.city.toLocaleLowerCase("hu-HU"), "")
    .replace(/\b(?:hu|hungary|magyarország|helyszín)\b/gi, "")
    .replace(/[^\p{L}\p{N}]+/gu, "")
    .trim();
  return remainder.length >= 4;
}

function isGenericRegionCenter(
  location: { lat: number; lng: number; displayName?: string },
  region: RegionDefinition,
) {
  const nearCenter = Math.abs(location.lat - region.center.lat) < 0.001
    && Math.abs(location.lng - region.center.lng) < 0.001;
  if (!nearCenter) return false;
  return !/\b1\d{3}\b|\b(?:utca|út|tér|sétány|rakpart|híd|köz|park)\b/i.test(location.displayName ?? "");
}

async function improveLocations(
  events: MappedEvent[],
  db: Database,
  origin: string,
  region: RegionDefinition,
) {
  const groups = new Map<string, MappedEvent[]>();
  events.filter((item) => !item.exactLocation && hasSpecificLocation(item.locationQuery, region)).forEach((item) => {
    const key = item.locationQuery.toLocaleLowerCase("hu-HU");
    groups.set(key, [...(groups.get(key) ?? []), item]);
  });
  const orderedGroups = Array.from(groups.entries()).sort((left, right) => (
    right[1].length - left[1].length
    || Number(/\b1\d{3}\b|\b(?:utca|út|tér|sétány|rakpart|köz)\b/i.test(right[0]))
      - Number(/\b1\d{3}\b|\b(?:utca|út|tér|sétány|rakpart|köz)\b/i.test(left[0]))
  ));
  const alreadyLocated = events.filter((item) => (
    item.exactLocation && isWithinRegion(item.event.lat, item.event.lng, region)
  )).length;
  const maxExternalRequests = alreadyLocated >= 100 ? 8 : 16;
  let externalRequests = 0;
  let lastExternalAt = 0;
  for (const [query, items] of orderedGroups) {
    if (externalRequests >= maxExternalRequests) break;
    const example = items[0].event;
    const addressQuery = [example.address, region.city]
      .filter(Boolean)
      .join(", ")
      .replace(new RegExp(`(?:,\\s*${region.city}){2,}$`, "i"), `, ${region.city}`);
    const venueQuery = [example.venue, region.city].filter(Boolean).join(", ");
    const queries = Array.from(new Set([addressQuery, venueQuery, query]))
      .filter((candidate) => hasSpecificLocation(candidate, region))
      .slice(0, 2);
    for (const candidate of queries) {
      if (externalRequests >= maxExternalRequests) break;
      if (lastExternalAt && Date.now() - lastExternalAt < 1100) {
        await new Promise((resolve) => setTimeout(resolve, 1100 - (Date.now() - lastExternalAt)));
      }
      const location = await geocodeLocation(candidate, db, origin).catch(() => null);
      if (!location || !location.cached) {
        externalRequests += 1;
        lastExternalAt = Date.now();
      }
      if (
        !location
        || !isWithinRegion(location.lat, location.lng, region)
        || isGenericRegionCenter(location, region)
      ) continue;
      items.forEach((item) => {
        item.event.lat = location.lat;
        item.event.lng = location.lng;
        item.event.locationVerified = true;
        item.event.locationStatus = "verified";
        item.event.locationCheckedAt = Date.now();
        item.event.locationSource = location.precision === "address" ? "Cím alapján ellenőrizve" : "Helyszín alapján ellenőrizve";
        item.event.countryCode = location.countryCode;
        item.event.verificationStatus = "verified";
        item.event.verifiedAt = Date.now();
        item.exactLocation = true;
      });
      break;
    }
  }
}

async function readCache(db: Database, cacheKey: string) {
  try {
    return await db.prepare(
      "SELECT payload_json, updated_at FROM event_refresh_cache WHERE cache_key = ?",
    ).bind(cacheKey).first<{ payload_json: string; updated_at: number }>();
  } catch {
    return null;
  }
}

async function writeCache(db: Database, cacheKey: string, payload: CachedPayload) {
  try {
    await db.prepare(
      `INSERT INTO event_refresh_cache (cache_key, payload_json, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(cache_key) DO UPDATE SET
         payload_json = excluded.payload_json,
         updated_at = excluded.updated_at`,
    ).bind(cacheKey, JSON.stringify(payload), payload.fetchedAt).run();
  } catch {
    // Live results still work if durable caching is temporarily unavailable.
  }
}

async function persistSourceReports(
  db: Database,
  userId: string,
  reports: SourceResolutionReport[],
) {
  if (!reports.length) return;
  const checkedAt = Date.now();
  try {
    await db.batch(reports.map((report) => db.prepare(
      `UPDATE watched_sources
       SET status = ?, status_message = ?, confidence = ?, evidence_json = ?, checked_at = ?
       WHERE id = ? AND user_id = ?`,
    ).bind(
      report.status,
      report.message,
      report.confidence ?? null,
      JSON.stringify(report.evidence),
      checkedAt,
      report.sourceId,
      userId,
    )));
  } catch (error) {
    console.error("Source verification status save failed", error);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    const dateFilter: DateFilter = isDateFilter(body.dateFilter) ? body.dateFilter : "all";
    const customDateKey = isDateKey(body.dateKey) ? body.dateKey : undefined;
    const region = typeof body.regionId === "string" && REGIONS[body.regionId]
      ? REGIONS[body.regionId]
      : ACTIVE_REGION;
    const force = body.force === true;
    const requestedSourceId = typeof body.sourceId === "string" ? body.sourceId.slice(0, 160) : "";
    const dateKeys = dateKeysForFilter(dateFilter, Date.now(), customDateKey);
    const denseWindow = ["today", "tomorrow", "weekend", "custom"].includes(dateFilter);
    const eventLimit = denseWindow ? MAX_DENSE_WINDOW_EVENTS : MAX_LIVE_EVENTS;
    const userId = await getCurrentUserId();
    const db = getDatabase();
    await enforceRateLimit(db, "event-refresh", userId, force ? 18 : 45, 15 * 60 * 1000);
    const sourceResult = await db.prepare(
      "SELECT id, label, url, focus FROM watched_sources WHERE user_id = ? ORDER BY created_at DESC LIMIT 25",
    ).bind(userId).all<SourceRow>();
    const sources = sourceResult.results.filter((source) => (
      isSafePublicUrl(source.url) && (!requestedSourceId || source.id === requestedSourceId)
    ));
    const cacheKey = `live-v18:${region.id}:${requestedSourceId}:${dateKeys.join(",")}:${stableHash(sources.map((source) => source.url).join("|"))}`;
    const cached = await readCache(db, cacheKey);
    if (cached && (!force || Date.now() - cached.updated_at < 90_000) && Date.now() - cached.updated_at < CACHE_MAX_AGE) {
      const payload = JSON.parse(cached.payload_json) as CachedPayload;
      return NextResponse.json({ ...payload, cached: true, status: payload.status ?? "success" });
    }

    const broadEvents = await fetchBroadEvents(dateKeys, region, eventLimit, denseWindow);
    const watchedResult = await fetchWatchedEvents(sources, region, broadEvents);
    const watchedEvents = watchedResult.events;
    const refreshCandidates = requestedSourceId ? watchedEvents : [...broadEvents, ...watchedEvents];
    const merged = Array.from(
      new Map(refreshCandidates.map((item) => [eventCanonicalKey(item.event), item])).values(),
    ).filter((item) => eventMatchesDateFilter(
      item.event.startAt,
      item.event.endAt,
      dateFilter,
      Date.now(),
      customDateKey,
    ));
    const initiallyLocatedCount = merged.filter((item) => (
      item.exactLocation && isWithinRegion(item.event.lat, item.event.lng, region)
    )).length;
    await improveLocations(merged, db, new URL(request.url).origin, region);
    const finalizedReports = watchedResult.reports.map((report) => {
      if (report.status !== "accepted" || !report.eventIds.length) return report;
      const mappedEvents = watchedEvents.filter((item) => report.eventIds.includes(item.event.id));
      const hasLocationEvidence = mappedEvents.some((item) => (
        item.exactLocation || hasSpecificLocation(item.locationQuery, region)
      ));
      if (hasLocationEvidence) return report;
      return {
        ...report,
        status: "pending" as const,
        confidence: Math.min(report.confidence ?? 65, 69),
        message: "Az event azonosítható, de a pontos helyszín még nem ellenőrizhető, ezért nem került a térképre.",
      };
    });
    await persistSourceReports(db, userId, finalizedReports);
    const normalizedEvents = merged.map((item) => enrichEventIntegrity(item.event));
    await stabilizeAndPersistEvents(db, normalizedEvents);
    const locatedEvents = merged.filter((item) => (
      item.exactLocation && isWithinRegion(item.event.lat, item.event.lng, region)
    ));
    let events = (await stabilizeAndPersistEvents(db, locatedEvents.map(({ event }) => event)))
      .filter((event) => eventMatchesDateFilter(
        event.startAt,
        event.endAt,
        dateFilter,
        Date.now(),
        customDateKey,
      ))
      .sort((left, right) => (
        (left.sourceRank ?? 1_000) - (right.sourceRank ?? 1_000)
        || left.startAt.localeCompare(right.startAt)
      ))
      .slice(0, eventLimit)
      .map((event) => event);

    if (events.length < 20 && cached) {
      const stale = JSON.parse(cached.payload_json) as CachedPayload;
      return NextResponse.json({
        ...stale,
        cached: true,
        status: "stale",
        warnings: [...stale.warnings, "A legutóbbi sikeres frissítést mutatjuk."],
      });
    }
    const warnings: string[] = [];
    if (!requestedSourceId && events.length < 30) {
      const persistedEvents = (await findPersistedEvents({ limit: 600 }))
        .filter((event) => (
          isWithinRegion(event.lat, event.lng, region)
          && eventMatchesDateFilter(event.startAt, event.endAt, dateFilter, Date.now(), customDateKey)
        ));
      const liveKeys = new Set(events.map(eventCanonicalKey));
      const recovered = persistedEvents.filter((event) => !liveKeys.has(eventCanonicalKey(event)));
      if (recovered.length) {
        events = [...events, ...recovered]
          .sort((left, right) => left.startAt.localeCompare(right.startAt))
          .slice(0, eventLimit);
        warnings.push(`${Math.min(recovered.length, Math.max(0, eventLimit - locatedEvents.length))} korábban ellenőrzött, még aktuális eventet is megjelenítünk.`);
      }
    }
    const acceptedSourceCount = finalizedReports.filter((report) => report.status === "accepted").length;
    const pendingSourceCount = finalizedReports.filter((report) => report.status === "pending").length;
    if (acceptedSourceCount > 0) {
      warnings.push(`${acceptedSourceCount} figyelt forrás eventjeit sikerült ellenőrizni.`);
    } else if (watchedEvents.length === 0 && sources.length) {
      warnings.push("A figyelt linkekből most nem sikerült kellően biztos eventet azonosítani.");
    }
    if (pendingSourceCount > 0) {
      warnings.push(`${pendingSourceCount} forrás ellenőrzésre vár; ezek még nem kerültek a térképre.`);
    }
    const recoveredLocationCount = locatedEvents.length - initiallyLocatedCount;
    if (recoveredLocationCount > 0) {
      warnings.push(`${recoveredLocationCount} event helyszínét külön címkereséssel sikerült pontosítani.`);
    }
    const omittedLocationCount = merged.length - locatedEvents.length;
    if (omittedLocationCount > 0) {
      warnings.push(`${omittedLocationCount} bizonytalan helyszínű forrásbejegyzés nem került a térképre.`);
    }
    const payload: CachedPayload = {
      events,
      fetchedAt: Date.now(),
      sourceCount: new Set(events.map(eventProvider).filter(Boolean)).size,
      warnings,
      status: warnings.length ? "partial" : "success",
    };
    await writeCache(db, cacheKey, payload);
    return NextResponse.json({ ...payload, cached: false });
  } catch (error) {
    console.error("Event refresh failed", error);
    if (error instanceof Error && error.message === "RATE_LIMIT") {
      return NextResponse.json({ error: "Túl sok frissítési kérés érkezett. Próbáld újra néhány perc múlva." }, { status: 429 });
    }
    return NextResponse.json({ error: "Az élő eventforrások frissítése most nem sikerült." }, { status: 503 });
  }
}
