import "server-only";

import { createCuratedEvents, type EventItem } from "@/lib/events";
import { enrichEventIntegrity, eventCanonicalKey } from "@/lib/event-integrity";
import { getDatabase } from "@/lib/server-state";

type Database = ReturnType<typeof getDatabase>;

function safeEventPayload(event: EventItem) {
  return JSON.stringify(event).slice(0, 120_000);
}

export async function stabilizeAndPersistEvents(db: Database, input: EventItem[]) {
  const checkedAt = Date.now();
  const events = Array.from(new Map(input.map((raw) => {
    const event = enrichEventIntegrity(raw, checkedAt);
    return [eventCanonicalKey(event), event] as const;
  })).entries()).map(([, event]) => event);

  if (!events.length) return events;
  await db.batch(events.map((event) => {
    const canonicalKey = eventCanonicalKey(event);
    return db.prepare(
      `INSERT INTO event_catalog
        (id, canonical_key, payload_json, start_at, end_at, location_status, verification_status, first_seen_at, last_seen_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(canonical_key) DO UPDATE SET
        payload_json = excluded.payload_json,
        start_at = excluded.start_at,
        end_at = excluded.end_at,
        location_status = excluded.location_status,
        verification_status = excluded.verification_status,
        last_seen_at = excluded.last_seen_at,
        updated_at = excluded.updated_at`,
    ).bind(
      event.id,
      canonicalKey,
      safeEventPayload(event),
      event.startAt,
      event.endAt ?? null,
      event.locationStatus ?? "unverified",
      event.verificationStatus ?? "pending",
      checkedAt,
      checkedAt,
      checkedAt,
    );
  }));
  return events;
}

export async function findPersistedEvent(id: string) {
  const curated = createCuratedEvents(0).find((event) => event.id === id || enrichEventIntegrity(event).id === id);
  if (curated) {
    const normalized = enrichEventIntegrity(curated);
    return curated.id === id ? { ...normalized, id } : normalized;
  }
  try {
    const row = await getDatabase().prepare(
      "SELECT payload_json FROM event_catalog WHERE id = ? LIMIT 1",
    ).bind(id).first<{ payload_json: string }>();
    if (!row) return null;
    return JSON.parse(row.payload_json) as EventItem;
  } catch {
    return null;
  }
}

export async function findPersistedEvents(options?: {
  limit?: number;
  notBefore?: string;
}) {
  const limit = Math.max(1, Math.min(800, options?.limit ?? 400));
  const notBefore = options?.notBefore ?? new Date(Date.now() - 86_400_000).toISOString();
  try {
    const result = await getDatabase().prepare(
      `SELECT payload_json
       FROM event_catalog
       WHERE location_status = 'verified'
         AND verification_status = 'verified'
         AND COALESCE(end_at, start_at) >= ?
       ORDER BY start_at ASC
       LIMIT ?`,
    ).bind(notBefore, limit).all<{ payload_json: string }>();

    return result.results.flatMap((row) => {
      try {
        const event = sanitizeEventSnapshot(JSON.parse(row.payload_json));
        return event ? [enrichEventIntegrity(event)] : [];
      } catch {
        return [];
      }
    });
  } catch {
    return [];
  }
}

export function sanitizeEventSnapshot(value: unknown): EventItem | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Partial<EventItem>;
  if (
    typeof item.id !== "string"
    || typeof item.title !== "string"
    || typeof item.startAt !== "string"
    || !Number.isFinite(Date.parse(item.startAt))
    || typeof item.venue !== "string"
    || typeof item.source !== "string"
  ) return null;
  return {
    ...item,
    id: item.id.slice(0, 180),
    title: item.title.slice(0, 180),
    description: typeof item.description === "string" ? item.description.slice(0, 2_000) : "",
    venue: item.venue.slice(0, 180),
    address: typeof item.address === "string" ? item.address.slice(0, 240) : "",
    district: typeof item.district === "string" ? item.district.slice(0, 24) : "",
    lat: Number.isFinite(item.lat) ? Number(item.lat) : 0,
    lng: Number.isFinite(item.lng) ? Number(item.lng) : 0,
    startAt: item.startAt,
    category: item.category ?? "leisure",
    categories: item.category ? [item.category] : ["leisure"],
    source: item.source.slice(0, 140),
    sourceUrl: typeof item.sourceUrl === "string" ? item.sourceUrl.slice(0, 700) : undefined,
  } as EventItem;
}
