export type SemanticDocument = {
  text: string;
  categories?: string[];
  topics?: string[];
  priceHuf?: number;
};

export type SemanticRelevance = {
  matches: boolean;
  score: number;
  label?: string;
};

type Concept = {
  signals: string[];
  terms: string[];
  categories?: string[];
  topics?: string[];
  label: string;
};

const STOP_WORDS = new Set([
  "a", "az", "egy", "es", "vagy", "hogy", "ami", "amit", "ahol", "arra", "azt",
  "en", "nekem", "valami", "valamit", "szeretnek", "keresek", "legyen", "lehet", "jo",
  "program", "programot", "esemeny", "esemenyt", "event", "eventet", "budapest", "budapesten",
  "ma", "holnap", "most", "hetvegen", "heten", "este", "delutan", "reggel",
]);

const CONCEPTS: Concept[] = [
  {
    signals: ["buli", "buliz", "koncert", "zene", "dj", "tanc", "techno", "jazz", "rock", "porog", "ejszakai"],
    terms: ["buli", "koncert", "zene", "music", "dj", "party", "rave", "jazz", "rock", "klub", "tanc"],
    categories: ["party"],
    label: "zenés és esti hangulat",
  },
  {
    signals: ["szinhaz", "eloadas", "standup", "stand-up", "humor", "kabar", "opera", "balett", "musical"],
    terms: ["szinhaz", "theatre", "eloadas", "standup", "comedy", "humor", "kabar", "opera", "balett", "musical"],
    categories: ["performance", "culture"],
    label: "színház és előadó-művészet",
  },
  {
    signals: ["kiallitas", "muveszet", "muzeum", "galeria", "kultura", "kortars"],
    terms: ["kiallitas", "exhibition", "muveszet", "art", "muzeum", "museum", "galeria", "kultura", "kortars"],
    categories: ["culture", "sightseeing"],
    topics: ["creativity"],
    label: "kultúra és művészet",
  },
  {
    signals: ["workshop", "muhely", "alkot", "kezmuves", "fest", "keramia", "foglalkozas", "kiprobal"],
    terms: ["workshop", "muhely", "alkot", "kezmuves", "fest", "keramia", "kurzus", "foglalkozas", "kiprobal"],
    categories: ["workshop", "tryout"],
    topics: ["creativity"],
    label: "kreatív és kipróbálható élmény",
  },
  {
    signals: ["eloadas", "tanul", "tudomany", "egyetem", "szakmai", "konferencia", "beszelget", "konyv"],
    terms: ["eloadas", "lecture", "tanul", "tudomany", "egyetem", "szakmai", "konferencia", "talk", "beszelget", "konyv"],
    categories: ["lecture", "workshop"],
    label: "tudás és szakmai tartalom",
  },
  {
    signals: ["film", "mozi", "vetites", "premier"],
    terms: ["film", "mozi", "cinema", "movie", "vetites", "screening", "premier"],
    categories: ["film"],
    label: "film és mozi",
  },
  {
    signals: ["gasztro", "etel", "etterem", "fozes", "kostol", "bor", "sor", "brunch", "vacsora"],
    terms: ["gasztro", "etel", "food", "etterem", "fozes", "kostol", "bor", "wine", "sor", "beer", "brunch", "vacsora"],
    categories: ["gastronomy"],
    label: "gasztronómiai élmény",
  },
  {
    signals: ["sport", "mozgas", "aktiv", "futas", "foci", "joga", "edzes", "tura", "kerekpar"],
    terms: ["sport", "mozgas", "aktiv", "futas", "running", "foci", "football", "joga", "yoga", "edzes", "tura", "hike", "kerekpar"],
    categories: ["sport", "sightseeing"],
    label: "aktív kikapcsolódás",
  },
  {
    signals: ["seta", "varos", "felfedez", "latnival", "turista", "hajo", "panorama", "szabadter", "kirandul"],
    terms: ["seta", "walk", "varosnezes", "felfedez", "latnival", "sightseeing", "tour", "hajo", "cruise", "panorama", "szabadter", "kirandul"],
    categories: ["sightseeing", "leisure", "sport"],
    topics: ["relaxation"],
    label: "városi vagy szabadtéri felfedezés",
  },
  {
    signals: ["csalad", "gyerek", "gyermek", "baba", "szulo"],
    terms: ["csalad", "family", "gyerek", "gyermek", "baba", "szulo", "mese"],
    categories: ["community", "leisure", "workshop"],
    topics: ["family"],
    label: "családi program",
  },
  {
    signals: ["network", "kapcsolat", "ismerked", "kozosseg", "emberek", "csapatep", "uzlet", "karrier", "startup"],
    terms: ["network", "kapcsolat", "ismerked", "kozosseg", "community", "meetup", "csapat", "uzlet", "business", "karrier", "startup"],
    categories: ["community", "business", "lecture"],
    topics: ["networking", "team_building"],
    label: "közösség és kapcsolatépítés",
  },
  {
    signals: ["nyugodt", "csendes", "pihen", "lazit", "kikapcsol", "chill", "wellness"],
    terms: ["nyugodt", "csendes", "pihen", "lazit", "kikapcsol", "relax", "chill", "wellness", "joga", "seta"],
    categories: ["leisure", "culture", "sightseeing"],
    topics: ["relaxation"],
    label: "nyugodt kikapcsolódás",
  },
  {
    signals: ["randi", "romantikus", "parom", "paros", "kettesben"],
    terms: ["randi", "romantikus", "paros", "kettesben", "vacsora", "bor", "seta", "koncert"],
    categories: ["gastronomy", "culture", "sightseeing", "party"],
    topics: ["relaxation"],
    label: "randira vagy közös élménynek",
  },
  {
    signals: ["izgalmas", "kulonleges", "meglepetes", "spontan", "uj elmeny", "kaland"],
    terms: ["elmeny", "experience", "kaland", "interaktiv", "premier", "bemutato", "fesztival", "show", "tour"],
    categories: ["tryout", "sightseeing", "performance", "party", "workshop"],
    label: "különleges vagy spontán élmény",
  },
  {
    signals: ["baratok", "barataink", "tarsasag", "csapattal"],
    terms: ["kozosseg", "community", "party", "buli", "jatek", "quiz", "meetup", "fesztival"],
    categories: ["community", "party", "tryout"],
    topics: ["team_building", "networking"],
    label: "baráti társaságnak",
  },
  {
    signals: ["eso", "esoben", "benti", "beltéri", "fedett"],
    terms: ["szinhaz", "mozi", "muzeum", "galeria", "workshop", "eloadas", "koncertterem"],
    categories: ["performance", "film", "culture", "workshop", "lecture"],
    label: "beltéri program",
  },
];

