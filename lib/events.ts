import { ACTIVE_REGION, districtNumberFromText, regionDistrictPresets } from "@/lib/regions";
import { semanticRelevance } from "@/lib/semantic-search";

export type EventCategory =
  | "party"
  | "lecture"
  | "workshop"
  | "tryout"
  | "sightseeing"
  | "culture"
  | "performance"
  | "film"
  | "gastronomy"
  | "business"
  | "leisure"
  | "community"
  | "sport";

export type EventTopic =
  | "team_building"
  | "family"
  | "creativity"
  | "relaxation"
  | "networking";

export const EVENT_AGE_GROUPS = [
  "0-12",
  "12-18",
  "18-25",
  "25-40",
  "40-60",
  "60+",
] as const;

export type EventAgeGroup = (typeof EVENT_AGE_GROUPS)[number];

export type EventPriceOption = {
  label: string;
  priceHuf: number;
  condition?: string;
};

export type EventEvidenceSource = {
  label: string;
  url: string;
  matchedFields?: string[];
};

export type EventLocationStatus = "verified" | "approximate" | "unverified";
export type EventVerificationStatus = "verified" | "partial" | "pending" | "rejected";
export type EventOccurrenceType = "single" | "multi_day" | "recurring" | "opening_hours";
export type EventLanguage = "hu" | "en" | "de" | "other" | "unknown";
export type EventPriceStatus = "free" | "known" | "paid_unknown" | "unknown";

export type EventItem = {
  id: string;
  title: string;
  description: string;
  venue: string;
  address: string;
  district: string;
  lat: number;
  lng: number;
  startAt: string;
  endAt?: string;
  timeKnown?: boolean;
  endTimeKnown?: boolean;
  priceHuf?: number;
  priceMaxHuf?: number;
  priceNote?: string;
  priceOptions?: EventPriceOption[];
  category: EventCategory;
  categories?: EventCategory[];
  ageGroups?: EventAgeGroup[];
  topics?: EventTopic[];
  popularity?: number;
  source: string;
  sourceUrl?: string;
  evidenceSources?: EventEvidenceSource[];
  sourceConfidence?: number;
  imageUrl?: string;
  isDemo?: boolean;
  isCurated?: boolean;
  isLive?: boolean;
  sourceRank?: number;
  locationVerified?: boolean;
  locationStatus?: EventLocationStatus;
  locationCheckedAt?: number;
  locationSource?: string;
  countryCode?: string;
  verificationStatus?: EventVerificationStatus;
  verifiedAt?: number;
  occurrenceType?: EventOccurrenceType;
  recurrenceLabel?: string;
  language?: EventLanguage;
  priceStatus?: EventPriceStatus;
  freeVerified?: boolean;
  registrationUrl?: string;
  regionId?: string;
};

export type UserProfile = {
  occupation: string;
  interests: EventCategory[];
  topicInterests: EventTopic[];
  customInterests: string[];
  maxPriceHuf: number;
  homeLocation: string;
  homeLat: number;
  homeLng: number;
  radiusKm: number;
};

export type EventAction = "saved" | "going";

export const CATEGORY_META: Record<
  EventCategory,
  { label: string; color: string; short: string }
> = {
  party: { label: "Zene", color: "#ff7a70", short: "ZE" },
  lecture: { label: "Előadás", color: "#67d5f0", short: "EL" },
  workshop: { label: "Workshop", color: "#8cbcff", short: "WO" },
  tryout: { label: "Élmény", color: "#f5c35b", short: "ÉL" },
  sightseeing: { label: "Városnézés", color: "#b49cff", short: "VÁ" },
  culture: { label: "Művészet", color: "#ff91bd", short: "MŰ" },
  performance: { label: "Színház", color: "#ffae73", short: "SZ" },
  film: { label: "Film", color: "#8fa8ff", short: "FI" },
  gastronomy: { label: "Gasztro", color: "#f2d36b", short: "GA" },
  business: { label: "Üzlet", color: "#72e0a7", short: "ÜZ" },
  leisure: { label: "Szabadidő", color: "#a7d89b", short: "SZD" },
  community: { label: "Közösség", color: "#63ddbd", short: "KÖ" },
  sport: { label: "Sport", color: "#ff9f62", short: "SP" },
};

