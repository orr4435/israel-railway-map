import { Project } from '../types';
import { combineDateTime, isTraffic } from './traffic';

/**
 * A weekend is named by its Thursday (the client's files are "סופ"ש 12-14.11" = Thursday to Saturday).
 * Work happens Friday to Sunday morning, so an arrangement belongs to the weekend when its dates
 * overlap Friday 00:00 to Sunday 12:00. The timeline draws Friday 06:00 to Sunday 12:00.
 */
export interface Weekend {
  id: string;          // Thursday, yyyy-mm-dd
  thu: Date;
  start: Date;         // Friday 00:00
  end: Date;           // Sunday 12:00
  axisStart: Date;     // Friday 06:00
  axisEnd: Date;       // Sunday 12:00
  label: string;       // "12-14.11"  (Thursday to Saturday)
  fullLabel: string;   // "12-14.11.2026"
  workLabel: string;   // "13-15.11"  (Friday to Sunday, for the timeline)
}

const pad = (n: number) => String(n).padStart(2, '0');
export const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const at = (d: Date, days: number, hour: number) => { const x = addDays(d, days); x.setHours(hour, 0, 0, 0); return x; };

function range(a: Date, b: Date, year = false): string {
  const y = year ? `.${b.getFullYear()}` : '';
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()}-${b.getDate()}.${b.getMonth() + 1}${y}`
    : `${a.getDate()}.${a.getMonth() + 1}-${b.getDate()}.${b.getMonth() + 1}${y}`;
}

export function weekendFromId(id: string): Weekend {
  const [y, m, d] = id.split('-').map(Number);
  const thu = new Date(y, m - 1, d);
  return {
    id, thu,
    start: at(thu, 1, 0), end: at(thu, 3, 12),
    axisStart: at(thu, 1, 6), axisEnd: at(thu, 3, 12),
    label: range(thu, addDays(thu, 2)),
    fullLabel: range(thu, addDays(thu, 2), true),
    workLabel: range(addDays(thu, 1), addDays(thu, 3)),
  };
}

/** The weekend that is on now, or the next one (a weekend is "current" until Sunday 12:00). */
export function currentWeekend(now = new Date()): Weekend {
  const day = new Date(now); day.setHours(0, 0, 0, 0);
  const dow = day.getDay();                       // 0 Sunday … 6 Saturday
  let thu: Date;
  if (dow >= 4) thu = addDays(day, 4 - dow);
  else if (dow === 0) thu = now.getHours() < 12 ? addDays(day, -3) : addDays(day, 4);
  else thu = addDays(day, 4 - dow);
  return weekendFromId(isoDay(thu));
}

/** Weekends to offer in the picker: 8 back and 8 ahead, plus any weekend that has a data file. */
export function weekendOptions(extraIds: string[] = [], now = new Date()): Weekend[] {
  const cur = currentWeekend(now);
  const ids = new Set<string>(extraIds);
  for (let i = -8; i <= 8; i++) ids.add(isoDay(addDays(cur.thu, i * 7)));
  return [...ids].sort().map(weekendFromId);
}

/** The arrangement's start and end as dates. A missing start counts as "already running". */
export function arrangementSpan(p: Project): { start: Date | null; end: Date | null } {
  return {
    start: combineDateTime(p.trafficStartDate, p.trafficStartTime, false),
    end: combineDateTime(p.trafficClosureDate, p.trafficEndTime, true),
  };
}

export const hasDates = (p: Project) => !!(p.trafficStartDate || p.trafficClosureDate);

/** True when the arrangement runs during the weekend, or was assigned to it in the form. */
export function inWeekend(p: Project, w: Weekend): boolean {
  if (!isTraffic(p)) return false;
  if (p.extra?.weekendId) return p.extra.weekendId === w.id;
  const { start, end } = arrangementSpan(p);
  if (!end) return false;
  return end >= w.start && (!start || start <= w.end);
}

const DAYS = ['א\'', 'ב\'', 'ג\'', 'ד\'', 'ה\'', 'ו\'', 'ש\''];
export const dayLetter = (d: Date) => DAYS[d.getDay()];
export const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
/** "ו' 20:00" */
export const dayTime = (d: Date) => `${dayLetter(d)} ${hhmm(d)}`;