export function normalizeSemanticText(value: string) {
  return value
    .toLocaleLowerCase("hu-HU")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function meaningfulTokens(value: string) {
  return normalizeSemanticText(value)
    .split(" ")
    .filter((token) => token.length >= 3 && !STOP_WORDS.has(token));
}

function termAppears(text: string, term: string) {
  const normalized = normalizeSemanticText(term);
  if (!normalized) return false;
  if (text.includes(normalized)) return true;
  if (normalized.length < 5) return false;
  const stem = normalized.slice(0, Math.min(7, normalized.length));
  return text.split(" ").some((token) => (
    token.length >= 4 && (token.startsWith(stem) || (token.length >= 5 && stem.startsWith(token)))
  ));
}

export function semanticRelevance(query: string, document: SemanticDocument): SemanticRelevance {
  const normalizedQuery = normalizeSemanticText(query);
  if (!normalizedQuery) return { matches: true, score: 0.55 };

  const normalizedText = normalizeSemanticText(document.text);
  const categories = new Set(document.categories ?? []);
  const topics = new Set(document.topics ?? []);
  const tokens = meaningfulTokens(query);
  const matchedTokens = tokens.filter((token) => termAppears(normalizedText, token)).length;
  const exactPhrase = normalizedQuery.length >= 4 && normalizedText.includes(normalizedQuery);
  const concepts = CONCEPTS.filter((concept) => concept.signals.some((signal) => termAppears(normalizedQuery, signal)));
  let conceptPoints = 0;
  let matchedConceptCount = 0;
  let leadingLabel: string | undefined;

  concepts.forEach((concept) => {
    const termMatch = concept.terms.some((term) => termAppears(normalizedText, term));
    const categoryMatch = concept.categories?.some((category) => categories.has(category)) ?? false;
    const topicMatch = concept.topics?.some((topic) => topics.has(topic)) ?? false;
    const points = (termMatch ? 1.5 : 0) + (categoryMatch ? 1.25 : 0) + (topicMatch ? 1.1 : 0);
    if (points > 0 && !leadingLabel) leadingLabel = concept.label;
    if (points > 0) matchedConceptCount += 1;
    conceptPoints += points;
  });

  const asksForFree = /\b(?:ingyen|ingyenes|dijmentes|free)\b/.test(normalizedQuery);
  const asksForCheap = /\b(?:olcso|diakbarat|kedvezo aru|penztarcabarat)\b/.test(normalizedQuery);
  const pricePoints = asksForFree && document.priceHuf === 0
    ? 2.2
    : asksForCheap && document.priceHuf !== undefined && document.priceHuf <= 5_000
      ? 1.4
      : 0;
  const tokenRatio = tokens.length ? matchedTokens / tokens.length : 0;
  const rawScore = (exactPhrase ? 3 : 0) + matchedTokens * 1.35 + conceptPoints + pricePoints;
  const score = Math.max(0, Math.min(1, rawScore / Math.max(4.2, tokens.length * 1.5 + concepts.length * 1.8)));
  const requiredConcepts = Math.max(1, Math.ceil(concepts.length * 0.75));
  const conceptCoverageMatch = concepts.length > 0 && matchedConceptCount >= requiredConcepts;
  const priceConstraintMatches = asksForFree
    ? document.priceHuf === 0 || document.priceHuf === undefined
    : asksForCheap
      ? document.priceHuf === undefined || document.priceHuf <= 5_000
      : true;
  const textOrIntentMatch = exactPhrase
    || matchedTokens > 0
    || conceptCoverageMatch
    || (concepts.length === 1 && score >= 0.18)
    || (concepts.length === 0 && pricePoints > 0)
    || tokenRatio >= 0.5;
  const matches = priceConstraintMatches && textOrIntentMatch;

  return { matches, score, label: leadingLabel };
}