export const TOPIC_META: Record<EventTopic, { label: string; color: string }> = {
  team_building: { label: "Csapatépítés", color: "#67d5f0" },
  family: { label: "Családi", color: "#f5c35b" },
  creativity: { label: "Kreativitás", color: "#ff91bd" },
  relaxation: { label: "Kikapcsolódás", color: "#63ddbd" },
  networking: { label: "Kapcsolatépítés", color: "#b49cff" },
};

export const DEFAULT_PROFILE: UserProfile = {
  occupation: "student",
  interests: ["lecture", "workshop", "culture", "community"],
  topicInterests: ["creativity", "networking"],
  customInterests: [],
  maxPriceHuf: 5000,
  homeLocation: "VII. kerület, Budapest",
  homeLat: 47.4997,
  homeLng: 19.0696,
  radiusKm: 8,
};

export const LOCATION_PRESETS = regionDistrictPresets();

const CURATED_EVENTS: EventItem[] = [
  {
    id: "real-corvinus-competition-policy-2026",
    title: "A versenypolitika szerepe Magyarország gazdasági fellendülésében",
    description: "Ingyenes, regisztrációhoz kötött workshop közgazdászokkal, jogászokkal és gyakorlati szakemberekkel.",
    venue: "Budapesti Corvinus Egyetem, Gellért Campus",
    address: "Ménesi út 5., Budapest",
    district: "XI.",
    lat: 47.4819,
    lng: 19.0369,
    startAt: "2026-10-01T16:00:00+02:00",
    endAt: "2026-10-01T18:00:00+02:00",
    priceHuf: 0,
    category: "lecture",
    categories: ["lecture", "workshop"],
    topics: ["networking"],
    source: "Budapesti Corvinus Egyetem",
    sourceUrl: "https://www.uni-corvinus.hu/post/event/a-versenypolitika-szerepe-magyarorszag-gazdasagi-fellenduleseben/",
    isCurated: true,
  },
  {
    id: "real-nke-ir-conference-2026",
    title: "Challenges, Cooperation and Multilateralism",
    description: "Nemzetközi kapcsolatokkal és diplomáciával foglalkozó háromnapos konferencia a Ludovika Campuson.",
    venue: "NKE Ludovika Szárnyépület",
    address: "Ludovika tér 2., Budapest",
    district: "VIII.",
    lat: 47.4812,
    lng: 19.0858,
    startAt: "2026-10-01T09:00:00+02:00",
    endAt: "2026-10-03T17:00:00+02:00",
    category: "lecture",
    categories: ["lecture", "community"],
    topics: ["networking", "team_building"],
    source: "NKE LudEvent",
    sourceUrl: "https://ludevent.uni-nke.hu/event/6423/",
    isCurated: true,
  },
  {
    id: "real-nke-english-prep-2026",
    title: "Angol nyelv és kultúra érettségi előkészítő",
    description: "Nyelvi tudatosság, beszédgyakorlat és vizsgafeladatok több őszi alkalommal.",
    venue: "NKE Ludovika Főépület",
    address: "Ludovika tér 2., Budapest",
    district: "VIII.",
    lat: 47.4812,
    lng: 19.0858,
    startAt: "2026-10-03T10:00:00+02:00",
    endAt: "2026-11-28T13:00:00+01:00",
    category: "workshop",
    categories: ["workshop", "lecture"],
    topics: ["creativity"],
    occurrenceType: "recurring",
    recurrenceLabel: "Többalkalmas felkészítő; csak a forrásban külön meghirdetett alkalmak jelennek meg aktuális eventként.",
    source: "NKE LudEvent",
    sourceUrl: "https://ludevent.uni-nke.hu/event/6591/",
    isCurated: true,
  },
  {
    id: "real-corvinus-double-degree-2026",
    title: "Double Degree Info Session",
    description: "Tájékoztató a Corvinus kettősdiploma-programjairól, partnerintézményekkel és közvetlen kérdezési lehetőséggel.",
    venue: "Corvinus Faculty Club",
    address: "Fővám tér 8., Budapest",
    district: "IX.",
    lat: 47.4865,
    lng: 19.0586,
    startAt: "2026-10-05T13:15:00+02:00",
    endAt: "2026-10-05T15:00:00+02:00",
    category: "lecture",
    categories: ["lecture", "community"],
    topics: ["networking"],
    source: "Budapesti Corvinus Egyetem",
    sourceUrl: "https://www.uni-corvinus.hu/post/event/double-degree-info-session-szerezz-ket-diplomat-egyszerre/",
    isCurated: true,
  },
  {
    id: "real-nke-straits-lecture-2026",
    title: "Tengeri fojtópontok az iszlám világban",
    description: "Kaiser Ferenc nyilvános szabadegyetemi előadása a Hormuzi-szorosról, a Szuezi-csatornáról és a Báb el-Mandebről.",
    venue: "NKE Ludovika Főépület, II. előadó",
    address: "Ludovika tér 2., Budapest",
    district: "VIII.",
    lat: 47.4812,
    lng: 19.0858,
    startAt: "2026-10-06T18:00:00+02:00",
    endAt: "2026-10-06T19:30:00+02:00",
    category: "lecture",
    categories: ["lecture", "culture"],
    topics: ["networking"],
    source: "NKE LudEvent",
    sourceUrl: "https://ludevent.uni-nke.hu/event/6535/",
    isCurated: true,
  },
  {
    id: "real-godot-art-expo-2026",
    title: "Godot Art Expo '26",
    description: "Nagyszabású kiállítás és művészeti vásár több mint kétszáz kortárs alkotóval.",
    venue: "Godot Kortárs Művészeti Intézet",
    address: "Fényes Adolf utca 21., Budapest",
    district: "III.",
    lat: 47.5296,
    lng: 19.0397,
    startAt: "2026-10-07T11:00:00+02:00",
    endAt: "2026-10-18T19:00:00+02:00",
    priceHuf: 1500,
    category: "culture",
    categories: ["culture", "sightseeing"],
    topics: ["creativity", "relaxation"],
    source: "Godot Kortárs Művészeti Intézet",
    sourceUrl: "https://www.godot.hu/kiallitasok/godot-art-expo-2026",
    isCurated: true,
  },
  {
    id: "real-otkert-2026-is-the-new-2016",
    title: "2026 Is The New 2016",
    description: "Csütörtök esti klubprogram az ÖTKERT-ben. A hivatalos eventoldal szerint éjfélig ingyenes a belépés.",
    venue: "ÖTKERT",
    address: "Zrínyi utca 4., 1051 Budapest",
    district: "V.",
    lat: 47.5003576,
    lng: 19.0484586,
    startAt: "2026-10-08T23:00:00+02:00",
    timeKnown: true,
    priceHuf: 0,
    priceMaxHuf: 2000,
    priceNote: "Az ÖTKERT eventoldala szerint éjfélig ingyenes; a Cooltix eventoldalon 2000 Ft-os jegy szerepel. Indulás előtt ellenőrizd a feltételeket.",
    priceOptions: [
      {
        label: "Belépés éjfélig",
        priceHuf: 0,
        condition: "Az event hivatalos oldala szerint.",
      },
      {
        label: "Online jegy",
        priceHuf: 2000,
        condition: "A Cooltix eventoldalán jelzett ár.",
      },
    ],
    category: "party",
    categories: ["party"],
    ageGroups: ["18-25", "25-40", "40-60", "60+"],
    topics: ["relaxation"],
    popularity: 90,
    source: "ÖTKERT · Cooltix",
    sourceUrl: "https://cooltix.hu/event/6ac370d15e7ce104bf9d943c",
    isCurated: true,
  },
  {
    id: "real-biaf-2026",
    title: "Budapest Independent Art Fair",
    description: "Ingyenes kortárs művészeti vásár tíz független galériával, irodalmi, zenei és táncprogramokkal.",
    venue: "Klauzál téri Vásárcsarnok",
    address: "Klauzál tér 11., Budapest",
    district: "VII.",
    lat: 47.5009,
    lng: 19.0638,
    startAt: "2026-10-09T11:00:00+02:00",
    endAt: "2026-10-11T16:00:00+02:00",
    priceHuf: 0,
    category: "culture",
    categories: ["culture", "community"],
    topics: ["creativity", "networking", "relaxation"],
    source: "START Galéria",
    sourceUrl: "https://startgaleria.hu/en/start-gallery-at-biaf-see-you-in-october/",
    isCurated: true,
  },
  {
    id: "real-art-market-budapest-2026",
    title: "Art Market Budapest 2026",
    description: "Nemzetközi kortárs művészeti vásár közel száz kiállítóval és több ezer műalkotással.",
    venue: "MTK Sportpark",
    address: "Kerepesi út 17., Budapest",
    district: "VIII.",
    lat: 47.5008,
    lng: 19.1075,
    startAt: "2026-10-15T11:00:00+02:00",
    endAt: "2026-10-18T19:00:00+02:00",
    category: "culture",
    categories: ["culture", "sightseeing"],
    topics: ["creativity", "networking", "relaxation"],
    source: "Art Market Budapest",
    sourceUrl: "https://amb.hu/hu/latogatok/",
    isCurated: true,
  },
  {
    id: "real-corvinus-ai-research-workshop-2026",
    title: "Gyakorlati AI-workshop kutatóknak",
    description: "Koren Miklós rövid, gyakorlati műhelye a mesterséges intelligencia kutatási felhasználásáról.",
    venue: "Budapesti Corvinus Egyetem",
    address: "Fővám tér 8., Budapest",
    district: "IX.",
    lat: 47.4865,
    lng: 19.0586,
    startAt: "2026-10-21T16:00:00+02:00",
    category: "workshop",
    categories: ["workshop", "lecture"],
    topics: ["creativity", "networking"],
    source: "Budapesti Corvinus Egyetem",
    sourceUrl: "https://www.uni-corvinus.hu/esemenyek/",
    isCurated: true,
  },
];

