import { NextResponse } from "next/server";
import {
  CATEGORY_META,
  TOPIC_META,
  type EventCategory,
  type EventLocationStatus,
  type EventTopic,
  type EventVerificationStatus,
  type UserProfile,
} from "@/lib/events";
import { enrichEventIntegrity } from "@/lib/event-integrity";
import { sanitizeEventSnapshot } from "@/lib/server-events";
import { getCurrentUserId, getDatabase } from "@/lib/server-state";

export const dynamic = "force-dynamic";

type ProfileRow = {
  occupation: string;
  interests_json: string;
  topic_interests_json: string;
  custom_interests_json: string;
  max_price_huf: number;
  home_location: string;
  home_lat: number;
  home_lng: number;
  radius_km: number;
};

type ActionRow = { event_id: string; action: "saved" | "going"; snapshot_json: string };
type HistoryRow = {
  id: number;
  query: string;
  location: string;
  filters_json: string;
  created_at: number;
};
type ImportedEventRow = {
  id: string;
  title: string;
  description: string;
  venue: string;
  address: string;
  district: string;
  lat: number;
  lng: number;
  start_at: string;
  end_at: string | null;
  price_huf: number;
  category: EventCategory;
  categories_json: string;
  topics_json: string;
  popularity: number;
  source: string;
  source_url: string | null;
  location_status: EventLocationStatus;
  verification_status: EventVerificationStatus;
  location_source: string;
  location_checked_at: number | null;
  country_code: string | null;
};

function isCategory(value: unknown): value is EventCategory {
  return typeof value === "string" && value in CATEGORY_META;
}

function isTopic(value: unknown): value is EventTopic {
  return typeof value === "string" && value in TOPIC_META;
}

function cleanProfile(value: unknown): UserProfile | null {
  if (!value || typeof value !== "object") return null;
  const profile = value as Partial<UserProfile>;
  if (
    typeof profile.occupation !== "string" ||
    !Array.isArray(profile.interests) ||
    typeof profile.homeLocation !== "string" ||
    typeof profile.homeLat !== "number" ||
    typeof profile.homeLng !== "number" ||
    typeof profile.maxPriceHuf !== "number" ||
    typeof profile.radiusKm !== "number"
  ) {
    return null;
  }
  return {
    occupation: profile.occupation.slice(0, 40),
    interests: profile.interests.filter(isCategory).slice(0, 9),
    topicInterests: Array.isArray(profile.topicInterests)
      ? profile.topicInterests.filter(isTopic).slice(0, 5)
      : [],
    customInterests: Array.isArray(profile.customInterests)
      ? profile.customInterests
          .filter((interest): interest is string => typeof interest === "string")
          .map((interest) => interest.trim().slice(0, 60))
          .filter(Boolean)
          .slice(0, 12)
      : [],
    maxPriceHuf: Math.round(Math.max(0, Math.min(100_000, profile.maxPriceHuf))),
    homeLocation: profile.homeLocation.slice(0, 120),
    homeLat: Math.max(-90, Math.min(90, profile.homeLat)),
    homeLng: Math.max(-180, Math.min(180, profile.homeLng)),
    radiusKm: Math.max(1, Math.min(100, profile.radiusKm)),
  };
}

