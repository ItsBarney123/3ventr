"use client";

import { useRef, useState } from "react";
import { Download, FileSpreadsheet, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  CATEGORY_META,
  type EventItem,
} from "@/lib/events";
import { parseCsvText, type ImportableEvent } from "@/lib/csv-events";
import { ensureVisitorSession } from "@/lib/client-session";

const TEMPLATE = `title;start_at;venue;address;description;categories;topics;price_huf;source;source_url
Valós event címe;2026-10-08 18:00;Helyszín neve;Budapest, Fő utca 1.;Rövid leírás;előadás|workshop;networking|kreativitás;;Szervező;https://example.com/esemeny`;

async function decodeFile(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder("utf-16be").decode(bytes.subarray(2));
  }
  return new TextDecoder("utf-8").decode(bytes);
}

export function ImportDialog({ onImported }: { onImported: (events: EventItem[]) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<ImportableEvent[]>([]);
  const [filename, setFilename] = useState("");
  const [error, setError] = useState("");
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);
  const [serverRowErrors, setServerRowErrors] = useState<string[]>([]);
  const [serverWarnings, setServerWarnings] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  async function chooseFile(file?: File) {
    if (!file) return;
    try {
      const parsed = parseCsvText(await decodeFile(file));
      if (parsed.events.length > 500) throw new Error("Egyszerre legfeljebb 500 event tölthető fel.");
      setRows(parsed.events);
      setParseWarnings(parsed.warnings);
      setFilename(file.name);
      setError("");
      setServerRowErrors([]);
      setServerWarnings([]);
    } catch (parseError) {
      setRows([]);
      setParseWarnings([]);
      setServerRowErrors([]);
      setServerWarnings([]);
      setError(parseError instanceof Error ? parseError.message : "A CSV nem olvasható.");
    }
  }

  function downloadTemplate() {
    const url = URL.createObjectURL(new Blob([TEMPLATE], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "3ventr-minta.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function importRows() {
    if (!rows.length) return;
    ensureVisitorSession();
    setLoading(true);
    try {
      const response = await fetch("/api/events/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ events: rows }),
      });
      const payload = (await response.json()) as {
        imported?: EventItem[];
        warnings?: string[];
        rowErrors?: string[];
        error?: string;
      };
      if (!response.ok || !payload.imported) {
        setServerRowErrors(payload.rowErrors ?? []);
        setServerWarnings(payload.warnings ?? []);
        throw new Error(payload.error ?? "Az import sikertelen.");
      }
      onImported(payload.imported);
      setServerRowErrors(payload.rowErrors ?? []);
      setServerWarnings(payload.warnings ?? []);
      if (payload.rowErrors?.length) {
        toast.info(`${payload.imported.length} event importálva; ${payload.rowErrors.length} sor ellenőrzést igényel.`);
      } else if (payload.warnings?.length) {
        toast.info(`${payload.imported.length} event importálva, ${payload.warnings.length} kiegészítéssel.`);
      } else {
        toast.success(`${payload.imported.length} event bekerült a térképre.`);
      }
      setRows([]);
      setFilename("");
      setParseWarnings([]);
      if (!payload.rowErrors?.length) setOpen(false);
    } catch (importError) {
      toast.error(importError instanceof Error ? importError.message : "Az import sikertelen.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="border-white/16 bg-transparent px-3 text-white/82 hover:bg-white/8 hover:text-white">
          <Upload />
          <span className="hidden lg:inline">CSV-import</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="border-white/14 bg-[#11191d] text-white sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Eventek importálása</DialogTitle>
          <DialogDescription className="text-white/58">
            Vesszővel, pontosvesszővel vagy tabulátorral tagolt CSV is használható. Az Excelből mentett, fejléc nélküli fájlokat is felismerjük.
          </DialogDescription>
        </DialogHeader>

        <input
          ref={inputRef}
          type="file"
          accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values"
          className="hidden"
          onChange={(event) => chooseFile(event.target.files?.[0])}
        />
        <button
          type="button"
          className="grid min-h-36 w-full place-items-center rounded-md border border-dashed border-white/22 bg-white/[0.035] p-6 text-center transition hover:border-[#72d7ff]/60 hover:bg-[#72d7ff]/[0.05]"
          onClick={() => inputRef.current?.click()}
        >
          <span>
            <FileSpreadsheet className="mx-auto mb-3 size-8 text-[#72d7ff]" />
            <span className="block text-sm font-semibold text-white/90">
              {filename || "CSV-fájl kiválasztása"}
            </span>
            <span className="mt-1 block text-xs text-white/65">
              Csak a cím és a kezdési idő kötelező; a többi mezőt kiegészítjük vagy üresen hagyjuk
            </span>
          </span>
        </button>

        {error && <p className="rounded-md border border-[#ff7a70]/25 bg-[#ff7a70]/10 px-3 py-2 text-sm text-[#ff9b94]">{error}</p>}
        {parseWarnings.length > 0 && rows.length > 0 && (
          <p className="rounded-md border border-[#72d7ff]/20 bg-[#72d7ff]/[0.06] px-3 py-2 text-center text-xs leading-relaxed text-[#a9e9ff]">
            {parseWarnings[0]}{parseWarnings.length > 1 ? ` További ${parseWarnings.length - 1} sort automatikusan kezeltünk.` : ""}
          </p>
        )}
        {serverRowErrors.length > 0 && (
          <div className="max-h-36 overflow-y-auto rounded-md border border-[#ffb36b]/25 bg-[#ffb36b]/[0.07] px-3 py-2 text-xs leading-relaxed text-[#ffd0a3]" role="status">
            <p className="mb-1 font-bold">Soronkénti ellenőrzés</p>
            <ul className="space-y-1">
              {serverRowErrors.slice(0, 12).map((message) => <li key={message}>{message}</li>)}
            </ul>
          </div>
        )}
        {serverWarnings.length > 0 && (
          <div className="max-h-36 overflow-y-auto rounded-md border border-[#72d7ff]/22 bg-[#72d7ff]/[0.06] px-3 py-2 text-xs leading-relaxed text-[#bdeeff]" role="status">
            <p className="mb-1 font-bold">Importált, ellenőrzésre vár</p>
            <ul className="space-y-1">
              {serverWarnings.slice(0, 12).map((message) => <li key={message}>{message}</li>)}
            </ul>
            {serverWarnings.length > 12 && <p className="mt-2 text-white/60">További {serverWarnings.length - 12} közelítő helyadat.</p>}
          </div>
        )}
        {rows.length > 0 && (
          <div className="rounded-md border border-white/12 bg-white/[0.035] p-3">
            <p className="mb-2 text-center text-xs font-bold uppercase text-white/65">{rows.length} beolvasható event</p>
            <div className="space-y-2">
              {rows.slice(0, 4).map((row, index) => (
                <div key={`${row.title}-${index}`} className="flex items-center justify-between gap-3 text-sm">
                  <span className="truncate text-white/82">{row.title}</span>
                  <span className="shrink-0 text-xs" style={{ color: CATEGORY_META[row.category].color }}>
                    {CATEGORY_META[row.category].label}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <DialogFooter className="items-center sm:justify-between">
          <Button type="button" variant="ghost" className="text-white/68 hover:bg-white/8 hover:text-white" onClick={downloadTemplate}>
            <Download />
            Minta CSV
          </Button>
          <Button
            type="button"
            disabled={!rows.length || loading}
            className="bg-[#72d7ff] text-[#071115] hover:bg-[#94e2ff]"
            onClick={importRows}
          >
            <Upload />
            {loading ? "Importálás…" : "Importálás"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
