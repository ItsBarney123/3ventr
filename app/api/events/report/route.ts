import { NextResponse } from "next/server";
import { sanitizeEventSnapshot } from "@/lib/server-events";
import { enforceRateLimit } from "@/lib/server-rate-limit";
import { getCurrentUserId, getDatabase } from "@/lib/server-state";

export const dynamic = "force-dynamic";

const REASONS = new Set(["location", "time", "price", "category", "closed", "other"]);

export async function POST(request: Request) {
  try {
    const body = await request.json() as Record<string, unknown>;
    const event = sanitizeEventSnapshot(body.event);
    const reason = typeof body.reason === "string" && REASONS.has(body.reason) ? body.reason : "other";
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 800) : "";
    if (!event) return NextResponse.json({ error: "Az event nem azonosítható." }, { status: 400 });
    const userId = await getCurrentUserId();
    const db = getDatabase();
    await enforceRateLimit(db, "event-report", userId, 10, 60 * 60 * 1000);
    await db.prepare(
      `INSERT INTO event_reports (id, event_id, user_id, reason, note, snapshot_json, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`,
    ).bind(
      `report-${crypto.randomUUID()}`,
      event.id,
      userId,
      reason,
      note,
      JSON.stringify(event),
      Date.now(),
    ).run();
    return NextResponse.json({ ok: true, status: "open" });
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMIT") {
      return NextResponse.json({ error: "Túl sok jelentés érkezett. Próbáld később újra." }, { status: 429 });
    }
    console.error("Event report failed", error);
    return NextResponse.json({ error: "A hibajelentés most nem menthető." }, { status: 503 });
  }
}
