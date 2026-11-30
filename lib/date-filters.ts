export type DateFilter = "all" | "today" | "tomorrow" | "weekend" | "week" | "later" | "custom";

export const BUDAPEST_TIME_ZONE = "Europe/Budapest";

export function isDateKey(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return !Number.isNaN(new Date(`${value}T12:00:00Z`).getTime());
}

export function budapestDateKey(value: string | number | Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: BUDAPEST_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(value));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function addCalendarDays(dateKey: string, days: number) {
  const date = new Date(`${dateKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function dayOfWeek(dateKey: string) {
  return new Date(`${dateKey}T12:00:00Z`).getUTCDay();
}

export function dateKeysForFilter(filter: DateFilter, referenceNow = Date.now(), customDateKey?: string) {
  const today = budapestDateKey(referenceNow);
  if (filter === "custom") return [isDateKey(customDateKey) ? customDateKey : today];
  if (filter === "today") return [today];
  if (filter === "tomorrow") return [addCalendarDays(today, 1)];
  if (filter === "later") {
    return Array.from({ length: 23 }, (_, index) => addCalendarDays(today, index + 7));
  }
  if (filter === "all") {
    return Array.from({ length: 30 }, (_, index) => addCalendarDays(today, index));
  }
  if (filter === "week") {
    return Array.from({ length: 7 }, (_, index) => addCalendarDays(today, index));
  }

  const weekday = dayOfWeek(today);
  const daysUntilSaturday = weekday === 0 ? -1 : (6 - weekday + 7) % 7;
  const saturday = addCalendarDays(today, daysUntilSaturday);
  return [saturday, addCalendarDays(saturday, 1)].filter((date) => date >= today);
}

export function eventMatchesDateFilter(
  startAt: string,
  endAt: string | undefined,
  filter: DateFilter,
  referenceNow = Date.now(),
  customDateKey?: string,
) {
  const today = budapestDateKey(referenceNow);
  const startKey = budapestDateKey(startAt);
  const endKey = budapestDateKey(endAt ?? startAt);
  if (filter === "all") {
    return startKey <= addCalendarDays(today, 29) && endKey >= today;
  }
  if (filter === "later") return startKey >= addCalendarDays(today, 7);
  const keys = dateKeysForFilter(filter, referenceNow, customDateKey);
  const first = keys[0];
  const last = keys.at(-1);
  return Boolean(first && last && startKey <= last && endKey >= first);
}

function budapestMinutes(value: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: BUDAPEST_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(value));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return Number(values.hour ?? 0) * 60 + Number(values.minute ?? 0);
}

export function eventMatchesPreciseTime(
  startAt: string,
  endAt: string | undefined,
  timeKnown: boolean,
  selectedDateKey: string,
  selectedHour: number,
  selectedMinute: number,
) {
  if (!isDateKey(selectedDateKey)) return true;
  const startKey = budapestDateKey(startAt);
  const endKey = budapestDateKey(endAt ?? startAt);
  if (selectedDateKey < startKey || selectedDateKey > endKey) return false;

  const selectedMinutes = Math.max(0, Math.min(23, selectedHour)) * 60
    + Math.max(0, Math.min(59, selectedMinute));

  if (startKey < selectedDateKey && endKey > selectedDateKey) return true;
  if (startKey < selectedDateKey && endKey === selectedDateKey) {
    return Boolean(endAt) && budapestMinutes(endAt as string) >= selectedMinutes;
  }
  if (startKey === selectedDateKey && endKey > selectedDateKey) return true;
  if (!timeKnown) return false;

  const startsAfterSelection = budapestMinutes(startAt) >= selectedMinutes;
  const isOngoing = Boolean(endAt) && budapestMinutes(startAt) <= selectedMinutes
    && budapestMinutes(endAt as string) >= selectedMinutes;
  return startsAfterSelection || isOngoing;
}
