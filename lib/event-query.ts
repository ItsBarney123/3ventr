import type { DateFilter } from "@/lib/date-filters";
import type { EventCategory, EventLanguage } from "@/lib/events";

export type EventQueryIntent = {
  dateFilter?: DateFilter;
  afterMinutes?: number;
  timeFilter?: "morning" | "afternoon" | "evening";
  freeOnly: boolean;
  maxPriceHuf?: number;
  nearby: boolean;
  radiusKm?: number;
  category?: EventCategory;
  language?: EventLanguage;
  searchText: string;
  labels: string[];
};

const CATEGORY_PATTERNS: Array<[EventCategory, RegExp, string]> = [
  ["film", /\b(?:film|mozi|vetítés|vetites)\w*/i, "Film"],
  ["sightseeing", /\b(?:városnézés|varosnezes|séta|seta|walking tour|guided tour)\w*/i, "Városnézés"],
  ["party", /\b(?:jazz|koncert|zene|buli|party|dj)\w*/i, "Zene"],
  ["workshop", /\b(?:workshop|műhely|muhely|tanfolyam|kurzus)\w*/i, "Workshop"],
  ["lecture", /\b(?:előadás|eloadas|beszélgetés|beszelgetes|konferencia)\w*/i, "Előadás"],
  ["performance", /\b(?:színház|szinhaz|opera|balett|stand[ -]?up)\w*/i, "Színház"],
  ["gastronomy", /\b(?:gasztro|étel|etel|vacsora|brunch|borkóstoló|borkostolo)\w*/i, "Gasztro"],
  ["sport", /\b(?:sport|futás|futas|jóga|joga|meccs|edzés|edzes)\w*/i, "Sport"],
  ["business", /\b(?:üzleti|uzleti|startup|karrier|pénzügy|penzugy|networking)\w*/i, "Üzlet"],
];

export function parseEventQueryIntent(value: string): EventQueryIntent {
  const normalized = value.trim().toLocaleLowerCase("hu-HU");
  const labels: string[] = [];
  let dateFilter: DateFilter | undefined;
  if (/\bholnap\b/.test(normalized)) {
    dateFilter = "tomorrow";
    labels.push("Holnap");
  } else if (/\b(?:hétvég|hetveg)\w*\b/.test(normalized)) {
    dateFilter = "weekend";
    labels.push("Hétvége");
  } else if (/\b(?:ma|mai)\b/.test(normalized)) {
    dateFilter = "today";
    labels.push("Ma");
  } else if (/\b(?:következő|kovetkezo)?\s*7\s*nap\b/.test(normalized)) {
    dateFilter = "week";
    labels.push("7 nap");
  }

  const clock = normalized.match(/\b([01]?\d|2[0-3])(?::([0-5]\d))?\s*(?:óra|ora)?\s*(?:után|utan|tól|tol)\b/);
  const afterMinutes = clock ? Number(clock[1]) * 60 + Number(clock[2] ?? 0) : undefined;
  if (afterMinutes !== undefined) labels.push(`${String(Math.floor(afterMinutes / 60)).padStart(2, "0")}:${String(afterMinutes % 60).padStart(2, "0")} után`);

  const timeFilter = /\b(?:este|esti|éjjel|ejjel)\b/.test(normalized)
    ? "evening"
    : /\b(?:délután|delutan)\b/.test(normalized)
      ? "afternoon"
      : /\b(?:reggel|délelőtt|delelott)\b/.test(normalized)
        ? "morning"
        : undefined;
  if (timeFilter && afterMinutes === undefined) labels.push(timeFilter === "evening" ? "Este" : timeFilter === "afternoon" ? "Délután" : "Délelőtt");

  const freeOnly = /\b(?:ingyen|ingyenes|díjmentes|dijmentes)\b/.test(normalized);
  if (freeOnly) labels.push("Igazoltan ingyenes");
  const price = normalized.match(/\b(\d[\d .]{0,8})\s*(?:ft|forint)\s*(?:alatt|legfeljebb|max(?:imum)?)\b/);
  const maxPriceHuf = price ? Number(price[1].replace(/\D/g, "")) : undefined;
  if (maxPriceHuf !== undefined && Number.isFinite(maxPriceHuf)) labels.push(`Legfeljebb ${maxPriceHuf.toLocaleString("hu-HU")} Ft`);

  const nearby = /\b(?:közelemben|kozelemben|közelben|kozelben|gyalog|sétatávolság|setatavolsag)\b/.test(normalized);
  if (nearby) labels.push("Közelemben");
  const radius = normalized.match(/\b(\d{1,2}(?:[.,]\d)?)\s*km(?:-en|-on)?\s*(?:belül|belul|körzetben|korzetben)\b/);
  const radiusKm = radius ? Number(radius[1].replace(",", ".")) : undefined;
  if (radiusKm !== undefined && Number.isFinite(radiusKm)) labels.push(`${radiusKm} km-en belül`);

  const categoryMatch = CATEGORY_PATTERNS.find(([, pattern]) => pattern.test(normalized));
  const category = categoryMatch?.[0];
  if (categoryMatch) labels.push(categoryMatch[2]);

  const language: EventLanguage | undefined = /\b(?:angol\w*|english)\b/.test(normalized)
    ? "en"
    : /\b(?:német\w*|nemet\w*|german)\b/.test(normalized)
      ? "de"
      : /\b(?:magyar\w*|hungarian)\b/.test(normalized)
        ? "hu"
        : undefined;
  if (language) labels.push(language === "hu" ? "Magyar" : language === "en" ? "Angol" : "Német");

  const searchText = value
    .replace(/\b(?:ma|mai|holnap|hétvég\w*|hetveg\w*|következő|kovetkezo|nap)\b/gi, " ")
    .replace(/\b(?:reggel|délelőtt|delelott|délután|delutan|este|esti|éjjel|ejjel)\b/gi, " ")
    .replace(/\b(?:ingyen|ingyenes|díjmentes|dijmentes|közelemben|kozelemben|közelben|kozelben|gyalog|sétatávolság|setatavolsag)\b/gi, " ")
    .replace(/\b\d[\d .]*(?::\d{2})?\s*(?:óra|ora|ft|forint|km)?(?:-en|-on)?\s*(?:után|utan|tól|tol|alatt|belül|belul)?\b/gi, " ")
    .replace(/\b(?:magyar\w*|angol\w*|német\w*|nemet\w*|hungarian|english|german)\b/gi, " ")
    .replace(/\b(?:keresek|keresnék|keresnek|szeretnék|szeretnek|programot|eventet|eseményt)\b/gi, " ")
    .replace(/\b(?:a|az|egy)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  return {
    dateFilter,
    afterMinutes,
    timeFilter,
    freeOnly,
    maxPriceHuf: Number.isFinite(maxPriceHuf) ? maxPriceHuf : undefined,
    nearby,
    radiusKm: Number.isFinite(radiusKm) ? radiusKm : undefined,
    category,
    language,
    searchText,
    labels: Array.from(new Set(labels)),
  };
}
