export function formatLocalDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getLocalDateOffset(daysAhead = 0) {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return formatLocalDate(d);
}

export function parseDateString(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

export function addDaysToDateString(dateStr, days) {
  const d = parseDateString(dateStr) || new Date();
  d.setDate(d.getDate() + days);
  return formatLocalDate(d);
}

export function diffNights(checkIn, checkOut) {
  const start = parseDateString(checkIn);
  const end = parseDateString(checkOut);
  if (!start || !end) return 0;
  return Math.max(0, Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)));
}

export function formatShortDate(dateStr) {
  const d = parseDateString(dateStr);
  if (!d) return 'Select date';
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

export function getNextWeekendRange() {
  const today = new Date();
  const day = today.getDay(); // 0=Sun..5=Fri..6=Sat
  const daysToFriday = (5 - day + 7) % 7 || 7;
  const fri = new Date(today.getFullYear(), today.getMonth(), today.getDate() + daysToFriday);
  const sun = new Date(fri.getFullYear(), fri.getMonth(), fri.getDate() + 2);
  return { checkIn: formatLocalDate(fri), checkOut: formatLocalDate(sun) };
}
