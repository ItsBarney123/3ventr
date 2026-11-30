import { NextResponse } from "next/server";
import { getCurrentUserId, getDatabase } from "@/lib/server-state";

export const dynamic = "force-dynamic";

type SourceEvidence = {
  label: string;
  url: string;
  matchedFields?: string[];
};

function parseEvidence(value: string) {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is SourceEvidence => (
      Boolean(item)
      && typeof item === "object"
      && typeof (item as SourceEvidence).label === "string"
      && typeof (item as SourceEvidence).url === "string"
    )).slice(0, 8);
  } catch {
    return [];
  }
}

function validUrl(value: unknown) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString().slice(0, 500) : null;
  } catch {
    return null;
  }
}

export async function GET() {
  try {
    const userId = await getCurrentUserId();
    const result = await getDatabase().prepare(
      `SELECT id, label, url, focus, status, status_message, confidence, evidence_json, checked_at, created_at
       FROM watched_sources WHERE user_id = ? ORDER BY created_at DESC LIMIT 100`,
    ).bind(userId).all<{
      id: string;
      label: string;
      url: string;
      focus: string;
      status: "pending" | "accepted" | "failed";
      status_message: string;
      confidence: number | null;
      evidence_json: string;
      checked_at: number | null;
      created_at: number;
    }>();
    return NextResponse.json({
      sources: result.results.map((source) => ({
        id: source.id,
        label: source.label,
        url: source.url,
        focus: source.focus,
        status: source.status,
        statusMessage: source.status_message,
        confidence: source.confidence ?? undefined,
        evidence: parseEvidence(source.evidence_json),
        checkedAt: source.checked_at ?? undefined,
        createdAt: source.created_at,
      })),
    });
  } catch (error) {
    console.error("Source load failed", error);
    return NextResponse.json({ error: "A források most nem tölthetők be." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const url = validUrl(body.url);
    const label = typeof body.label === "string" ? body.label.trim().slice(0, 120) : "";
    const focus = typeof body.focus === "string" ? body.focus.trim().slice(0, 240) : "";
    if (!url || !label) {
      return NextResponse.json({ error: "Adj meg egy nevet és érvényes webcímet." }, { status: 400 });
    }
    const source = {
      id: `source-${crypto.randomUUID()}`,
      label,
      url,
      focus,
      status: "pending" as const,
      statusMessage: "Feldolgozásra vár.",
      confidence: undefined,
      evidence: [] as SourceEvidence[],
      checkedAt: undefined,
      createdAt: Date.now(),
    };
    const userId = await getCurrentUserId();
    await getDatabase().prepare(
      "INSERT INTO watched_sources (id, user_id, label, url, focus, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).bind(source.id, userId, source.label, source.url, source.focus, source.createdAt).run();
    return NextResponse.json({ source });
  } catch (error) {
    console.error("Source save failed", error);
    return NextResponse.json({ error: "A forrás most nem menthető." }, { status: 503 });
  }
}

export async function DELETE(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const id = typeof body.id === "string" ? body.id.slice(0, 160) : "";
    if (!id) return NextResponse.json({ error: "Hiányzó forrásazonosító." }, { status: 400 });
    const userId = await getCurrentUserId();
    await getDatabase().prepare(
      "DELETE FROM watched_sources WHERE id = ? AND user_id = ?",
    ).bind(id, userId).run();
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Source delete failed", error);
    return NextResponse.json({ error: "A forrás most nem törölhető." }, { status: 503 });
  }
}
