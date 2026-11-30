"use client";

import { memo, startTransition, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CalendarPlus,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  CircleDollarSign,
  Clock3,
  Dices,
  Database,
  ExternalLink,
  Flag,
  History,
  Info,
  LayoutPanelTop,
  List,
  LoaderCircle,
  Map as MapIcon,
  LocateFixed,
  MapPin,
  Navigation,
  Plus,
  RefreshCw,
  Route,
  Search,
  Send,
  Share2,
  SlidersHorizontal,
  Sparkles,
  ShieldCheck,
  Ticket,
  UserRound,
  WalletCards,
  X,
} from "lucide-react";
import { useGroupRef } from "react-resizable-panels";
import { CategoryIcon } from "@/components/category-icon";
import { EventMap, type MapBounds } from "@/components/event-map";
import { ImportDialog } from "@/components/import-dialog";
import { SourceDialog } from "@/components/source-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Slider } from "@/components/ui/slider";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Toaster } from "@/components/ui/sonner";
import { toast } from "sonner";
import { ensureVisitorSession } from "@/lib/client-session";
import {
  budapestDateKey,
  eventMatchesDateFilter,
  eventMatchesPreciseTime,
  isDateKey,
  type DateFilter,
} from "@/lib/date-filters";
import { parseEventQueryIntent } from "@/lib/event-query";
import {
  CATEGORY_META,
  DEFAULT_PROFILE,
  EVENT_AGE_GROUPS,
  TOPIC_META,
  type EventAction,
  type EventAgeGroup,
  type EventCategory,
  type EventItem,
  type EventLanguage,
  type EventTopic,
  eventSearchText,
  formatPrice,
  getEventAgeGroups,
  getEventCategories,
  getEventPriceBounds,
  getEventPriceStatus,
  getEventLocationStatus,
  getEventTimingStatus,
  getPrimaryEventCategory,
  getEventTopics,
  resolveLocation,
  haversineKm,
  scoreEvent,
  type UserProfile,
} from "@/lib/events";
import { ACTIVE_REGION } from "@/lib/regions";
import { semanticRelevance } from "@/lib/semantic-search";

type ResultMode = "recommended" | "saved" | "going";
type SortMode = "score" | "date" | "distance";
type TimeFilter = "all" | "morning" | "afternoon" | "evening";
type PriceFilter = "all" | "free" | "known" | "unknown";
type AgeFilter = "all" | EventAgeGroup;
type LanguageFilter = "all" | EventLanguage;
type ViewDensity = "compact" | "comfortable" | "large";
type LayoutPreset = "balanced" | "map" | "events";
type MobileView = "map" | "list";
type RefreshState = "idle" | "loading" | "success" | "partial" | "stale" | "error";
type StorageIdentity = { kind: "account" | "device" | "session"; label: string };
type HistoryEntry = {
  id: number;
  query: string;
  location: string;
  createdAt: number;
};
type AiRanking = Record<string, { score: number; reason: string }>;

function colorStyle(color: string) {
  return { "--option-color": color } as CSSProperties;
}

const DATE_FILTERS: Array<{ id: Exclude<DateFilter, "custom">; label: string }> = [
  { id: "all", label: "30 nap" },
  { id: "today", label: "Ma" },
  { id: "tomorrow", label: "Holnap" },
  { id: "weekend", label: "Hétvége" },
  { id: "week", label: "7 nap" },
  { id: "later", label: "7 nap után" },
];

const OCCUPATIONS = [
  { value: "student", label: "Diák" },
  { value: "finance", label: "Pénzügy" },
  { value: "healthcare", label: "Egészségügy" },
  { value: "creative", label: "Kreatív terület" },
  { value: "tech", label: "Technológia" },
  { value: "other", label: "Egyéb" },
];

function formatEventDate(startAt: string, timeKnown = true) {
  const date = new Date(startAt);
  return {
    day: new Intl.DateTimeFormat("hu-HU", {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: "Europe/Budapest",
    }).format(date),
    time: timeKnown ? new Intl.DateTimeFormat("hu-HU", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Europe/Budapest",
    }).format(date) : "Időpont ismeretlen",
  };
}

function formatFullEventDate(value?: string, timeKnown = true) {
  if (!value) return "Nincs megadva";
  return new Intl.DateTimeFormat("hu-HU", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "long",
    ...(timeKnown ? { hour: "2-digit", minute: "2-digit" } : {}),
    timeZone: "Europe/Budapest",
  }).format(new Date(value));
}

function formatEventTimeRange(event: EventItem) {
  if (event.timeKnown === false) return "Időpont ismeretlen";
  const start = new Date(event.startAt);
  const startTime = new Intl.DateTimeFormat("hu-HU", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Budapest",
  }).format(start);
  if (!event.endAt) return startTime;
  const sameDay = budapestDateKey(event.startAt) === budapestDateKey(event.endAt);
  if (sameDay && event.endTimeKnown !== false) {
    const endTime = new Intl.DateTimeFormat("hu-HU", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Europe/Budapest",
    }).format(new Date(event.endAt));
    return `${startTime} – ${endTime}`;
  }
  return `${startTime} – ${formatFullEventDate(event.endAt, event.endTimeKnown !== false)}`;
}

function timingStatusLabel(event: EventItem, referenceNow: number) {
  const status = getEventTimingStatus(event, referenceNow);
  if (status === "soon") return "Hamarosan kezdődik";
  if (status === "ongoing") return "Folyamatban";
  if (status === "past") return "Lezajlott";
  if (status === "unknown") return "Időpont ellenőrzendő";
  return "Közelgő";
}

const LANGUAGE_LABELS: Record<EventLanguage, string> = {
  hu: "Magyar",
  en: "Angol",
  de: "Német",
  other: "Más nyelv",
  unknown: "Nyelv ismeretlen",
};

