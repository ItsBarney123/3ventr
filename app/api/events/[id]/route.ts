import { NextResponse } from "next/server";
import { findPersistedEvent } from "@/lib/server-events";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const event = await findPersistedEvent(id.slice(0, 180));
  if (!event) return NextResponse.json({ error: "Az event nem található." }, { status: 404 });
  return NextResponse.json({ event });
}
