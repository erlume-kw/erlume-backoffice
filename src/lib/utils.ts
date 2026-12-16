import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Format a Date as a local YYYY-MM-DD string (no timezone shift).
 * Use this for date-only pickers instead of `date.toISOString().slice(0, 10)`,
 * which converts local midnight to UTC and can land on the previous day
 * (e.g. Kuwait UTC+3: picking the 23rd would save as the 22nd).
 */
export function toLocalDateString(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
