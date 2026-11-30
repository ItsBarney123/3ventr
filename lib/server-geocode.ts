import "server-only";

import { ACTIVE_REGION, districtNumberFromText, isWithinRegion } from "@/lib/regions";
import { hasForeignLocationSignal } from "@/lib/event-integrity";
import { getGeocoderBaseUrl } from "@/lib/server-state";

type Database = ReturnType<typeof import("@/lib/server-state").getDatabase>;

const KNOWN_LOCATIONS: Array<{ pattern: RegExp; lat: number; lng: number }> = [
  { pattern: /fővám tér 8|corvinus.*e épület|corvinus faculty/i, lat: 47.4866, lng: 19.0587 },
  { pattern: /közraktár utca 4|corvinus.*c épület/i, lat: 47.4847, lng: 19.0613 },
  { pattern: /ménesi út 5|gellért campus/i, lat: 47.4819, lng: 19.0369 },
  { pattern: /müpa|komor marcell|bartók béla nemzeti hangversenyterem|fesztivál színház|üvegterem/i, lat: 47.4697, lng: 19.0717 },
  { pattern: /budapest park|fábián juli/i, lat: 47.4672, lng: 19.0765 },
  { pattern: /akvárium klub|erzsébet tér 12/i, lat: 47.4973, lng: 19.0546 },
  { pattern: /ötkert|otkert|zrínyi (?:utca|u\.) 4/i, lat: 47.5003576, lng: 19.0484586 },
  { pattern: /a38 hajó|petőfi híd budai hídfő/i, lat: 47.477, lng: 19.0621 },
  { pattern: /dürer kert|öböl utca 1/i, lat: 47.4612, lng: 19.0528 },
  { pattern: /budapest music center|bmc|mátyás utca 8/i, lat: 47.4861, lng: 19.0605 },
  { pattern: /magyar zene háza|olof palme/i, lat: 47.5141, lng: 19.0831 },
  { pattern: /zeneakadémia|liszt ferenc tér 8/i, lat: 47.5039, lng: 19.0647 },
  { pattern: /trafó|liliom utca 41/i, lat: 47.4812, lng: 19.0697 },
  { pattern: /budapest jazz club|hollán ernő utca 7/i, lat: 47.5136, lng: 19.0529 },
  { pattern: /fonó|sztregova utca 3/i, lat: 47.4725, lng: 19.0411 },
  { pattern: /hab hungarian art|andrássy út 112/i, lat: 47.511, lng: 19.0723 },
  { pattern: /citadella/i, lat: 47.4869, lng: 19.0465 },
  { pattern: /szent istván-terem|budavári palota|buda castle/i, lat: 47.4961, lng: 19.0397 },
  { pattern: /papp lászló|budapest aréna/i, lat: 47.5019, lng: 19.1056 },
  { pattern: /mvm dome/i, lat: 47.4753, lng: 19.1013 },
  { pattern: /nemzeti színház/i, lat: 47.4702, lng: 19.0706 },
  { pattern: /magyar nemzeti múzeum/i, lat: 47.4911, lng: 19.0628 },
  { pattern: /szépművészeti múzeum/i, lat: 47.5161, lng: 19.0763 },
  { pattern: /műcsarnok/i, lat: 47.5148, lng: 19.0778 },
  { pattern: /eötvös10|eötvös utca 10/i, lat: 47.5068, lng: 19.0615 },
  { pattern: /bme q épület|bme q epulet|magyar tudósok körútja 2/i, lat: 47.4742, lng: 19.0604 },
  { pattern: /bme k épület|bme k epulet|műegyetem rakpart 3/i, lat: 47.4814, lng: 19.0556 },
  { pattern: /bécsi út 96\/?b|obudai egyetem nik/i, lat: 47.5338, lng: 19.0343 },
  { pattern: /tavaszmező (?:utca )?7-13|tavaszmezo (?:utca )?7-13/i, lat: 47.4905, lng: 19.0768 },
  { pattern: /elte f[űüu]vészkert|illés (?:utca|u\.) 25/i, lat: 47.4845, lng: 19.0842 },
  { pattern: /nagyvárad téri elméleti tömb|nagyvarad teri elmeleti tomb|nagyvárad tér 4/i, lat: 47.4791, lng: 19.0915 },
  { pattern: /elméleti orvostudományi központ|tűzoltó (?:utca )?37-47/i, lat: 47.4809, lng: 19.078 },
  { pattern: /arzenál|arzenal/i, lat: 47.4475, lng: 19.0921 },
  { pattern: /turbina kulturális|turbina kulturalis|vajdahunyad utca 4/i, lat: 47.4888, lng: 19.0733 },
  { pattern: /hungexpo|albertirsai út 10/i, lat: 47.4937, lng: 19.1266 },
  { pattern: /barba negra|szállító utca 3/i, lat: 47.4414, lng: 19.0751 },
  { pattern: /corvin mozi|corvin köz 1/i, lat: 47.4862, lng: 19.0714 },
  { pattern: /budapest bábszínház|budapest babszinhaz/i, lat: 47.5072, lng: 19.0669 },
  { pattern: /magyar állami operaház|hungarian state opera/i, lat: 47.5029, lng: 19.0582 },
  { pattern: /erkel színház|erkel szinhaz/i, lat: 47.4968, lng: 19.0769 },
  { pattern: /momkult|mom kulturális központ/i, lat: 47.49, lng: 19.0185 },
  { pattern: /örkény istván színház|orkeny istvan szinhaz/i, lat: 47.4973, lng: 19.0567 },
  { pattern: /vígszínház|vigszinhaz/i, lat: 47.5126, lng: 19.0514 },
  { pattern: /toldi klub/i, lat: 47.5039, lng: 19.0547 },
  { pattern: /gödör klub|godor klub/i, lat: 47.5016, lng: 19.0619 },
  { pattern: /ljubljana/i, lat: 46.0569, lng: 14.5058 },
  { pattern: /baku/i, lat: 40.4093, lng: 49.8671 },
  { pattern: /zagreb/i, lat: 45.815, lng: 15.9819 },
  { pattern: /belgrade|belgrád/i, lat: 44.7866, lng: 20.4489 },
  { pattern: /astana/i, lat: 51.1694, lng: 71.4491 },
  { pattern: /bishkek/i, lat: 42.8746, lng: 74.5698 },
  { pattern: /tashkent/i, lat: 41.2995, lng: 69.2401 },
  { pattern: /ankara/i, lat: 39.9334, lng: 32.8597 },
  { pattern: /istanbul/i, lat: 41.0082, lng: 28.9784 },
  { pattern: /ho chi minh/i, lat: 10.8231, lng: 106.6297 },
  { pattern: /munich|münchen/i, lat: 48.1351, lng: 11.582 },
  { pattern: /hanoi/i, lat: 21.0278, lng: 105.8342 },
  { pattern: /rabat/i, lat: 34.0209, lng: -6.8416 },
  { pattern: /brussels|bruxelles|brüsszel/i, lat: 50.8503, lng: 4.3517 },
  { pattern: /tunis/i, lat: 36.8065, lng: 10.1815 },
  { pattern: /vienna|wien|bécs/i, lat: 48.2082, lng: 16.3738 },
];