export function createCuratedEvents(referenceNow = Date.now()): EventItem[] {
  const gracePeriod = 6 * 60 * 60 * 1000;
  return CURATED_EVENTS
    .map((event) => {
      const isRecurringRange = Boolean(
        event.occurrenceType === "recurring"
        && event.endAt
        && Date.parse(event.endAt) - Date.parse(event.startAt) > 24 * 60 * 60 * 1000,
      );
      return {
        ...event,
        endAt: isRecurringRange ? undefined : event.endAt,
      };
    })
    .filter((event) => {
      const finalTime = new Date(event.endAt ?? event.startAt).getTime();
      return finalTime >= referenceNow - gracePeriod;
    })
    .map((event) => ({
      ...event,
      categories: [event.category],
      language: event.language ?? "hu",
      occurrenceType: event.occurrenceType ?? "single",
      priceStatus: (event.priceHuf === 0 ? "free" : event.priceHuf === undefined ? "unknown" : "known") as EventPriceStatus,
      freeVerified: event.priceHuf === 0 ? true : undefined,
      locationVerified: true,
      locationStatus: "verified" as const,
      locationSource: "Szerkesztett, ellenőrzött helyszín",
      locationCheckedAt: referenceNow,
      verificationStatus: "verified" as const,
      verifiedAt: referenceNow,
      countryCode: ACTIVE_REGION.countryCode,
      regionId: ACTIVE_REGION.id,
    }));
}

