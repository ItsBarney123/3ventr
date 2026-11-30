import type { Metadata } from "next";
import Link from "next/link";
import { ProgramritmusApp } from "@/components/programritmus-app";
import { createCuratedEvents, getEventLocationStatus, getEventPriceBounds } from "@/lib/events";
import { findPersistedEvent } from "@/lib/server-events";

type EventPageProps = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: EventPageProps): Promise<Metadata> {
  const { id } = await params;
  const event = await findPersistedEvent(id.slice(0, 180));
  if (!event) return { title: "Event nem található | 3VENTR", robots: { index: false } };
  const description = (event.description || `${event.title} – ${event.venue}`).slice(0, 180);
  const canonical = `/events/${encodeURIComponent(event.id)}`;
  return {
    title: `${event.title} | 3VENTR`,
    description,
    alternates: { canonical },
    openGraph: {
      title: event.title,
      description,
      url: canonical,
      siteName: "3VENTR",
      locale: "hu_HU",
      type: "website",
      images: event.imageUrl ? [{ url: event.imageUrl, alt: event.title }] : undefined,
    },
  };
}

export default async function EventPage({ params }: EventPageProps) {
  const { id } = await params;
  const event = await findPersistedEvent(id.slice(0, 180));
  if (!event) {
    return (
      <main className="grid min-h-dvh place-items-center bg-[#0c1011] px-6 text-center text-white">
        <div>
          <p className="text-sm font-bold uppercase text-[#72d7ff]">3VENTR</p>
          <h1 className="mt-3 text-2xl font-semibold">Ez az event már nem található</h1>
          <p className="mt-2 text-white/65">A programkeresőben friss budapesti lehetőségeket találsz.</p>
          <Link href="/" className="mt-6 inline-flex rounded-md bg-[#72d7ff] px-4 py-2 font-semibold text-[#071115]">Eventek böngészése</Link>
        </div>
      </main>
    );
  }

  // Capture one request timestamp so server and client render the same ranking state.
  // eslint-disable-next-line react-hooks/purity
  const referenceNow = Date.now();
  const events = Array.from(new Map(
    [event, ...createCuratedEvents(referenceNow)].map((item) => [item.id, item]),
  ).values());
  const { min, max } = getEventPriceBounds(event);
  const structuredData: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Event",
    name: event.title,
    description: event.description || undefined,
    startDate: event.startAt,
    endDate: event.endAt,
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    eventStatus: "https://schema.org/EventScheduled",
    url: `https://app-3ventr-budapest.tasty-dog-2354.chatgpt.site/events/${encodeURIComponent(event.id)}`,
    image: event.imageUrl ? [event.imageUrl] : undefined,
    location: getEventLocationStatus(event) === "verified" ? {
      "@type": "Place",
      name: event.venue,
      address: event.address || undefined,
      geo: {
        "@type": "GeoCoordinates",
        latitude: event.lat,
        longitude: event.lng,
      },
    } : undefined,
    organizer: event.source ? { "@type": "Organization", name: event.source, url: event.sourceUrl } : undefined,
    offers: min !== undefined ? {
      "@type": "AggregateOffer",
      priceCurrency: "HUF",
      lowPrice: min,
      highPrice: max ?? min,
      url: event.registrationUrl ?? event.sourceUrl,
      availability: "https://schema.org/InStock",
    } : undefined,
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }}
      />
      <ProgramritmusApp initialEvents={events} referenceNow={referenceNow} initialDetailId={event.id} />
    </>
  );
}
