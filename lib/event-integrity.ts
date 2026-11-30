import type {
  EventItem,
  EventLanguage,
  EventLocationStatus,
  EventOccurrenceType,
  EventPriceStatus,
} from "@/lib/events";

export function stableHash(value: string) {
  let hash = 2166136261;
  for (const character of value) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function identityPart(value: string | undefined) {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("hu-HU")
    .replace(/\b(?:budapest|magyarorszag|hungary)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function eventCanonicalKey(event: Pick<EventItem, "title" | "startAt" | "venue" | "address" | "district">) {
  const parsedStart = Date.parse(event.startAt);
  const minute = Number.isFinite(parsedStart)
    ? new Date(parsedStart).toISOString().slice(0, 16)
    : "unknown-time";
  const district = event.district.match(/\b(\d{1,2})\b/)?.[1]
    ?? event.address.match(/\b1(\d{2})\d\b/)?.[1]
    ?? identityPart(event.venue).split(" ").slice(0, 2).join(" ");
  return [identityPart(event.title), minute, district].join("|");
}

export function stableEventId(event: Pick<EventItem, "title" | "startAt" | "venue" | "address" | "district">) {
  return `evt-${stableHash(eventCanonicalKey(event))}`;
}

const FOREIGN_LOCATION_PATTERN = /\b(?:ireland|eire|irorszag|kilkenny|dublin|cork|galway|london|england|united kingdom|uk|wien|vienna|austria|bratislava|slovakia|prague|praha|czech|berlin|germany|munich|muenchen|ljubljana|slovenia|zagreb|croatia|belgrade|serbia|bucharest|romania)\b/i;

export function hasForeignLocationSignal(value: string) {
  return FOREIGN_LOCATION_PATTERN.test(identityPart(value));
}

export function inferEventLanguage(event: Pick<EventItem, "title" | "description">): EventLanguage {
  const text = `${event.title} ${event.description}`.toLocaleLowerCase("hu-HU");
  if (/\b(?:angolul|angol nyelv|in english|english language)\b/.test(text)) return "en";
  if (/\b(?:németül|nemetul|german language|auf deutsch)\b/.test(text)) return "de";
  if (/\b(?:magyarul|magyar nyelv|hungarian language)\b/.test(text)) return "hu";
  const hungarianLetters = (text.match(/[áéíóöőúüű]/g) ?? []).length;
  const englishSignals = (text.match(/\b(?:the|and|with|for|from|workshop|tour|talk|concert)\b/g) ?? []).length;
  if (hungarianLetters >= 2) return "hu";
  if (englishSignals >= 2) return "en";
  return "unknown";
}

export function inferOccurrenceType(event: Pick<EventItem, "title" | "description" | "startAt" | "endAt" | "category">): EventOccurrenceType {
  const text = `${event.title} ${event.description}`.toLocaleLowerCase("hu-HU");
  if (/\b(?:nyitvatartás|nyitvatartas|opening hours|látogatható|latogathato)\b/.test(text)) return "opening_hours";
  if (/\b(?:tanfolyam|kurzus|több alkalom|tobb alkalom|heti rendszeresség|heti rendszeresseg|weekly|minden héten|minden heten)\b/.test(text)) return "recurring";
  const start = Date.parse(event.startAt);
  const end = Date.parse(event.endAt ?? event.startAt);
  const duration = end - start;
  if (
    Number.isFinite(duration)
    && duration > 7 * 24 * 60 * 60 * 1000
    && ["culture", "sightseeing"].includes(event.category)
  ) return "opening_hours";
  if (Number.isFinite(start) && Number.isFinite(end) && end - start > 18 * 60 * 60 * 1000) return "multi_day";
  return "single";
}

export function inferPriceStatus(event: Pick<EventItem, "title" | "description" | "priceHuf" | "priceMaxHuf" | "priceNote" | "freeVerified">): EventPriceStatus {
  const text = `${event.title} ${event.description} ${event.priceNote ?? ""}`;
  if (event.priceHuf === 0 && event.freeVerified !== false) return "free";
  if (event.priceHuf !== undefined || event.priceMaxHuf !== undefined) return "known";
  return /\b(?:fizetős|belépődíj|jegyár|jegyek|ticket|admission fee)\b/i.test(text)
    ? "paid_unknown"
    : "unknown";
}

export function enrichEventIntegrity(event: EventItem, checkedAt = Date.now()): EventItem {
  const locationStatus: EventLocationStatus = event.locationStatus
    ?? (event.locationVerified ? "verified" : "unverified");
  const occurrenceType = event.occurrenceType ?? inferOccurrenceType(event);
  const priceStatus = event.priceStatus ?? inferPriceStatus(event);
  const spansMoreThanADay = Boolean(
    event.endAt
    && Number.isFinite(Date.parse(event.startAt))
    && Number.isFinite(Date.parse(event.endAt))
    && Date.parse(event.endAt) - Date.parse(event.startAt) > 24 * 60 * 60 * 1000,
  );
  const hasSuspiciousContinuousRange = Boolean(
    occurrenceType === "multi_day"
    && event.endAt
    && Number.isFinite(Date.parse(event.startAt))
    && Number.isFinite(Date.parse(event.endAt))
    && Date.parse(event.endAt) - Date.parse(event.startAt) > 45 * 24 * 60 * 60 * 1000,
  );
  return {
    ...event,
    id: event.id.startsWith("import-") ? event.id : stableEventId(event),
    category: event.category,
    categories: [event.category],
    language: event.language ?? inferEventLanguage(event),
    occurrenceType,
    endAt: (occurrenceType === "recurring" && spansMoreThanADay) || hasSuspiciousContinuousRange
      ? undefined
      : event.endAt,
    recurrenceLabel: event.recurrenceLabel ?? (occurrenceType === "recurring"
      ? spansMoreThanADay
        ? `Többalkalmas program (${event.startAt.slice(0, 10)}${event.endAt ? ` – ${event.endAt.slice(0, 10)}` : ""}); az egyes alkalmakat a forrásban ellenőrizd.`
        : "Ismétlődő program; a következő alkalmat a forrás időpontjai alapján mutatjuk."
      : hasSuspiciousContinuousRange
        ? "A forrás szokatlanul hosszú dátumtartományt közölt; csak a kezdési időpontot tekintjük biztosnak."
        : undefined),
    priceStatus,
    freeVerified: priceStatus === "free" ? event.freeVerified !== false : undefined,
    locationStatus,
    locationVerified: locationStatus === "verified",
    locationCheckedAt: event.locationCheckedAt ?? checkedAt,
    verificationStatus: hasSuspiciousContinuousRange
      ? "partial"
      : event.verificationStatus ?? (locationStatus === "verified" ? "verified" : "pending"),
    verifiedAt: event.verifiedAt ?? (locationStatus === "verified" ? checkedAt : undefined),
  };
}
