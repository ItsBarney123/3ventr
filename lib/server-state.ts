import "server-only";

import { env } from "cloudflare:workers";
import { headers } from "next/headers";

export async function getCurrentUserId() {
  const requestHeaders = await headers();
  const authenticated = requestHeaders.get("oai-authenticated-user-id");
  if (authenticated) return authenticated;
  const cookie = requestHeaders.get("cookie") ?? "";
  const visitorId = cookie.match(/(?:^|;\s*)3ventr_visitor=([a-zA-Z0-9-]{16,80})(?:;|$)/)?.[1];
  return visitorId ? `visitor:${visitorId}` : "anonymous-request";
}

export function getDatabase() {
  if (!env.DB) throw new Error("A DB adatbázis-kötés nem érhető el.");
  return env.DB;
}

export function getGeocoderBaseUrl() {
  return env.GEOCODER_BASE_URL ?? process.env.GEOCODER_BASE_URL ?? "https://nominatim.openstreetmap.org";
}
