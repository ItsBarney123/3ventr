import { NextResponse } from "next/server";
import {
  CATEGORY_META,
  TOPIC_META,
  type EventCategory,
  type EventTopic,
} from "@/lib/events";
import { normalizeSemanticText, semanticRelevance } from "@/lib/semantic-search";

export const dynamic = "force-dynamic";

type Candidate = {
  id: string;
  title: string;
  description: string;
  venue: string;
  categories: EventCategory[];
  topics: EventTopic[];
  priceHuf?: number;
  popularity?: number;
  distanceKm: number;
  startAt: string;
};

function cleanCandidate(value: unknown): Candidate | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  const categories = Array.isArray(item.categories)
    ? item.categories.filter(
        (category): category is EventCategory => typeof category === "string" && category in CATEGORY_META,
      )
    : [];
  const topics = Array.isArray(item.topics)
    ? item.topics.filter(
        (topic): topic is EventTopic => typeof topic === "string" && topic in TOPIC_META,
      )
    : [];
  if (typeof item.id !== "string" || typeof item.title !== "string" || categories.length === 0) return null;
  const price = Number(item.priceHuf);
  const popularity = Number(item.popularity);
  return {
    id: item.id.slice(0, 160),
    title: item.title.slice(0, 180),
    description: typeof item.description === "string" ? item.description.slice(0, 700) : "",
    venue: typeof item.venue === "string" ? item.venue.slice(0, 180) : "",
    categories: categories.slice(0, 6),
    topics: topics.slice(0, 6),
    priceHuf: Number.isFinite(price) ? price : undefined,
    popularity: Number.isFinite(popularity) ? popularity : undefined,
    distanceKm: Math.max(0, Math.min(500, Number(item.distanceKm) || 0)),
    startAt: typeof item.startAt === "string" ? item.startAt.slice(0, 50) : "",
  };
}

export async function POST(request: Request) {
  try {
    const body = await request.json() as Record<string, unknown>;
    const candidates = (Array.isArray(body.events) ? body.events : [])
      .slice(0, 80)
      .map(cleanCandidate)
      .filter((event): event is Candidate => Boolean(event));
    if (!candidates.length) {
      return NextResponse.json({ error: "Nincs rangsorolható event." }, { status: 400 });
    }

    const query = typeof body.query === "string" ? body.query.trim().slice(0, 240) : "";
    const normalizedQuery = normalizeSemanticText(query);
    const asksForFree = /ingyen|díjmentes|dijmentes/.test(normalizedQuery);
    const asksForNearby = /közel|kozel|séta|seta|gyalog/.test(normalizedQuery);
    let focus: string | undefined;

    const ranking = candidates.map((candidate) => {
      const searchable = [
        candidate.title,
        candidate.description,
        candidate.venue,
        ...candidate.categories.map((category) => CATEGORY_META[category].label),
        ...candidate.topics.map((topic) => TOPIC_META[topic].label),
      ].join(" ");
      const relevance = semanticRelevance(query, {
        text: searchable,
        categories: candidate.categories,
        topics: candidate.topics,
        priceHuf: candidate.priceHuf,
      });
      if (!focus && relevance.label) focus = relevance.label;
      const distanceScore = Math.max(0, 22 - candidate.distanceKm * (asksForNearby ? 3.2 : 1.5));
      const priceBoost = asksForFree && candidate.priceHuf === 0 ? 16 : 0;
      const popularityBoost = candidate.popularity === undefined ? 0 : candidate.popularity * 0.07;
      const score = Math.round(Math.max(0, Math.min(100,
        26 + relevance.score * 48 + distanceScore + priceBoost + popularityBoost,
      )));
      const reason = relevance.label
        ? `${relevance.label}, ${candidate.distanceKm.toFixed(1)} km-re`
        : relevance.matches
          ? `A leírásodhoz kapcsolódik, ${candidate.distanceKm.toFixed(1)} km-re`
          : candidate.priceHuf === 0
            ? `Ingyenes és ${candidate.distanceKm.toFixed(1)} km-re található`
            : "Közeli, a beállításaidhoz illő event";
      return { id: candidate.id, score, reason };
    }).sort((left, right) => right.score - left.score);

    return NextResponse.json({
      summary: focus
        ? `A leírt hangulat (${focus}) és a közelség alapján rendeztem újra a valódi találatokat.`
        : "A leírásod, a közelség és a személyes beállításaid alapján rendeztem újra a találatokat.",
      ranking,
      engine: "local",
    });
  } catch (error) {
    console.error("Recommendation route failed", error);
    return NextResponse.json({ error: "A személyes ajánló most nem érhető el." }, { status: 500 });
  }
}