export async function GET() {
  try {
    const userId = await getCurrentUserId();
    const db = getDatabase();
    const [profile, actionResult, historyResult, eventResult] = await Promise.all([
      db.prepare(
        "SELECT occupation, interests_json, topic_interests_json, custom_interests_json, max_price_huf, home_location, home_lat, home_lng, radius_km FROM profiles WHERE user_id = ?",
      ).bind(userId).first<ProfileRow>(),
      db.prepare(
        "SELECT event_id, action, snapshot_json FROM event_actions WHERE user_id = ? ORDER BY updated_at DESC",
      ).bind(userId).all<ActionRow>(),
      db.prepare(
        "SELECT id, query, location, filters_json, created_at FROM search_history WHERE user_id = ? ORDER BY created_at DESC LIMIT 20",
      ).bind(userId).all<HistoryRow>(),
      db.prepare(
        "SELECT id, title, description, venue, address, district, lat, lng, start_at, end_at, price_huf, category, categories_json, topics_json, popularity, source, source_url, location_status, verification_status, location_source, location_checked_at, country_code FROM imported_events WHERE owner_id = ? ORDER BY start_at ASC LIMIT 500",
      ).bind(userId).all<ImportedEventRow>(),
    ]);

    const savedEvents = actionResult.results.flatMap((row) => {
      try {
        const event = sanitizeEventSnapshot(JSON.parse(row.snapshot_json));
        return event ? [event] : [];
      } catch {
        return [];
      }
    });

    return NextResponse.json({
      available: true,
      identity: userId.startsWith("visitor:")
        ? { kind: "device", label: "Ehhez a böngészőhöz kötött vendégprofil" }
        : userId === "anonymous-request"
          ? { kind: "session", label: "Ideiglenes vendégmunkamenet" }
          : { kind: "account", label: "ChatGPT-fiókhoz kötött profil" },
      profile: profile
        ? {
            occupation: profile.occupation,
            interests: JSON.parse(profile.interests_json),
            topicInterests: JSON.parse(profile.topic_interests_json),
            customInterests: JSON.parse(profile.custom_interests_json),
            maxPriceHuf: profile.max_price_huf,
            homeLocation: profile.home_location,
            homeLat: profile.home_lat,
            homeLng: profile.home_lng,
            radiusKm: profile.radius_km,
          }
        : null,
      actions: Object.fromEntries(
        actionResult.results.map((row) => [row.event_id, row.action]),
      ),
      savedEvents,
      history: historyResult.results.map((row) => ({
        id: row.id,
        query: row.query,
        location: row.location,
        filters: JSON.parse(row.filters_json),
        createdAt: row.created_at,
      })),
      events: eventResult.results.map((row) => enrichEventIntegrity({
        id: row.id,
        title: row.title,
        description: row.description,
        venue: row.venue,
        address: row.address,
        district: row.district,
        lat: row.lat,
        lng: row.lng,
        startAt: row.start_at,
        endAt: row.end_at ?? undefined,
        priceHuf: row.price_huf >= 0 ? row.price_huf : undefined,
        category: row.category,
        categories: JSON.parse(row.categories_json),
        topics: JSON.parse(row.topics_json),
        popularity: row.popularity >= 0 ? row.popularity : undefined,
        source: row.source,
        sourceUrl: row.source_url ?? undefined,
        isDemo: false,
        locationVerified: row.location_status === "verified",
        locationStatus: row.location_status,
        locationSource: row.location_source || "Importált helyadat; ellenőrzésre vár",
        locationCheckedAt: row.location_checked_at ?? undefined,
        countryCode: row.country_code ?? undefined,
        verificationStatus: row.verification_status,
      })),
    });
  } catch (error) {
    console.error("State load failed", error);
    return NextResponse.json({
      available: false,
      profile: null,
      actions: {},
      history: [],
      events: [],
    });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const userId = await getCurrentUserId();
    const db = getDatabase();
    const now = Date.now();

    if (body.type === "profile") {
      const profile = cleanProfile(body.profile);
      if (!profile) return NextResponse.json({ error: "Hibás profiladat." }, { status: 400 });
      await db.prepare(
        `INSERT INTO profiles
          (user_id, occupation, interests_json, topic_interests_json, custom_interests_json, max_price_huf, home_location, home_lat, home_lng, radius_km, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
          occupation = excluded.occupation,
          interests_json = excluded.interests_json,
          topic_interests_json = excluded.topic_interests_json,
          custom_interests_json = excluded.custom_interests_json,
          max_price_huf = excluded.max_price_huf,
          home_location = excluded.home_location,
          home_lat = excluded.home_lat,
          home_lng = excluded.home_lng,
          radius_km = excluded.radius_km,
          updated_at = excluded.updated_at`,
      ).bind(
        userId,
        profile.occupation,
        JSON.stringify(profile.interests),
        JSON.stringify(profile.topicInterests),
        JSON.stringify(profile.customInterests),
        profile.maxPriceHuf,
        profile.homeLocation,
        profile.homeLat,
        profile.homeLng,
        profile.radiusKm,
        now,
      ).run();
      return NextResponse.json({ ok: true });
    }

    if (body.type === "action") {
      const eventId = typeof body.eventId === "string" ? body.eventId.slice(0, 160) : "";
      const action = body.action;
      if (!eventId || (action !== null && action !== "saved" && action !== "going")) {
        return NextResponse.json({ error: "Hibás eventállapot." }, { status: 400 });
      }
      if (action === null) {
        await db.prepare("DELETE FROM event_actions WHERE user_id = ? AND event_id = ?")
          .bind(userId, eventId)
          .run();
      } else {
        const snapshot = sanitizeEventSnapshot(body.event);
        if (!snapshot || snapshot.id !== eventId) {
          return NextResponse.json({ error: "A mentéshez hiányzik a tartós eventadat." }, { status: 400 });
        }
        await db.prepare(
          `INSERT INTO event_actions (user_id, event_id, action, snapshot_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id, event_id) DO UPDATE SET
             action = excluded.action,
             snapshot_json = excluded.snapshot_json,
             updated_at = excluded.updated_at`,
        ).bind(userId, eventId, action, JSON.stringify(snapshot), now, now).run();
      }
      return NextResponse.json({ ok: true });
    }

    if (body.type === "history") {
      const query = typeof body.query === "string" ? body.query.slice(0, 200) : "";
      const location = typeof body.location === "string" ? body.location.slice(0, 120) : "";
      const filters = JSON.stringify(body.filters ?? {}).slice(0, 2000);
      await db.batch([
        db.prepare(
          "INSERT INTO search_history (user_id, query, location, filters_json, created_at) VALUES (?, ?, ?, ?, ?)",
        ).bind(userId, query, location, filters, now),
        db.prepare(
          `DELETE FROM search_history
           WHERE user_id = ? AND id NOT IN (
             SELECT id FROM search_history WHERE user_id = ? ORDER BY created_at DESC LIMIT 30
           )`,
        ).bind(userId, userId),
      ]);
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Ismeretlen művelet." }, { status: 400 });
  } catch (error) {
    console.error("State update failed", error);
    return NextResponse.json({ error: "A mentés most nem érhető el." }, { status: 503 });
  }
}
