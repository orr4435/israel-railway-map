import { Project, StoryPoint } from '../types';
import { TRAFFIC_STATUS, TrafficStatus, getTrafficStatus, isCancelledArrangement, isTraffic, matchStation, normalizeName } from './traffic';
import { Weekend, inWeekend, hasDates } from './weekend';
import { WeekendSummary, coverageOf, isCovered, locationKey } from './weekendData';

/** Status of a weekend row: the date status, or a state that comes from the file / handling status. */
export type RowStatus = TrafficStatus | 'pending' | 'cancelled' | 'missing';

export const ROW_STATUS: Record<RowStatus, { label: string; color: string; bg: string; text: string }> = {
  active:    { ...TRAFFIC_STATUS.active },
  upcoming:  { ...TRAFFIC_STATUS.upcoming },
  ended:     { ...TRAFFIC_STATUS.ended },
  no_end:    { ...TRAFFIC_STATUS.no_end, label: 'חסר תאריך' },
  pending:   { label: 'ממתין לאישור', color: '#8b5cf6', bg: 'bg-violet-100', text: 'text-violet-700' },
  cancelled: { label: 'בוטל',          color: '#9ca3af', bg: 'bg-gray-200',   text: 'text-gray-600' },
  missing:   { label: 'לא קיים במערכת', color: '#7f1d1d', bg: 'bg-red-50',    text: 'text-red-800' },
};
export const ROW_STATUS_ORDER: RowStatus[] = ['active', 'upcoming', 'ended', 'no_end', 'pending', 'cancelled', 'missing'];

export interface WeekendRow {
  key: string;
  location: string;          // from the file, or the arrangement's location
  project?: string;          // project name from the file
  kind?: string;             // זמני / קבוע
  note?: string;             // בוטל / טרם אושר …
  arrangement?: Project;
  status: RowStatus;
  fromFile: boolean;
  overrideKey?: string;      // key in the weekend file's overrides (rows from the file)
  cancel?: { source: 'arrangement' | 'manual' | 'file'; at?: string; by?: string; reason?: string };
}

const isCancelled = (s?: string) => !!s && /בוטל|מבוטל/.test(s);
const isPending   = (s?: string) => !!s && /טרם אושר|טרם התקבל|ממתין|בהליך אישור/.test(s);

export function kindOf(p: Project): string | undefined {
  if (p.extra?.kind) return p.extra.kind;
  const s = p.arrangementStatus?.trim();
  return s === 'זמני' || s === 'קבוע' ? s : undefined;
}

/** Status of an arrangement on its own: handling status first (cancelled / pending), then its dates. */
export function arrangementRowStatus(p: Project, now = new Date()): RowStatus {
  const h = p.extra?.handlingStatus ?? p.arrangementStatus;
  if (isCancelled(h)) return 'cancelled';
  if (isPending(h)) return 'pending';
  return getTrafficStatus(p, now);
}

const words = (s: string) => ` ${normalizeName(s)} `;
const contains = (a: string, b: string) => { const x = normalizeName(b); return x.length >= 3 && words(a).includes(` ${x} `); };

function stationOf(p: Project, stations: StoryPoint[]): string | undefined {
  if (p.matchedStation) return p.matchedStation;
  return p.locationName ? matchStation(p.locationName, stations)?.title : undefined;
}

