import { Weekend, arrangementSpan, dayTime, hasDates } from '../../lib/weekend';
import { WeekendRow, ROW_STATUS } from '../../lib/weekendModel';
import { TRAFFIC_STATUS } from '../../lib/traffic';
import { Project } from '../../types';

/** Bar colour: the date status (green running, red ended, orange not started). */
const barColor = (r: WeekendRow) => ROW_STATUS[r.status].color;

const rowName = (r: WeekendRow) => {
  const p = r.arrangement;
  const what = r.project?.trim() || p?.title?.trim();
  return what && what !== r.location ? `${what} - ${r.location}` : r.location;
};

/**
 * One row per arrangement of the weekend. The bar spans its start to end inside Friday 06:00 to Sunday 12:00;
 * the red line is now. A dashed row means the arrangement has no dates, or there is no arrangement in the system.
 */
export function Timeline({ rows, weekend, now, onSelect, marked }: {
  rows: WeekendRow[]; weekend: Weekend; now: Date; onSelect?: (p: Project) => void; marked?: Set<string>;
}) {
  const t0 = weekend.axisStart.getTime(), t1 = weekend.axisEnd.getTime(), span = t1 - t0;
  const pos = (d: Date) => Math.min(100, Math.max(0, ((d.getTime() - t0) / span) * 100));
  const ticks: Date[] = [];
  for (let t = t0 + 6 * 3600e3; t < t1; t += 12 * 3600e3) ticks.push(new Date(t));
  const nowIn = now.getTime() >= t0 && now.getTime() <= t1;

  const visible = rows.filter(r => r.status !== 'cancelled');
  if (!visible.length) return <p className="text-sm text-gray-400 py-6 text-center">אין הסדרי תנועה לסוף השבוע הזה</p>;

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[640px]">
        <div className="relative pt-6">
          {visible.map(r => {
            const p = r.arrangement;
            const span = p && hasDates(p) ? arrangementSpan(p) : null;
            const s = span?.start ?? (span?.end ? weekend.axisStart : null);
            const e = span?.end;
            const dashed = !p || !e || r.status === 'missing';
            const isMarked = !!p && marked?.has(p.id);
            const left = s ? pos(s) : 0, right = e ? pos(e) : 0;
            const overStart = !!s && s.getTime() < t0, overEnd = !!e && e.getTime() > t1;
            const longRun = overStart && overEnd;
            return (
              <div key={r.key} className={`flex items-center gap-3 h-9 ${isMarked ? 'bg-violet-50 ring-2 ring-violet-400 rounded-lg' : ''}`}>
                <button type="button" disabled={!p || !onSelect} onClick={() => p && onSelect?.(p)}
                  className="w-56 shrink-0 text-sm text-gray-800 text-right truncate enabled:hover:text-blue-700" title={rowName(r)}>
                  {rowName(r)}
                </button>
                <div className="relative flex-1 h-7">
                  {ticks.map(t => <span key={t.getTime()} className="absolute top-0 bottom-0 border-r border-gray-100" style={{ right: `${pos(t)}%` }} />)}
                  {dashed ? (
                    <div className="absolute inset-y-1 inset-x-0 border border-dashed border-gray-300 rounded-md flex items-center justify-start px-3">
                      <span className={`text-[11px] ${r.status === 'missing' ? 'text-red-600 font-semibold' : 'text-gray-400'}`}>
                        {r.status === 'missing' ? 'אין הסדר במערכת' : 'אין תאריכים במערכת'}
                      </span>
                    </div>
                  ) : right > left || longRun ? (
                    <div className="absolute inset-y-1 rounded-md flex items-center justify-center text-white text-[11px] font-semibold px-2 overflow-hidden whitespace-nowrap"
                      style={{ right: `${left}%`, width: `${Math.max(right - left, 1.5)}%`, background: barColor(r) }}
                      title={`${rowName(r)} · ${s ? dayTime(s) : ''} - ${dayTime(e!)} · ${ROW_STATUS[r.status].label}`}>
                      {longRun ? <>◀ פעיל לאורך כל סוף השבוע ▶</> : <>{s ? dayTime(s) : ''} - {dayTime(e!)}</>}
                    </div>
                  ) : (
                    <div className="absolute inset-y-1 inset-x-0 flex items-center px-3 text-[11px] text-gray-400">
                      {e!.getTime() < t0 ? `הסתיים ${dayTime(e!)}` : `מתחיל ${s ? dayTime(s) : ''}`}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          {nowIn && (
            <div className="absolute top-0 bottom-0 pointer-events-none" style={{ right: `calc(14.75rem + (100% - 14.75rem) * ${pos(now) / 100})` }}>
              <span className="absolute top-0 translate-x-1/2 text-[11px] font-semibold text-red-600 whitespace-nowrap">עכשיו: {dayTime(now)}</span>
              <span className="absolute top-5 bottom-0 border-r-2 border-red-500" />
            </div>
          )}
        </div>
        <div className="relative h-5 mr-[14.75rem] mt-1">
          {ticks.map(t => (
            <span key={t.getTime()} className="absolute text-[11px] text-gray-400 translate-x-1/2 whitespace-nowrap" style={{ right: `${pos(t)}%` }}>{dayTime(t)}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

export function TimelineLegend() {
  return (
    <div className="flex gap-1.5 text-[11px] font-semibold">
      {(['active', 'ended', 'upcoming'] as const).map(s => (
        <span key={s} className={`rounded-full px-2 py-0.5 ${TRAFFIC_STATUS[s].bg} ${TRAFFIC_STATUS[s].text}`}>● {TRAFFIC_STATUS[s].label}</span>
      ))}
    </div>
  );
}
