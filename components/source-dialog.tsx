"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Clock3, ExternalLink, Link2, Plus, RefreshCw, SearchCheck, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ensureVisitorSession } from "@/lib/client-session";
import { ACTIVE_REGION } from "@/lib/regions";

type SourceEvidence = {
  label: string;
  url: string;
  matchedFields?: string[];
};

type WatchedSource = {
  id: string;
  label: string;
  url: string;
  focus: string;
  status: "pending" | "accepted" | "failed";
  statusMessage: string;
  confidence?: number;
  evidence: SourceEvidence[];
  checkedAt?: number;
  createdAt: number;
};

const STATUS_META = {
  accepted: { label: "Ellenőrzött", icon: CheckCircle2, className: "border-[#72d7ff]/28 bg-[#72d7ff]/10 text-[#9ee5ff]" },
  pending: { label: "Ellenőrzésre vár", icon: Clock3, className: "border-[#f5c35b]/28 bg-[#f5c35b]/10 text-[#f7d77f]" },
  failed: { label: "Nem azonosítható", icon: XCircle, className: "border-[#ff7a70]/28 bg-[#ff7a70]/10 text-[#ffaaa4]" },
} as const;

const SUGGESTIONS = [
  {
    label: "Corvinus eventek",
    url: "https://www.uni-corvinus.hu/esemenyek/",
    focus: "Hallgatóknak is elérhető előadások, workshopok és közösségi eventek",
  },
  {
    label: "NKE LudEvent",
    url: "https://ludevent.uni-nke.hu/",
    focus: "Nyilvános Ludovika-előadások és civilként látogatható eventek",
  },
  {
    label: "BME eventnaptár",
    url: "https://www.bme.hu/esemenyek",
    focus: "Műegyetemi meetupok, workshopok, nyílt napok és hallgatói eventek",
  },
  {
    label: "ELTE eventek",
    url: "https://www.elte.hu/esemeny-lista",
    focus: "Nyilvános egyetemi, szakkollégiumi, kulturális és hallgatói eventek",
  },
  {
    label: "Óbudai Egyetem",
    url: "https://uni-obuda.hu/esemenyek/",
    focus: "Hallgatói workshopok, közösségi programok és nyilvános szakmai eventek",
  },
  {
    label: "Semmelweis eventnaptár",
    url: "https://semmelweis.hu/hirek/esemenyek",
    focus: "Hallgatói, egészségügyi, tudományos és közösségi eventek",
  },
  {
    label: "TicketSwap Budapest",
    url: "https://www.ticketswap.hu/event-tickets/l/hungary/budapest",
    focus: "Koncertek, klubestek, fesztiválok és fiatal felnőtteknek szóló eventek",
  },
  {
    label: "Corvinus HÖK",
    url: "https://corvinus-hok.hu/welcome2026/",
    focus: "Hallgatói közösségi eventek, diákszervezetek és hivatalos közösségi csatornák",
  },
  {
    label: "BME EHK",
    url: "https://ehk.bme.hu/hu",
    focus: "Műegyetemi hallgatói eventek, kari programok és HÖK-hírek",
  },
  {
    label: "ELTE EHÖK",
    url: "https://ehok.elte.hu/",
    focus: "ELTE-s hallgatói, kari és közösségi eventek",
  },
  {
    label: "Semmelweis HÖK",
    url: "https://semmelweis.hu/hok/",
    focus: "Hallgatói, sport-, kulturális és közösségi eventek",
  },
  {
    label: "BGE EHÖK",
    url: "https://uni-bge.hu/hu/ehok/altalanos-tudnivalok",
    focus: "BGE-s hallgatói programok, közösségi eventek és kari hírek",
  },
  {
    label: "Müpa eventnaptár",
    url: "https://mupa.hu/programok/naptar",
    focus: "Koncertek, tánc, családi és kulturális eventek",
  },
  {
    label: "Budapest Park",
    url: "https://www.budapestpark.hu/",
    focus: "Koncertek, esti eventek és klubestek",
  },
  {
    label: "Budapest Music Center",
    url: "https://bmc.hu/programok",
    focus: "Jazz, kortárs zene, koncertek és szakmai eventek",
  },
  {
    label: "KULT7",
    url: "https://www.kult7.hu/programok/",
    focus: "VII. kerületi kulturális, családi és közösségi eventek",
  },
  {
    label: "Eventland Budapest",
    url: "https://eventland.eu/hu/budapest-hu/",
    focus: "Napi és hétvégi budapesti programválogatás",
  },
  {
    label: "Today in Budapest",
    url: "https://todayinbudapest.com/hu",
    focus: "Koncertek, klubprogramok és ingyenes eventek",
  },
  {
    label: "MTA eseménynaptár",
    url: "https://mta.hu/esemenynaptar",
    focus: "Nyilvános tudományos előadások és konferenciák",
  },
];

