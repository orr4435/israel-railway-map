import { useMemo, useState } from 'react';
import { AlertTriangle, Hourglass, CalendarDays, Ban, RotateCcw } from 'lucide-react';
import { CancelDialog, shortDate } from './CancelDialog';
import { Project } from '../types';
import { TrafficTab } from './TrafficTab';
import { Weekend } from '../lib/weekend';
import { WeekendRow, ROW_STATUS, ROW_STATUS_ORDER, RowStatus, countBy, kindOf } from '../lib/weekendModel';
import { formatDateTime, getTrafficStatus, combineDateTime, useMinuteTick } from '../lib/traffic';
import { WeekendFile } from '../lib/useWeekendFiles';

interface Props {
  arrangements: Project[];
  rows: WeekendRow[];
  weekend: Weekend;
  file?: WeekendFile;
  activeProject?: Project;
  onSelect: (p: Project) => void;
  isExpanded: boolean;
  canEdit?: boolean;
  onEdit?: (p: Project) => void;
  onDelete?: (p: Project) => Promise<void> | void;
  onCancelRow?: (r: WeekendRow, reason: string) => Promise<void>;
  onRestoreRow?: (r: WeekendRow) => Promise<void>;
  onCancelArrangement?: (p: Project, reason: string) => Promise<void>;
  onRestoreArrangement?: (p: Project) => Promise<void>;
}

