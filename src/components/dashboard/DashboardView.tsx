import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Hourglass, X, Info, CalendarX } from 'lucide-react';
import { StoryPoint, Project } from '../../types';
import { Weekend } from '../../lib/weekend';
import { WeekendFile } from '../../lib/useWeekendFiles';
import { WeekendRow, AttentionItem, ROW_STATUS, ROW_STATUS_ORDER, countBy, kindOf } from '../../lib/weekendModel';
import { totals, deptStats } from '../../lib/weekendData';
import { DeptBars, JobsModal, JobFilter, PeriodChip } from './Jobs';
import { DemandSummary } from './Demand';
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

export function DashboardView(p: DashboardProps) {
  const [deptOpen, setDeptOpen] = useState<JobFilter | 'all' | null>(null);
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

  // jobs per department, with sub-departments (הקמת / תחזוקת חשמול)
  const depts = useMemo(() => deptStats(s), [s]);
  const period = s?.period;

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
          <Kpi value={t?.coverage != null ? `${t.coverage === 100 ? '✓ ' : ''}${t.coverage}%` : '—'} tone={t?.coverage != null ? (t.coverage === 100 ? 'good' : 'bad') : 'default'}
            label='כיסוי דרישות בסופ"ש' sub={t?.coverage != null ? (t.coverage === 100 ? `כל הדרישות כוסו · ${t.actual} אנשים` : `${t.actual} אנשים · יש דרישות שלא כוסו`) : 'אין קובץ נתונים'} />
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

        <div className="grid grid-cols-1 lg:grid-cols-[1.55fr_1fr] gap-4">
          {/* (6) demand summary and external works, one card */}
          <Card n={6} id="demand" title="סיכום דרישות פתוחות כללי" highlight={hl(6) || hl(7)}
            right={<span className="flex items-center gap-2">
              <span className="text-xs text-gray-400 whitespace-nowrap">סופ"ש {period ?? p.weekend.fullLabel}</span>
              {p.onPdf && <button onClick={p.onPdf} className="text-xs font-semibold border border-gray-200 rounded-lg px-2.5 py-1 hover:bg-gray-50 whitespace-nowrap">⬇ PDF להנהלה</button>}
            </span>}>
            {!s || (!s.resources.length && !s.extraResources?.length && !Object.keys(s.kpis).length)
              ? <Empty>יוצג אחרי העלאת קובץ הנתונים של סוף השבוע</Empty>
              : <DemandSummary s={s} />}
          </Card>

          {/* (8) jobs per department */}
          <Card n={8} id="depts" title="כמות עבודות לכל מנהלת / אגף" sub={<PeriodChip period={period} />} highlight={hl(8)}
            right={depts.length ? <span className="text-xs text-gray-400 whitespace-nowrap">סה"כ {t?.jobs}</span> : undefined}>
            {!depts.length ? <Empty>יוצג אחרי העלאת קובץ הנתונים</Empty> : (
              <>
                <DeptBars stats={depts} onOpen={f => s?.jobs.length && setDeptOpen(f)} />
                <p className="text-[11px] text-gray-400 pt-2">
                  {s?.jobs.length
                    ? <>לחיצה על מנהלת / אגף או תת-מנהלת פותחת את רשימת העבודות (מיקום, מנה"פ, מהות העבודה והערות) · <button type="button" onClick={() => setDeptOpen('all')} className="text-blue-700 hover:underline">כל העבודות</button></>
                    : 'המספרים מטבלת הסיכום בקובץ. רשימת העבודות תוצג כשבקובץ יהיה גיליון סופ"ש.'}
                </p>
              </>
            )}
          </Card>
        </div>
      </div>
      {deptOpen && s && (
        <JobsModal jobs={s.jobs} stats={depts} period={period} initial={deptOpen === 'all' ? undefined : deptOpen} onClose={() => setDeptOpen(null)} />
      )}
    </div>
  );
}
