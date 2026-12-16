import { Fragment, useMemo, useState } from 'react';
import { X, ChevronDown, ChevronLeft } from 'lucide-react';
import { DeptStat, JobRow } from '../../lib/weekendData';

export interface JobFilter { dept: string; sub?: string }

/** "הקמת חשמול" → "הקמה" (the label inside a split bar). */
const shortSub = (s: string) => s.replace(/^הקמת\s.*/, 'הקמה').replace(/^תחזוקת\s.*/, 'תחזוקה');

function Bar({ width, segments }: { width: number; segments: { label?: string; value: number; color: string }[] }) {
  const sum = segments.reduce((a, s) => a + s.value, 0) || 1;
  return (
    <div className="flex-1 h-[22px] rounded-md overflow-hidden flex" style={{ background: '#eef0f4' }}>
      <div className="h-full flex" style={{ width: `${width}%` }}>
        {segments.map((s, i) => (
          <div key={i} className="h-full flex items-center justify-center text-[11px] font-bold text-white whitespace-nowrap overflow-hidden"
            style={{ width: `${(s.value / sum) * 100}%`, background: s.color }}>
            {s.label ? `${s.label} ${s.value}` : s.value}
          </div>
        ))}
      </div>
    </div>
  );
}

/** (8) Jobs per department: a main row per department, and a row per sub-department when it has them. */
export function DeptBars({ stats, onOpen }: { stats: DeptStat[]; onOpen: (f: JobFilter) => void }) {
  const max = Math.max(1, ...stats.map(d => d.total));
  return (
    <div className="space-y-1.5">
      {stats.map(d => (
        <div key={d.dept} className={d.subs.length ? 'bg-gray-50 rounded-lg py-1 -mx-1 px-1' : ''}>
          <button type="button" onClick={() => onOpen({ dept: d.dept })} title={`${d.dept}: ${d.total} עבודות · לחיצה לרשימה`}
            className="w-full flex items-center gap-2 text-sm hover:bg-gray-100 rounded-md py-0.5">
            {d.subs.length ? <ChevronDown size={13} className="text-gray-400 shrink-0" /> : <ChevronLeft size={13} className="text-gray-300 shrink-0" />}
            <span className={`w-28 shrink-0 text-right truncate ${d.subs.length ? 'font-bold text-gray-900' : 'text-gray-700'}`}>{d.dept}</span>
            <Bar width={(d.total / max) * 100}
              segments={d.subs.length ? d.subs.map(s => ({ label: shortSub(s.name), value: s.count, color: s.color })) : [{ value: d.total, color: d.color }]} />
            <span className="w-7 text-left font-bold tabular-nums">{d.total}</span>
          </button>
          {d.subs.map(s => (
            <button key={s.name} type="button" onClick={() => onOpen({ dept: d.dept, sub: s.name })} title={`${s.name}: ${s.count} עבודות · לחיצה לרשימה`}
              className="w-full flex items-center gap-2 text-xs hover:bg-gray-100 rounded-md py-0.5">
              <span className="w-[13px] shrink-0" />
              <span className="w-28 shrink-0 text-right truncate text-gray-500 pr-2"><span className="text-gray-300 ml-1">└</span>{s.name}</span>
              <Bar width={(s.count / max) * 100} segments={[{ value: s.count, color: s.color }]} />
              <span className="w-7 text-left text-gray-500 tabular-nums">{s.count}</span>
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

export const PeriodChip = ({ period }: { period?: string }) => period
  ? <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-800 bg-blue-50 border border-blue-100 rounded-full px-2.5 py-0.5">📅 טווח תאריכים: {period}</span>
  : null;

function Notes({ job }: { job: JobRow }) {
  if (!job.notes) return <span className="text-gray-300">-</span>;
  const red = new Set(job.redLines ?? []);
  return (
    <div className="space-y-0.5">
      {job.notes.split('\n').map((l, i) => <p key={i} className={red.has(l) ? 'text-red-600' : ''}>{l}</p>)}
    </div>
  );
}

/** The job list of the file, filtered by department / sub-department (tabs at the top). */
export function JobsModal({ jobs, stats, period, initial, onClose }: {
  jobs: JobRow[]; stats: DeptStat[]; period?: string; initial?: JobFilter; onClose: () => void;
}) {
  const [f, setF] = useState<JobFilter | null>(initial ?? null);
  const colorOf = useMemo(() => {
    const m = new Map<string, string>();
    stats.forEach(d => { m.set(d.dept, d.color); d.subs.forEach(s => m.set(s.name, s.color)); });
    return (name: string) => m.get(name) ?? '#64748b';
  }, [stats]);
  const shown = jobs.filter(j => !f || (j.dept === f.dept && (!f.sub || j.subtype === f.sub)));
  const chip = (on: boolean) =>
    `text-sm rounded-full px-3.5 py-1 border transition-colors whitespace-nowrap ${on ? 'text-white font-semibold' : 'bg-white text-gray-700 hover:bg-gray-50 border-gray-300'}`;

  return (
    <div className="fixed inset-0 bg-black/40 z-[2000] flex items-center justify-center p-2 sm:p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-6xl max-h-[88vh] flex flex-col" dir="rtl" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-2">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="font-bold text-lg sm:text-xl text-gray-900">
              כמות עבודות לכל מנהלת / אגף · {shown.length} עבודות
              {f && <span className="text-gray-500 font-semibold text-base"> ({f.sub ?? f.dept})</span>}
            </h3>
            {period && <span className="text-sm font-semibold text-blue-800 bg-blue-50 rounded-full px-3 py-0.5">📅 סופ"ש {period}</span>}
          </div>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-full shrink-0"><X size={20} /></button>
        </div>

        {/* department tabs */}
        <div className="flex flex-wrap items-center gap-2 px-5 pb-3">
          <button onClick={() => setF(null)} className={chip(!f)} style={!f ? { background: '#14a08a', borderColor: '#14a08a' } : undefined}>
            הכל <b>{jobs.length}</b>
          </button>
          {stats.map(d => {
            const on = f?.dept === d.dept;
            return (
              <Fragment key={d.dept}>
                <button onClick={() => setF(on && !f?.sub ? null : { dept: d.dept })} className={chip(on && !f?.sub)}
                  style={on && !f?.sub ? { background: d.color, borderColor: d.color } : on ? { borderColor: d.color, color: d.color } : undefined}>
                  {d.dept} <b>{d.total}</b>{d.subs.length ? ' ▾' : ''}
                </button>
                {on && d.subs.map(s => (
                  <button key={s.name} onClick={() => setF({ dept: d.dept, sub: s.name })}
                    className={`${chip(f?.sub === s.name)} text-xs`}
                    style={f?.sub === s.name ? { background: s.color, borderColor: s.color } : { borderColor: s.color }}>
                    {s.name} <b>{s.count}</b>
                  </button>
                ))}
              </Fragment>
            );
          })}
        </div>

        <div className="overflow-auto border-t border-gray-100">
          <table className="w-full text-sm min-w-[860px]">
            <thead className="bg-gray-100 text-gray-700 sticky top-0 z-[1]"><tr>
              <th className="text-right px-4 py-2.5 font-bold w-40">מנהלת / אגף</th>
              <th className="text-right px-3 py-2.5 font-bold w-32">מנה"פ</th>
              <th className="text-right px-3 py-2.5 font-bold w-48">מיקום</th>
              <th className="text-right px-3 py-2.5 font-bold">מהות העבודה</th>
              <th className="text-right px-3 py-2.5 font-bold">הערות</th>
            </tr></thead>
            <tbody>
              {shown.map((j, i) => {
                const name = j.subtype ?? j.dept, c = colorOf(name);
                return (
                  <tr key={i} className="border-t border-gray-100 align-top">
                    <td className="px-4 py-3">
                      <span className="inline-block text-xs font-semibold rounded-md px-2 py-0.5" style={{ color: c, background: `${c}1f` }}>{name}</span>
                    </td>
                    <td className="px-3 py-3 text-gray-800">{j.manager || '-'}</td>
                    <td className="px-3 py-3 text-gray-800">{j.location || '-'}</td>
                    <td className="px-3 py-3 text-gray-700 whitespace-pre-line leading-relaxed">{j.title || (j.requestNo ? `בקשה ${j.requestNo}` : '-')}</td>
                    <td className="px-3 py-3 text-gray-700 leading-relaxed"><Notes job={j} /></td>
                  </tr>
                );
              })}
              {!shown.length && <tr><td colSpan={5} className="text-center text-gray-400 py-8">אין עבודות להצגה</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
