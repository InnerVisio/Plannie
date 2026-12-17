/**
 * Plannie stores every date as epoch milliseconds that were produced by a browser running in the
 * agency's timezone (a `datetime-local` input → `new Date(...)`). An agent's "20. 12. v 10:00"
 * must therefore mean 10:00 in that timezone, no matter where this server runs.
 */

const LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?$/;
const HAS_OFFSET_RE = /(Z|[+-]\d{2}:?\d{2})$/i;

/** Default time for a post given as a bare date. Events always use the start of the day. */
export const DEFAULT_POST_TIME = { hour: 9, minute: 0 };

function zoneParts(ms: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    weekday: 'short',
  }).formatToParts(new Date(ms));
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return {
    year: Number(get('year')), month: Number(get('month')), day: Number(get('day')),
    hour: Number(get('hour')), minute: Number(get('minute')), second: Number(get('second')),
    weekday: get('weekday'),
  };
}

/** Offset of `timeZone` from UTC at instant `ms`, in milliseconds. */
function offsetAt(ms: number, timeZone: string): number {
  const p = zoneParts(ms, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

/** Wall-clock time in `timeZone` → epoch ms. Handles DST by re-checking the offset once. */
export function zonedToEpoch(
  y: number, m: number, d: number, hh: number, mm: number, timeZone: string,
): number {
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let result = guess - offsetAt(guess, timeZone);
  const second = guess - offsetAt(result, timeZone);
  if (second !== result) result = second;
  return result;
}

export class DateInputError extends Error {}

/**
 * Accepts "2026-12-20", "2026-12-20T10:00", "2026-12-20 10:00" (wall-clock in `timeZone`)
 * or a full ISO string with an offset ("2026-12-20T09:00:00Z").
 */
export function parseDateInput(
  input: string,
  timeZone: string,
  opts: { startOfDay?: boolean } = {},
): number {
  const value = input.trim();
  const local = LOCAL_RE.exec(value);
  if (local) {
    const [, y, m, d, hh, mm] = local;
    const year = Number(y), month = Number(m), day = Number(d);
    const probe = new Date(Date.UTC(year, month - 1, day));
    if (probe.getUTCFullYear() !== year || probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) {
      throw new DateInputError(`Neplatné datum "${input}".`);
    }
    let hour: number, minute: number;
    if (opts.startOfDay) {
      hour = 0; minute = 0;
    } else if (hh !== undefined) {
      hour = Number(hh); minute = Number(mm);
      if (hour > 23 || minute > 59) throw new DateInputError(`Neplatný čas "${input}".`);
    } else {
      ({ hour, minute } = DEFAULT_POST_TIME);
    }
    return zonedToEpoch(year, month, day, hour, minute, timeZone);
  }
  if (HAS_OFFSET_RE.test(value)) {
    const ms = Date.parse(value);
    if (!Number.isNaN(ms)) {
      if (!opts.startOfDay) return ms;
      const p = zoneParts(ms, timeZone);
      return zonedToEpoch(p.year, p.month, p.day, 0, 0, timeZone);
    }
  }
  throw new DateInputError(
    `Datum "${input}" nerozumím. Použij "YYYY-MM-DD" nebo "YYYY-MM-DDTHH:mm" (čas v ${timeZone}).`,
  );
}

const WEEKDAY_CS: Record<string, string> = {
  Mon: 'po', Tue: 'út', Wed: 'st', Thu: 'čt', Fri: 'pá', Sat: 'so', Sun: 'ne',
};

/** Epoch ms → "2026-12-20T10:00" in `timeZone` (the format the tools accept back). */
export function formatLocal(ms: number, timeZone: string): string {
  const p = zoneParts(ms, timeZone);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

export function weekdayCs(ms: number, timeZone: string): string {
  return WEEKDAY_CS[zoneParts(ms, timeZone).weekday] ?? '';
}