function calendarStamp(value: string) {
  return new Date(value).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function downloadCalendarEvent(event: EventItem) {
  const endAt = event.endAt ?? new Date(Date.parse(event.startAt) + 2 * 60 * 60 * 1000).toISOString();
  const escape = (value: string) => value.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
  const content = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//3VENTR//HU",
    "BEGIN:VEVENT",
    `UID:${escape(event.id)}@3ventr`,
    `DTSTAMP:${calendarStamp(new Date().toISOString())}`,
    `DTSTART:${calendarStamp(event.startAt)}`,
    `DTEND:${calendarStamp(endAt)}`,
    `SUMMARY:${escape(event.title)}`,
    `DESCRIPTION:${escape(event.description || event.source)}`,
    `LOCATION:${escape([event.venue, event.address].filter(Boolean).join(", "))}`,
    event.sourceUrl ? `URL:${event.sourceUrl}` : "",
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter(Boolean).join("\r\n");
  const url = URL.createObjectURL(new Blob([content], { type: "text/calendar;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${event.title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 70) || "3ventr-event"}.ics`;
  link.click();
  URL.revokeObjectURL(url);
}

function eventHour(startAt: string) {
  const hour = new Intl.DateTimeFormat("hu-HU", {
    hour: "2-digit",
    hourCycle: "h23",
    timeZone: "Europe/Budapest",
  }).formatToParts(new Date(startAt)).find((part) => part.type === "hour")?.value;
  return Number(hour ?? 0);
}

function budapestClock(value: number) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Budapest",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(value));
  const record = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return { hour: Number(record.hour ?? 0), minute: Number(record.minute ?? 0) };
}

function datePartsFromKey(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return { year, month, day };
}

function daysInMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function dateKeyFromParts(year: number, month: number, day: number) {
  const safeMonth = Math.max(1, Math.min(12, month));
  const safeDay = Math.max(1, Math.min(daysInMonth(year, safeMonth), day));
  return `${year}-${String(safeMonth).padStart(2, "0")}-${String(safeDay).padStart(2, "0")}`;
}

function formatPreciseDate(dateKey: string, hour: number, minute: number) {
  const date = new Date(`${dateKey}T12:00:00Z`);
  const dayLabel = new Intl.DateTimeFormat("hu-HU", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
    timeZone: "UTC",
  }).format(date);
  return `${dayLabel} · ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function recommendationReason(event: EventItem, profile: UserProfile, distance: number) {
  const categories = getEventCategories(event);
  const topics = getEventTopics(event);
  if (event.priceHuf === 0 && categories.some((category) => profile.interests.includes(category))) {
    return "Érdeklődésedhez illő, ingyenes event";
  }
  if (distance < 1.5) return "Közel van a megadott kiindulóponthoz";
  const matchingTopic = topics.find((topic) => profile.topicInterests.includes(topic));
  if (matchingTopic) return `${TOPIC_META[matchingTopic].label} illik a beállított céljaidhoz`;
  const matchingCategory = categories.find((category) => profile.interests.includes(category));
  if (matchingCategory) {
    return `${CATEGORY_META[matchingCategory].label} szerepel az érdeklődéseid között`;
  }
  return "Jól illeszkedik a jelenlegi szűrőkhöz";
}

function Logo() {
  return (
    <div className="grid size-9 place-items-center rounded-md bg-[#72d7ff] text-[#071115] shadow-[0_0_24px_rgba(114,215,255,0.22)]">
      <Send className="size-5" strokeWidth={2.4} aria-hidden="true" />
    </div>
  );
}

function FilterControls({
  profile,
  setProfile,
  query,
  setQuery,
  selectedCategories,
  selectedTopics,
  ageFilter,
  toggleCategory,
  toggleTopic,
  selectAllCategories,
  selectAllTopics,
  dateFilter,
  setDateFilter,
  customDate,
  customHour,
  customMinute,
  setCustomDate,
  setCustomHour,
  setCustomMinute,
  activateCustomTime,
  timeFilter,
  setTimeFilter,
  priceFilter,
  setPriceFilter,
  includeUnknownPrice,
  setIncludeUnknownPrice,
  includeDistant,
  setIncludeDistant,
  includePastToday,
  setIncludePastToday,
  languageFilter,
  setLanguageFilter,
  onSearch,
  setAgeFilter,
}: {
  profile: UserProfile;
  setProfile: (profile: UserProfile) => void;
  query: string;
  setQuery: (value: string) => void;
  selectedCategories: Set<EventCategory>;
  selectedTopics: Set<EventTopic>;
  ageFilter: AgeFilter;
  toggleCategory: (category: EventCategory) => void;
  toggleTopic: (topic: EventTopic) => void;
  selectAllCategories: () => void;
  selectAllTopics: () => void;
  dateFilter: DateFilter;
  setDateFilter: (filter: DateFilter) => void;
  customDate: string;
  customHour: number;
  customMinute: number;
  setCustomDate: (value: string) => void;
  setCustomHour: (value: number) => void;
  setCustomMinute: (value: number) => void;
  activateCustomTime: () => void;
  timeFilter: TimeFilter;
  setTimeFilter: (filter: TimeFilter) => void;
  priceFilter: PriceFilter;
  setPriceFilter: (filter: PriceFilter) => void;
  includeUnknownPrice: boolean;
  setIncludeUnknownPrice: (value: boolean) => void;
  includeDistant: boolean;
  setIncludeDistant: (value: boolean) => void;
  includePastToday: boolean;
  setIncludePastToday: (value: boolean) => void;
  languageFilter: LanguageFilter;
  setLanguageFilter: (value: LanguageFilter) => void;
  onSearch: () => void;
  setAgeFilter: (filter: AgeFilter) => void;
}) {
  const [preciseTimeOpen, setPreciseTimeOpen] = useState(dateFilter === "custom");
  const { year, month, day } = datePartsFromKey(customDate);
  const currentYear = new Date().getFullYear();
  const firstSelectableYear = Math.min(currentYear - 1, year);
  const lastSelectableYear = Math.max(currentYear + 4, year);

  function updateDate(next: Partial<{ year: number; month: number; day: number }>) {
    setCustomDate(dateKeyFromParts(next.year ?? year, next.month ?? month, next.day ?? day));
    activateCustomTime();
  }

  function togglePreciseTime() {
    const nextOpen = !preciseTimeOpen;
    setPreciseTimeOpen(nextOpen);
    if (nextOpen) activateCustomTime();
  }

  return (
    <div className="space-y-7">
      <section>
        <p className="filter-label text-center">Időpont</p>
        <div className="grid grid-cols-3 gap-2">
          {DATE_FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={dateFilter === item.id ? "filter-chip filter-chip-active" : "filter-chip"}
              onClick={() => {
                setPreciseTimeOpen(false);
                setDateFilter(item.id);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
        {dateFilter === "today" && (
          <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 text-xs text-white/72">
            <Checkbox
              checked={includePastToday}
              onCheckedChange={(checked) => setIncludePastToday(checked === true)}
              aria-label="A teljes mai kínálat, a lezajlott eventekkel együtt"
            />
            Teljes mai kínálat, lezajlott eventekkel
          </label>
        )}
        <button
          type="button"
          className={`precise-time-trigger ${dateFilter === "custom" ? "precise-time-trigger-active" : ""}`}
          onClick={togglePreciseTime}
          aria-expanded={preciseTimeOpen}
        >
          <span className="grid size-8 shrink-0 place-items-center rounded bg-white/[0.06] text-[#8ddfff]">
            <CalendarDays className="size-4" />
          </span>
          <span className="min-w-0 flex-1 text-left">
            <strong>Pontos idő</strong>
            <small>{formatPreciseDate(customDate, customHour, customMinute)}</small>
          </span>
          <ChevronDown className={`size-4 shrink-0 transition-transform ${preciseTimeOpen ? "rotate-180" : ""}`} />
        </button>
        {preciseTimeOpen && (
          <div className="precise-time-panel">
            <div className="precise-time-slider">
              <div><span>Év</span><strong>{year}</strong></div>
              <Slider
                min={firstSelectableYear}
                max={lastSelectableYear}
                step={1}
                value={[year]}
                onValueChange={([value]) => updateDate({ year: value })}
                aria-label="Év"
                aria-valuetext={`${year}. év`}
              />
            </div>
            <div className="precise-time-slider">
              <div><span>Hónap</span><strong>{month}</strong></div>
              <Slider
                min={1}
                max={12}
                step={1}
                value={[month]}
                onValueChange={([value]) => updateDate({ month: value })}
                aria-label="Hónap"
                aria-valuetext={`${month}. hónap`}
              />
            </div>
            <div className="precise-time-slider">
              <div><span>Nap</span><strong>{day}</strong></div>
              <Slider
                min={1}
                max={daysInMonth(year, month)}
                step={1}
                value={[day]}
                onValueChange={([value]) => updateDate({ day: value })}
                aria-label="Nap"
                aria-valuetext={`${day}. nap`}
              />
            </div>
            <div className="precise-time-clock-grid">
              <div className="precise-time-slider">
                <div><span>Óra</span><strong>{String(customHour).padStart(2, "0")}</strong></div>
                <Slider
                  min={0}
                  max={23}
                  step={1}
                  value={[customHour]}
                  onValueChange={([value]) => {
                    setCustomHour(value);
                    activateCustomTime();
                  }}
                  aria-label="Óra"
                  aria-valuetext={`${customHour} óra`}
                />
              </div>
              <div className="precise-time-slider">
                <div><span>Perc</span><strong>{String(customMinute).padStart(2, "0")}</strong></div>
                <Slider
                  min={0}
                  max={59}
                  step={1}
                  value={[customMinute]}
                  onValueChange={([value]) => {
                    setCustomMinute(value);
                    activateCustomTime();
                  }}
                  aria-label="Perc"
                  aria-valuetext={`${customMinute} perc`}
                />
              </div>
            </div>
            <p className="precise-time-note">Az ettől az időponttól kezdődő eventek jelennek meg.</p>
          </div>
        )}
      </section>

      <details className="filter-group" open>
        <summary>Téma és napszak <ChevronDown /></summary>
        <div className="space-y-7 pt-4">
      <section>
        <div className="mb-3 flex items-center justify-between">
          <p className="filter-label mb-0 flex-1 text-center">Eventtípus</p>
          <button
            type="button"
            className="text-xs text-white/62 transition hover:text-white"
            onClick={selectAllCategories}
          >
            Összes
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {(Object.entries(CATEGORY_META) as Array<
            [EventCategory, (typeof CATEGORY_META)[EventCategory]]
          >).map(([category, meta]) => (
            <label key={category} className="filter-option">
              <Checkbox
                checked={selectedCategories.has(category)}
                onCheckedChange={() => toggleCategory(category)}
                className="absolute left-2 border-white/30 data-[state=checked]:border-[#72d7ff] data-[state=checked]:bg-[#72d7ff] data-[state=checked]:text-[#071115]"
              />
              <span className="grid size-5 shrink-0 place-items-center" style={{ color: meta.color }}>
                <CategoryIcon category={category} className="size-4" />
              </span>
              <span>{meta.label}</span>
            </label>
          ))}
        </div>
        <label className="mt-3 block" htmlFor="custom-event-search">
          <span className="mb-1.5 block text-center text-xs font-semibold text-white/58">Saját eventtípus vagy kulcsszó</span>
          <span className="relative block">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/34" />
            <Input
              id="custom-event-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  onSearch();
                }
              }}
              placeholder="Pl. társasjáték, design, latin tánc"
              className="h-10 border-white/12 bg-white/[0.04] pl-9 pr-9 text-sm text-white placeholder:text-white/30"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center text-white/38 hover:text-white"
                aria-label="Egyéni keresés törlése"
              >
                <X className="size-4" />
              </button>
            )}
          </span>
        </label>
      </section>

      <section>
        <p className="filter-label text-center">Napszak</p>
        <div className="grid grid-cols-2 gap-2">
          {([
            ["all", "Bármely"],
            ["morning", "Délelőtt"],
            ["afternoon", "Délután"],
            ["evening", "Este"],
          ] as Array<[TimeFilter, string]>).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={timeFilter === value ? "filter-chip filter-chip-active" : "filter-chip"}
              onClick={() => setTimeFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </section>
        </div>
      </details>

      <details className="filter-group">
        <summary>Közönség és részletek <ChevronDown /></summary>
        <div className="space-y-7 pt-4">
      <section>
        <div className="mb-3 flex items-center justify-between">
          <p className="filter-label mb-0 flex-1 text-center">Korcsoport</p>
          <button
            type="button"
            className="text-xs text-white/62 transition hover:text-white"
            onClick={() => setAgeFilter("all")}
          >
            Összes
          </button>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {EVENT_AGE_GROUPS.map((group) => (
            <button
              key={group}
              type="button"
              className={ageFilter === group ? "filter-chip filter-chip-active" : "filter-chip"}
              aria-pressed={ageFilter === group}
              onClick={() => setAgeFilter(ageFilter === group ? "all" : group)}
            >
              {group}
            </button>
          ))}
        </div>
      </section>

      <section>
        <p className="filter-label text-center">Árinformáció</p>
        <div className="grid grid-cols-2 gap-2">
          {([
            ["all", "Bármely"],
            ["free", "Ingyenes"],
            ["known", "Ismert ár"],
            ["unknown", "Ismeretlen ár"],
          ] as Array<[PriceFilter, string]>).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={priceFilter === value ? "filter-chip filter-chip-active" : "filter-chip"}
              onClick={() => setPriceFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 text-xs text-white/72">
          <Checkbox
            checked={includeUnknownPrice}
            onCheckedChange={(checked) => setIncludeUnknownPrice(checked === true)}
            aria-label="Ismeretlen árú eventek megjelenítése az árkeret mellett"
          />
          Ismeretlen árúak is az árkeret mellett
        </label>
      </section>

      <section>
        <p className="filter-label text-center">Programnyelv</p>
        <div className="grid grid-cols-2 gap-2">
          {([
            ["all", "Bármely"],
            ["hu", "Magyar"],
            ["en", "Angol"],
            ["unknown", "Ismeretlen"],
          ] as Array<[LanguageFilter, string]>).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={languageFilter === value ? "filter-chip filter-chip-active" : "filter-chip"}
              aria-pressed={languageFilter === value}
              onClick={() => setLanguageFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <p className="filter-label mb-0 flex-1 text-center">Hangulat és cél</p>
          <button
            type="button"
            className="text-xs text-white/62 transition hover:text-white"
            onClick={selectAllTopics}
          >
            Összes
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {(Object.entries(TOPIC_META) as Array<
            [EventTopic, (typeof TOPIC_META)[EventTopic]]
          >).map(([topic, meta]) => (
            <label key={topic} className="filter-option">
              <Checkbox
                checked={selectedTopics.has(topic)}
                onCheckedChange={() => toggleTopic(topic)}
                className="absolute left-2 border-white/30 data-[state=checked]:border-[#72d7ff] data-[state=checked]:bg-[#72d7ff] data-[state=checked]:text-[#071115]"
              />
              <span className="option-color-dot size-2 shrink-0 rounded-full" style={colorStyle(meta.color)} />
              <span>{meta.label}</span>
            </label>
          ))}
        </div>
      </section>
        </div>
      </details>

      <details className="filter-group">
        <summary>Ár és távolság <ChevronDown /></summary>
        <div className="space-y-7 pt-4">
      <section>
        <div className="mb-3 flex items-center justify-between">
          <p className="filter-label mb-0">Maximális részvételi díj</p>
          <span className="text-sm font-semibold text-[#72d7ff]">
            {formatPrice(profile.maxPriceHuf)}
          </span>
        </div>
        <Slider
          min={0}
          max={15000}
          step={500}
          value={[profile.maxPriceHuf]}
          onValueChange={([maxPriceHuf]) => setProfile({ ...profile, maxPriceHuf })}
          aria-label="Maximális részvételi díj forintban"
          aria-valuetext={`${profile.maxPriceHuf.toLocaleString("hu-HU")} forint`}
          className="[&_[data-slot=slider-range]]:bg-[#72d7ff] [&_[data-slot=slider-thumb]]:border-[#72d7ff]"
        />
        <div className="mt-2 flex justify-between text-xs text-white/65">
          <span>Ingyenes</span>
          <span>15 000 Ft</span>
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <p className="filter-label mb-0">Keresési távolság</p>
          <span className="text-sm text-white/82">{profile.radiusKm} km</span>
        </div>
        <Slider
          min={2}
          max={20}
          step={1}
          value={[profile.radiusKm]}
          onValueChange={([radiusKm]) => setProfile({ ...profile, radiusKm })}
          aria-label="Keresési távolság kilométerben"
          aria-valuetext={`${profile.radiusKm} kilométer`}
          className="[&_[data-slot=slider-range]]:bg-[#8cbcff] [&_[data-slot=slider-thumb]]:border-[#8cbcff]"
        />
        <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 text-center text-xs leading-relaxed text-white/72">
          <Checkbox
            checked={includeDistant}
            onCheckedChange={(checked) => setIncludeDistant(checked === true)}
            aria-label="Távolabbi kiemelt ajánlatok megjelenítése"
          />
          Távolabbi kiemelt ajánlatok mutatása
        </label>
      </section>
        </div>
      </details>
    </div>
  );
}

function EventImage({ event, detail = false }: { event: EventItem; detail?: boolean }) {
  const [failedUrl, setFailedUrl] = useState<string>();
  const primaryCategory = getPrimaryEventCategory(event);
  const meta = CATEGORY_META[primaryCategory];

  if (event.imageUrl && event.imageUrl !== failedUrl) {
    return (
      // Event images come from the event's own structured source data.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={event.imageUrl}
        alt={`${event.title} – eventkép`}
        loading={detail ? "eager" : "lazy"}
        decoding="async"
        fetchPriority={detail ? "high" : "low"}
        referrerPolicy="no-referrer"
        className={detail ? "event-image event-image-detail" : "event-image"}
        onError={() => setFailedUrl(event.imageUrl)}
      />
    );
  }

  return (
    <div
      className={detail ? "event-image event-image-detail event-image-fallback" : "event-image event-image-fallback"}
      style={colorStyle(meta.color)}
      role="img"
      aria-label={`${meta.label} kategóriaborító; a forrás nem adott eventképet`}
    >
      <CategoryIcon category={primaryCategory} className="size-11" strokeWidth={1.7} />
      <span>{meta.label}</span>
      <small>A forrás nem adott képet</small>
    </div>
  );
}

function PriceStatus({
  event,
  className = "",
  detailed = false,
}: {
  event: EventItem;
  className?: string;
  detailed?: boolean;
}) {
  const { min, max } = getEventPriceBounds(event);
  const paidWithoutAmount = min === undefined && /\b(?:fizetős|belépődíj|jegyár|jegyek|ticket|admission fee)\b/i.test(
    `${event.title} ${event.description}`,
  );
  const priceStatus = getEventPriceStatus(event);
  const status = priceStatus === "free" ? "free" : priceStatus === "known" ? "paid" : "unknown";
  const hasRange = min !== undefined && max !== undefined && max > min;
  return (
    <div className={`price-summary ${className}`}>
      <div className={`price-status price-status-${status}`}>
        <CircleDollarSign className="size-3.5 shrink-0" />
        {hasRange ? (
          <span className="price-range">
            <span><small>Legolcsóbb</small>{formatPrice(min)}</span>
            <span className="price-range-separator" aria-hidden="true">–</span>
            <span><small>Legdrágább</small>{formatPrice(max)}</span>
          </span>
        ) : min === undefined ? (
          paidWithoutAmount || priceStatus === "paid_unknown"
            ? "Fizetős · az ár a forrásnál ellenőrizendő"
            : "Ár ismeretlen · nem számít ingyenesnek"
        ) : (
          formatPrice(min)
        )}
      </div>
      {event.priceNote && <p className="price-condition">{event.priceNote}</p>}
      {detailed && event.priceOptions && event.priceOptions.length > 0 && (
        <div className="price-options" aria-label="Jegytípusok és árfeltételek">
          {event.priceOptions.map((option) => (
            <div className="price-option" key={`${option.label}-${option.priceHuf}`}>
              <span>
                <strong>{option.label}</strong>
                {option.condition && <small>{option.condition}</small>}
              </span>
              <b>{formatPrice(option.priceHuf)}</b>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function normalizedEventTitle(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("hu-HU")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function likelySameEvent(left: EventItem, right: EventItem) {
  const leftTitle = normalizedEventTitle(left.title);
  const rightTitle = normalizedEventTitle(right.title);
  const titleMatch = leftTitle.length >= 8
    && rightTitle.length >= 8
    && (leftTitle.includes(rightTitle) || rightTitle.includes(leftTitle));
  const startsTogether = Math.abs(new Date(left.startAt).getTime() - new Date(right.startAt).getTime()) <= 30 * 60 * 1000;
  const nearby = Math.abs(left.lat - right.lat) <= 0.01 && Math.abs(left.lng - right.lng) <= 0.015;
  return titleMatch && startsTogether && nearby;
}

function mergeDuplicateEvent(stable: EventItem, live: EventItem): EventItem {
  const stablePrices = getEventPriceBounds(stable);
  const livePrices = getEventPriceBounds(live);
  const prices = [stablePrices.min, stablePrices.max, livePrices.min, livePrices.max]
    .filter((price): price is number => price !== undefined);
  const priceNotes = Array.from(new Set([stable.priceNote, live.priceNote].filter(Boolean)));
  const priceOptions = Array.from(new Map(
    [...(stable.priceOptions ?? []), ...(live.priceOptions ?? [])]
      .map((option) => [`${option.label}-${option.priceHuf}`, option]),
  ).values());
  return {
    ...stable,
    ...live,
    description: live.description.length >= stable.description.length ? live.description : stable.description,
    priceHuf: prices.length ? Math.min(...prices) : undefined,
    priceMaxHuf: prices.length ? Math.max(...prices) : undefined,
    priceNote: priceNotes.length ? priceNotes.join(" ") : undefined,
    priceOptions: priceOptions.length ? priceOptions : undefined,
  };
}

type EventCardProps = {
  event: EventItem;
  distance: number;
  score: number;
  selected: boolean;
  action?: EventAction;
  profile: UserProfile;
  aiReason?: string;
  referenceNow: number;
  isDistant: boolean;
  onSelect: () => void;
  onOpenDetails: () => void;
  onShare: () => void;
  onAction: (action?: EventAction) => void;
};

const EventCard = memo(function EventCard({
  event,
  distance,
  score,
  selected,
  action,
  profile,
  aiReason,
  referenceNow,
  isDistant,
  onSelect,
  onOpenDetails,
  onShare,
  onAction,
}: EventCardProps) {
  const date = formatEventDate(event.startAt, event.timeKnown !== false);
  const categories = getEventCategories(event);
  const topics = getEventTopics(event);

  return (
    <article
      id={`event-${event.id}`}
      className={`event-card ${selected ? "event-card-selected" : ""}`}
      onClick={() => {
        onSelect();
        onOpenDetails();
      }}
    >
      <EventImage event={event} />
      <div className="event-card-body">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              {categories.map((category) => {
                const meta = CATEGORY_META[category];
                return (
                  <Badge
                    key={category}
                    variant="outline"
                    title={meta.label}
                    className="category-badge gap-1 border-transparent px-2 py-0.5 text-[11px] font-bold"
                    style={colorStyle(meta.color)}
                  >
                    <CategoryIcon category={category} className="size-3" />
                    {meta.label}
                  </Badge>
                );
              })}
              {event.isLive ? (
                <span className="text-[11px] font-medium text-[#8ddfff]">Élő forrásból</span>
              ) : (
                event.isCurated && <span className="text-[11px] font-medium text-[#8ddfff]">Szerkesztett forrásból</span>
              )}
              <span className={`event-status event-status-${getEventTimingStatus(event, referenceNow)}`}>
                {timingStatusLabel(event, referenceNow)}
              </span>
            </div>
            <h2 className="text-[17px] font-semibold leading-snug text-white">{event.title}</h2>
          </div>
          <div className="score-dial" aria-label={`Ajánlási pontszám: ${score} per 100`} title={`Ajánlási pontszám: ${score}/100`}>
            {score}
          </div>
        </div>

        {topics.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {topics.map((topic) => (
              <span
                key={topic}
                className="rounded border border-white/12 bg-white/[0.035] px-1.5 py-0.5 text-[11px] text-white/68"
              >
                {TOPIC_META[topic].label}
              </span>
            ))}
          </div>
        )}
        <p className="event-card-description mt-3 line-clamp-2 text-sm leading-relaxed text-white/72">
          {event.description || "A forrás nem adott külön leírást ehhez az eventhez."}
        </p>
        <div className="mt-4 grid gap-2.5 text-xs text-white/72 sm:grid-cols-2">
          <span className="flex items-start gap-2">
            <CalendarDays className="mt-0.5 size-3.5 shrink-0 text-white/38" />
            <span className="capitalize">{date.day}</span>
          </span>
          <span className="flex items-start gap-2">
            <Clock3 className="mt-0.5 size-3.5 shrink-0 text-white/38" />
            <span>{formatEventTimeRange(event)}</span>
          </span>
          <span className="flex items-start gap-2 sm:col-span-2">
            <MapPin className="mt-0.5 size-3.5 shrink-0 text-white/38" />
            <span>{[event.venue, event.address, event.district ? `${event.district} kerület` : ""].filter(Boolean).join(" · ")}</span>
          </span>
          <PriceStatus event={event} className="sm:col-span-2" />
          <span className="flex min-w-0 items-start gap-2 sm:col-span-2">
            {getEventLocationStatus(event) === "verified"
              ? <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-[#8be7cf]" />
              : <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-[#f8d17f]" />}
            {event.sourceUrl ? (
              <a
                href={event.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="break-words text-[#8ddfff] hover:underline"
                onClick={(click) => click.stopPropagation()}
              >
                {event.source} · {getEventLocationStatus(event) === "verified" ? "ellenőrzött hely" : "hely ellenőrzésre vár"}
              </a>
            ) : (
              <span>{event.source} · {getEventLocationStatus(event) === "verified" ? "ellenőrzött hely" : "hely ellenőrzésre vár"}</span>
            )}
          </span>
        </div>

        <div className="mt-4 border-t border-white/[0.08] pt-3">
          <p className={`mb-3 text-xs leading-relaxed ${aiReason ? "text-[#8ddfff]" : "text-[#a9e9ff]"}`}>
            Ajánlási pontszám: {score}/100 · {aiReason ?? recommendationReason(event, profile, distance)} · {distance.toFixed(1)} km
            {isDistant ? " · Távolabbi ajánlat" : ""}
          </p>
          <div className="flex flex-wrap items-center gap-2" onClick={(click) => click.stopPropagation()}>
            <Button
              type="button"
              size="sm"
              variant={action === "saved" ? "default" : "outline"}
              className={
                action === "saved"
                  ? "bg-[#72d7ff] text-[#071115] hover:bg-[#94e2ff]"
                  : "border-white/12 bg-transparent text-white/70 hover:bg-white/8 hover:text-white"
              }
              onClick={() => onAction(action === "saved" ? undefined : "saved")}
            >
              <Bookmark className={action === "saved" ? "fill-current" : ""} />
              {action === "saved" ? "Mentve" : "Mentés"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={action === "going" ? "default" : "outline"}
              className={
                action === "going"
                  ? "bg-[#8cbcff] text-[#071115] hover:bg-[#a9ceff]"
                  : "border-white/12 bg-transparent text-white/70 hover:bg-white/8 hover:text-white"
              }
              onClick={() => onAction(action === "going" ? undefined : "going")}
            >
              <CheckCircle2 />
              {action === "going" ? "Megyek" : "Ott leszek"}
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              className="ml-auto text-white/58 hover:bg-white/8 hover:text-white"
              onClick={onShare}
              title="Eventlink megosztása"
            >
              <Share2 />
              <span className="sr-only">Eventlink megosztása</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-[#9ee5ff] hover:bg-[#72d7ff]/10 hover:text-white"
              onClick={onOpenDetails}
            >
              <Info />
              Részletek
            </Button>
          </div>
        </div>
      </div>
    </article>
  );
}, (previous, next) => (
  previous.event === next.event
  && previous.distance === next.distance
  && previous.score === next.score
  && previous.selected === next.selected
  && previous.action === next.action
  && previous.profile === next.profile
  && previous.aiReason === next.aiReason
  && previous.referenceNow === next.referenceNow
  && previous.isDistant === next.isDistant
));

function EventDetailDialog({
  event,
  distance,
  score,
  action,
  onClose,
  onAction,
  onShare,
  onReport,
  referenceNow,
}: {
  event?: EventItem;
  distance?: number;
  score?: number;
  action?: EventAction;
  onClose: () => void;
  onAction: (action?: EventAction) => void;
  onShare: () => void;
  onReport: () => void;
  referenceNow: number;
}) {
  return (
    <Dialog open={Boolean(event)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden border-white/14 bg-[#101719] p-0 text-white sm:max-w-3xl">
        {event && (
          <>
            <EventImage event={event} detail />
            <div
              className="scrollbar-thin min-h-0 touch-pan-y overflow-y-auto overscroll-contain px-5 pb-5 sm:px-7 sm:pb-7"
              aria-label="Görgethető eventrészletek"
              tabIndex={0}
            >
              <DialogHeader className="pt-5 text-left">
                <div className="flex flex-wrap items-center gap-2 pr-8">
                  {getEventCategories(event).map((category) => (
                    <span
                      key={category}
                      className="category-badge inline-flex items-center gap-1.5 rounded border border-transparent px-2 py-1 text-xs font-semibold"
                      style={colorStyle(CATEGORY_META[category].color)}
                    >
                      <CategoryIcon category={category} className="size-3.5" />
                      {CATEGORY_META[category].label}
                    </span>
                  ))}
                  <span className={`event-status event-status-${getEventTimingStatus(event, referenceNow)}`}>
                    {timingStatusLabel(event, referenceNow)}
                  </span>
                </div>
                <DialogTitle className="pr-8 text-2xl leading-tight">{event.title}</DialogTitle>
                <DialogDescription className="text-sm leading-relaxed text-white/68">
                  {event.description || "A forrás nem adott külön leírást ehhez az eventhez."}
                </DialogDescription>
              </DialogHeader>

              <dl className="mt-6 grid gap-x-6 gap-y-5 border-y border-white/[0.09] py-5 sm:grid-cols-2">
                <div>
                  <dt className="detail-label"><CalendarDays />Kezdés</dt>
                  <dd className="detail-value capitalize">{formatFullEventDate(event.startAt, event.timeKnown !== false)}</dd>
                </div>
                <div>
                  <dt className="detail-label"><Clock3 />Befejezés</dt>
                  <dd className="detail-value capitalize">{event.endAt ? formatFullEventDate(event.endAt, (event.endTimeKnown ?? event.timeKnown) !== false) : "Nincs megadva"}</dd>
                </div>
                <div>
                  <dt className="detail-label"><MapPin />Helyszín</dt>
                  <dd className="detail-value">{event.venue}</dd>
                  {(event.address || event.district) && (
                    <dd className="mt-1 text-sm text-white/65">{[event.address, event.district ? `${event.district} kerület` : ""].filter(Boolean).join(" · ")}</dd>
                  )}
                  {event.locationVerified && (
                    <dd className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#8be7cf]">
                      <CheckCircle2 className="size-3.5" /> Ellenőrzött koordináta
                    </dd>
                  )}
                  <dd className="mt-1 text-xs text-white/58">
                    {event.locationSource ?? (getEventLocationStatus(event) === "verified" ? "Forrásadat alapján ellenőrizve" : "Helyadat ellenőrzésre vár")}
                    {event.locationCheckedAt ? ` · ${new Intl.DateTimeFormat("hu-HU", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Budapest" }).format(event.locationCheckedAt)}` : ""}
                  </dd>
                </div>
                <div>
                  <dt className="detail-label"><WalletCards />Részvételi díj</dt>
                  <dd className="mt-2"><PriceStatus event={event} detailed /></dd>
                </div>
                <div>
                  <dt className="detail-label"><Navigation />Távolság</dt>
                  <dd className="detail-value">{distance === undefined ? "Nem számítható" : `${distance.toFixed(1)} km a kiindulóponttól`}</dd>
                </div>
                <div>
                  <dt className="detail-label"><Sparkles />Egyezés</dt>
                  <dd className="detail-value">{score === undefined ? "Nincs rangsorolva" : `Ajánlási pontszám: ${score}/100`}</dd>
                  <dd className="mt-1 text-xs text-white/65">Ez a személyes relevancia, nem az adat ellenőrzöttsége.</dd>
                </div>
                <div>
                  <dt className="detail-label"><Info />Programjellemzők</dt>
                  <dd className="detail-value">{event.occurrenceType === "recurring" ? "Ismétlődő" : event.occurrenceType === "multi_day" ? "Többnapos" : event.occurrenceType === "opening_hours" ? "Nyitvatartás szerint" : "Egyszeri"} · {LANGUAGE_LABELS[event.language ?? "unknown"]}</dd>
                  {event.recurrenceLabel && <dd className="mt-1 text-xs leading-relaxed text-white/65">{event.recurrenceLabel}</dd>}
                </div>
              </dl>

              {getEventTopics(event).length > 0 && (
                <div className="mt-5">
                  <p className="detail-label">Hangulat és cél</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {getEventTopics(event).map((topic) => (
                      <span key={topic} className="rounded border border-white/12 bg-white/[0.04] px-2.5 py-1 text-sm text-white/72">
                        {TOPIC_META[topic].label}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-white/[0.09] pt-5">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold uppercase text-white/65">Forrás</p>
                  <p className="mt-1 break-words text-sm text-white/74">{event.source}</p>
                  {event.sourceConfidence !== undefined && (
                    <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-[#9ee5ff]">
                      <CheckCircle2 className="size-3.5" />
                      {event.sourceConfidence}% forrásegyezés
                    </p>
                  )}
                  <p className="mt-1 text-xs text-white/65">
                    Adatállapot: {event.verificationStatus === "verified" ? "ellenőrzött" : event.verificationStatus === "rejected" ? "elutasított" : "részben ellenőrzött"}
                    {event.verifiedAt ? ` · utoljára ${new Intl.DateTimeFormat("hu-HU", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Budapest" }).format(event.verifiedAt)}` : ""}
                  </p>
                  {event.evidenceSources && event.evidenceSources.length > 1 && (
                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                      {event.evidenceSources.map((evidence) => (
                        <a
                          key={evidence.url}
                          href={evidence.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs text-[#8ddfff] hover:underline"
                          title={evidence.matchedFields?.length ? `Egyezés: ${evidence.matchedFields.join(", ")}` : undefined}
                        >
                          {evidence.label}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
                {event.sourceUrl && (
                  <Button asChild className="bg-[#72d7ff] text-[#071115] hover:bg-[#94e2ff]">
                    <a href={event.sourceUrl} target="_blank" rel="noreferrer">
                      <ExternalLink />
                      Eredeti oldal
                    </a>
                  </Button>
                )}
              </div>

              <DialogFooter className="mt-5 flex-row justify-start sm:justify-start">
                <Button
                  variant="outline"
                  className="border-white/14 bg-transparent text-white"
                  onClick={() => downloadCalendarEvent(event)}
                >
                  <CalendarPlus />
                  Naptárba
                </Button>
                {getEventLocationStatus(event) === "verified" && (
                  <Button asChild variant="outline" className="border-white/14 bg-transparent text-white">
                    <a
                      href={`https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=;${event.lat}%2C${event.lng}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <Route />
                      Útvonal
                    </a>
                  </Button>
                )}
                {(event.registrationUrl || event.sourceUrl) && (
                  <Button asChild className="bg-[#72d7ff] text-[#071115] hover:bg-[#94e2ff]">
                    <a href={event.registrationUrl ?? event.sourceUrl} target="_blank" rel="noreferrer">
                      <Ticket />
                      Jegyek / Regisztráció
                    </a>
                  </Button>
                )}
                <Button
                  variant="outline"
                  className="border-white/14 bg-transparent text-white"
                  onClick={onShare}
                >
                  <Share2 />
                  Link megosztása
                </Button>
                <Button
                  variant={action === "saved" ? "default" : "outline"}
                  className={action === "saved" ? "bg-[#72d7ff] text-[#071115]" : "border-white/14 bg-transparent text-white"}
                  onClick={() => onAction(action === "saved" ? undefined : "saved")}
                >
                  <Bookmark className={action === "saved" ? "fill-current" : ""} />
                  Mentés
                </Button>
                <Button
                  variant={action === "going" ? "default" : "outline"}
                  className={action === "going" ? "bg-[#8cbcff] text-[#071115]" : "border-white/14 bg-transparent text-white"}
                  onClick={() => onAction(action === "going" ? undefined : "going")}
                >
                  <CheckCircle2 />
                  Ott leszek
                </Button>
                <Button
                  variant="ghost"
                  className="text-[#ffb3ad] hover:bg-[#ff7a70]/10 hover:text-white"
                  onClick={onReport}
                >
                  <Flag />
                  Hibás adat jelentése
                </Button>
              </DialogFooter>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ReportEventDialog({ event, onClose }: { event?: EventItem; onClose: () => void }) {
  const [reason, setReason] = useState("location");
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);

  async function submit() {
    if (!event) return;
    setSending(true);
    try {
      const response = await fetch("/api/events/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event, reason, note }),
      });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "A hibajelentés nem küldhető el.");
      toast.success("Köszönjük, a jelentés ellenőrzési sorba került.");
      setNote("");
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "A hibajelentés nem küldhető el.");
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog open={Boolean(event)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="border-white/14 bg-[#11191d] text-white sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Hibás adat jelentése</DialogTitle>
          <DialogDescription className="text-white/65">
            A jelentés nem módosítja azonnal az eventet; ellenőrzésre jelöli a forrásadatot.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <label htmlFor="report-reason" className="filter-label">Mi hibás?</label>
            <Select value={reason} onValueChange={setReason}>
              <SelectTrigger id="report-reason" className="w-full border-white/14 bg-white/[0.04] text-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="border-white/10 bg-[#171d1f] text-white">
                <SelectItem value="location">Helyszín</SelectItem>
                <SelectItem value="time">Időpont</SelectItem>
                <SelectItem value="price">Ár</SelectItem>
                <SelectItem value="category">Eventtípus</SelectItem>
                <SelectItem value="closed">Elmaradt vagy megszűnt</SelectItem>
                <SelectItem value="other">Egyéb</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <label htmlFor="report-note" className="filter-label">Megjegyzés</label>
            <Textarea
              id="report-note"
              value={note}
              onChange={(changeEvent) => setNote(changeEvent.target.value)}
              maxLength={800}
              placeholder="Írd le röviden, mit találtál hibásnak."
              className="min-h-28 border-white/14 bg-white/[0.04] text-white"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" className="text-white/70" onClick={onClose}>Mégse</Button>
          <Button disabled={sending} className="bg-[#72d7ff] text-[#071115]" onClick={() => void submit()}>
            {sending ? <LoaderCircle className="animate-spin" /> : <Flag />}
            Jelentés elküldése
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ProgramritmusApp({
  initialEvents,
  referenceNow,
  initialDetailId,
}: {
  initialEvents: EventItem[];
  referenceNow: number;
  initialDetailId?: string;
}) {
  const layoutGroupRef = useGroupRef();
  const eventListRef = useRef<HTMLDivElement>(null);
  const pendingListJumpRef = useRef<string | undefined>(undefined);
  const refreshAbortRef = useRef<AbortController | undefined>(undefined);
  const refreshSequenceRef = useRef(0);
  const [events, setEvents] = useState(initialEvents);
  const [profile, setProfile] = useState(DEFAULT_PROFILE);
  const [locationInput, setLocationInput] = useState(profile.homeLocation);
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [dateFilter, setDateFilter] = useState<DateFilter>("all");
  const [customDate, setCustomDate] = useState(() => budapestDateKey(referenceNow));
  const [customHour, setCustomHour] = useState(() => budapestClock(referenceNow).hour);
  const [customMinute, setCustomMinute] = useState(() => budapestClock(referenceNow).minute);
  const [timeFilter, setTimeFilter] = useState<TimeFilter>("all");
  const [priceFilter, setPriceFilter] = useState<PriceFilter>("all");
  const [includeUnknownPrice, setIncludeUnknownPrice] = useState(true);
  const [includeDistant, setIncludeDistant] = useState(false);
  const [includePastToday, setIncludePastToday] = useState(false);
  const [languageFilter, setLanguageFilter] = useState<LanguageFilter>("all");
  const [ageFilter, setAgeFilter] = useState<AgeFilter>("all");
  const [resultMode, setResultMode] = useState<ResultMode>("recommended");
  const [sortMode, setSortMode] = useState<SortMode>("score");
  const [selectedId, setSelectedId] = useState<string>();
  const [detailId, setDetailId] = useState<string | undefined>(initialDetailId);
  const [reportId, setReportId] = useState<string>();
  const [actions, setActions] = useState<Record<string, EventAction>>({});
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [storageAvailable, setStorageAvailable] = useState(false);
  const [storageIdentity, setStorageIdentity] = useState<StorageIdentity>({ kind: "session", label: "Ideiglenes vendégmunkamenet" });
  const [aiRanking, setAiRanking] = useState<AiRanking>({});
  const [aiSummary, setAiSummary] = useState("");
  const [aiContextKey, setAiContextKey] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [recommendationPrompt, setRecommendationPrompt] = useState("");
  const [profileOpen, setProfileOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [viewOpen, setViewOpen] = useState(false);
  const [viewDensity, setViewDensity] = useState<ViewDensity>("comfortable");
  const [layoutPreset, setLayoutPreset] = useState<LayoutPreset>("balanced");
  const [isDesktop, setIsDesktop] = useState(false);
  const [locationPromptOpen, setLocationPromptOpen] = useState(false);
  const [locationLoading, setLocationLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshState, setRefreshState] = useState<RefreshState>("idle");
  const [refreshStatus, setRefreshStatus] = useState("A következő 30 nap automatikus betöltése");
  const [customInterestInput, setCustomInterestInput] = useState("");
  const [mapBounds, setMapBounds] = useState<MapBounds>();
  const [mapZoom, setMapZoom] = useState(12);
  const [visibleEventLimit, setVisibleEventLimit] = useState(60);
  const [mobileView, setMobileView] = useState<MobileView>(initialDetailId ? "list" : "map");
  const [selectedCategories, setSelectedCategories] = useState<Set<EventCategory>>(
    () => new Set(Object.keys(CATEGORY_META) as EventCategory[]),
  );
  const [selectedTopics, setSelectedTopics] = useState<Set<EventTopic>>(
    () => new Set(Object.keys(TOPIC_META) as EventTopic[]),
  );

  const refreshEvents = useCallback(async (
    filter: DateFilter,
    force = false,
    quiet = false,
    dateKey?: string,
  ) => {
    refreshAbortRef.current?.abort();
    const controller = new AbortController();
    refreshAbortRef.current = controller;
    const sequence = refreshSequenceRef.current + 1;
    refreshSequenceRef.current = sequence;
    setRefreshing(true);
    setRefreshState("loading");
    setRefreshStatus(filter === "all" ? "A következő 30 nap frissítése…" : "Források frissítése…");
    try {
      const response = await fetch("/api/events/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          dateFilter: filter,
          dateKey: filter === "custom" ? dateKey : undefined,
          regionId: ACTIVE_REGION.id,
          force,
        }),
      });
      const payload = await response.json() as {
        events?: EventItem[];
        fetchedAt?: number;
        sourceCount?: number;
        warnings?: string[];
        cached?: boolean;
        status?: "success" | "partial" | "stale";
        error?: string;
      };
      if (!response.ok || !payload.events) throw new Error(payload.error ?? "A frissítés nem sikerült.");
      if (sequence !== refreshSequenceRef.current) return;
      setEvents((current) => {
        const stableEvents = current.filter((event) => !event.isLive);
        const merged = new Map(stableEvents.map((event) => [event.id, event]));
        payload.events?.forEach((event) => {
          const duplicate = stableEvents.find((stable) => likelySameEvent(stable, event));
          if (duplicate) {
            merged.delete(duplicate.id);
            merged.set(event.id, mergeDuplicateEvent(duplicate, event));
          } else {
            merged.set(event.id, event);
          }
        });
        return Array.from(merged.values());
      });
      const sourceCount = payload.sourceCount ?? 1;
      const fetchedAt = payload.fetchedAt
        ? new Intl.DateTimeFormat("hu-HU", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Budapest" }).format(payload.fetchedAt)
        : undefined;
      setRefreshState(payload.status ?? (payload.warnings?.length ? "partial" : "success"));
      setRefreshStatus(`${payload.events.length} friss event · ${sourceCount} forrás${fetchedAt ? ` · ${fetchedAt}` : ""}`);
      if (!quiet) {
        toast.success(`${payload.events.length} valódi event frissítve.`);
        if (payload.warnings?.[0]) toast.info(payload.warnings[0]);
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      if (sequence !== refreshSequenceRef.current) return;
      setRefreshState("error");
      setRefreshStatus("A korábbi találatok maradtak a térképen");
      if (!quiet) toast.error(error instanceof Error ? error.message : "A frissítés nem sikerült.");
    } finally {
      if (sequence === refreshSequenceRef.current) setRefreshing(false);
    }
  }, []);

  useEffect(() => () => refreshAbortRef.current?.abort(), []);

  useEffect(() => {
    let active = true;
    ensureVisitorSession();
    fetch("/api/state")
      .then(async (response) => {
        if (!response.ok) throw new Error("state");
        return response.json() as Promise<{
          available: boolean;
          profile: UserProfile | null;
          actions: Record<string, EventAction>;
          history: HistoryEntry[];
          events: EventItem[];
          savedEvents: EventItem[];
          identity?: StorageIdentity;
        }>;
      })
      .then((payload) => {
        if (!active) return;
        setStorageAvailable(payload.available);
        setActions(payload.actions ?? {});
        setHistory(payload.history ?? []);
        if (payload.identity) setStorageIdentity(payload.identity);
        if (payload.profile) {
          setProfile({
            ...DEFAULT_PROFILE,
            ...payload.profile,
            interests: Array.from(new Set((payload.profile.interests ?? [])
              .map((interest) => String(interest) === "other" ? "leisure" : interest)
              .filter((interest): interest is EventCategory => interest in CATEGORY_META))),
            topicInterests: payload.profile.topicInterests ?? [],
            customInterests: payload.profile.customInterests ?? [],
          });
          setLocationInput(payload.profile.homeLocation);
        }
        if (payload.events?.length || payload.savedEvents?.length) {
          setEvents((current) => {
            const withoutImported = current.filter((event) => !event.id.startsWith("import-"));
            return Array.from(new Map([
              ...withoutImported,
              ...(payload.events ?? []),
              ...(payload.savedEvents ?? []),
            ].map((event) => [event.id, event])).values());
          });
        }
      })
      .catch(() => {
        if (active) setStorageAvailable(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => void refreshEvents("all", false, true), 0);
    return () => window.clearTimeout(timeout);
  }, [refreshEvents]);

  useEffect(() => {
    if (dateFilter !== "custom" || !isDateKey(customDate)) return;
    const timeout = window.setTimeout(
      () => void refreshEvents("custom", false, true, customDate),
      350,
    );
    return () => window.clearTimeout(timeout);
  }, [customDate, dateFilter, refreshEvents]);

  useEffect(() => {
    const applyUrlState = () => {
      const parameters = new URLSearchParams(window.location.search);
      const pathEvent = window.location.pathname.match(/^\/events\/([^/]+)\/?$/)?.[1];
      const sharedEventId = pathEvent ? decodeURIComponent(pathEvent) : parameters.get("event");
      setDetailId(sharedEventId?.slice(0, 180));
      const sharedDate = parameters.get("date");
      const sharedWhen = parameters.get("when");
      const sharedPrice = parameters.get("price");
      const sharedLanguage = parameters.get("lang");
      const sharedCategories = parameters.get("categories")?.split(",").filter((category): category is EventCategory => category in CATEGORY_META);
      const sharedQuery = parameters.get("q");
      if (sharedQuery) setQuery(sharedQuery.slice(0, 200));
      if (isDateKey(sharedDate)) {
        setCustomDate(sharedDate);
        setDateFilter("custom");
      } else if (sharedWhen && DATE_FILTERS.some((item) => item.id === sharedWhen)) {
        setDateFilter(sharedWhen as DateFilter);
      }
      if (["all", "free", "known", "unknown"].includes(sharedPrice ?? "")) setPriceFilter(sharedPrice as PriceFilter);
      if (["all", "hu", "en", "de", "other", "unknown"].includes(sharedLanguage ?? "")) setLanguageFilter(sharedLanguage as LanguageFilter);
      if (sharedCategories?.length) setSelectedCategories(new Set(sharedCategories));
    };
    const timeout = window.setTimeout(applyUrlState, 0);
    window.addEventListener("popstate", applyUrlState);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener("popstate", applyUrlState);
    };
  }, []);

  useEffect(() => {
    if (
      window.localStorage.getItem("3ventr-location-choice") ||
      window.localStorage.getItem("programritmus-location-choice")
    ) return;
    const timeout = window.setTimeout(() => setLocationPromptOpen(true), 0);
    return () => window.clearTimeout(timeout);
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const update = () => setIsDesktop(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const saved = window.localStorage.getItem("3ventr-view-density");
    if (saved === "compact" || saved === "comfortable" || saved === "large") {
      const timeout = window.setTimeout(() => setViewDensity(saved), 0);
      return () => window.clearTimeout(timeout);
    }
  }, []);

  const currentAiContextKey = useMemo(() => JSON.stringify({
    query: deferredQuery,
    recommendationPrompt,
    dateFilter,
    customDate,
    customHour,
    customMinute,
    timeFilter,
    priceFilter,
    includeUnknownPrice,
    includeDistant,
    includePastToday,
    languageFilter,
    ageFilter,
    resultMode,
    mapBounds,
    profile,
    categories: Array.from(selectedCategories).sort(),
    topics: Array.from(selectedTopics).sort(),
  }), [ageFilter, customDate, customHour, customMinute, dateFilter, deferredQuery, includeDistant, includePastToday, includeUnknownPrice, languageFilter, mapBounds, priceFilter, profile, recommendationPrompt, resultMode, selectedCategories, selectedTopics, timeFilter]);

  const activeAiRanking = useMemo(
    () => aiContextKey === currentAiContextKey ? aiRanking : {},
    [aiContextKey, aiRanking, currentAiContextKey],
  );
  const activeAiSummary = aiContextKey === currentAiContextKey ? aiSummary : "";

  const queryIntent = useMemo(() => parseEventQueryIntent(deferredQuery), [deferredQuery]);
  const effectiveDateFilter = queryIntent.dateFilter ?? dateFilter;
  const effectiveRadiusKm = queryIntent.radiusKm ?? profile.radiusKm;
  const effectiveMaxPriceHuf = queryIntent.maxPriceHuf ?? profile.maxPriceHuf;

  const citywideBrowseEvents = useMemo(() => {
    const allTopicsSelected = selectedTopics.size === Object.keys(TOPIC_META).length;
    return events.filter((event) => {
      const categories = getEventCategories(event);
      const topics = getEventTopics(event);
      const hour = eventHour(event.startAt);
      const minuteParts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Europe/Budapest",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).formatToParts(new Date(event.startAt));
      const minuteRecord = Object.fromEntries(minuteParts.map((part) => [part.type, part.value]));
      const startMinutes = Number(minuteRecord.hour ?? 0) * 60 + Number(minuteRecord.minute ?? 0);
      const modeMatch = resultMode === "recommended"
        || (resultMode === "saved" && actions[event.id] === "saved")
        || (resultMode === "going" && actions[event.id] === "going");
      const selectedTimeFilter = queryIntent.timeFilter ?? timeFilter;
      const timeMatch = (queryIntent.afterMinutes === undefined || (
        event.timeKnown !== false && startMinutes >= queryIntent.afterMinutes
      )) && (selectedTimeFilter === "all" || (
        event.timeKnown !== false && (
          (selectedTimeFilter === "morning" && hour < 12)
          || (selectedTimeFilter === "afternoon" && hour >= 12 && hour < 18)
          || (selectedTimeFilter === "evening" && hour >= 18)
        )
      ));
      const priceStatus = getEventPriceStatus(event);
      const priceBounds = getEventPriceBounds(event);
      const selectedPriceFilter = queryIntent.freeOnly ? "free" : priceFilter;
      const priceInfoMatch = selectedPriceFilter === "all"
        || (selectedPriceFilter === "free" && priceStatus === "free")
        || (selectedPriceFilter === "known" && (priceStatus === "free" || priceStatus === "known"))
        || (selectedPriceFilter === "unknown" && (priceStatus === "unknown" || priceStatus === "paid_unknown"));
      const unknownPriceAllowed = !["unknown", "paid_unknown"].includes(priceStatus) || includeUnknownPrice || selectedPriceFilter === "unknown";
      const budgetMatch = priceBounds.min === undefined ? unknownPriceAllowed : priceBounds.min <= effectiveMaxPriceHuf;
      const ageMatch = ageFilter === "all" || getEventAgeGroups(event).includes(ageFilter);
      const searchable = eventSearchText(event);
      const queryMatch = semanticRelevance(queryIntent.searchText, {
        text: searchable,
        categories,
        topics,
        priceHuf: event.priceHuf,
      }).matches;
      const distance = haversineKm(profile.homeLat, profile.homeLng, event.lat, event.lng);
      const distanceMatch = distance <= effectiveRadiusKm || includeDistant;
      const queryCategoryMatch = !queryIntent.category || categories.includes(queryIntent.category);
      const selectedLanguage = queryIntent.language ?? languageFilter;
      const languageMatch = selectedLanguage === "all" || (event.language ?? "unknown") === selectedLanguage;
      const timingStatus = getEventTimingStatus(event, referenceNow);
      const availabilityMatch = resultMode !== "recommended"
        || timingStatus !== "past"
        || (effectiveDateFilter === "today" && includePastToday);
      return modeMatch
        && getEventLocationStatus(event) === "verified"
        && categories.some((category) => selectedCategories.has(category))
        && queryCategoryMatch
        && (allTopicsSelected || topics.some((topic) => selectedTopics.has(topic)))
        && eventMatchesDateFilter(event.startAt, event.endAt, effectiveDateFilter, referenceNow, customDate)
        && (effectiveDateFilter !== "custom" || eventMatchesPreciseTime(
          event.startAt,
          event.endAt,
          event.timeKnown !== false,
          customDate,
          customHour,
          customMinute,
        ))
        && timeMatch
        && priceInfoMatch
        && budgetMatch
        && ageMatch
        && languageMatch
        && distanceMatch
        && availabilityMatch
        && queryMatch;
    });
  }, [actions, ageFilter, customDate, customHour, customMinute, effectiveDateFilter, effectiveMaxPriceHuf, effectiveRadiusKm, events, includeDistant, includePastToday, includeUnknownPrice, languageFilter, priceFilter, profile.homeLat, profile.homeLng, queryIntent, referenceNow, resultMode, selectedCategories, selectedTopics, timeFilter]);

  const spatialBrowseEvents = useMemo(() => {
    const latitudeBandSize = 0.006;
    return [...citywideBrowseEvents].sort((left, right) => {
      const leftBand = Math.floor((ACTIVE_REGION.bounds.north - left.lat) / latitudeBandSize);
      const rightBand = Math.floor((ACTIVE_REGION.bounds.north - right.lat) / latitudeBandSize);
      return leftBand - rightBand
        || left.lng - right.lng
        || right.lat - left.lat
        || left.startAt.localeCompare(right.startAt)
        || left.id.localeCompare(right.id);
    });
  }, [citywideBrowseEvents]);

  const spatialBrowseIndex = spatialBrowseEvents.findIndex((event) => event.id === selectedId);
  const selectedBrowseEvent = selectedId
    ? citywideBrowseEvents.find((event) => event.id === selectedId)
    : undefined;

  const scoredEvents = useMemo(() => {
    return citywideBrowseEvents
      .filter((event) => !mapBounds || (
          event.lat <= mapBounds.north &&
          event.lat >= mapBounds.south &&
          event.lng <= mapBounds.east &&
          event.lng >= mapBounds.west
        ))
      .map((event) => ({
        event,
        ...scoreEvent(event, profile, deferredQuery, actions, referenceNow),
      }));
  }, [actions, citywideBrowseEvents, deferredQuery, mapBounds, profile, referenceNow]);

  const rankedEvents = useMemo(() => {
    return scoredEvents
      .map((item) => ({
        ...item,
        score: activeAiRanking[item.event.id]?.score ?? item.score,
        aiReason: activeAiRanking[item.event.id]?.reason,
      }))
      .sort((a, b) => {
        const availabilityOrder = Number(getEventTimingStatus(a.event, referenceNow) === "past")
          - Number(getEventTimingStatus(b.event, referenceNow) === "past");
        if (availabilityOrder) return availabilityOrder;
        if (sortMode === "date") return a.event.startAt.localeCompare(b.event.startAt);
        if (sortMode === "distance") return a.distance - b.distance;
        return b.score - a.score || a.event.startAt.localeCompare(b.event.startAt);
      });
  }, [activeAiRanking, referenceNow, scoredEvents, sortMode]);

  const visibleRankedEvents = rankedEvents.slice(0, visibleEventLimit);

  useLayoutEffect(() => {
    if (!selectedId || pendingListJumpRef.current !== selectedId) return;
    const list = eventListRef.current;
    const card = document.getElementById(`event-${selectedId}`);
    if (!list || !card || !list.contains(card)) return;
    const listRect = list.getBoundingClientRect();
    const anchor = card.querySelector("h2") ?? card;
    const anchorRect = anchor.getBoundingClientRect();
    const targetTop = list.scrollTop + anchorRect.top - listRect.top - 12;
    list.scrollTop = Math.max(0, targetTop);
    pendingListJumpRef.current = undefined;
  }, [rankedEvents, selectedId]);

  const detailedResult = useMemo(() => {
    const ranked = rankedEvents.find(({ event }) => event.id === detailId);
    if (ranked) return ranked;
    const event = events.find((item) => item.id === detailId);
    return event ? { event, ...scoreEvent(event, profile, deferredQuery, actions, referenceNow) } : undefined;
  }, [actions, deferredQuery, detailId, events, profile, rankedEvents, referenceNow]);

  function toggleCategory(category: EventCategory) {
    setSelectedCategories((current) => {
      const next = new Set(current);
      if (next.has(category)) next.delete(category);
      else next.add(category);
      return next;
    });
  }

  function toggleTopic(topic: EventTopic) {
    setSelectedTopics((current) => {
      const next = new Set(current);
      if (next.has(topic)) next.delete(topic);
      else next.add(topic);
      return next;
    });
  }

  function applySearchIntent(value = query) {
    const intent = parseEventQueryIntent(value);
    if (intent.dateFilter) {
      setDateFilter(intent.dateFilter);
      void refreshEvents(intent.dateFilter, false, true);
    }
    if (intent.timeFilter) setTimeFilter(intent.timeFilter);
    if (intent.freeOnly) setPriceFilter("free");
    if (intent.maxPriceHuf !== undefined) {
      setProfile((current) => ({ ...current, maxPriceHuf: Math.min(100_000, intent.maxPriceHuf as number) }));
    }
    if (intent.radiusKm !== undefined) {
      setProfile((current) => ({ ...current, radiusKm: Math.max(1, Math.min(100, intent.radiusKm as number)) }));
    }
    if (intent.category) setSelectedCategories(new Set([intent.category]));
    if (intent.language) setLanguageFilter(intent.language);
    setSelectedId(undefined);
    setDetailId(undefined);
  }

  function changeDateFilter(filter: DateFilter) {
    setDateFilter(filter);
    setSelectedId(undefined);
    setDetailId(undefined);
    if (filter !== "custom") void refreshEvents(filter, false, true);
  }

  function changeAgeFilter(filter: AgeFilter) {
    setAgeFilter(filter);
    setSelectedId(undefined);
    setDetailId(undefined);
  }

  function activateCustomTime() {
    setDateFilter("custom");
    setSelectedId(undefined);
    setDetailId(undefined);
  }

  const handleMapViewChange = useCallback((bounds: MapBounds, zoom: number) => {
    startTransition(() => {
      setMapBounds(bounds);
      setMapZoom(zoom);
    });
  }, []);

  const eventMapCenter = useMemo<[number, number]>(
    () => [profile.homeLng, profile.homeLat],
    [profile.homeLat, profile.homeLng],
  );

  function adoptLocation(label: string, lat: number, lng: number, choice: "address" | "geolocation") {
    setProfile((current) => ({
      ...current,
      homeLocation: label,
      homeLat: lat,
      homeLng: lng,
    }));
    setLocationInput(label);
    setMapBounds(undefined);
    setSelectedId(undefined);
    setDetailId(undefined);
    window.localStorage.setItem("3ventr-location-choice", choice);
    setLocationPromptOpen(false);
    toast.success("Az eventajánlásokat az új hely köré rendeztem.");
  }

  async function applyLocation() {
    const requestedLocation = locationInput.trim();
    if (requestedLocation.length < 3) {
      toast.error("Adj meg egy budapesti címet vagy kerületet.");
      return;
    }
    const match = resolveLocation(locationInput);
    if (match) {
      adoptLocation(match.label, match.lat, match.lng, "address");
      return;
    }

    setLocationLoading(true);
    try {
      const response = await fetch("/api/geocode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: requestedLocation, regionId: ACTIVE_REGION.id }),
      });
      const payload = (await response.json()) as {
        lat?: number;
        lng?: number;
        label?: string;
        error?: string;
      };
      if (!response.ok || !Number.isFinite(payload.lat) || !Number.isFinite(payload.lng)) {
        throw new Error(payload.error ?? "Nem találtunk ilyen budapesti helyet.");
      }
      const label = payload.label?.split(",").slice(0, 3).join(",") || requestedLocation;
      adoptLocation(label, payload.lat as number, payload.lng as number, "address");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "A cím most nem kereshető meg.");
    } finally {
      setLocationLoading(false);
    }
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      toast.error("Ez a böngésző nem támogatja a helymeghatározást.");
      return;
    }
    setLocationLoading(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        adoptLocation(
          "Mostani tartózkodási hely",
          position.coords.latitude,
          position.coords.longitude,
          "geolocation",
        );
        setLocationLoading(false);
      },
      () => {
        setLocationLoading(false);
        toast.error("A helyzetedhez nem kaptunk hozzáférést. Címet továbbra is megadhatsz.");
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 300_000 },
    );
  }

  function dismissLocationPrompt() {
    window.localStorage.setItem("3ventr-location-choice", "later");
    setLocationPromptOpen(false);
  }

  const selectFromMap = useCallback((id: string) => {
    const resultIndex = rankedEvents.findIndex(({ event }) => event.id === id);
    if (resultIndex >= 0) setVisibleEventLimit((current) => Math.max(current, resultIndex + 1));
    pendingListJumpRef.current = id;
    setSelectedId(id);
    if (!window.matchMedia("(min-width: 1024px)").matches) setMobileView("list");
  }, [rankedEvents]);

  const openDetails = useCallback((id: string) => {
    setSelectedId(id);
    setDetailId(id);
    const nextPath = `/events/${encodeURIComponent(id)}`;
    if (window.location.pathname !== nextPath) window.history.pushState({ eventId: id }, "", nextPath);
  }, []);

  const closeDetails = useCallback(() => {
    setDetailId(undefined);
    if (/^\/events\//.test(window.location.pathname)) {
      if (window.history.state?.eventId) window.history.back();
      else window.history.replaceState({}, "", "/");
    } else {
      const url = new URL(window.location.href);
      if (url.searchParams.has("event")) {
        url.searchParams.delete("event");
        window.history.replaceState({}, "", `${url.pathname}${url.search}`);
      }
    }
  }, []);

  const openFromMap = useCallback((id: string) => {
    openDetails(id);
  }, [openDetails]);

  function browseSpatialEvent(direction: -1 | 1) {
    if (!spatialBrowseEvents.length) return;
    const nextIndex = spatialBrowseIndex < 0
      ? direction > 0 ? 0 : spatialBrowseEvents.length - 1
      : (spatialBrowseIndex + direction + spatialBrowseEvents.length) % spatialBrowseEvents.length;
    selectFromMap(spatialBrowseEvents[nextIndex].id);
  }

  async function shareLink(title: string, url: string, text: string) {
    if (navigator.share) {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success("A megosztható linket a vágólapra másoltam.");
    } catch {
      toast.error("A link másolása nem sikerült ebben a böngészőben.");
    }
  }

  function shareSite() {
    const url = new URL(window.location.href);
    url.pathname = "/";
    url.search = "";
    if (query.trim()) url.searchParams.set("q", query.trim());
    if (dateFilter === "custom") url.searchParams.set("date", customDate);
    else if (dateFilter !== "all") url.searchParams.set("when", dateFilter);
    if (priceFilter !== "all") url.searchParams.set("price", priceFilter);
    if (languageFilter !== "all") url.searchParams.set("lang", languageFilter);
    if (selectedCategories.size !== Object.keys(CATEGORY_META).length) {
      url.searchParams.set("categories", Array.from(selectedCategories).join(","));
    }
    void shareLink("3VENTR", url.toString(), "Budapesti eventek térképen, személyre szabva.");
  }

  function shareEvent(event: EventItem) {
    const url = new URL(`/events/${encodeURIComponent(event.id)}`, window.location.origin);
    void shareLink(event.title, url.toString(), `${event.title} · ${event.venue}`);
  }

  function applyLayoutPreset(preset: LayoutPreset) {
    setLayoutPreset(preset);
    if (isDesktop) {
      layoutGroupRef.current?.setLayout(
        preset === "map"
          ? { filters: 15, map: 63, events: 22 }
          : preset === "events"
            ? { filters: 15, map: 36, events: 49 }
            : { filters: 19, map: 50, events: 31 },
      );
    } else {
      layoutGroupRef.current?.setLayout(
        preset === "map" ? { map: 68, events: 32 } : preset === "events" ? { map: 32, events: 68 } : { map: 46, events: 54 },
      );
    }
  }

  function changeViewDensity(density: ViewDensity) {
    setViewDensity(density);
    window.localStorage.setItem("3ventr-view-density", density);
  }

  async function updateAction(eventId: string, action?: EventAction) {
    const previousAction = actions[eventId];
    const eventSnapshot = events.find((event) => event.id === eventId);
    setActions((current) => {
      const next = { ...current };
      if (action) next[eventId] = action;
      else delete next[eventId];
      return next;
    });
    try {
      const response = await fetch("/api/state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "action", eventId, action: action ?? null, event: eventSnapshot }),
      });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "A mentés nem sikerült.");
      setStorageAvailable(true);
    } catch (error) {
      setActions((current) => {
        const next = { ...current };
        if (previousAction) next[eventId] = previousAction;
        else delete next[eventId];
        return next;
      });
      toast.error(error instanceof Error ? error.message : "A mentés nem sikerült; az előző állapot visszaállt.");
    }
  }

  async function saveProfile() {
    try {
      const response = await fetch("/api/state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "profile", profile }),
      });
      if (!response.ok) throw new Error("save");
      setStorageAvailable(true);
      toast.success("A személyes ritmusod elmentve.");
    } catch {
      toast.info("A beállítások alkalmazva, a tartós mentés most nem elérhető.");
    } finally {
      setProfileOpen(false);
    }
  }

  async function logSearch(searchText = query) {
    const entry: HistoryEntry = {
      id: Date.now(),
      query: searchText,
      location: profile.homeLocation,
      createdAt: Date.now(),
    };
    setHistory((current) => [entry, ...current].slice(0, 20));
    try {
      await fetch("/api/state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "history",
          query: searchText,
          location: profile.homeLocation,
          filters: {
            dateFilter,
            customDate: dateFilter === "custom" ? customDate : undefined,
            customHour: dateFilter === "custom" ? customHour : undefined,
            customMinute: dateFilter === "custom" ? customMinute : undefined,
            maxPriceHuf: profile.maxPriceHuf,
            categories: Array.from(selectedCategories),
          },
        }),
      });
    } catch {
      // Search history is supplementary; the recommendation itself still works.
    }
  }

  async function runAiRanking(intentOverride?: string) {
    if (!scoredEvents.length) return;
    const intent = intentOverride?.trim() || recommendationPrompt.trim() || query.trim();
    setAiLoading(true);
    try {
      const response = await fetch("/api/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: intent,
          profile,
          events: scoredEvents.slice(0, 80).map(({ event, distance }) => ({
            id: event.id,
            title: event.title,
            description: event.description,
            venue: event.venue,
            categories: getEventCategories(event),
            topics: getEventTopics(event),
            priceHuf: event.priceHuf,
            popularity: event.popularity,
            distanceKm: Number(distance.toFixed(2)),
            startAt: event.startAt,
          })),
        }),
      });
      const payload = (await response.json()) as {
        ranking?: Array<{ id: string; score: number; reason: string }>;
        summary?: string;
        error?: string;
      };
      if (!response.ok || !payload.ranking) throw new Error(payload.error ?? "A személyes ajánló most nem érhető el.");
      setAiRanking(
        Object.fromEntries(payload.ranking.map((item) => [item.id, { score: item.score, reason: item.reason }])),
      );
      setAiSummary(payload.summary ?? "A találatokat a leírt hangulat alapján újrarendeztem.");
      setAiContextKey(currentAiContextKey);
      setSortMode("score");
      void logSearch(intent);
      toast.success("Az eventeket a hangulatod alapján újrarendeztem.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "A személyes ajánló most nem érhető el.");
    } finally {
      setAiLoading(false);
    }
  }

  function surpriseMe() {
    if (!citywideBrowseEvents.length) return;
    const randomValues = new Uint32Array(1);
    window.crypto.getRandomValues(randomValues);
    const selection = citywideBrowseEvents[randomValues[0] % citywideBrowseEvents.length];
    selectFromMap(selection.id);
    toast.success(`Meglepetés: ${selection.title}`);
  }

  function addCustomInterest() {
    const interest = customInterestInput.trim();
    if (!interest) return;
    if (profile.customInterests.some((item) => item.toLocaleLowerCase("hu-HU") === interest.toLocaleLowerCase("hu-HU"))) {
      toast.info("Ez az érdeklődés már szerepel a profilodban.");
      return;
    }
    setProfile({ ...profile, customInterests: [...profile.customInterests, interest].slice(0, 12) });
    setCustomInterestInput("");
  }

  function handleImported(imported: EventItem[]) {
    setEvents((current) => [...current, ...imported]);
    setStorageAvailable(true);
  }

  function clearAllFilters() {
    setQuery("");
    setDateFilter("all");
    setTimeFilter("all");
    setPriceFilter("all");
    setIncludeUnknownPrice(true);
    setIncludeDistant(false);
    setIncludePastToday(false);
    setLanguageFilter("all");
    setAgeFilter("all");
    setSelectedCategories(new Set(Object.keys(CATEGORY_META) as EventCategory[]));
    setSelectedTopics(new Set(Object.keys(TOPIC_META) as EventTopic[]));
    setProfile((current) => ({ ...current, maxPriceHuf: DEFAULT_PROFILE.maxPriceHuf, radiusKm: DEFAULT_PROFILE.radiusKm }));
    setMapBounds(undefined);
  }

  const activeFilterChips: Array<{ key: string; label: string; remove: () => void }> = [];
  if (query.trim()) activeFilterChips.push({ key: "query", label: `Keresés: ${query.trim()}`, remove: () => setQuery("") });
  if (dateFilter !== "all") activeFilterChips.push({
    key: "date",
    label: dateFilter === "custom" ? formatPreciseDate(customDate, customHour, customMinute) : DATE_FILTERS.find((item) => item.id === dateFilter)?.label ?? dateFilter,
    remove: () => setDateFilter("all"),
  });
  if (timeFilter !== "all") activeFilterChips.push({ key: "time", label: timeFilter === "morning" ? "Délelőtt" : timeFilter === "afternoon" ? "Délután" : "Este", remove: () => setTimeFilter("all") });
  if (priceFilter !== "all") activeFilterChips.push({ key: "price", label: priceFilter === "free" ? "Igazoltan ingyenes" : priceFilter === "known" ? "Ismert ár" : "Ismeretlen ár", remove: () => setPriceFilter("all") });
  if (!includeUnknownPrice) activeFilterChips.push({ key: "unknown-price", label: "Ismeretlen ár kizárva", remove: () => setIncludeUnknownPrice(true) });
  if (includeDistant) activeFilterChips.push({ key: "distant", label: "Távolabbi ajánlatok", remove: () => setIncludeDistant(false) });
  if (profile.radiusKm !== DEFAULT_PROFILE.radiusKm) activeFilterChips.push({ key: "radius", label: `${profile.radiusKm} km-es kör`, remove: () => setProfile((current) => ({ ...current, radiusKm: DEFAULT_PROFILE.radiusKm })) });
  if (profile.maxPriceHuf !== DEFAULT_PROFILE.maxPriceHuf) activeFilterChips.push({ key: "budget", label: `Max. ${profile.maxPriceHuf.toLocaleString("hu-HU")} Ft`, remove: () => setProfile((current) => ({ ...current, maxPriceHuf: DEFAULT_PROFILE.maxPriceHuf })) });
  if (languageFilter !== "all") activeFilterChips.push({ key: "language", label: LANGUAGE_LABELS[languageFilter], remove: () => setLanguageFilter("all") });
  if (ageFilter !== "all") activeFilterChips.push({ key: "age", label: `${ageFilter} éves korcsoport`, remove: () => setAgeFilter("all") });
  if (selectedCategories.size !== Object.keys(CATEGORY_META).length) {
    selectedCategories.forEach((category) => activeFilterChips.push({
      key: `category-${category}`,
      label: CATEGORY_META[category].label,
      remove: () => toggleCategory(category),
    }));
  }

  useEffect(() => {
    type ModelContext = {
      registerTool: (tool: Record<string, unknown>, options?: { signal?: AbortSignal }) => void | Promise<void>;
    };
    const context = (document as Document & { modelContext?: ModelContext }).modelContext;
    if (!context?.registerTool) return;
    const lifecycle = new AbortController();
    const report = () => undefined;

    void Promise.resolve(context.registerTool({
      name: "configure_event_search",
      title: "Eventkeresés beállítása",
      description: "Beállítja a látható 3VENTR-keresést szöveg, pontos idő, árkeret, korcsoport és kategória alapján.",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string" },
          maxPriceHuf: { type: "number", minimum: 0, maximum: 100000 },
          category: { type: "string", enum: Object.keys(CATEGORY_META) },
          ageGroup: { type: "string", enum: ["all", ...EVENT_AGE_GROUPS] },
          date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
          hour: { type: "number", minimum: 0, maximum: 23 },
          minute: { type: "number", minimum: 0, maximum: 59 },
        },
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, untrustedContentHint: false },
      execute: async (input: unknown) => {
        if (!input || typeof input !== "object" || Array.isArray(input)) {
          throw new Error("A keresési beállításoknak objektumnak kell lenniük.");
        }
        const value = input as {
          query?: unknown;
          maxPriceHuf?: unknown;
          category?: unknown;
          ageGroup?: unknown;
          date?: unknown;
          hour?: unknown;
          minute?: unknown;
        };
        if (value.query !== undefined && (typeof value.query !== "string" || value.query.length > 200)) {
          throw new Error("A keresőkifejezés legfeljebb 200 karakteres szöveg lehet.");
        }
        if (
          value.maxPriceHuf !== undefined &&
          (typeof value.maxPriceHuf !== "number" || !Number.isFinite(value.maxPriceHuf) || value.maxPriceHuf < 0 || value.maxPriceHuf > 100000)
        ) {
          throw new Error("Az árkeret 0 és 100 000 forint közötti szám lehet.");
        }
        if (
          value.category !== undefined &&
          (typeof value.category !== "string" || !(value.category in CATEGORY_META))
        ) {
          throw new Error("Ismeretlen eventkategória.");
        }
        if (
          value.ageGroup !== undefined &&
          (typeof value.ageGroup !== "string" || (
            value.ageGroup !== "all" && !EVENT_AGE_GROUPS.includes(value.ageGroup as EventAgeGroup)
          ))
        ) {
          throw new Error("Ismeretlen korcsoport.");
        }
        if (value.date !== undefined && !isDateKey(value.date)) {
          throw new Error("A dátum formátuma ÉÉÉÉ-HH-NN legyen.");
        }
        if (value.hour !== undefined && (
          typeof value.hour !== "number" || !Number.isInteger(value.hour) || value.hour < 0 || value.hour > 23
        )) {
          throw new Error("Az óra 0 és 23 közötti egész szám lehet.");
        }
        if (value.minute !== undefined && (
          typeof value.minute !== "number" || !Number.isInteger(value.minute) || value.minute < 0 || value.minute > 59
        )) {
          throw new Error("A perc 0 és 59 közötti egész szám lehet.");
        }
        if (typeof value.query === "string") setQuery(value.query);
        if (typeof value.maxPriceHuf === "number") {
          setProfile((current) => ({ ...current, maxPriceHuf: value.maxPriceHuf as number }));
        }
        if (typeof value.category === "string") {
          setSelectedCategories(new Set([value.category as EventCategory]));
        }
        if (typeof value.ageGroup === "string") setAgeFilter(value.ageGroup as AgeFilter);
        if (typeof value.date === "string") {
          setCustomDate(value.date);
          setDateFilter("custom");
        }
        if (typeof value.hour === "number") setCustomHour(value.hour);
        if (typeof value.minute === "number") setCustomMinute(value.minute);
        return { status: "configured" };
      },
    }, { signal: lifecycle.signal })).catch(report);

    void Promise.resolve(context.registerTool({
      name: "mark_event_interest",
      title: "Event megjelölése",
      description: "Elment egy eventet vagy részvételi szándékot jelöl a 3VENTR-ben.",
      inputSchema: {
        type: "object",
        properties: {
          eventId: { type: "string" },
          action: { type: "string", enum: ["saved", "going"] },
        },
        required: ["eventId", "action"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, untrustedContentHint: false },
      execute: async (input: unknown) => {
        const value = input as { eventId?: unknown; action?: unknown };
        if (typeof value.eventId !== "string" || (value.action !== "saved" && value.action !== "going")) {
          throw new Error("Hibás eventazonosító vagy művelet.");
        }
        await updateAction(value.eventId, value.action);
        return { eventId: value.eventId, action: value.action, status: "updated" };
      },
    }, { signal: lifecycle.signal })).catch(report);

    return () => lifecycle.abort();
    // The registered browser tools intentionally keep their initial stable handlers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filters = (
    <FilterControls
      profile={profile}
      setProfile={setProfile}
      query={query}
      setQuery={setQuery}
      selectedCategories={selectedCategories}
      selectedTopics={selectedTopics}
      ageFilter={ageFilter}
      toggleCategory={toggleCategory}
      toggleTopic={toggleTopic}
      selectAllCategories={() =>
        setSelectedCategories(new Set(Object.keys(CATEGORY_META) as EventCategory[]))
      }
      selectAllTopics={() =>
        setSelectedTopics(new Set(Object.keys(TOPIC_META) as EventTopic[]))
      }
      dateFilter={dateFilter}
      setDateFilter={changeDateFilter}
      customDate={customDate}
      customHour={customHour}
      customMinute={customMinute}
      setCustomDate={setCustomDate}
      setCustomHour={setCustomHour}
      setCustomMinute={setCustomMinute}
      activateCustomTime={activateCustomTime}
      timeFilter={timeFilter}
      setTimeFilter={setTimeFilter}
      priceFilter={priceFilter}
      setPriceFilter={setPriceFilter}
      includeUnknownPrice={includeUnknownPrice}
      setIncludeUnknownPrice={setIncludeUnknownPrice}
      includeDistant={includeDistant}
      setIncludeDistant={setIncludeDistant}
      includePastToday={includePastToday}
      setIncludePastToday={setIncludePastToday}
      languageFilter={languageFilter}
      setLanguageFilter={setLanguageFilter}
      onSearch={() => {
        applySearchIntent(query);
        void runAiRanking(query);
      }}
      setAgeFilter={changeAgeFilter}
    />
  );

  return (
    <main
      className="flex h-[100dvh] min-h-0 flex-col overflow-hidden bg-[#0c1011] text-white lg:min-h-[640px]"
      data-density={viewDensity}
      data-mobile-view={mobileView}
      data-refresh-state={refreshState}
    >
      <header className="z-30 flex h-[66px] shrink-0 items-center gap-2 border-b border-white/[0.08] bg-[#0c1011]/96 px-4 backdrop-blur md:gap-4 md:px-5">
        <div className="flex shrink-0 items-center gap-2 md:gap-3">
          <Logo />
          <div className="brand-copy">
            <h1 className="text-base font-bold leading-none">3VENTR</h1>
            <p className="mt-1 text-[11px] text-white/65">Eventek körülötted</p>
          </div>
        </div>

        <div className="mx-auto hidden w-full max-w-xl items-center gap-2 lg:flex">
          <div className="relative min-w-0 flex-1">
            <MapPin className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/35" />
            <Input
              value={locationInput}
              onChange={(event) => setLocationInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void applyLocation();
              }}
              aria-label="Hely megadása"
              className="h-10 border-white/14 bg-white/[0.055] pl-9 pr-9 text-sm text-white shadow-none placeholder:text-white/32 focus-visible:border-[#72d7ff]/60 focus-visible:ring-[#72d7ff]/14"
            />
            <button
              type="button"
              onClick={useCurrentLocation}
              disabled={locationLoading}
              className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded text-white/40 transition hover:bg-white/8 hover:text-white"
              aria-label="Mostani tartózkodási hely használata"
              title="Mostani tartózkodási hely"
            >
              <LocateFixed className="size-4" />
            </button>
          </div>
          <div className="relative min-w-0 flex-1">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/35" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  applySearchIntent(query);
                  void runAiRanking(query);
                }
              }}
              placeholder="Mire vagy kíváncsi?"
              aria-label="Eventkeresés"
              className="h-10 border-white/14 bg-white/[0.055] pl-9 pr-9 text-sm text-white shadow-none placeholder:text-white/32 focus-visible:border-[#72d7ff]/60 focus-visible:ring-[#72d7ff]/14"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center text-white/38 hover:text-white"
                aria-label="Keresés törlése"
              >
                <X className="size-4" />
              </button>
            )}
          </div>
        </div>

        <Sheet open={filterOpen} onOpenChange={setFilterOpen}>
          <SheetTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              className="ml-auto border-white/12 bg-transparent text-white lg:hidden"
              title="Szűrők"
            >
              <SlidersHorizontal />
              <span className="sr-only">Szűrők</span>
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-[92%] border-white/10 bg-[#111617] text-white sm:max-w-sm">
            <SheetHeader>
              <SheetTitle>Szűrők</SheetTitle>
              <SheetDescription className="text-white/65">Szűkítsd a neked érdekes eventeket.</SheetDescription>
            </SheetHeader>
            <div className="scrollbar-thin overflow-y-auto px-4 pb-6">
              <div className="mb-7 space-y-5 border-b border-white/[0.08] pb-7 lg:hidden">
                <section>
                  <label className="filter-label" htmlFor="mobile-query">Keresés</label>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/35" />
                    <Input
                      id="mobile-query"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          applySearchIntent(query);
                          void runAiRanking(query);
                        }
                      }}
                      placeholder="Mire vagy kíváncsi?"
                      className="h-10 border-white/10 bg-white/[0.04] pl-9 pr-9 text-white"
                    />
                    {query && (
                      <button
                        type="button"
                        onClick={() => setQuery("")}
                        className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center text-white/38 hover:text-white"
                        aria-label="Keresés törlése"
                      >
                        <X className="size-4" />
                      </button>
                    )}
                  </div>
                </section>
                <section>
                  <label className="filter-label" htmlFor="mobile-location">Kiindulópont</label>
                  <div className="flex gap-2">
                    <div className="relative min-w-0 flex-1">
                      <MapPin className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/35" />
                      <Input
                        id="mobile-location"
                        value={locationInput}
                        onChange={(event) => setLocationInput(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") void applyLocation();
                        }}
                        className="h-10 border-white/10 bg-white/[0.04] pl-9 text-white"
                      />
                    </div>
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      className="border-white/12 bg-transparent text-white"
                      onClick={() => void applyLocation()}
                      disabled={locationLoading}
                      title="Hely alkalmazása"
                    >
                      <MapPin />
                      <span className="sr-only">Hely alkalmazása</span>
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      className="border-white/12 bg-transparent text-white"
                      onClick={useCurrentLocation}
                      disabled={locationLoading}
                      title="Mostani tartózkodási hely"
                    >
                      <LocateFixed />
                      <span className="sr-only">Mostani tartózkodási hely használata</span>
                    </Button>
                  </div>
                </section>
              </div>
              {filters}
            </div>
          </SheetContent>
        </Sheet>

        <Dialog open={viewOpen} onOpenChange={setViewOpen}>
          <DialogTrigger asChild>
            <Button
              variant="outline"
              className="border-white/12 bg-transparent px-3 text-white/78 hover:bg-white/8 hover:text-white"
              title="Nézet és méret"
            >
              <LayoutPanelTop />
              <span className="hidden xl:inline">Nézet</span>
            </Button>
          </DialogTrigger>
          <DialogContent className="border-white/14 bg-[#11191d] text-white sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Nézet és méret</DialogTitle>
              <DialogDescription className="sr-only">A térkép, az eventlista és a kártyaméret beállítása.</DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-3 gap-2">
              {([
                ["balanced", "Kiegyensúlyozott", LayoutPanelTop],
                ["map", "Nagy térkép", MapIcon],
                ["events", "Nagy eventlista", List],
              ] as Array<[LayoutPreset, string, typeof LayoutPanelTop]>).map(([value, label, Icon]) => (
                <button
                  key={value}
                  type="button"
                  className={layoutPreset === value ? "view-option view-option-active" : "view-option"}
                  onClick={() => applyLayoutPreset(value)}
                >
                  <Icon className="size-5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
            <div>
              <p className="filter-label text-center">Eventkártyák mérete</p>
              <div className="segmented-control" aria-label="Eventkártyák mérete">
                {([
                  ["compact", "Kompakt"],
                  ["comfortable", "Normál"],
                  ["large", "Nagy"],
                ] as Array<[ViewDensity, string]>).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={viewDensity === value ? "segmented-active" : ""}
                    onClick={() => changeViewDensity(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </DialogContent>
        </Dialog>

        <SourceDialog />
        <ImportDialog onImported={handleImported} />

        <Button
          variant="outline"
          className="border-white/12 bg-transparent px-3 text-white/75 hover:bg-white/8 hover:text-white"
          onClick={shareSite}
          title="3VENTR megosztása"
        >
          <Share2 />
          <span className="hidden xl:inline">Megosztás</span>
        </Button>

        <Button
          variant="outline"
          className="border-white/12 bg-transparent px-3 text-white/75 hover:bg-white/8 hover:text-white"
          onClick={() => setProfileOpen(true)}
        >
          <UserRound />
          <span className="hidden sm:inline">Profil</span>
        </Button>
      </header>

      <div className="mobile-primary-bar lg:hidden">
        <button
          type="button"
          className="mobile-location-trigger"
          onClick={() => setFilterOpen(true)}
          aria-label={`Kiindulópont és időszűrők: ${locationInput}`}
          title="Kiindulópont és időszűrők"
        >
          <MapPin />
          <span>{locationInput}</span>
        </button>
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/40" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                applySearchIntent(query);
                void runAiRanking(query);
              }
            }}
            placeholder="Event keresése"
            aria-label="Eventkeresés mobilon"
            className="h-10 border-white/12 bg-white/[0.055] pl-9 pr-10 text-sm text-white shadow-none placeholder:text-white/42"
          />
          <button
            type="button"
            className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded text-[#a9e9ff] hover:bg-white/8"
            onClick={() => {
              applySearchIntent(query);
              void runAiRanking(query);
            }}
            aria-label="Keresés indítása"
            title="Keresés"
          >
            <ArrowRight className="size-4" />
          </button>
        </div>
      </div>

      <div className="mobile-view-switch lg:hidden" aria-label="Térkép vagy eventlista">
        <button
          type="button"
          className={mobileView === "map" ? "mobile-view-active" : ""}
          aria-pressed={mobileView === "map"}
          onClick={() => setMobileView("map")}
        >
          <MapIcon /> Térkép
        </button>
        <button
          type="button"
          className={mobileView === "list" ? "mobile-view-active" : ""}
          aria-pressed={mobileView === "list"}
          onClick={() => setMobileView("list")}
        >
          <List /> Eventlista
        </button>
      </div>

      <ResizablePanelGroup
        key={isDesktop ? "desktop-layout" : "mobile-layout"}
        groupRef={layoutGroupRef}
        orientation={isDesktop ? "horizontal" : "vertical"}
        className="min-h-0 flex-1"
      >
        {isDesktop && (
          <>
            <ResizablePanel id="filters" defaultSize="19%" minSize="220px" maxSize="330px">
              <aside className="scrollbar-thin h-full overflow-y-auto bg-[#111617] p-5">
                <div className="mb-6">
                  <p className="text-center text-[11px] font-bold uppercase text-[#72d7ff]">Személyes ajánlások</p>
                  <p className="mt-1 text-center text-sm leading-relaxed text-white/65">
                    A közelség, az érdeklődés és az ár együtt alakítja a sorrendet.
                  </p>
                </div>
                {filters}
              </aside>
            </ResizablePanel>
            <ResizableHandle withHandle className="panel-resize-handle" />
          </>
        )}

        <ResizablePanel
          id="map"
          className="mobile-map-panel"
          defaultSize={isDesktop ? "50%" : "46%"}
          minSize={isDesktop ? "320px" : "280px"}
        >
        <section className="relative h-full min-h-0 overflow-hidden">
          <EventMap
            events={citywideBrowseEvents}
            center={eventMapCenter}
            selectedId={selectedId}
            onSelect={selectFromMap}
            onOpenDetails={openFromMap}
            onViewChange={handleMapViewChange}
          />
          <div className="absolute right-4 top-4 z-30 flex items-center gap-2">
            <div className="event-map-stepper" aria-label="Eventek bejárása földrajzi sorrendben">
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                disabled={spatialBrowseEvents.length === 0}
                onClick={() => browseSpatialEvent(-1)}
                title="Előző event észak–dél, azon belül nyugat–kelet sorrendben"
                aria-label="Előző event"
              >
                <ArrowLeft />
              </Button>
              <span title="Földrajzi sorrend: északról délre, nyugatról keletre">
                {spatialBrowseIndex >= 0 ? spatialBrowseIndex + 1 : 0}/{spatialBrowseEvents.length}
              </span>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                disabled={spatialBrowseEvents.length === 0}
                onClick={() => browseSpatialEvent(1)}
                title="Következő event észak–dél, azon belül nyugat–kelet sorrendben"
                aria-label="Következő event"
              >
                <ArrowRight />
              </Button>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={refreshing}
              className="border border-[#72d7ff]/35 bg-[#0d1518]/92 text-[#bdeeff] shadow-lg backdrop-blur hover:bg-[#16252b]"
              onClick={() => void refreshEvents(dateFilter, true, false, customDate)}
              title="Új eventek betöltése a kiválasztott időszakra"
            >
              <RefreshCw className={refreshing ? "animate-spin" : ""} />
              <span className="hidden sm:inline">{refreshing ? "Frissítés" : "Új eventek"}</span>
            </Button>
          </div>
        </section>
        </ResizablePanel>

        <ResizableHandle withHandle className="panel-resize-handle" />

        <ResizablePanel
          id="events"
          className="mobile-events-panel"
          defaultSize={isDesktop ? "31%" : "54%"}
          minSize={isDesktop ? "340px" : "300px"}
          maxSize={isDesktop ? "680px" : undefined}
        >
        <section className="flex h-full min-h-0 flex-col bg-[#0f1415]">
          <div className="shrink-0 border-b border-white/[0.08] p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase text-white/65">Találatok</p>
                <p className="mt-0.5 text-sm text-white/65">
                  <strong className="text-white">{rankedEvents.length}</strong> event a látható térképrészen · {mapZoom.toFixed(2)} zoom
                </p>
                <p
                  className={`refresh-status refresh-status-${refreshState}`}
                  role="status"
                  aria-live="polite"
                >
                  {refreshState === "partial" && <AlertTriangle />}
                  {refreshState === "stale" && <History />}
                  {refreshState === "success" && <CheckCircle2 />}
                  {refreshing && <LoaderCircle className="animate-spin" />}
                  {refreshing ? "Források frissítése…" : refreshStatus}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Select value={sortMode} onValueChange={(value) => setSortMode(value as SortMode)}>
                  <SelectTrigger className="h-8 w-[116px] border-white/10 bg-white/[0.04] text-xs text-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="border-white/10 bg-[#171d1f] text-white">
                    <SelectItem value="score">Relevancia</SelectItem>
                    <SelectItem value="date">Nap szerint</SelectItem>
                    <SelectItem value="distance">Távolság</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="segmented-control" aria-label="Találati nézet">
              {([
                ["recommended", "Ajánlott"],
                ["saved", "Mentett"],
                ["going", "Megyek"],
              ] as Array<[ResultMode, string]>).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  className={resultMode === mode ? "segmented-active" : ""}
                  onClick={() => setResultMode(mode)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="quick-filter-row" aria-label="Gyors szűrők">
              <button
                type="button"
                onClick={() => {
                  setDateFilter("today");
                  setTimeFilter("evening");
                  void refreshEvents("today", false, true);
                }}
              >
                <Clock3 /> Ma este
              </button>
              <button type="button" onClick={() => setPriceFilter("free")}>
                <CircleDollarSign /> Ingyenes
              </button>
              <button
                type="button"
                onClick={() => {
                  setIncludeDistant(false);
                  setProfile((current) => ({ ...current, radiusKm: Math.min(current.radiusKm, 3) }));
                }}
              >
                <LocateFixed /> Közelemben
              </button>
            </div>
            {activeFilterChips.length > 0 && (
              <div className="active-filter-bar" aria-label="Aktív szűrők">
                {activeFilterChips.map((chip) => (
                  <button key={chip.key} type="button" onClick={chip.remove} title={`${chip.label} törlése`}>
                    {chip.label}<X />
                  </button>
                ))}
                <button type="button" className="clear-all-filters" onClick={clearAllFilters}>
                  Összes szűrő törlése
                </button>
              </div>
            )}
            {selectedBrowseEvent && (
              <button
                type="button"
                className="selected-event-preview"
                onClick={() => openDetails(selectedBrowseEvent.id)}
                title="Event részleteinek megnyitása"
              >
                <span
                  className="selected-event-preview-icon"
                  style={colorStyle(CATEGORY_META[getPrimaryEventCategory(selectedBrowseEvent)].color)}
                >
                  <CategoryIcon category={getPrimaryEventCategory(selectedBrowseEvent)} className="size-4" />
                </span>
                <span className="min-w-0 flex-1 text-left">
                  <span className="selected-event-preview-label">
                    Kiválasztva · {spatialBrowseIndex >= 0 ? `${spatialBrowseIndex + 1}/${spatialBrowseEvents.length}` : "térképről"}
                  </span>
                  <strong>{selectedBrowseEvent.title}</strong>
                  <small>
                    {formatEventDate(selectedBrowseEvent.startAt, selectedBrowseEvent.timeKnown !== false).day}
                    {" · "}{selectedBrowseEvent.venue}
                  </small>
                </span>
                <Info className="size-4 shrink-0 text-white/40" />
              </button>
            )}
            <div className="mt-3 flex gap-2">
              <div className="relative min-w-0 flex-1">
                <Sparkles className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#72d7ff]/70" />
                <Input
                  value={recommendationPrompt}
                  onChange={(event) => setRecommendationPrompt(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void runAiRanking();
                  }}
                  placeholder="Milyen kedved van?"
                  aria-label="Személyes eventajánlás kérése"
                  className="h-9 border-white/14 bg-white/[0.045] pl-9 text-xs text-white placeholder:text-white/36 focus-visible:border-[#72d7ff]/60 focus-visible:ring-[#72d7ff]/12"
                />
              </div>
              <Button
                type="button"
                size="icon-sm"
                disabled={aiLoading || rankedEvents.length === 0}
                className="bg-[#72d7ff] text-[#071115] hover:bg-[#94e2ff]"
                onClick={() => void runAiRanking()}
                title="Ajánlás a leírt hangulathoz"
              >
                {aiLoading ? <LoaderCircle className="animate-spin" /> : <Sparkles />}
                <span className="sr-only">Személyes ajánlás</span>
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="outline"
                disabled={citywideBrowseEvents.length === 0}
                className="border-white/14 bg-transparent text-white/75 hover:bg-white/8 hover:text-white"
                onClick={surpriseMe}
                title="Válassz meglepetést"
              >
                <Dices />
                <span className="sr-only">Meglepetés event</span>
              </Button>
            </div>
            {activeAiSummary && (
              <p className="mt-3 rounded-md border border-[#72d7ff]/20 bg-[#72d7ff]/[0.065] px-3 py-2 text-xs leading-relaxed text-[#a9e9ff]">
                <Sparkles className="mr-1.5 inline size-3.5" />
                {activeAiSummary}
              </p>
            )}
          </div>

          <div ref={eventListRef} className="scrollbar-thin flex-1 space-y-3 overflow-y-auto p-3">
            {visibleRankedEvents.map(({ event, distance, score, aiReason }) => (
              <EventCard
                key={event.id}
                event={event}
                distance={distance}
                score={score}
                selected={selectedId === event.id}
                action={actions[event.id]}
                profile={profile}
                aiReason={aiReason}
                referenceNow={referenceNow}
                isDistant={distance > effectiveRadiusKm}
                onSelect={() => setSelectedId(event.id)}
                onOpenDetails={() => openDetails(event.id)}
                onShare={() => shareEvent(event)}
                onAction={(action) => void updateAction(event.id, action)}
              />
            ))}
            {visibleRankedEvents.length < rankedEvents.length && (
              <Button
                type="button"
                variant="outline"
                className="h-11 w-full border-white/14 bg-white/[0.035] text-white/78 hover:bg-white/[0.07] hover:text-white"
                onClick={() => setVisibleEventLimit((current) => Math.min(rankedEvents.length, current + 60))}
              >
                További {Math.min(60, rankedEvents.length - visibleRankedEvents.length)} event betöltése
              </Button>
            )}
            {rankedEvents.length === 0 && (
              <div className="grid min-h-56 place-items-center px-8 text-center">
                <div>
                  <div className="mx-auto mb-3 grid size-10 place-items-center rounded-md bg-white/[0.06]">
                    <Search className="size-5 text-white/35" />
                  </div>
                  <p className="font-medium text-white/75">Most nincs ilyen találat</p>
                  <p className="mt-1 text-sm text-white/68">
                    {resultMode === "saved" && Object.values(actions).includes("saved")
                      ? "Vannak mentett eventjeid, de a mostani idő-, térkép- vagy árszűrő elrejti őket."
                      : resultMode === "saved"
                        ? "Még nem mentettél eventet. A könyvjelző gombbal később is visszatalálsz hozzá."
                        : "A körzet, az időpont vagy az árkeret túl szűk lehet. Töröld a szűrőket, vagy kérj új frissítést."}
                  </p>
                  {activeFilterChips.length > 0 && (
                    <Button type="button" variant="outline" className="mt-4 border-white/14 bg-transparent text-white" onClick={clearAllFilters}>
                      <X /> Összes szűrő törlése
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
        </ResizablePanel>
      </ResizablePanelGroup>

      <EventDetailDialog
        event={detailedResult?.event}
        distance={detailedResult?.distance}
        score={detailedResult?.score}
        action={detailedResult ? actions[detailedResult.event.id] : undefined}
        onClose={closeDetails}
        onAction={(action) => detailedResult && void updateAction(detailedResult.event.id, action)}
        onShare={() => detailedResult && shareEvent(detailedResult.event)}
        onReport={() => detailedResult && setReportId(detailedResult.event.id)}
        referenceNow={referenceNow}
      />

      <ReportEventDialog
        event={reportId ? events.find((event) => event.id === reportId) : undefined}
        onClose={() => setReportId(undefined)}
      />

      <Sheet open={profileOpen} onOpenChange={setProfileOpen}>
        <SheetContent className="w-full border-white/10 bg-[#111617] text-white sm:max-w-md">
          <SheetHeader className="border-b border-white/[0.08] px-6 py-5">
            <SheetTitle className="text-xl">Személyes ritmus</SheetTitle>
            <SheetDescription className="text-white/65">
              Ezek alapján rendezzük az eventeket. Bármikor módosíthatod.
            </SheetDescription>
          </SheetHeader>
          <Tabs defaultValue="profile" className="min-h-0 flex-1 gap-0">
            <TabsList variant="line" className="mx-6 mt-1 w-[calc(100%-3rem)] border-b border-white/[0.08]">
              <TabsTrigger value="profile" className="text-white/55 data-[state=active]:text-white">
                <UserRound />
                Profil
              </TabsTrigger>
              <TabsTrigger value="memory" className="text-white/55 data-[state=active]:text-white">
                <History />
                Memória
              </TabsTrigger>
            </TabsList>
            <TabsContent value="profile" className="scrollbar-thin min-h-0 space-y-7 overflow-y-auto px-6 py-5">
              <section>
                <label className="filter-label" htmlFor="occupation">Mivel foglalkozol?</label>
                <Select
                  value={profile.occupation}
                  onValueChange={(occupation) => setProfile({ ...profile, occupation })}
                >
                  <SelectTrigger id="occupation" className="h-10 w-full border-white/10 bg-white/[0.04] text-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="border-white/10 bg-[#171d1f] text-white">
                    {OCCUPATIONS.map((occupation) => (
                      <SelectItem key={occupation.value} value={occupation.value}>
                        {occupation.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </section>

              <section>
                <p className="filter-label text-center">Kedvelt eventtípusok</p>
                <div className="grid grid-cols-2 gap-2">
                  {(Object.entries(CATEGORY_META) as Array<
                    [EventCategory, (typeof CATEGORY_META)[EventCategory]]
                  >).map(([category, meta]) => (
                    <label key={category} className="filter-option">
                      <Checkbox
                        checked={profile.interests.includes(category)}
                        onCheckedChange={() => {
                          const interests = profile.interests.includes(category)
                            ? profile.interests.filter((item) => item !== category)
                            : [...profile.interests, category];
                          setProfile({ ...profile, interests });
                        }}
                        className="absolute left-2 border-white/30 data-[state=checked]:border-[#72d7ff] data-[state=checked]:bg-[#72d7ff] data-[state=checked]:text-[#071115]"
                      />
                      <span className="grid size-5 shrink-0 place-items-center" style={{ color: meta.color }}>
                        <CategoryIcon category={category} className="size-4" />
                      </span>
                      <span>{meta.label}</span>
                    </label>
                  ))}
                </div>
              </section>

              <section>
                <p className="filter-label text-center">Hangulat és társas cél</p>
                <div className="grid grid-cols-2 gap-2">
                  {(Object.entries(TOPIC_META) as Array<
                    [EventTopic, (typeof TOPIC_META)[EventTopic]]
                  >).map(([topic, meta]) => (
                    <label key={topic} className="filter-option">
                      <Checkbox
                        checked={profile.topicInterests.includes(topic)}
                        onCheckedChange={() => {
                          const topicInterests = profile.topicInterests.includes(topic)
                            ? profile.topicInterests.filter((item) => item !== topic)
                            : [...profile.topicInterests, topic];
                          setProfile({ ...profile, topicInterests });
                        }}
                        className="absolute left-2 border-white/30 data-[state=checked]:border-[#72d7ff] data-[state=checked]:bg-[#72d7ff] data-[state=checked]:text-[#071115]"
                      />
                      <span className="option-color-dot size-2 shrink-0 rounded-full" style={colorStyle(meta.color)} />
                      <span>{meta.label}</span>
                    </label>
                  ))}
                </div>
              </section>

              <section>
                <label className="filter-label text-center" htmlFor="custom-interest">Egyéni érdeklődések</label>
                <div className="flex gap-2">
                  <Input
                    id="custom-interest"
                    value={customInterestInput}
                    onChange={(event) => setCustomInterestInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        addCustomInterest();
                      }
                    }}
                    placeholder="Pl. startupok, fotózás"
                    maxLength={60}
                    className="h-10 border-white/14 bg-white/[0.04] text-white"
                  />
                  <Button
                    type="button"
                    size="icon"
                    className="bg-[#72d7ff] text-[#071115] hover:bg-[#94e2ff]"
                    onClick={addCustomInterest}
                    title="Érdeklődés hozzáadása"
                  >
                    <Plus />
                    <span className="sr-only">Érdeklődés hozzáadása</span>
                  </Button>
                </div>
                {profile.customInterests.length > 0 && (
                  <div className="mt-3 flex flex-wrap justify-center gap-2">
                    {profile.customInterests.map((interest) => (
                      <button
                        key={interest}
                        type="button"
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#72d7ff]/24 bg-[#72d7ff]/[0.07] px-2.5 py-1 text-xs text-[#a9e9ff] hover:border-[#72d7ff]/45"
                        onClick={() => setProfile({
                          ...profile,
                          customInterests: profile.customInterests.filter((item) => item !== interest),
                        })}
                        title="Eltávolítás"
                      >
                        {interest}
                        <X className="size-3" />
                      </button>
                    ))}
                  </div>
                )}
              </section>

              <section>
                <label className="filter-label" htmlFor="home-location">Kiindulópont</label>
                <div className="flex gap-2">
                  <Input
                    id="home-location"
                    value={locationInput}
                    onChange={(event) => setLocationInput(event.target.value)}
                    className="h-10 border-white/10 bg-white/[0.04] text-white"
                  />
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    className="border-white/12 bg-transparent text-white"
                    onClick={() => void applyLocation()}
                    disabled={locationLoading}
                    title="Hely alkalmazása"
                  >
                    <MapPin />
                    <span className="sr-only">Hely alkalmazása</span>
                  </Button>
                </div>
                <p className="mt-2 text-xs text-white/65">Például: VII. kerület, Budapest</p>
                <Button
                  type="button"
                  variant="outline"
                  className="mt-3 w-full border-white/12 bg-transparent text-white/76 hover:bg-white/8 hover:text-white"
                  onClick={useCurrentLocation}
                  disabled={locationLoading}
                >
                  {locationLoading ? <LoaderCircle className="animate-spin" /> : <LocateFixed />}
                  Mostani tartózkodási hely
                </Button>
              </section>

              <section>
                <div className="mb-3 flex items-center justify-between">
                  <p className="filter-label mb-0">Alap árkeret</p>
                  <span className="text-sm font-semibold text-[#72d7ff]">{formatPrice(profile.maxPriceHuf)}</span>
                </div>
                <Slider
                  min={0}
                  max={15000}
                  step={500}
                  value={[profile.maxPriceHuf]}
                  onValueChange={([maxPriceHuf]) => setProfile({ ...profile, maxPriceHuf })}
                  aria-label="Alap árkeret forintban"
                  aria-valuetext={`${profile.maxPriceHuf.toLocaleString("hu-HU")} forint`}
                  className="[&_[data-slot=slider-range]]:bg-[#72d7ff] [&_[data-slot=slider-thumb]]:border-[#72d7ff]"
                />
              </section>

              <section>
                <div className="mb-3 flex items-center justify-between">
                  <p className="filter-label mb-0">Keresési kör</p>
                  <span className="text-sm text-white/70">{profile.radiusKm} km</span>
                </div>
                <Slider
                  min={2}
                  max={20}
                  step={1}
                  value={[profile.radiusKm]}
                  onValueChange={([radiusKm]) => setProfile({ ...profile, radiusKm })}
                  aria-label="Alap keresési kör kilométerben"
                  aria-valuetext={`${profile.radiusKm} kilométer`}
                  className="[&_[data-slot=slider-range]]:bg-[#8cbcff] [&_[data-slot=slider-thumb]]:border-[#8cbcff]"
                />
              </section>
            </TabsContent>

            <TabsContent value="memory" className="scrollbar-thin min-h-0 overflow-y-auto px-6 py-5">
              <div className="mb-6 flex items-center gap-3 rounded-md border border-white/[0.08] bg-white/[0.025] p-3">
                <div className="grid size-9 place-items-center rounded-md bg-[#72d7ff]/10 text-[#72d7ff]">
                  <Database className="size-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-white/78">
                    {storageAvailable ? "Felhőmemória aktív" : "Helyi munkamenet"}
                  </p>
                  <p className="mt-0.5 text-xs text-white/65">
                    {storageAvailable ? storageIdentity.label : "Az adatok most csak ideiglenesen élnek."}
                  </p>
                  {storageAvailable && (
                    <p className="mt-1 text-xs leading-relaxed text-white/68">
                      {storageIdentity.kind === "account"
                        ? "A mentések bejelentkezve másik eszközön is elérhetők."
                        : "A keresés vendégként is működik. Másik eszközön a mentésekhez ChatGPT-bejelentkezés szükséges."}
                    </p>
                  )}
                </div>
              </div>

              <div className="mb-6 grid grid-cols-2 gap-3">
                <div className="rounded-md border border-white/[0.08] bg-white/[0.025] p-3">
                  <p className="text-2xl font-bold text-[#72d7ff]">{Object.values(actions).filter((value) => value === "saved").length}</p>
                  <p className="mt-1 text-xs text-white/65">mentett event</p>
                </div>
                <div className="rounded-md border border-white/[0.08] bg-white/[0.025] p-3">
                  <p className="text-2xl font-bold text-[#8cbcff]">{Object.values(actions).filter((value) => value === "going").length}</p>
                  <p className="mt-1 text-xs text-white/65">részvételi jelölés</p>
                </div>
              </div>

              <p className="filter-label">Legutóbbi keresések</p>
              <div className="space-y-2">
                {history.map((entry) => (
                  <button
                    type="button"
                    key={entry.id}
                    className="w-full rounded-md border border-white/[0.07] bg-white/[0.02] p-3 text-left transition hover:bg-white/[0.05]"
                    onClick={() => {
                      setQuery(entry.query);
                      setLocationInput(entry.location);
                    }}
                  >
                    <p className="truncate text-sm font-medium text-white/72">{entry.query || "Szűrt eventböngészés"}</p>
                    <p className="mt-1 flex items-center justify-between gap-3 text-xs text-white/65">
                      <span className="truncate">{entry.location}</span>
                      <span className="shrink-0">{new Intl.DateTimeFormat("hu-HU", { month: "short", day: "numeric" }).format(new Date(entry.createdAt))}</span>
                    </p>
                  </button>
                ))}
                {history.length === 0 && (
                  <p className="rounded-md border border-dashed border-white/10 px-4 py-8 text-center text-sm text-white/65">
                    A személyes ajánlások után itt jelennek meg a kereséseid.
                  </p>
                )}
              </div>
            </TabsContent>
          </Tabs>
          <SheetFooter className="border-t border-white/[0.08] px-6 py-4">
            <Button
              className="h-10 bg-[#72d7ff] text-[#071115] hover:bg-[#94e2ff]"
              onClick={saveProfile}
            >
              Beállítások mentése
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <Dialog
        open={locationPromptOpen}
        onOpenChange={(open) => {
          if (open) setLocationPromptOpen(true);
          else dismissLocationPrompt();
        }}
      >
        <DialogContent className="border-white/14 bg-[#11191d] text-white sm:max-w-md">
          <DialogHeader>
            <div className="mb-2 grid size-11 place-items-center rounded-md bg-[#72d7ff]/12 text-[#72d7ff]">
              <Navigation className="size-5" />
            </div>
            <DialogTitle>Hol keressünk eventeket?</DialogTitle>
            <DialogDescription className="text-white/58">
              A helyzetedet csak a közeli találatok rendezéséhez használjuk. Címet is megadhatsz helyette.
            </DialogDescription>
          </DialogHeader>

          <Button
            type="button"
            disabled={locationLoading}
            className="h-11 bg-[#72d7ff] text-[#071115] hover:bg-[#94e2ff]"
            onClick={useCurrentLocation}
          >
            {locationLoading ? <LoaderCircle className="animate-spin" /> : <LocateFixed />}
            Mostani tartózkodási hely
          </Button>

          <div className="flex items-center gap-3 text-[11px] uppercase text-white/65">
            <span className="h-px flex-1 bg-white/10" />
            vagy cím alapján
            <span className="h-px flex-1 bg-white/10" />
          </div>

          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <MapPin className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/38" />
              <Input
                value={locationInput}
                onChange={(event) => setLocationInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void applyLocation();
                }}
                placeholder="VII. kerület vagy pontos cím"
                aria-label="Keresési kiindulópont"
                className="h-11 border-white/14 bg-white/[0.045] pl-9 text-white placeholder:text-white/35"
              />
            </div>
            <Button
              type="button"
              size="icon-lg"
              variant="outline"
              disabled={locationLoading}
              className="border-white/14 bg-transparent text-white hover:bg-white/8"
              onClick={() => void applyLocation()}
              title="Cím keresése"
            >
              {locationLoading ? <LoaderCircle className="animate-spin" /> : <Search />}
              <span className="sr-only">Cím keresése</span>
            </Button>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              className="text-white/58 hover:bg-white/8 hover:text-white"
              onClick={dismissLocationPrompt}
            >
              Most nem
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Toaster position="bottom-center" richColors />
    </main>
  );
}
