export type RegionDefinition = {
  id: string;
  city: string;
  countryCode: string;
  label: string;
  center: { lat: number; lng: number };
  bounds: { north: number; south: number; east: number; west: number };
  minZoom: number;
  maxZoom: number;
  districts: Record<number, { lat: number; lng: number }>;
};

const BUDAPEST_DISTRICTS: Record<number, { lat: number; lng: number }> = {
  1: { lat: 47.4972, lng: 19.0396 },
  2: { lat: 47.525, lng: 19.0177 },
  3: { lat: 47.567, lng: 19.0364 },
  4: { lat: 47.5648, lng: 19.0892 },
  5: { lat: 47.5003, lng: 19.0539 },
  6: { lat: 47.5099, lng: 19.0647 },
  7: { lat: 47.5013, lng: 19.0712 },
  8: { lat: 47.4894, lng: 19.0771 },
  9: { lat: 47.4667, lng: 19.0807 },
  10: { lat: 47.4821, lng: 19.1587 },
  11: { lat: 47.4647, lng: 19.0338 },
  12: { lat: 47.499, lng: 18.9905 },
  13: { lat: 47.5368, lng: 19.0717 },
  14: { lat: 47.5227, lng: 19.1083 },
  15: { lat: 47.5589, lng: 19.1178 },
  16: { lat: 47.5183, lng: 19.1733 },
  17: { lat: 47.4803, lng: 19.2545 },
  18: { lat: 47.4449, lng: 19.1865 },
  19: { lat: 47.4527, lng: 19.1492 },
  20: { lat: 47.4346, lng: 19.1196 },
  21: { lat: 47.4247, lng: 19.0664 },
  22: { lat: 47.426, lng: 19.0092 },
  23: { lat: 47.3938, lng: 19.1222 },
};

export const REGIONS: Record<string, RegionDefinition> = {
  budapest: {
    id: "budapest",
    city: "Budapest",
    countryCode: "hu",
    label: "Budapest",
    center: { lat: 47.4979, lng: 19.0402 },
    bounds: { north: 47.63, south: 47.31, east: 19.38, west: 18.78 },
    minZoom: 9.5,
    maxZoom: 18,
    districts: BUDAPEST_DISTRICTS,
  },
};

export const ACTIVE_REGION = REGIONS.budapest;

export function isWithinRegion(lat: number, lng: number, region = ACTIVE_REGION) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat <= region.bounds.north &&
    lat >= region.bounds.south &&
    lng <= region.bounds.east &&
    lng >= region.bounds.west
  );
}

export function districtLabel(district: number) {
  return `${district}. kerület, ${ACTIVE_REGION.city}`;
}

function romanToNumber(value: string) {
  const numerals: Record<string, number> = { i: 1, v: 5, x: 10 };
  let total = 0;
  let previous = 0;
  for (const character of value.toLocaleLowerCase("hu-HU").split("").reverse()) {
    const current = numerals[character] ?? 0;
    total += current < previous ? -current : current;
    previous = Math.max(previous, current);
  }
  return total;
}

export function districtNumberFromText(value: string) {
  const normalized = value.trim().toLocaleLowerCase("hu-HU");
  const numeric = normalized.match(/\b(\d{1,2})\.?\s*(?:kerület|ker\.?)/i)?.[1];
  const roman = normalized.match(/\b([ivx]{1,6})\.?\s*(?:kerület|ker\.?)/i)?.[1];
  const district = numeric ? Number(numeric) : roman ? romanToNumber(roman) : Number.NaN;
  return district in ACTIVE_REGION.districts ? district : undefined;
}

export function regionDistrictPresets(region = ACTIVE_REGION) {
  return Object.entries(region.districts).map(([district, coordinates]) => ({
    label: `${district}. kerület, ${region.city}`,
    ...coordinates,
  }));
}
