import { isBefore, parseISO, startOfDay } from "date-fns";

export function parseApiDate(dateStr) {
  if (!dateStr || typeof dateStr !== "string") return null;
  return parseISO(dateStr);
}

export function isBeforeToday(date) {
  if (!date) return false;
  return isBefore(startOfDay(date), startOfDay(new Date()));
}

