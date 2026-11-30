import { NextResponse } from "next/server";
import { ACTIVE_REGION, isWithinRegion, REGIONS } from "@/lib/regions";
import { geocodeLocation } from "@/lib/server-geocode";
import { getDatabase } from "@/lib/server-state";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { query?: unknown; regionId?: unknown };
    const query = typeof body.query === "string" ? body.query.trim().slice(0, 220) : "";
    const region = typeof body.regionId === "string" && REGIONS[body.regionId]
      ? REGIONS[body.regionId]
      : ACTIVE_REGION;
    if (query.length < 3) {
      return NextResponse.json({ error: "Adj meg egy budapesti címet vagy kerületet." }, { status: 400 });
    }
    const db = getDatabase();
    const searchQuery = new RegExp(region.city, "i").test(query) ? query : `${query}, ${region.city}`;
    const result = await geocodeLocation(searchQuery, db, new URL(request.url).origin);
    if (!result || !isWithinRegion(result.lat, result.lng, region) || result.countryCode !== region.countryCode) {
      return NextResponse.json({ error: "Nem találtunk ilyen budapesti helyet." }, { status: 404 });
    }
    return NextResponse.json({ lat: result.lat, lng: result.lng, label: result.displayName });
  } catch (error) {
    console.error("Location lookup failed", error);
    return NextResponse.json({ error: "A címkereső most nem érhető el." }, { status: 503 });
  }
}