export function approximateCoordinates(locationText: string, districtText = "", seed = locationText) {
  void seed;
  const searchable = `${locationText} ${districtText}`;
  const known = KNOWN_LOCATIONS.find((location) => location.pattern.test(searchable));
  if (known) return { lat: known.lat, lng: known.lng, exact: true };

  const postalDistrict = searchable.match(/\b1(\d{2})\d\b/)?.[1];
  const explicitDistrict = districtNumberFromText(searchable);
  const district = explicitDistrict ?? Number(postalDistrict ?? 7);
  const center = ACTIVE_REGION.districts[district] ?? ACTIVE_REGION.districts[7];
  return { lat: center.lat, lng: center.lng, exact: false };
}

function cleanText(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export async function geocodeLocation(query: string, db: Database, referer: string) {
  const normalized = query.trim().toLocaleLowerCase("hu-HU").slice(0, 260);
  if (!normalized || hasForeignLocationSignal(normalized)) return null;
  const cached = await db.prepare(
    "SELECT lat, lng, display_name, country_code, locality, precision FROM geocode_cache WHERE query = ?",
  ).bind(normalized).first<{
    lat: number;
    lng: number;
    display_name: string;
    country_code: string | null;
    locality: string | null;
    precision: string;
  }>();
  if (cached) {
    const countryCode = cached.country_code?.toLowerCase();
    const compatibleLegacy = !countryCode
      && isWithinRegion(cached.lat, cached.lng)
      && /\b(?:budapest|magyarország|hungary)\b/i.test(cached.display_name);
    if (countryCode === ACTIVE_REGION.countryCode || compatibleLegacy) {
      return {
        lat: cached.lat,
        lng: cached.lng,
        displayName: cached.display_name,
        countryCode: countryCode ?? ACTIVE_REGION.countryCode,
        locality: cached.locality ?? ACTIVE_REGION.city,
        precision: cached.precision,
        cached: true,
      };
    }
  }

  const endpoint = new URL("search", `${getGeocoderBaseUrl().replace(/\/$/, "")}/`);
  endpoint.searchParams.set("q", query);
  endpoint.searchParams.set("format", "jsonv2");
  endpoint.searchParams.set("countrycodes", ACTIVE_REGION.countryCode);
  endpoint.searchParams.set("addressdetails", "1");
  endpoint.searchParams.set("limit", "3");
  const response = await fetch(endpoint, {
    headers: {
      Accept: "application/json",
      "Accept-Language": "hu,en;q=0.8",
      Referer: referer,
      "User-Agent": "3VENTR/3.0 (user-triggered event mapping)",
    },
  });
  if (!response.ok) return null;
  const payload = await response.json() as Array<{
    lat?: string;
    lon?: string;
    display_name?: string;
    type?: string;
    address?: Record<string, string>;
  }>;
  const first = payload.find((candidate) => {
    const lat = Number(candidate.lat);
    const lng = Number(candidate.lon);
    const countryCode = candidate.address?.country_code?.toLowerCase();
    return countryCode === ACTIVE_REGION.countryCode && isWithinRegion(lat, lng);
  });
  const lat = Number(first?.lat);
  const lng = Number(first?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const displayName = cleanText(first?.display_name, 300) || query;
  const countryCode = cleanText(first?.address?.country_code, 8).toLowerCase();
  const locality = cleanText(
    first?.address?.city
      ?? first?.address?.town
      ?? first?.address?.municipality
      ?? first?.address?.county,
    120,
  );
  const precision = /\b\d{1,4}\b/.test(query) && /\b(?:utca|út|tér|köz|rakpart|sétány)\b/i.test(query)
    ? "address"
    : first?.type === "house" || first?.type === "building"
      ? "address"
      : "venue";
  if (countryCode !== ACTIVE_REGION.countryCode || !isWithinRegion(lat, lng)) return null;
  await db.prepare(
    `INSERT INTO geocode_cache (query, lat, lng, display_name, country_code, locality, precision, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(query) DO UPDATE SET
       lat = excluded.lat,
       lng = excluded.lng,
       display_name = excluded.display_name,
       country_code = excluded.country_code,
       locality = excluded.locality,
       precision = excluded.precision,
       updated_at = excluded.updated_at`,
  ).bind(normalized, lat, lng, displayName, countryCode, locality, precision, Date.now()).run();
  return { lat, lng, displayName, countryCode, locality, precision, cached: false };
}