export function getEventCategories(event: EventItem) {
  return [getPrimaryEventCategory(event)];
}

export function getPrimaryEventCategory(event: EventItem) {
  const rawCategories = [event.category, ...(event.categories ?? [])] as unknown[];
  for (const category of rawCategories) {
    if (category === "other") return "leisure";
    if (typeof category === "string" && category in CATEGORY_META) {
      return category as EventCategory;
    }
  }
  return "leisure";
}

const eventTopicsCache = new WeakMap<EventItem, EventTopic[]>();

export function getEventTopics(event: EventItem) {
  const cached = eventTopicsCache.get(event);
  if (cached) return cached;
  const topics = Array.from(new Set(event.topics ?? []));
  eventTopicsCache.set(event, topics);
  return topics;
}

const AGE_GROUP_BOUNDS: Record<EventAgeGroup, { min: number; max: number }> = {
  "0-12": { min: 0, max: 12 },
  "12-18": { min: 12, max: 18 },
  "18-25": { min: 18, max: 25 },
  "25-40": { min: 25, max: 40 },
  "40-60": { min: 40, max: 60 },
  "60+": { min: 60, max: 121 },
};

function ageGroupsForRange(minimum: number, maximum: number) {
  const min = Math.max(0, Math.min(minimum, maximum));
  const max = Math.min(120, Math.max(minimum, maximum));
  return EVENT_AGE_GROUPS.filter((group) => {
    const bounds = AGE_GROUP_BOUNDS[group];
    return max >= bounds.min && min < bounds.max;
  });
}

const eventAgeGroupsCache = new WeakMap<EventItem, EventAgeGroup[]>();

