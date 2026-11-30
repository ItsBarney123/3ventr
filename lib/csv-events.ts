import type { EventCategory, EventTopic } from "@/lib/events";

export type ImportableEvent = {
  title: string;
  description: string;
  venue: string;
  address: string;
  district: string;
  lat?: number;
  lng?: number;
  startAt: string;
  endAt?: string;
  priceHuf?: number;
  category: EventCategory;
  categories: EventCategory[];
  topics: EventTopic[];
  popularity?: number;
  source: string;
  sourceUrl?: string;
};

export type CsvParseResult = {
  events: ImportableEvent[];
  warnings: string[];
};

const CATEGORY_ALIASES: Record<string, EventCategory> = {
  party: "party",
  buli: "party",
  zene: "party",
  concert: "party",
  koncert: "party",
  nightlife: "party",
  club: "party",
  fesztivál: "party",
  fesztival: "party",
  lecture: "lecture",
  előadás: "lecture",
  eloadas: "lecture",
  academic: "lecture",
  info_session: "lecture",
  education_fair: "lecture",
  discussion: "lecture",
  conference: "lecture",
  konferencia: "lecture",
  meetup: "lecture",
  workshop: "workshop",
  training: "workshop",
  course: "workshop",
  műhely: "workshop",
  muhely: "workshop",
  tryout: "tryout",
  kipróbálás: "tryout",
  kiprobalas: "tryout",
  élmény: "tryout",
  elmeny: "tryout",
  wellbeing: "tryout",
  sightseeing: "sightseeing",
  látnivaló: "sightseeing",
  latnivalo: "sightseeing",
  séta: "sightseeing",
  seta: "sightseeing",
  culture: "culture",
  kultúra: "culture",
  kultura: "culture",
  kiállítás: "culture",
  kiallitas: "culture",
  performance: "performance",
  theatre: "performance",
  theater: "performance",
  színház: "performance",
  szinhaz: "performance",
  opera: "performance",
  operett: "performance",
  dance: "performance",
  film: "film",
  cinema: "film",
  mozi: "film",
  gastronomy: "gastronomy",
  gasztronómia: "gastronomy",
  gasztronomia: "gastronomy",
  gasztro: "gastronomy",
  food: "gastronomy",
  business: "business",
  career: "business",
  üzlet: "business",
  uzlet: "business",
  leisure: "leisure",
  lifestyle: "leisure",
  szórakozás: "leisure",
  szorakozas: "leisure",
  szabadidő: "leisure",
  szabadido: "leisure",
  community: "community",
  student_event: "community",
  alumni: "community",
  market: "community",
  vásár: "community",
  vasar: "community",
  család: "community",
  csalad: "community",
  közösség: "community",
  kozosseg: "community",
  sport: "sport",
  mozgás: "sport",
  mozgas: "sport",
  ismeret: "lecture",
};

const TOPIC_ALIASES: Record<string, EventTopic> = {
  team_building: "team_building",
  csapatépítés: "team_building",
  csapatepites: "team_building",
  family: "family",
  családi: "family",
  csaladi: "family",
  creativity: "creativity",
  kreativitás: "creativity",
  kreativitas: "creativity",
  relaxation: "relaxation",
  pihenés: "relaxation",
  pihenes: "relaxation",
  kikapcsolódás: "relaxation",
  kikapcsolodas: "relaxation",
  networking: "networking",
  kapcsolatépítés: "networking",
  kapcsolatepites: "networking",
};

const TITLE_HEADERS = ["title", "cim", "cím", "event", "esemeny", "esemény"];
const START_HEADERS = ["start_at", "startat", "date", "datum", "dátum", "idopont", "időpont"];

function countDelimiter(line: string, delimiter: string) {
  let count = 0;
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    if (line[index] === '"') quoted = !quoted;
    else if (!quoted && line[index] === delimiter) count += 1;
  }
  return count;
}

function detectDelimiter(text: string) {
  const firstLine = text.split(/\r?\n/).find((line) => line.trim()) ?? "";
  return [",", ";", "\t"].sort(
    (left, right) => countDelimiter(firstLine, right) - countDelimiter(firstLine, left),
  )[0];
}