/** Rows for the weekend: the file's locations matched to arrangements, plus arrangements of the weekend not in the file. */
export function buildWeekendRows(all: Project[], summary: WeekendSummary | undefined, stations: StoryPoint[], w: Weekend, now = new Date()): WeekendRow[] {
  const traffic = all.filter(isTraffic);
  const inW = new Set(traffic.filter(p => inWeekend(p, w)).map(p => p.id));
  const stationById = new Map(traffic.map(p => [p.id, stationOf(p, stations)]));
  const claimed = new Set<string>();

  const find = (loc: string, project?: string): Project | undefined => {
    const st = matchStation(loc, stations)?.title;
    const cands = traffic.filter(p => !claimed.has(p.id) && (
      (st && stationById.get(p.id) === st) ||
      contains(p.locationName ?? '', loc) || contains(loc, p.locationName ?? '') || contains(p.title, loc)));
    const score = (p: Project) =>
      (inW.has(p.id) ? 4 : 0) +
      (project && (contains(p.title, project) || contains(project, p.title)) ? 2 : 0) +
      (hasDates(p) ? 1 : 0);
    return cands.sort((a, b) => score(b) - score(a))[0];
  };

  const rows: WeekendRow[] = [];
  if (summary?.locations.length) {
    // cancelled rows last, so a live row gets the arrangement first
    const order = summary.locations.map((l, i) => ({ l, i })).sort((a, b) => Number(isCancelled(a.l.note)) - Number(isCancelled(b.l.note)));
    const byIndex: WeekendRow[] = [];
    order.forEach(({ l, i }) => {
      const p = find(l.location, l.project);
      if (p) claimed.add(p.id);
      const overrideKey = locationKey(l.location, l.project);
      const ov = summary.overrides?.[overrideKey];
      const arrCancelled = !!p && isCancelledArrangement(p);
      const cancelled = (ov ? ov.cancelled : isCancelled(l.note)) || arrCancelled;
      const status: RowStatus = cancelled ? 'cancelled' : isPending(l.note) ? 'pending' : p ? arrangementRowStatus(p, now) : 'missing';
      const cancel: WeekendRow['cancel'] = !cancelled ? undefined
        : arrCancelled && p!.extra?.cancelled ? { source: 'arrangement', ...p!.extra.cancelled }
        : ov?.cancelled ? { source: 'manual', at: ov.at, by: ov.by, reason: ov.reason }
        : { source: 'file', reason: 'בוטל בסיכום הדרישות' };
      byIndex[i] = { key: `f${i}`, location: l.location, project: l.project, kind: l.kind, note: l.note, arrangement: p, status, fromFile: true, overrideKey, cancel };
    });
    rows.push(...byIndex);
  }
  traffic
    .filter(p => !claimed.has(p.id) && (inW.has(p.id) || (!summary?.locations.length && !hasDates(p))))
    .forEach(p => rows.push({
      key: p.id, location: p.locationName || p.matchedStation || p.title, kind: kindOf(p),
      arrangement: p, status: arrangementRowStatus(p, now), fromFile: false,
      cancel: isCancelledArrangement(p) ? { source: 'arrangement' as const, ...p.extra?.cancelled } : undefined,
    }));
  return rows;
}

// ── "דורש טיפול" ───────────────────────────────────────────────────────────────
export type AttentionIcon = 'missing' | 'pending' | 'cancelled' | 'gap' | 'info' | 'date';
export interface AttentionItem { icon: AttentionIcon; strong: string; text: string; arrangementId?: string; section?: string }

export function attentionItems(rows: WeekendRow[], summary?: WeekendSummary): AttentionItem[] {
  const out: AttentionItem[] = [];
  rows.forEach(r => {
    if (r.status === 'missing') out.push({ icon: 'missing', strong: r.location, text: 'מופיע בסיכום הדרישות ואין לו הסדר תנועה', section: 'timeline' });
    else if (r.status === 'pending') out.push({ icon: 'pending', strong: r.location, text: 'טרם התקבל אישור', arrangementId: r.arrangement?.id });
    else if (r.status === 'cancelled' && r.arrangement && !isCancelledArrangement(r.arrangement)) out.push({ icon: 'cancelled', strong: `${r.location}${r.project ? ` ${r.project.trim()}` : ''}`, text: 'בוטל, להסיר מהמפה', arrangementId: r.arrangement.id });
    else if (r.status === 'no_end') out.push({ icon: 'date', strong: r.location, text: hasDates(r.arrangement!) ? 'חסר תאריך סיום' : 'אין תאריכים במערכת', arrangementId: r.arrangement?.id });
  });
  summary?.resources.forEach(res => {
    const c = coverageOf(res);
    if (!isCovered(res) && c !== null) out.push({ icon: 'gap', strong: res.name, text: `כיסוי ${c}% בלבד (${res.actual} מתוך ${res.demand})`, section: 'demand' });
  });
  if (summary) {
    const sh = summary.kpis.shorts;
    if (sh?.approx && sh.value !== null) out.push({ icon: 'info', strong: 'מקצרים להתקנה', text: `יעודכן בהמשך (בערך ${sh.value})`, section: 'demand' });
    if (!summary.kpis.mobileTools || summary.kpis.mobileTools.value === null) out.push({ icon: 'info', strong: 'כלים ניידים בסופ"ש', text: 'חסר נתון', section: 'demand' });
  }
  return out;
}

export function countBy(rows: WeekendRow[]): Record<RowStatus, number> {
  const c = Object.fromEntries(ROW_STATUS_ORDER.map(s => [s, 0])) as Record<RowStatus, number>;
  rows.forEach(r => c[r.status]++);
  return c;
}