function inferEventAgeGroups(event: EventItem): EventAgeGroup[] {
  const explicitGroups = Array.from(new Set(
    (event.ageGroups ?? []).filter((group): group is EventAgeGroup =>
      EVENT_AGE_GROUPS.includes(group as EventAgeGroup),
    ),
  ));
  if (explicitGroups.length) return explicitGroups;

  const text = [event.title, event.description, event.venue, event.source]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase("hu-HU");
  const range = text.match(/(?:^|\D)(\d{1,2})\s*[-–—]\s*(\d{1,2})\s*(?:év|éves|évesek|years?|y\.o\.)/i);
  if (range) return ageGroupsForRange(Number(range[1]), Number(range[2]));

  const minimum = text.match(/(?:^|\D)(\d{1,2})\s*(?:\+|éves kortól|éven felül|év felett)/i);
  if (minimum) return ageGroupsForRange(Number(minimum[1]), 120);

  const maximum = text.match(/(?:^|\D)(\d{1,2})\s*(?:éves korig|év alatt|éven aluli)/i);
  if (maximum) return ageGroupsForRange(0, Number(maximum[1]));

  if (/gyerek|gyermek|kisgyerek|óvodás|ovodas|baba|bábszínház|babszinhaz/.test(text)) {
    return ["0-12"];
  }
  if (/kamasz|tinédzser|tinedzser|középiskolás|kozepiskolas|ifjúsági|ifjusagi/.test(text)) {
    return ["12-18"];
  }
  if (/egyetem|university|egyetemista|hallgat|diák|diak|campus|gólya|golya|szakkoll|hök|hok|student/.test(text)) {
    return ["18-25", "25-40"];
  }
  if (/senior|nyugdíjas|nyugdijas|időseknek|idoseknek/.test(text)) {
    return ["60+"];
  }
  if (/családi|csaladi|minden korosztály|minden korosztaly/.test(text)) {
    return [...EVENT_AGE_GROUPS];
  }
  if (/\b18\+|nagykorú|nagykoru|adult only|felnőtteknek|felnotteknek|rave|nightlife|afterparty/.test(text)) {
    return ageGroupsForRange(18, 120);
  }

  switch (getPrimaryEventCategory(event)) {
    case "business":
    case "lecture":
      return ageGroupsForRange(18, 120);
    case "party":
    case "workshop":
      return ageGroupsForRange(12, 120);
    default:
      return [...EVENT_AGE_GROUPS];
  }
}

export function getEventAgeGroups(event: EventItem): EventAgeGroup[] {
  const cached = eventAgeGroupsCache.get(event);
  if (cached) return cached;
  const groups = inferEventAgeGroups(event);
  eventAgeGroupsCache.set(event, groups);
  return groups;
}

const eventSearchTextCache = new WeakMap<EventItem, string>();

export function eventSearchText(event: EventItem) {
  const cached = eventSearchTextCache.get(event);
  if (cached) return cached;
  const text = [
    event.title,
    event.description,
    event.venue,
    event.address,
    event.district,
    event.source,
    ...getEventCategories(event).map((category) => CATEGORY_META[category].label),
    ...getEventTopics(event).map((topic) => TOPIC_META[topic].label),
  ]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase("hu-HU");
  eventSearchTextCache.set(event, text);
  return text;
}

export function formatPrice(priceHuf?: number) {
  if (priceHuf === undefined) return "Ár ellenőrzendő";
  return priceHuf === 0
    ? "Ingyenes"
    : `${new Intl.NumberFormat("hu-HU").format(priceHuf)} Ft`;
}

export function getEventPriceStatus(event: EventItem): EventPriceStatus {
  if (event.priceStatus) return event.priceStatus;
  const { min } = getEventPriceBounds(event);
  if (min === 0 && event.freeVerified !== false) return "free";
  if (min !== undefined) return "known";
  return /\b(?:fizetős|belépődíj|jegyár|jegyek|ticket|admission fee)\b/i.test(
    `${event.title} ${event.description} ${event.priceNote ?? ""}`,
  ) ? "paid_unknown" : "unknown";
}

export function getEventLocationStatus(event: EventItem): EventLocationStatus {
  if (event.locationStatus) return event.locationStatus;
  return event.locationVerified ? "verified" : "unverified";
}