export function RowBadge({ status }: { status: RowStatus }) {
  const st = ROW_STATUS[status];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full text-[11px] font-semibold px-2 py-0.5 whitespace-nowrap ${st.bg} ${st.text}`}>
      {status === 'missing' ? <AlertTriangle size={11} /> : status === 'pending' ? <Hourglass size={11} /> : status === 'cancelled' ? <Ban size={11} /> : <span className="w-1.5 h-1.5 rounded-full" style={{ background: st.color }} />}
      {st.label}
    </span>
  );
}

function KindBadge({ kind }: { kind?: string }) {
  if (!kind) return <span className="text-gray-300">-</span>;
  const permanent = kind === 'קבוע';
  return <span className={`text-[11px] font-semibold rounded-md px-2 py-0.5 ${permanent ? 'bg-blue-100 text-blue-700' : 'bg-amber-100 text-amber-800'}`}>{kind}</span>;
}

function NoteBadge({ note }: { note?: string }) {
  if (!note) return <span className="text-gray-300">-</span>;
  if (/בוטל/.test(note)) return <span className="text-[11px] font-semibold rounded-md px-2 py-0.5 bg-gray-200 text-gray-600">בוטל</span>;
  if (/טרם אושר|ממתין/.test(note)) return <span className="inline-flex items-center gap-1 text-[11px] font-semibold rounded-md px-2 py-0.5 bg-amber-100 text-amber-800"><Hourglass size={11} /> טרם אושר</span>;
  return <span className="text-xs text-gray-500">{note}</span>;
}

const where = (p: Project) => p.locationName || p.matchedStation || '';

/** "הסדרי תנועה": all arrangements (the detailed list), or this weekend's arrangements matched against the weekend file. */
export function TrafficView(p: Props) {
  const [mode, setMode] = useState<'weekend' | 'all'>('weekend');
  const [cancelRow, setCancelRow] = useState<WeekendRow | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const counts = countBy(p.rows);
  const canAct = !!(p.canEdit && p.onCancelRow && p.onRestoreRow);
  const rowName = (r: WeekendRow) => [r.location, r.project?.trim() || r.arrangement?.title.trim()].filter(Boolean).join(' · ');
  const tick = useMinuteTick();
  const activeNow = useMemo(() => p.arrangements.filter(a => getTrafficStatus(a) === 'active').length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [p.arrangements, tick]);

  const fromFile = p.rows.some(r => r.fromFile);
  const kinds = { 'זמני': 0, 'קבוע': 0, other: 0 };
  p.rows.forEach(r => {
    const k = r.kind ?? (r.arrangement && kindOf(r.arrangement));
    if (r.status === 'cancelled' || (r.note && /טרם אושר/.test(r.note)) || !k) kinds.other++;
    else if (k === 'קבוע') kinds['קבוע']++; else kinds['זמני']++;
  });
  const missing = p.rows.filter(r => r.status === 'missing');
  const endedMatched = p.rows.filter(r => r.status === 'ended' && r.fromFile);
  const noDates = p.rows.filter(r => r.status === 'no_end');
  const cancelledLive = p.rows.filter(r => r.status === 'cancelled' && r.arrangement && r.cancel?.source === 'file');
  const cancelledRows = p.rows.filter(r => r.status === 'cancelled');

  const sortedAll = useMemo(() => [...p.arrangements].sort((a, b) =>
    (combineDateTime(b.trafficStartDate, b.trafficStartTime)?.getTime() ?? -Infinity) -
    (combineDateTime(a.trafficStartDate, a.trafficStartTime)?.getTime() ?? -Infinity)), [p.arrangements]);

  return (
    <div className="flex flex-col flex-1 overflow-hidden bg-[#f6f8fb]" dir="rtl">
      <div className="px-4 pt-3 pb-2 flex flex-wrap items-center gap-2 shrink-0">
        <h2 className="text-lg font-bold text-gray-900">הסדרי תנועה</h2>
        <span className="text-xs text-gray-500">{activeNow} פעילים עכשיו</span>
        <div className="mr-auto flex gap-1.5 pl-9">
          <button onClick={() => setMode('all')}
            className={`text-xs sm:text-sm font-semibold rounded-full px-3 py-1.5 border ${mode === 'all' ? 'bg-[#16244a] text-white border-[#16244a]' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'}`}>
            כל ההסדרים ({p.arrangements.length})
          </button>
          <button onClick={() => setMode('weekend')}
            className={`flex items-center gap-1 text-xs sm:text-sm font-semibold rounded-full px-3 py-1.5 border ${mode === 'weekend' ? 'bg-[#16244a] text-white border-[#16244a]' : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'}`}>
            <CalendarDays size={14} /> סופ"ש {p.weekend.fullLabel} ({p.rows.length})
          </button>
        </div>
      </div>

      {mode === 'all' ? (
        <div className="flex flex-col flex-1 overflow-hidden bg-white border-t border-gray-200">
          <TrafficTab arrangements={p.arrangements} activeProject={p.activeProject} onSelect={p.onSelect} isExpanded={p.isExpanded}
            canEdit={p.canEdit} onEdit={p.onEdit} onDelete={p.onDelete}
            onCancel={p.onCancelArrangement} onRestore={p.onRestoreArrangement} weekendLabel={p.weekend.fullLabel} />
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto px-3 sm:px-4 pb-4 space-y-4">
          {/* the weekend's arrangements, from the weekend file */}
          <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-3 sm:p-4">
            <header className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
              <h3 className="font-bold text-gray-900">{fromFile ? 'הסדרי תנועה לסופ"ש - מתוך סיכום הדרישות' : 'הסדרי תנועה בסופ"ש - לפי התאריכים במערכת'}</h3>
              <span className="text-xs text-gray-400">{kinds['זמני']} זמני · {kinds['קבוע']} קבוע{kinds.other ? ` · ${kinds.other} חריג` : ''}{cancelledRows.length ? <b className="text-gray-600"> · {cancelledRows.length} בוטלו</b> : ''}</span>
            </header>
            {!fromFile && p.file === undefined && (
              <p className="text-[11px] text-gray-400 mb-2">לא הועלה קובץ סיכום דרישות לסופ"ש הזה, לכן מוצגים ההסדרים שהתאריכים שלהם חלים בסוף השבוע.</p>
            )}
            {p.rows.length === 0 ? <p className="text-sm text-gray-400 text-center py-6">אין הסדרים לסוף השבוע הזה</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[640px]">
                  <thead className="bg-gray-50 text-xs text-gray-500">
                    <tr>
                      <th className="text-right font-semibold px-3 py-2">מיקום</th>
                      <th className="text-right font-semibold px-2 py-2">סוג</th>
                      <th className="text-right font-semibold px-2 py-2">הערה</th>
                      <th className="text-right font-semibold px-2 py-2">הסדר תואם במערכת</th>
                      <th className="text-right font-semibold px-2 py-2 w-28">סטטוס</th>
                      {canAct && <th className="text-right font-semibold px-2 py-2 w-24">פעולה</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {p.rows.map(r => {
                      const a = r.arrangement;
                      const cancelled = r.status === 'cancelled';
                      const active = !!a && p.activeProject?.id === a.id;
                      return (
                        <tr key={r.key} onClick={() => a && p.onSelect(a)}
                          className={`border-t border-gray-100 ${cancelled ? 'bg-gray-50' : ''} ${a ? 'cursor-pointer hover:bg-gray-50' : ''} ${active ? 'bg-blue-50' : ''}`}>
                          <td className={`px-3 py-2 font-medium ${cancelled ? 'line-through text-gray-400' : 'text-gray-800'}`}>
                            {r.location}{cancelled && r.project ? ` - ${r.project.trim()}` : ''}
                          </td>
                          <td className="px-2 py-2">{cancelled ? <span className="text-gray-300">-</span> : <KindBadge kind={r.kind ?? (a && kindOf(a))} />}</td>
                          <td className="px-2 py-2">{cancelled
                            ? <span className="text-[11px] font-semibold rounded-md px-2 py-0.5 bg-gray-200 text-gray-600 whitespace-nowrap" title={r.cancel?.reason}>בוטל{r.cancel?.at ? ` ${shortDate(r.cancel.at)}` : ''}</span>
                            : <NoteBadge note={r.note && !/^נפרס/.test(r.note) ? r.note : r.status === 'pending' && !r.note ? 'טרם אושר' : undefined} />}</td>
                          <td className="px-2 py-2">
                            {r.status === 'missing' ? <RowBadge status="missing" />
                              : a && !cancelled ? <><p className="text-gray-700 leading-tight">{a.title.trim()}</p>{where(a) && where(a) !== a.title.trim() ? <p className="text-[11px] text-gray-400">{where(a)}</p> : null}</>
                              : cancelled && a ? <span className="text-gray-400 text-xs">{a.title.trim()} (עדיין במפה)</span>
                              : <span className="text-gray-300">-</span>}
                          </td>
                          <td className="px-2 py-2">{cancelled ? <RowBadge status="cancelled" /> : a && r.status !== 'missing' ? <RowBadge status={r.status === 'pending' ? getTrafficStatus(a) : r.status} /> : null}</td>
                          {canAct && (
                            <td className="px-2 py-2" onClick={e => e.stopPropagation()}>
                              {cancelled ? (
                                <button disabled={busyKey === r.key}
                                  onClick={async () => { setBusyKey(r.key); try { await p.onRestoreRow!(r); } finally { setBusyKey(null); } }}
                                  className="flex items-center gap-1 text-[11px] font-semibold border border-blue-300 text-blue-700 rounded-lg px-2 py-1 hover:bg-blue-50 disabled:opacity-50 whitespace-nowrap">
                                  <RotateCcw size={11} /> שחזר
                                </button>
                              ) : (
                                <button onClick={() => setCancelRow(r)}
                                  className="flex items-center gap-1 text-[11px] font-semibold border border-red-300 text-red-600 rounded-lg px-2 py-1 hover:bg-red-50 whitespace-nowrap">
                                  <Ban size={11} /> בוטל
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {(missing.length > 0 || endedMatched.length > 0 || noDates.length > 0 || cancelledLive.length > 0 || cancelledRows.length > 0) && (
              <div className="mt-3 rounded-xl border border-yellow-300 bg-yellow-50 px-3 py-2.5 text-[13px] text-yellow-900 space-y-1">
                {missing.length > 0 && <p>▲ <b>{missing.map(m => m.location).join(', ')}</b> {missing.length > 1 ? 'מופיעים' : 'מופיע'} בסיכום הדרישות אך אין {missing.length > 1 ? 'להם' : 'לו'} הסדר תנועה במערכת.</p>}
                {endedMatched.length > 0 && <p>{endedMatched.length} הסדרים תואמים מסומנים "הסתיים" - כדאי לוודא שהתאריכים עודכנו לסופ"ש.</p>}
                {noDates.length > 0 && <p>ל-{noDates.length} הסדרים אין תאריכים במערכת: {noDates.map(m => m.location).join(', ')}.</p>}
                {cancelledLive.length > 0 && <p>{cancelledLive.map(m => m.location).join(', ')} - בוטל בסיכום הדרישות אבל ההסדר עדיין פעיל במערכת{canAct ? ' (אפשר לסמן אותו "בוטל" בלשונית כל ההסדרים)' : ''}.</p>}
                {cancelledRows.length > 0 && <p><b>{cancelledRows.map(rowName).join(', ')}</b> {cancelledRows.length > 1 ? 'מסומנים' : 'מסומן'} "בוטל" - לא {cancelledRows.length > 1 ? 'נספרים' : 'נספר'} כחוסר ולא {cancelledRows.length > 1 ? 'מוצגים' : 'מוצג'} בציר הזמן של הדשבורד.</p>}
              </div>
            )}
          </section>

          {/* status legend */}
          {p.rows.length > 0 && (
            <section className="bg-white rounded-2xl border border-gray-200 shadow-sm px-4 py-3 flex flex-wrap items-center gap-2">
              <h3 className="font-bold text-gray-900 ml-2">מקרא סטטוסים</h3>
              {ROW_STATUS_ORDER.filter(st => counts[st] > 0).map(st => (
                <span key={st} className={`inline-flex items-center gap-1 rounded-full text-[11px] font-semibold px-2 py-0.5 ${ROW_STATUS[st].bg} ${ROW_STATUS[st].text}`}>
                  {st === 'cancelled' ? <Ban size={11} /> : <span className="w-1.5 h-1.5 rounded-full" style={{ background: ROW_STATUS[st].color }} />}
                  {ROW_STATUS[st].label} {counts[st]}
                </span>
              ))}
            </section>
          )}

          {/* every arrangement in the system with dates and computed status */}
          <section className="bg-white rounded-2xl border border-gray-200 shadow-sm p-3 sm:p-4">
            <header className="flex items-baseline justify-between mb-2">
              <h3 className="font-bold text-gray-900">כל הסדרי התנועה במערכת</h3>
              <span className="text-xs text-gray-400">{p.arrangements.length} הסדרים</span>
            </header>
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[480px]">
                <thead className="bg-gray-50 text-xs text-gray-500">
                  <tr>
                    <th className="text-right font-semibold px-3 py-2">שם ההסדר</th>
                    <th className="text-right font-semibold px-2 py-2">התחלה</th>
                    <th className="text-right font-semibold px-2 py-2">סיום</th>
                    <th className="text-right font-semibold px-2 py-2">סטטוס</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedAll.map(a => (
                    <tr key={a.id} onClick={() => p.onSelect(a)}
                      className={`border-t border-gray-100 cursor-pointer hover:bg-gray-50 ${p.activeProject?.id === a.id ? 'bg-blue-50' : ''}`}>
                      <td className="px-3 py-2">
                        <p className="font-medium text-gray-800">{a.title.trim()}</p>
                        {where(a) && <p className="text-[11px] text-gray-400">{where(a)}</p>}
                      </td>
                      <td className="px-2 py-2 text-xs text-gray-600 tabular-nums whitespace-nowrap">{formatDateTime(a.trafficStartDate, a.trafficStartTime)}</td>
                      <td className="px-2 py-2 text-xs text-gray-600 tabular-nums whitespace-nowrap">{formatDateTime(a.trafficClosureDate, a.trafficEndTime)}</td>
                      <td className="px-2 py-2"><RowBadge status={getTrafficStatus(a)} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
      {cancelRow && p.onCancelRow && (
        <CancelDialog name={rowName(cancelRow)} weekendLabel={p.weekend.fullLabel}
          onConfirm={reason => p.onCancelRow!(cancelRow, reason)} onClose={() => setCancelRow(null)} />
      )}
    </div>
  );
}