const BUILT_IN_SOURCES = [
  "Programradar",
  "PORT.hu",
  "Cooltix",
  "MindenProgram",
  "Eventbrite",
  "Meetup",
  "Jegy.hu",
  "Eventland",
  "BudAPPest",
  "Today in Budapest",
  "OneTicket",
  "Tixa",
  "Müpa",
  "MTA",
  "Akvárium",
  "A38",
  "Trafó",
  "Budapest Music Center",
  "Budapest Jazz Club",
  "Fonó",
  "Magyar Zene Háza",
  "NKE LudEvent",
  "Corvinus",
  "Zeneakadémia",
  "Magyar Nemzeti Galéria",
  "Budapest Park",
  "TicketSwap Budapest",
  "BME",
  "ELTE",
  "Óbudai Egyetem",
  "Semmelweis Egyetem",
];

export function SourceDialog() {
  const [open, setOpen] = useState(false);
  const [sources, setSources] = useState<WatchedSource[]>([]);
  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [focus, setFocus] = useState("");
  const [loading, setLoading] = useState(false);
  const [checkingSourceId, setCheckingSourceId] = useState<string>();

  const loadSources = useCallback(async () => {
    const response = await fetch("/api/sources");
    const payload = await response.json() as { sources?: WatchedSource[]; error?: string };
    if (!response.ok) throw new Error(payload.error ?? "A forráslista most nem tölthető be.");
    setSources(payload.sources ?? []);
    return payload.sources ?? [];
  }, []);

  useEffect(() => {
    if (!open) return;
    ensureVisitorSession();
    fetch("/api/sources")
      .then(async (response) => {
        const payload = await response.json() as { sources?: WatchedSource[]; error?: string };
        if (!response.ok) throw new Error(payload.error ?? "A forráslista most nem tölthető be.");
        setSources(payload.sources ?? []);
      })
      .catch(() => toast.error("A forráslista most nem tölthető be."));
  }, [open]);

  const verifySource = useCallback(async (sourceId?: string, quiet = false) => {
    setCheckingSourceId(sourceId ?? "all");
    try {
      const response = await fetch("/api/events/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dateFilter: "all",
          regionId: ACTIVE_REGION.id,
          force: true,
          sourceId,
        }),
      });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "A forrás ellenőrzése nem sikerült.");
      const refreshed = await loadSources();
      const checked = sourceId ? refreshed.find((source) => source.id === sourceId) : undefined;
      if (!quiet) {
        if (checked?.status === "accepted") toast.success("Az eventet sikerült ellenőrizni.");
        else if (checked?.status === "pending") toast.info("A forrás ellenőrzésre váró állapotban maradt.");
        else if (checked?.status === "failed") toast.error("Az event nem azonosítható kellő biztonsággal.");
        else toast.success("A források ellenőrzése befejeződött.");
      }
    } catch (error) {
      if (!quiet) toast.error(error instanceof Error ? error.message : "A forrás ellenőrzése nem sikerült.");
    } finally {
      setCheckingSourceId(undefined);
    }
  }, [loadSources]);

  async function addSource(values = { label, url, focus }) {
    if (!values.label.trim() || !values.url.trim()) {
      toast.error("Adj nevet és linket a forráshoz.");
      return;
    }
    setLoading(true);
    try {
      const response = await fetch("/api/sources", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const payload = (await response.json()) as { source?: WatchedSource; error?: string };
      if (!response.ok || !payload.source) throw new Error(payload.error ?? "A forrás nem menthető.");
      setSources((current) => [payload.source as WatchedSource, ...current]);
      setLabel("");
      setUrl("");
      setFocus("");
      toast.success("A forrás mentve; az ellenőrzés elindult.");
      void verifySource(payload.source.id, true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "A forrás nem menthető.");
    } finally {
      setLoading(false);
    }
  }

  async function removeSource(id: string) {
    const response = await fetch("/api/sources", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    if (!response.ok) {
      toast.error("A forrás most nem törölhető.");
      return;
    }
    setSources((current) => current.filter((source) => source.id !== id));
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          className="border-white/16 bg-transparent px-3 text-white/82 hover:bg-white/8 hover:text-white"
          title="Figyelt források"
        >
          <Link2 />
          <span className="hidden xl:inline">Források</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[88vh] overflow-y-auto border-white/14 bg-[#11191d] text-white sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Figyelt források</DialogTitle>
          <DialogDescription className="text-white/58">
            Ments el eventoldalt vagy nyilvános Facebook- és Instagram-linket. Ha az eredeti oldal hiányos, a 3VENTR más nyilvános forrásokkal veti össze az adatokat.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-2 sm:grid-cols-3">
          {[
            ["1", "Eredeti link", "Cím, időpont és helyszín kiolvasása"],
            ["2", "Forráskeresés", "Helyszín-, jegy- és eventoldalak ellenőrzése"],
            ["3", "Biztonsági döntés", "Csak az egyező adatok kerülnek a térképre"],
          ].map(([step, title, description]) => (
            <div key={step} className="rounded-md border border-white/10 bg-white/[0.03] p-3">
              <div className="mb-2 flex items-center gap-2">
                <span className="grid size-6 place-items-center rounded bg-[#72d7ff]/12 text-xs font-bold text-[#9ee5ff]">{step}</span>
                <p className="text-sm font-semibold text-white/88">{title}</p>
              </div>
              <p className="text-xs leading-relaxed text-white/65">{description}</p>
            </div>
          ))}
        </div>

        <div className="rounded-md border border-[#72d7ff]/18 bg-[#72d7ff]/[0.045] p-3">
          <p className="text-xs font-bold uppercase text-[#9ee5ff]">Automatikus források</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {BUILT_IN_SOURCES.map((source) => (
              <span key={source} className="rounded border border-white/12 bg-black/15 px-2 py-1 text-xs text-white/72">
                {source}
              </span>
            ))}
          </div>
        </div>

        <p className="text-center text-xs leading-relaxed text-white/65">
          Egy Facebook-link önmagában nem bizonyíték. Biztos cím- és dátumegyezés vagy cím- és helyszínegyezés szükséges; a bizonytalan találat ellenőrzésre vár.
        </p>

        <p className="rounded-md border border-[#f5c35b]/20 bg-[#f5c35b]/[0.06] px-3 py-2 text-center text-xs leading-relaxed text-[#f7dca0]">
          A nyilvános Facebook- és Instagram-linkek ellenőrzése, majd más forrásokkal való összevetése működik. A teljes eseményfolyam és a sztorik közvetlen lekéréséhez külön Meta alkalmazás- és oldal-hozzáférés szükséges.
        </p>

        <div className="grid gap-3 border-b border-white/10 pb-5 sm:grid-cols-2">
          <Input
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            placeholder="Forrás neve"
            aria-label="Forrás neve"
            className="border-white/14 bg-white/[0.045] text-white"
          />
          <Input
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://…"
            aria-label="Forrás webcíme"
            className="border-white/14 bg-white/[0.045] text-white"
          />
          <Input
            value={focus}
            onChange={(event) => setFocus(event.target.value)}
            placeholder="Mi érdekel innen?"
            aria-label="Érdeklődési fókusz"
            className="border-white/14 bg-white/[0.045] text-white sm:col-span-2"
          />
          <Button
            type="button"
            disabled={loading}
            className="bg-[#72d7ff] text-[#071115] hover:bg-[#94e2ff] sm:col-span-2"
            onClick={() => void addSource()}
          >
            <Plus />
            Forrás mentése
          </Button>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="text-[11px] font-bold uppercase text-white/65">Gyors hozzáadás</p>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={!sources.length || Boolean(checkingSourceId)}
              className="text-[#9ee5ff] hover:bg-[#72d7ff]/10 hover:text-white"
              onClick={() => void verifySource()}
            >
              <RefreshCw className={checkingSourceId === "all" ? "animate-spin" : ""} />
              Összes ellenőrzése
            </Button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {SUGGESTIONS.map((suggestion) => (
              <Button
                key={suggestion.url}
                type="button"
                variant="outline"
                disabled={sources.some((source) => source.url === suggestion.url)}
                className="justify-center border-white/14 bg-white/[0.035] text-white/78 hover:bg-white/[0.07] hover:text-white"
                onClick={() => void addSource(suggestion)}
              >
                <Plus />
                {suggestion.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          {sources.map((source) => {
            const status = STATUS_META[source.status];
            const StatusIcon = status.icon;
            const checking = checkingSourceId === source.id;
            return (
              <div key={source.id} className="rounded-md border border-white/12 bg-white/[0.035] p-3">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold text-white/90">{source.label}</p>
                      <span className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-semibold ${status.className}`}>
                        <StatusIcon className="size-3" />
                        {status.label}{source.confidence !== undefined ? ` · ${source.confidence}%` : ""}
                      </span>
                    </div>
                    {source.focus && <p className="mt-1 line-clamp-1 text-xs text-white/65">{source.focus}</p>}
                    <p className="mt-2 text-xs leading-relaxed text-white/62">{source.statusMessage}</p>
                    {source.evidence.length > 0 && (
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                        {source.evidence.map((evidence) => (
                          <a
                            key={evidence.url}
                            href={evidence.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-[#8ddfff] hover:underline"
                            title={evidence.matchedFields?.length ? `Egyezés: ${evidence.matchedFields.join(", ")}` : undefined}
                          >
                            <ExternalLink className="size-3" />
                            {evidence.label}
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    disabled={Boolean(checkingSourceId)}
                    className="shrink-0 text-white/58 hover:bg-[#72d7ff]/10 hover:text-[#9ee5ff]"
                    onClick={() => void verifySource(source.id)}
                    title="Forrás újbóli ellenőrzése"
                  >
                    <SearchCheck className={checking ? "animate-pulse" : ""} />
                    <span className="sr-only">Forrás újbóli ellenőrzése</span>
                  </Button>
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noreferrer"
                    className="grid size-9 shrink-0 place-items-center rounded-md border border-white/12 text-white/68 hover:bg-white/8 hover:text-white"
                    title="Eredeti forrás megnyitása"
                  >
                    <ExternalLink className="size-4" />
                    <span className="sr-only">Eredeti forrás megnyitása</span>
                  </a>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="shrink-0 text-white/48 hover:bg-[#ff7a70]/10 hover:text-[#ff9b94]"
                    onClick={() => void removeSource(source.id)}
                    title="Forrás törlése"
                  >
                    <Trash2 />
                    <span className="sr-only">Forrás törlése</span>
                  </Button>
                </div>
              </div>
            );
          })}
          {sources.length === 0 && (
            <p className="rounded-md border border-dashed border-white/16 px-4 py-8 text-center text-sm text-white/65">
              Még nincs elmentett forrás.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