export function getEventTimingStatus(event: EventItem, referenceNow = Date.now()) {
  const start = Date.parse(event.startAt);
  const end = event.endAt
    ? Date.parse(event.endAt)
    : Number.isFinite(start)
      ? start + (event.timeKnown === false ? 12 : 3) * 60 * 60 * 1000
      : Number.NaN;
  if (!Number.isFinite(start)) return "unknown" as const;
  if (Number.isFinite(end) && end < referenceNow) return "past" as const;
  if (start <= referenceNow && (!Number.isFinite(end) || end >= referenceNow)) return "ongoing" as const;
  if (start - referenceNow <= 90 * 60 * 1000) return "soon" as const;
  return "upcoming" as const;
}

export function getEventPriceBounds(event: EventItem) {
  const prices = [
    event.priceHuf,
    event.priceMaxHuf,
    ...(event.priceOptions ?? []).map((option) => option.priceHuf),
  ].filter((price): price is number => typeof price === "number" && Number.isFinite(price) && price >= 0);
  return {
    min: prices.length ? Math.min(...prices) : undefined,
    max: prices.length ? Math.max(...prices) : undefined,
  };
}

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
) {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function resolveLocation(value: string) {
  const district = districtNumberFromText(value);
  if (!district) return undefined;
  const coordinates = ACTIVE_REGION.districts[district];
  return coordinates ? { label: `${district}. kerület, ${ACTIVE_REGION.city}`, ...coordinates } : undefined;
}

const OCCUPATION_AFFINITY: Record<string, EventCategory[]> = {
  student: ["workshop", "community", "lecture", "culture", "leisure"],
  finance: ["business", "lecture", "workshop", "community"],
  healthcare: ["lecture", "sport", "community", "leisure"],
  creative: ["culture", "performance", "film", "workshop", "tryout"],
  tech: ["business", "lecture", "workshop", "tryout"],
  other: ["culture", "community", "sightseeing", "leisure"],
};

export function scoreEvent(
  event: EventItem,
  profile: UserProfile,
  query: string,
  actions: Record<string, EventAction>,
  referenceNow = Date.now(),
) {
  const categories = getEventCategories(event);
  const topics = getEventTopics(event);
  const distance = haversineKm(profile.homeLat, profile.homeLng, event.lat, event.lng);
  const distanceScore = Math.exp(-distance / Math.max(profile.radiusKm, 2));
  const interestScore = categories.some((category) => profile.interests.includes(category)) ? 1 : 0.22;
  const topicScore = topics.some((topic) => profile.topicInterests.includes(topic)) ? 1 : 0.3;
  const occupationScore = categories.some((category) =>
    OCCUPATION_AFFINITY[profile.occupation]?.includes(category),
  ) ? 1 : 0.35;
  const priceScore = event.priceHuf === undefined
    ? 0.65
    : event.priceHuf <= profile.maxPriceHuf
      ? 1
      : Math.max(0, 1 - (event.priceHuf - profile.maxPriceHuf) / 12000);
  const popularityScore = event.popularity === undefined ? 0.5 : event.popularity / 100;
  const daysAway = Math.max(0, (new Date(event.startAt).getTime() - referenceNow) / 86_400_000);
  const timeScore = Math.max(0.35, 1 - daysAway / 24);
  const memoryBoost = actions[event.id] === "going" ? 0.07 : actions[event.id] === "saved" ? 0.04 : 0;
  const searchable = eventSearchText(event);
  const studentSignal = /\b(?:egyetem|university|hallgat|diák|diak|campus|gólya|golya|szakkoll|hök|hok|student)\b/i.test(searchable);
  const explicitlyYoung = Boolean(
    event.ageGroups?.includes("18-25")
    && !event.ageGroups.includes("40-60")
    && !event.ageGroups.includes("60+"),
  );
  const audienceScore = profile.occupation === "student"
    ? studentSignal || explicitlyYoung ? 1 : 0.25
    : 0.5;
  const customInterestScore = profile.customInterests.some((interest) =>
    searchable.includes(interest.toLocaleLowerCase("hu-HU")),
  ) ? 1 : 0.25;
  const queryScore = semanticRelevance(query, {
    text: searchable,
    categories,
    topics,
    priceHuf: event.priceHuf,
  }).score;

  const score =
    distanceScore * 0.22 +
    interestScore * 0.16 +
    topicScore * 0.11 +
    priceScore * 0.11 +
    popularityScore * 0.07 +
    timeScore * 0.07 +
    occupationScore * 0.06 +
    audienceScore * 0.05 +
    customInterestScore * 0.06 +
    queryScore * 0.07 +
    memoryBoost;

  return { score: Math.round(Math.min(score, 1) * 100), distance };
}
