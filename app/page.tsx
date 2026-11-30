import { ProgramritmusApp } from "@/components/programritmus-app";
import { createCuratedEvents } from "@/lib/events";

export default function Home() {
  // Capture one timestamp so server and client compute identical relevance scores.
  // eslint-disable-next-line react-hooks/purity
  const referenceNow = Date.now();
  return (
    <ProgramritmusApp
      initialEvents={createCuratedEvents(referenceNow)}
      referenceNow={referenceNow}
    />
  );
}
