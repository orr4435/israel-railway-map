import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Hourglass, X, Info, CalendarX } from 'lucide-react';
import { StoryPoint, Project } from '../../types';
import { Weekend } from '../../lib/weekend';
import { WeekendFile } from '../../lib/useWeekendFiles';
import { WeekendRow, AttentionItem, ROW_STATUS, ROW_STATUS_ORDER, countBy, kindOf } from '../../lib/weekendModel';
import { totals, coverageOf, JobRow } from '../../lib/weekendData';
import { Card, Donut, Empty, Kpi } from './parts';
import { Timeline, TimelineLegend } from './Timeline';
import { MiniMap } from './MiniMap';
import { DataFiles } from './DataFiles';

export interface DashboardProps {
  points: StoryPoint[];
  weekend: Weekend;
  file?: WeekendFile;
  rows: WeekendRow[];
  attention: AttentionItem[];
  now: Date;
  canEdit: boolean; shared: boolean;
  onUpload: (f: File) => Promise<unknown>; onRemove: () => Promise<void>;
  requireEditor: (action: () => void) => void;
  onOpenMap: () => void;
  onSelectProject: (p: Project) => void;
  scrollTarget?: string | null;          // element id to scroll to (e.g. "demand")
  marked?: Set<string>;                  // arrangement ids marked by Jimmy
  highlightCard?: number | null;         // card number highlighted by the tour
  onPdf?: () => void;                    // print / save the weekend summary as PDF
}

const ICON: Record<AttentionItem['icon'], JSX.Element> = {
  missing:   <AlertTriangle size={14} className="text-red-600" />,
  gap:       <AlertTriangle size={14} className="text-red-600" />,
  pending:   <Hourglass size={14} className="text-amber-600" />,
  cancelled: <X size={14} className="text-gray-500" />,
  info:      <Info size={14} className="text-orange-500" />,
  date:      <CalendarX size={14} className="text-yellow-600" />,
};

