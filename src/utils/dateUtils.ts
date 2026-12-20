/**
 * Converts a Date object (or current date) into local YYYY-MM-DD format
 * without UTC timezone drift.
 */
export function toLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getOffsetDateKey(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return toLocalDateKey(d);
}

const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

const ARABIC_WEEKDAYS = [
  'الأحد',
  'الاثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
];

/**
 * Formats a YYYY-MM-DD string into readable Arabic date (e.g., السبت، 19 ديسمبر 2026).
 */
export function formatArabicDate(dateKey: string, includeWeekday = true): string {
  if (!dateKey) return '';
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateKey;
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  const day = date.getDate();
  const month = ARABIC_MONTHS[date.getMonth()];
  const year = date.getFullYear();
  if (!includeWeekday) {
    return `${day} ${month} ${year}`;
  }
  const weekday = ARABIC_WEEKDAYS[date.getDay()];
  return `${weekday}، ${day} ${month} ${year}`;
}

/**
 * Formats an ISO timestamp into short Arabic date + 24h time.
 */
export function formatArabicDateTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  const dateKey = toLocalDateKey(date);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${formatArabicDate(dateKey, false)} · ${hours}:${minutes}`;
}

export function formatShortTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}
