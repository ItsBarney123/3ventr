import { NextResponse } from "next/server";
import {
  CATEGORY_META,
  TOPIC_META,
  type EventCategory,
  type EventItem,
  type EventTopic,
} from "@/lib/events";
import { approximateCoordinates, geocodeLocation } from "@/lib/server-geocode";
import { enrichEventIntegrity, hasForeignLocationSignal, stableHash } from "@/lib/event-integrity";
import { ACTIVE_REGION, isWithinRegion } from "@/lib/regions";
import { getCurrentUserId, getDatabase } from "@/lib/server-state";

export const dynamic = "force-dynamic";

type ImportedInput = Omit<EventItem, "id" | "isDemo" | "isCurated">;

function cleanText(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function cleanUrl(value: unknown) {
  const text = cleanText(value, 500);
  if (!text) return undefined;
  try {
    const url = new URL(text);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function isCategory(value: unknown): value is EventCategory {
  return typeof value === "string" && value in CATEGORY_META;
}

function isTopic(value: unknown): value is EventTopic {
  return typeof value === "string" && value in TOPIC_META;
}

function optionalNumber(value: unknown) {
  if (value === "" || value === null || value === undefined) return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

function cleanEvent(value: unknown, row: number) {
  if (!value || typeof value !== "object") {
    return { error: `A(z) ${row}. sor nem olvasható.` } as const;
  }
  const item = value as Record<string, unknown>;
  const title = cleanText(item.title, 160);
  const startAt = cleanText(item.startAt, 40);
  if (!title) return { error: `A(z) ${row}. sorban hiányzik az event címe.` } as const;
  if (!Number.isFinite(Date.parse(startAt))) {
    return { error: `A(z) ${row}. sor kezdési időpontja nem értelmezhető.` } as const;
  }

  const rawCategories = Array.isArray(item.categories) ? item.categories : [item.category];
  const categories = Array.from(new Set(rawCategories.filter(isCategory)));
  if (categories.length === 0) categories.push("leisure");
  const primaryCategory = categories[0];
  const topics = Array.isArray(item.topics)
    ? Array.from(new Set(item.topics.filter(isTopic)))
    : [];
  const lat = optionalNumber(item.lat);
  const lng = optionalNumber(item.lng);
  if ((lat !== undefined && Math.abs(lat) > 90) || (lng !== undefined && Math.abs(lng) > 180)) {
    return { error: `A(z) ${row}. sor koordinátája kívül esik az érvényes tartományon.` } as const;
  }

  const venue = cleanText(item.venue, 160);
  const address = cleanText(item.address, 180);

  const endAt = cleanText(item.endAt, 40);
  const priceHuf = optionalNumber(item.priceHuf);
  const popularity = optionalNumber(item.popularity);
  const event: ImportedInput = {
    title,
    description: cleanText(item.description, 800),
    venue: venue || "Helyszín nincs megadva",
    address,
    district: cleanText(item.district, 24),
    lat: lat ?? Number.NaN,
    lng: lng ?? Number.NaN,
    startAt: new Date(startAt).toISOString(),
    endAt: Number.isFinite(Date.parse(endAt)) ? new Date(endAt).toISOString() : undefined,
    priceHuf: priceHuf === undefined ? undefined : Math.round(Math.max(0, Math.min(1_000_000, priceHuf))),
    category: primaryCategory,
    categories: [primaryCategory],
    topics,
    popularity: popularity === undefined ? undefined : Math.round(Math.max(0, Math.min(100, popularity))),
    source: cleanText(item.source, 120) || "Saját import",
    sourceUrl: cleanUrl(item.sourceUrl),
    locationVerified: false,
    locationStatus: lat !== undefined && lng !== undefined && isWithinRegion(lat, lng) ? "approximate" : "unverified",
    locationSource: lat !== undefined && lng !== undefined
      ? "CSV-koordináta; címellenőrzésre vár"
      : undefined,
    verificationStatus: "pending",
    regionId: ACTIVE_REGION.id,
  };
  return { event, warnings: [] as string[], needsGeocode: !Number.isFinite(event.lat) || !Number.isFinite(event.lng) } as const;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { events?: unknown[] };
    if (!Array.isArray(body.events) || body.events.length === 0 || body.events.length > 500) {
      return NextResponse.json(
        { error: "Egyszerre 1–500 event importálható." },
        { status: 400 },
      );
    }

    const cleaned = body.events.map((event, index) => cleanEvent(event, index + 2));
    const rowErrors: string[] = cleaned.flatMap((result) => (
      "error" in result && typeof result.error === "string" ? [result.error] : []
    ));
    const userId = await getCurrentUserId();
    const db = getDatabase();
    const warnings = cleaned.flatMap((result) => "warnings" in result ? result.warnings : []);
    const events: ImportedInput[] = [];
    let lastExternalGeocodeAt = 0;
    let externalGeocodeCount = 0;
    const resolvedLocations = new Map<string, {
      lat: number;
      lng: number;
      cached?: boolean;
      precision?: string;
      countryCode?: string;
    } | null>();
    for (let index = 0; index < cleaned.length; index += 1) {
      const result = cleaned[index];
      if (!result || !("event" in result) || !result.event) continue;
      const event: ImportedInput = result.event;
      if (hasForeignLocationSignal(`${event.venue} ${event.address}`)) {
        rowErrors.push(`${index + 2}. sor kihagyva: a helyszín nem Budapestre mutat.`);
        continue;
      }
      if (!result.needsGeocode && !isWithinRegion(event.lat, event.lng)) {
        rowErrors.push(`${index + 2}. sor kihagyva: a koordináta nem ${ACTIVE_REGION.city} területére mutat.`);
        continue;
      }
      if (result.needsGeocode) {
        const locationText = event.address || event.venue || event.district;
        const query = locationText && locationText !== "Helyszín nincs megadva"
          ? locationText
          : ACTIVE_REGION.city;
        const normalizedQuery = query.toLocaleLowerCase("hu-HU");
        let location = resolvedLocations.get(normalizedQuery);
        const knownLocation = approximateCoordinates(locationText, event.district, `${event.title}-${locationText}`);
        if (location === undefined && knownLocation.exact) {
          location = { lat: knownLocation.lat, lng: knownLocation.lng, cached: true };
          resolvedLocations.set(normalizedQuery, location);
        }
        if (location === undefined && externalGeocodeCount < 12) {
          const elapsed = Date.now() - lastExternalGeocodeAt;
          if (lastExternalGeocodeAt && elapsed < 1100) {
            await new Promise((resolve) => setTimeout(resolve, 1100 - elapsed));
          }
          location = await geocodeLocation(query, db, new URL(request.url).origin);
          resolvedLocations.set(normalizedQuery, location);
          if (!location?.cached) {
            externalGeocodeCount += 1;
            lastExternalGeocodeAt = Date.now();
          }
        }
        if (location && isWithinRegion(location.lat, location.lng)) {
          event.lat = location.lat;
          event.lng = location.lng;
          event.locationVerified = true;
          event.locationStatus = "verified";
          event.locationCheckedAt = Date.now();
          event.locationSource = location.precision === "address" ? "Cím alapján ellenőrizve" : "Helyszín alapján ellenőrizve";
          event.countryCode = location.countryCode;
          event.verificationStatus = "verified";
          event.verifiedAt = Date.now();
        } else {
          const approximate = approximateCoordinates(locationText, event.district);
          event.lat = approximate.lat;
          event.lng = approximate.lng;
          event.locationVerified = false;
          event.locationStatus = "approximate";
          event.locationCheckedAt = Date.now();
          event.locationSource = event.district
            ? "Kerületközpont alapján közelítve; ellenőrzésre vár"
            : "Budapest középpontja alapján közelítve; ellenőrzésre vár";
          event.countryCode = ACTIVE_REGION.countryCode;
          event.verificationStatus = "pending";
          warnings.push(`${index + 2}. sor importálva közelítő hellyel; a pontos cím ellenőrzésre vár.`);
        }
      }
      events.push(event);
    }

    if (!events.length) {
      return NextResponse.json({
        error: "Egyetlen eventhez sem találtunk ellenőrizhető budapesti koordinátát.",
        rowErrors: rowErrors.slice(0, 100),
        warnings: warnings.slice(0, 100),
      }, { status: 400 });
    }

    const now = Date.now();
    const saved = events.map((event) => enrichEventIntegrity({
      ...event,
      id: `import-${stableHash(`${userId}|${event.title}|${event.startAt}|${event.venue}|${event.address}`)}`,
      isDemo: false,
      isCurated: false,
      locationVerified: event.locationStatus === "verified",
      locationStatus: event.locationStatus ?? "approximate",
      locationSource: event.locationSource ?? "Importált helyadat; ellenőrzésre vár",
      countryCode: ACTIVE_REGION.countryCode,
      verificationStatus: event.verificationStatus ?? "pending",
    }));
    await db.batch(
      saved.map((event) =>
        db.prepare(
          `INSERT INTO imported_events
            (id, owner_id, title, description, venue, address, district, lat, lng, start_at, end_at, price_huf, category, categories_json, topics_json, popularity, source, source_url, location_status, verification_status, location_source, location_checked_at, country_code, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             title = excluded.title,
             description = excluded.description,
             venue = excluded.venue,
             address = excluded.address,
             district = excluded.district,
             lat = excluded.lat,
             lng = excluded.lng,
             start_at = excluded.start_at,
             end_at = excluded.end_at,
             price_huf = excluded.price_huf,
             category = excluded.category,
             categories_json = excluded.categories_json,
             topics_json = excluded.topics_json,
             popularity = excluded.popularity,
             source = excluded.source,
             source_url = excluded.source_url,
             location_status = excluded.location_status,
             verification_status = excluded.verification_status,
             location_source = excluded.location_source,
             location_checked_at = excluded.location_checked_at,
             country_code = excluded.country_code`,
        ).bind(
          event.id,
          userId,
          event.title,
          event.description,
          event.venue,
          event.address,
          event.district,
          event.lat,
          event.lng,
          event.startAt,
          event.endAt ?? null,
          event.priceHuf ?? -1,
          event.category,
          JSON.stringify(event.categories ?? [event.category]),
          JSON.stringify(event.topics ?? []),
          event.popularity ?? -1,
          event.source,
          event.sourceUrl ?? null,
          event.locationStatus ?? "approximate",
          event.verificationStatus ?? "pending",
          event.locationSource ?? "Importált helyadat; ellenőrzésre vár",
          event.locationCheckedAt ?? now,
          event.countryCode ?? ACTIVE_REGION.countryCode,
          now,
        ),
      ),
    );

    return NextResponse.json({
      imported: saved,
      warnings: warnings.slice(0, 100),
      rowErrors: rowErrors.slice(0, 100),
      requiredFields: ["title", "start_at"],
    });
  } catch (error) {
    console.error("Event import failed", error);
    return NextResponse.json({ error: "Az import most nem érhető el." }, { status: 503 });
  }
}