export function AttentionList({ items, onItem }: { items: AttentionItem[]; onItem?: (i: AttentionItem) => void }) {
  if (!items.length) return <Empty>אין פריטים פתוחים לסוף השבוע הזה ✓</Empty>;
  return (
    <ul className="divide-y divide-gray-100">
      {items.map((it, i) => (
        <li key={i}>
          <button type="button" onClick={() => onItem?.(it)} className="w-full flex items-start gap-2 py-2 text-sm text-right hover:bg-gray-50 rounded">
            <span className="mt-0.5 shrink-0">{ICON[it.icon]}</span>
            <span className="text-gray-700"><b className="text-gray-900">{it.strong}</b> - {it.text}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function JobsModal({ dept, jobs, onClose }: { dept: string; jobs: JobRow[]; onClose: () => void }) {
  return (
    <div className="fixed inset-0 bg-black/40 z-[2000] flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[80vh] flex flex-col" dir="rtl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3 border-b">
          <h3 className="font-bold">{dept} · {jobs.length} עבודות</h3>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-full"><X size={18} /></button>
        </div>
        <div className="overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-xs text-gray-500 sticky top-0"><tr>
              <th className="text-right px-4 py-2">מספר בקשה</th><th className="text-right px-2 py-2">מנה"פ</th><th className="text-right px-2 py-2">סוג</th><th className="text-right px-2 py-2">תיאור</th>
            </tr></thead>
            <tbody>
              {jobs.map((j, i) => (
                <tr key={i} className="border-t border-gray-100">
                  <td className="px-4 py-1.5 tabular-nums">{j.requestNo || '—'}</td>
                  <td className="px-2 py-1.5">{j.manager || '—'}</td>
                  <td className="px-2 py-1.5 text-gray-500">{j.subtype || ''}</td>
                  <td className="px-2 py-1.5 text-gray-500">{[j.title, j.location].filter(Boolean).join(' · ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function DashboardView(p: DashboardProps) {
  const [deptOpen, setDeptOpen] = useState<string | null>(null);
  const s = p.file?.data;
  const t = totals(s);
  const counts = useMemo(() => countBy(p.rows), [p.rows]);
  const liveRows = p.rows.filter(r => r.status !== 'cancelled');
  const total = p.rows.length;
  const kinds = useMemo(() => {
    const k = { 'זמני': 0, 'קבוע': 0 };
    p.rows.forEach(r => { const v = r.kind ?? (r.arrangement && kindOf(r.arrangement)); if (v === 'זמני' || v === 'קבוע') k[v]++; });
    return k;
  }, [p.rows]);
  const permanentNames = p.rows.filter(r => (r.kind ?? (r.arrangement && kindOf(r.arrangement))) === 'קבוע').map(r => r.location);

  useEffect(() => {
    // "demand-1733400000000": the suffix makes a repeated request scroll again
    if (p.scrollTarget) setTimeout(() => document.getElementById(p.scrollTarget!.split('-')[0])?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  }, [p.scrollTarget]);

  const onAttention = (it: AttentionItem) => {
    if (it.arrangementId) { const r = p.rows.find(x => x.arrangement?.id === it.arrangementId); if (r?.arrangement) p.onSelectProject(r.arrangement); return; }
    if (it.section) document.getElementById(it.section)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // jobs per department, split by subtype (הקמה / תחזוקה) when the file has it
  const depts = useMemo(() => {
    const m = new Map<string, { total: number; parts: Map<string, number>; jobs: JobRow[] }>();
    (s?.jobs ?? []).forEach(j => {
      const d = m.get(j.dept) ?? { total: 0, parts: new Map<string, number>(), jobs: [] as JobRow[] };
      d.total++; d.jobs.push(j);
      const sub = j.subtype && /הקמה|תחזוקה/.test(j.subtype) ? (/הקמה/.test(j.subtype) ? 'הקמה' : 'תחזוקה') : '';
      d.parts.set(sub, (d.parts.get(sub) ?? 0) + 1);
      m.set(j.dept, d);
    });
    return [...m.entries()].sort((a, b) => b[1].total - a[1].total);
  }, [s]);
  const maxDept = Math.max(1, ...depts.map(([, d]) => d.total));

  const hl = (n: number) => p.highlightCard === n;
  const pct = (v: number) => (total ? `${Math.round((v / total) * 100)}%` : '');

  return (
    <div className={`h-full overflow-y-auto bg-[#f1f4f9] ${p.highlightCard || p.marked?.size ? 'jimmy-focus' : ''}`} dir="rtl">
      <div className="max-w-[1500px] mx-auto p-3 sm:p-5 space-y-4">
        <DataFiles weekend={p.weekend} file={p.file} canEdit={p.canEdit} shared={p.shared}
          onUpload={p.onUpload} onRemove={p.onRemove} requireEditor={p.requireEditor} highlight={hl(10)} />

        {/* (1) weekend KPIs */}
        <div id="kpis" data-card={1} className={`grid grid-cols-2 lg:grid-cols-5 gap-3 rounded-2xl transition-all ${hl(1) ? 'is-hl ring-4 ring-violet-300' : ''}`}>
          <Kpi value={counts.active} tone="good" label="הסדרי תנועה פעילים"
            sub={`מתוך ${liveRows.length}${counts.no_end ? ` · ${counts.no_end} חסר תאריך` : ''}`} />
          <Kpi value={t?.jobs ?? '—'} label='עבודות בסופ"ש' sub={t ? `${t.depts} מנהלות` : 'אין קובץ נתונים'} />
          <Kpi value={s?.kpis.captures?.value ?? '—'} label="תפיסות"
            sub={s?.kpis.shorts?.value != null ? `${s.kpis.shorts.approx ? 'כ-' : ''}${s.kpis.shorts.value} מקצרים להתקנה` : s ? 'אין נתון מקצרים' : 'אין קובץ נתונים'} />
          <Kpi value={t?.coverage != null ? `${t.coverage}%` : '—'} tone={t?.coverage != null ? (t.coverage >= 90 ? 'good' : 'bad') : 'default'}
            label='כיסוי משאבים בסופ"ש' sub={t?.coverage != null ? `${t.actual} מתוך ${t.demand}` : 'אין קובץ נתונים'} />
          <Kpi value={p.attention.length} tone={p.attention.length ? 'warn' : 'good'} label="פריטים לטיפול" sub="פערים וחוסרים בנתונים"
            onClick={() => document.getElementById('attention')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* (2) status ring */}
          <Card n={2} title="הסדרי תנועה לפי סטטוס" sub={`סופ"ש ${p.weekend.label}`} highlight={hl(2)}>
            {total === 0 ? <Empty>אין הסדרים לסוף השבוע הזה</Empty> : (
              <div className="flex flex-col items-center gap-3">
                <Donut center={total} sub="הסדרים"
                  parts={ROW_STATUS_ORDER.map(st => ({ label: ROW_STATUS[st].label, value: counts[st], color: ROW_STATUS[st].color }))} />
                <table className="w-full text-sm">
                  <tbody>
                    {ROW_STATUS_ORDER.filter(st => counts[st] > 0).map(st => (
                      <tr key={st}>
                        <td className="py-0.5"><span className="inline-block w-3 h-3 rounded-sm align-middle ml-2" style={{ background: ROW_STATUS[st].color }} />{ROW_STATUS[st].label}</td>
                        <td className="py-0.5 text-left font-semibold tabular-nums w-8">{counts[st]}</td>
                        <td className="py-0.5 text-left text-gray-400 tabular-nums w-12">{pct(counts[st])}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {(kinds['זמני'] || kinds['קבוע']) ? (
                  <p className="text-[11px] text-gray-400 self-start">זמני: {kinds['זמני']} · קבוע: {kinds['קבוע']}{permanentNames.length ? ` (${permanentNames.join(', ')})` : ''}</p>
                ) : null}
              </div>
            )}
          </Card>

          {/* (3) map */}
          <Card n={3} title="מפה" sub="הסדרי תנועה ותחנות" highlight={hl(3)}>
            <MiniMap rows={p.rows} points={p.points} onExpand={p.onOpenMap} onSelect={p.onSelectProject} />
          </Card>

          {/* (4) needs attention */}
          <Card n={4} id="attention" title="דורש טיפול" highlight={hl(4)}
            right={p.attention.length ? <span className="bg-red-50 text-red-600 text-xs font-bold rounded-full px-2 py-0.5">{p.attention.length}</span> : undefined}>
            <AttentionList items={p.attention} onItem={onAttention} />
          </Card>
        </div>

        {/* (5) timeline */}
        <Card n={5} id="timeline" title={`הסדרי תנועה - ציר זמן סופ"ש ${p.weekend.workLabel}`} right={<TimelineLegend />} highlight={hl(5) || !!p.marked?.size}
          tag={p.marked?.size ? 'מסומן לפי ג\'ימי' : undefined}>
          <div><Timeline rows={p.rows} weekend={p.weekend} now={p.now} onSelect={p.onSelectProject} marked={p.marked} /></div>
        </Card>

        <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr_1.2fr] gap-4">
          {/* (6) demand summary */}
          <Card n={6} id="demand" title="סיכום דרישות פתוחות - כללי" sub={`סופ"ש ${p.weekend.fullLabel}`} highlight={hl(6)}
            right={p.onPdf && <button onClick={p.onPdf} className="text-xs font-semibold border border-gray-200 rounded-lg px-2.5 py-1 hover:bg-gray-50 whitespace-nowrap">⬇ PDF להנהלה</button>}>
            {!s?.resources.length ? <Empty>יוצג אחרי העלאת קובץ הנתונים של סוף השבוע</Empty> : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm min-w-[420px]">
                    <thead className="text-xs text-gray-500 bg-gray-50"><tr>
                      <th className="text-right px-2 py-1.5 font-semibold">סוג משאב</th>
                      <th className="px-2 py-1.5 font-semibold">דרישה</th><th className="px-2 py-1.5 font-semibold">בפועל</th>
                      <th className="px-2 py-1.5 font-semibold">פער</th><th className="px-2 py-1.5 font-semibold w-40">כיסוי</th>
                    </tr></thead>
                    <tbody>
                      {[...s.resources, ...(t && t.demand ? [{ name: 'סה"כ משאבים', demand: t.demand, actual: t.actual, total: true }] : [])].map((r, i) => {
                        const c = coverageOf(r);
                        const gap = r.demand !== null && r.actual !== null ? r.actual - r.demand : null;
                        const isTotal = 'total' in r;
                        return (
                          <tr key={i} className={`border-t border-gray-100 ${isTotal ? 'font-bold' : ''}`}>
                            <td className="px-2 py-1.5">{r.name}</td>
                            <td className="px-2 py-1.5 text-center tabular-nums">{r.demand ?? '-'}</td>
                            <td className="px-2 py-1.5 text-center tabular-nums">{r.actual ?? '-'}</td>
                            <td className={`px-2 py-1.5 text-center tabular-nums font-semibold ${gap === null ? 'text-gray-300' : gap < 0 ? 'text-red-600' : 'text-green-600'}`}>
                              {gap === null ? '-' : gap > 0 ? `+${gap}` : gap}
                            </td>
                            <td className="px-2 py-1.5">
                              {c === null ? <span className="text-xs text-gray-400">אין נתון בפועל</span> : (
                                <div className="flex items-center gap-2">
                                  <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden" title={`${c}%`}>
                                    <div className="h-full rounded-full" style={{ width: `${Math.min(c, 100)}%`, background: isTotal ? '#f97316' : c >= 100 ? '#16a34a' : '#dc2626' }} />
                                  </div>
                                  <span className={`text-xs font-bold tabular-nums w-10 text-left ${c >= 100 ? 'text-green-600' : isTotal ? 'text-orange-500' : 'text-red-600'}`}>{c}%</span>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">
                  {[
                    [t?.jobs ?? '—', 'כמות עבודות'],
                    [s.kpis.captures?.value ?? '—', 'כמות תפיסות'],
                    [s.kpis.shorts?.value != null ? `${s.kpis.shorts.approx ? '~' : ''}${s.kpis.shorts.value}` : '—', s.kpis.shorts?.approx ? 'מקצרים להתקנה (יעודכן)' : 'מקצרים להתקנה'],
                    [s.kpis.mobileTools?.value ?? '-', 'כלים ניידים בסופ"ש'],
                  ].map(([v, l]) => (
                    <div key={String(l)} className="bg-gray-50 rounded-xl px-3 py-2">
                      <div className="text-xl font-bold text-gray-900">{v}</div>
                      <div className="text-[11px] text-gray-500">{l}</div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </Card>

          {/* (7) external works */}
          <Card n={7} id="external" title="עבודות חוץ" sub="דרישה" highlight={hl(7)}>
            {!s?.external.length ? <Empty>יוצג אחרי העלאת קובץ הנתונים</Empty> : (
              <div className="space-y-2">
                {s.external.map(e => (
                  <div key={e.name} className="flex items-center justify-between bg-gray-50 rounded-xl px-4 py-3">
                    <span className="text-sm text-gray-700">{e.name}</span>
                    <span className="text-2xl font-bold text-gray-900 tabular-nums">{e.count}</span>
                  </div>
                ))}
                <div className="flex items-center justify-between border-t border-gray-200 px-4 pt-3">
                  <span className="text-sm font-bold">סה"כ עבודות חוץ</span>
                  <span className="text-2xl font-bold text-blue-700 tabular-nums">{t?.externalTotal}</span>
                </div>
              </div>
            )}
          </Card>

          {/* (8) jobs per department */}
          <Card n={8} id="depts" title="כמות עבודות לכל מנהלת / אגף" right={depts.length ? <span className="text-xs text-gray-400">סה"כ {s?.jobs.length}</span> : undefined} highlight={hl(8)}>
            {!depts.length ? <Empty>יוצג אחרי העלאת קובץ הנתונים</Empty> : (
              <div className="space-y-2">
                {depts.map(([dept, d]) => (
                  <button key={dept} type="button" onClick={() => setDeptOpen(dept)}
                    className="w-full flex items-center gap-2 text-sm hover:bg-gray-50 rounded-lg py-0.5" title={`${dept}: ${d.total} עבודות · לחיצה לרשימה`}>
                    <span className="w-28 shrink-0 text-right truncate text-gray-700">{dept}</span>
                    <div className="flex-1 h-6 bg-gray-100 rounded-md overflow-hidden flex">
                      {[...d.parts.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([sub, v], i) => (
                        <div key={sub || 'all'} className="h-full flex items-center justify-center text-[11px] font-semibold text-white whitespace-nowrap overflow-hidden"
                          style={{ width: `${(v / maxDept) * 100}%`, background: i === 0 ? '#2563eb' : '#60a5fa', marginLeft: i ? 2 : 0 }}>
                          {sub ? `${sub} ${v}` : v}
                        </div>
                      ))}
                    </div>
                    <span className="w-7 text-left font-bold tabular-nums">{d.total}</span>
                  </button>
                ))}
                <p className="text-[11px] text-gray-400 pt-1">לחיצה על מנהלת פותחת את רשימת העבודות שלה (מספר בקשה ומנה"פ)</p>
              </div>
            )}
          </Card>
        </div>
      </div>
      {deptOpen && <JobsModal dept={deptOpen} jobs={depts.find(([d]) => d === deptOpen)?.[1].jobs ?? []} onClose={() => setDeptOpen(null)} />}
    </div>
  );
}