function parseRows(text: string, delimiter: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else quoted = !quoted;
    } else if (char === delimiter && !quoted) {
      row.push(field.trim());
      field = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      row.push(field.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      field = "";
    } else field += char;
  }
  row.push(field.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

function normalizeHeader(value: string) {
  return value.replace(/^\uFEFF/, "").trim().toLocaleLowerCase("hu-HU").replace(/[ -]+/g, "_");
}

function parseLocalDate(value: string) {
  const native = Date.parse(value);
  if (Number.isFinite(native)) return new Date(native).toISOString();
  const match = value.trim().match(/^(\d{4})[.\/-](\d{1,2})[.\/-](\d{1,2})[.\sT]*(\d{1,2})?:?(\d{2})?/);
  if (!match) return null;
  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4] ?? 0),
    Number(match[5] ?? 0),
  );
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function parseOptionalNumber(value: string) {
  if (!value.trim()) return undefined;
  const number = Number(value.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(number) ? number : undefined;
}

function parseList<T extends string>(value: string, aliases: Record<string, T>) {
  return Array.from(new Set(
    value
      .split(/[|/]+|,\s*/)
      .map((item) => aliases[item.trim().toLocaleLowerCase("hu-HU")])
      .filter((item): item is T => Boolean(item)),
  ));
}

const CATEGORY_SIGNALS: Array<{ category: EventCategory; pattern: RegExp }> = [
  { category: "film", pattern: /\bfilm\b|cinema|mozi|movie|screening|vetítés|vetites/ },
  { category: "performance", pattern: /színház|szinhaz|6szín|theatre|theater|opera(?!tion)|operatour|balett|táncszínház|tancszinhaz|comedy|stand[ -]?up|kabaré|kabare|cabaret|burlesque|drag queen|\bshow\b|előadó-művészet|eloado-muveszet/ },
  { category: "sport", pattern: /sport|football|foci|soccer|kosárlabda|kosarlabda|vízilabda|vizilabda|jégkorong|jegkorong|mérkőzés|merkozes|bajnokság|bajnoksag|bike|cycling|kerékpár|kerekpar|futás|futas|running|jóga|joga|yoga|edzés|edzes|(?:^|\W)(?:túra|tura)(?:\W|$)|hike/ },
  { category: "gastronomy", pattern: /gasztro|gastronomy|food|dinner|dine|restaurant|brunch|kóstol|kostol|wine|borvacsora|sör|\bsor\b|beer|cocktail|oktoberfest/ },
  { category: "workshop", pattern: /workshop|műhely|muhely|kerámia|keramia|alkotó foglalkozás|alkoto foglalkozas|kurzus|course|masterclass|language club|képzés|kepzes|tréning|training/ },
  { category: "lecture", pattern: /előadás|eloadas|konferencia|conference|seminar|talks?|beszélgetés|beszelgetes|conversation|vita|szabadegyetem|szakmai nap|tájékoztató|tajekoztato|info session|poéticas|poeticas|erasmus days/ },
  { category: "sightseeing", pattern: /városnézés|varosnezes|városi séta|varosi seta|tárlatvezetés|tarlatvezetes|sightseeing|guided tour|walking tour|free tour|city tour|millennium walk|castle walk|kastélytúra|kastelytura|cruise|hajóút|hajout|lookout|kilátó|kilato/ },
  { category: "business", pattern: /business|üzlet|uzlet|career|karrier|startup|vállalkoz|vallalkoz|befektet|invest|finance|pénzügy|penzugy|property|ingatlan|marketing|sales|rics/ },
  { category: "culture", pattern: /kiállítás|kiallitas|exhibition|múzeum|muzeum|museum|gal[eé]ria|irodal|poetry|poética|poetica|kortárs műv|kortars muv|art fair|art expo|\bart\b/ },
  { category: "party", pattern: /koncert|concert|zene|music|jazz|buli|party|rave|\bdj\b|klubest|nightlife|pub crawl|festival|fesztivál|fesztival|lemezbemutató|lemezbemutato|akvárium klub|akvarium klub|budapest park/ },
  { category: "community", pattern: /közösség|kozosseg|community|hallgatói|hallgatoi|társas est|tarsas est|társasjáték|tarsasjatek|ismerked|alumni|meetup|social|design market|vásár|vasar|\bfair\b|óvoda|ovoda|vigil|virrasztás|virrasztas/ },
  { category: "tryout", pattern: /kiprób|elmeny|élmény|experience|scavenger|kincskeres|escape room|próbaóra|probaora|interaktív|interaktiv/ },
  { category: "leisure", pattern: /wellbeing|wellness|életmód|eletmod|lifestyle|relax|szabadidő|szabadido|pihenés|pihenes/ },
];

export function inferEventCategories(value: string, searchable: string, title = ""): EventCategory[] {
  const explicitCategories = parseList(value, CATEGORY_ALIASES);
  const normalizedTitle = title.toLocaleLowerCase("hu-HU");
  const text = `${value} ${searchable}`.toLocaleLowerCase("hu-HU");
  if (/\b(?:vetítés|vetites|screening|filmklub|mozi)\w*/.test(normalizedTitle) || /\bbem mozi\w*/.test(text)) {
    return ["film"];
  }
  if (/\b(?:walking tour|guided tour|city tour|városi séta|varosi seta|városnézés|varosnezes)\b/.test(`${normalizedTitle} ${text}`)) {
    return ["sightseeing"];
  }
  const scores = new Map<EventCategory, number>();
  const addScore = (category: EventCategory, score: number) => {
    scores.set(category, (scores.get(category) ?? 0) + score);
  };

  explicitCategories.forEach((category) => addScore(category, category === "leisure" ? 3 : 7));
  CATEGORY_SIGNALS.forEach(({ category, pattern }) => {
    if (normalizedTitle && pattern.test(normalizedTitle)) addScore(category, 14);
    if (pattern.test(text)) addScore(category, 4);
  });

  let bestCategory: EventCategory = explicitCategories[0] ?? "leisure";
  let bestScore = scores.get(bestCategory) ?? 0;
  CATEGORY_SIGNALS.forEach(({ category }) => {
    const score = scores.get(category) ?? 0;
    if (score > bestScore) {
      bestCategory = category;
      bestScore = score;
    }
  });
  return [bestCategory];
}

export function inferEventTopics(value: string, searchable: string): EventTopic[] {
  const topics = parseList(value, TOPIC_ALIASES);
  const text = `${value} ${searchable}`.toLocaleLowerCase("hu-HU");
  const add = (topic: EventTopic, pattern: RegExp) => {
    if (pattern.test(text) && !topics.includes(topic)) topics.push(topic);
  };
  add("family", /család|csalad|gyerek|gyermek/);
  add("creativity", /alkot|kreatív|kreativ|művész|muvesz|workshop|tánc|tanc/);
  add("networking", /network|kapcsolat|szakmai|hallgatói|hallgatoi|alumni|konferencia/);
  add("team_building", /csapat|közösség|kozosseg|társas|tarsas/);
  add("relaxation", /pihen|kikapcsol|wellbeing|jóga|joga|séta|seta|zene/);
  return topics.slice(0, 4);
}

function parseMappedRow(
  row: string[],
  rowNumber: number,
  get: (row: string[], names: string[]) => string,
  warnings: string[],
) {
  const title = get(row, TITLE_HEADERS).trim();
  const startAt = parseLocalDate(get(row, START_HEADERS));
  if (!title) {
    warnings.push(`${rowNumber}. sor kihagyva: hiányzik az event címe.`);
    return null;
  }
  if (!startAt) {
    warnings.push(`${rowNumber}. sor kihagyva: a kezdési időpont nem értelmezhető.`);
    return null;
  }

  const description = get(row, ["description", "leiras", "leírás"]);
  const venue = get(row, ["venue", "helyszin", "helyszín"]);
  const rawCategories = get(row, ["categories", "kategoriak", "kategóriák", "category", "kategoria", "kategória"]);
  const rawTopics = get(row, ["topics", "themes", "temak", "témák", "hangulat"]);
  const searchable = `${title} ${description} ${venue}`;
  const categories = inferEventCategories(rawCategories, searchable, title);
  const endValue = get(row, ["end_at", "endat", "end_date", "vege", "vége"]);
  const endAt = endValue ? parseLocalDate(endValue) ?? undefined : undefined;
  return {
    title,
    description,
    venue,
    address: get(row, ["address", "cim_hely", "cím_hely", "location", "hely"]),
    district: get(row, ["district", "kerulet", "kerület"]),
    lat: parseOptionalNumber(get(row, ["lat", "latitude", "szelesseg", "szélesség"])),
    lng: parseOptionalNumber(get(row, ["lng", "lon", "longitude", "hosszusag", "hosszúság"])),
    startAt,
    endAt,
    priceHuf: parseOptionalNumber(get(row, ["price_huf", "price", "ar", "ár"])),
    category: categories[0] ?? "leisure",
    categories,
    topics: inferEventTopics(rawTopics, searchable),
    popularity: parseOptionalNumber(get(row, ["popularity", "nepszeruseg", "népszerűség", "rating", "ertekeles", "értékelés"])),
    source: get(row, ["source", "forras", "forrás"]) || "Saját import",
    sourceUrl: get(row, ["source_url", "url", "link"]) || undefined,
  } satisfies ImportableEvent;
}

function normalizeLegacyLine(line: string) {
  let value = line.trim().replace(/;+\s*$/, "");
  if (value.startsWith('"')) value = value.slice(1);
  if (value.endsWith('"')) value = value.slice(0, -1);
  value = value.replace(/""/g, '"').replace(/;"/g, ";").replace(/";/g, ";");
  const cells = parseRows(value, ",")[0] ?? [];
  const dateIndex = cells.findIndex((cell) => /^\d{4}[-./]\d{1,2}[-./]\d{1,2}/.test(cell.trim()));
  if (dateIndex > 7) {
    const titleParts = cells.splice(0, dateIndex - 6);
    cells.unshift(titleParts.join(", "));
  }
  return cells;
}

const LEGACY_HEADERS = [
  "title",
  "description",
  "venue",
  "address",
  "district",
  "lat",
  "lng",
  "start_at",
  "end_at",
  "category",
  "price_huf",
  "source",
  "source_url",
];

export function parseCsvText(input: string): CsvParseResult {
  const text = input.replace(/^\uFEFF/, "");
  const firstLine = text.split(/\r?\n/).find((line) => line.trim()) ?? "";
  const firstCells = parseRows(firstLine, detectDelimiter(firstLine))[0] ?? [];
  const normalizedFirstCells = firstCells.map(normalizeHeader);
  const hasHeader =
    normalizedFirstCells.some((header) => TITLE_HEADERS.includes(header)) &&
    normalizedFirstCells.some((header) => START_HEADERS.includes(header));
  const warnings: string[] = [];
  const seen = new Set<string>();
  const events: ImportableEvent[] = [];

  if (hasHeader) {
    const rows = parseRows(text, detectDelimiter(text));
    const headers = rows[0].map(normalizeHeader);
    const get = (row: string[], names: string[]) => {
      const index = headers.findIndex((header) => names.includes(header));
      return index >= 0 ? row[index] ?? "" : "";
    };
    for (let index = 1; index < rows.length; index += 1) {
      const event = parseMappedRow(rows[index], index + 1, get, warnings);
      if (!event) continue;
      const key = `${event.title.toLocaleLowerCase("hu-HU")}::${event.startAt}`;
      if (seen.has(key)) {
        warnings.push(`${index + 1}. sor kihagyva: ugyanaz a cím és időpont már szerepel.`);
        continue;
      }
      seen.add(key);
      events.push(event);
    }
  } else {
    const rows = text.split(/\r?\n/).filter((line) => line.trim()).map(normalizeLegacyLine);
    const get = (row: string[], names: string[]) => {
      const index = LEGACY_HEADERS.findIndex((header) => names.includes(header));
      return index >= 0 ? row[index] ?? "" : "";
    };
    rows.forEach((row, index) => {
      const event = parseMappedRow(row, index + 1, get, warnings);
      if (!event) return;
      const key = `${event.title.toLocaleLowerCase("hu-HU")}::${event.startAt}`;
      if (seen.has(key)) {
        warnings.push(`${index + 1}. sor kihagyva: ugyanaz a cím és időpont már szerepel.`);
        return;
      }
      seen.add(key);
      events.push(event);
    });
    if (events.length) warnings.unshift("A fejléc nélküli Excel-export oszlopait automatikusan felismertük.");
  }

  if (!events.length) {
    throw new Error(warnings[0] ?? "A fájl nem tartalmaz beolvasható eventet.");
  }
  return { events, warnings };
}
