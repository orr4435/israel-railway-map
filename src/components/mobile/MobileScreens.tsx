import { useEffect, useMemo, useState } from 'react';
import { Search, ChevronLeft, AlertTriangle, Hourglass, Download } from 'lucide-react';
import { StoryPoint, getStatusStyle } from '../../types';
import { Weekend } from '../../lib/weekend';
import { WeekendFile } from '../../lib/useWeekendFiles';
import { WeekendRow, AttentionItem, countBy, kindOf } from '../../lib/weekendModel';
import { totals, isCovered } from '../../lib/weekendData';
import { printWeekendSummary } from '../../lib/printSummary';

export function useIsMobile(): boolean {
  const q = '(max-width: 767px)';
  const [m, setM] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const h = () => setM(mq.matches);
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, []);
  return m;
}

const CHIPS: { key: string; label: string; color?: string }[] = [
  { key: '', label: 'הכל' },
  { key: 'נוסעים', label: 'נוסעים', color: '#2563eb' },
  { key: 'תפעולית', label: 'תפעוליות', color: '#0d9488' },
  { key: 'בתכנון', label: 'בתכנון', color: '#d97706' },
];

/** Phone: stations A-Z with search and status chips; a weekend badge where there is an arrangement. */
export function MobileStations({ points, weekendStations, onPick }: {
  points: StoryPoint[]; weekendStations: Set<string>; onPick: (p: StoryPoint) => void;
}) {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const list = useMemo(() => points
    .filter(p => p.title && (!status || p.status === status) && (!q.trim() || p.title.includes(q.trim())))
    .sort((a, b) => a.title.localeCompare(b.title, 'he')), [points, q, status]);
  return (
    <div className="flex flex-col h-full bg-white" dir="rtl">
      <div className="px-3 pt-3 pb-2 space-y-2 border-b border-gray-100 shrink-0">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-lg">תחנות</h2><span className="text-sm text-gray-400">{list.length}</span>
        </div>
        <div className="relative">
          <Search size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="חיפוש תחנה..." className="w-full border border-gray-200 rounded-xl pr-9 pl-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200" />
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {CHIPS.map(c => (
            <button key={c.key} onClick={() => setStatus(c.key)}
              className={`shrink-0 flex items-center gap-1 text-xs font-semibold rounded-full px-3 py-1 border ${status === c.key ? 'bg-[#16244a] text-white border-[#16244a]' : 'bg-white text-gray-600 border-gray-200'}`}>
              {c.color && <span className="w-2 h-2 rounded-full" style={{ background: c.color }} />}{c.label}
            </button>
          ))}
        </div>
      </div>
      <ul className="flex-1 overflow-y-auto divide-y divide-gray-100">
        {list.map(p => (
          <li key={p.id}>
            <button onClick={() => onPick(p)} className="w-full flex items-center gap-2.5 px-4 py-3 text-right active:bg-gray-50">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: getStatusStyle(p.status).color }} />
              <span className="font-semibold text-gray-900 text-[15px] flex-1 min-w-0 leading-snug">{p.title}</span>
              {weekendStations.has(p.title) && <span className="shrink-0 text-[11px] font-semibold bg-amber-50 text-amber-800 rounded-full px-2 py-0.5">🚧 סופ"ש</span>}
              <ChevronLeft size={16} className="text-gray-300 shrink-0" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Phone: the weekend summary with resources, arrangements and a PDF for management. */
export function MobileSummary({ weekend, file, rows, attention }: {
  weekend: Weekend; file?: WeekendFile; rows: WeekendRow[]; attention: AttentionItem[];
}) {
  const s = file?.data;
  const t = totals(s);
  const counts = countBy(rows);
  const kinds = { 'זמני': 0, 'קבוע': 0 };
  rows.forEach(r => { const k = r.kind ?? (r.arrangement && kindOf(r.arrangement)); if (k === 'זמני' || k === 'קבוע') kinds[k]++; });
  const alerts = attention.filter(a => a.icon === 'missing' || a.icon === 'pending' || a.icon === 'date');
  const tile = (v: React.ReactNode, l: string, bad?: boolean) => (
    <div className={`rounded-2xl border px-3 py-3 ${bad ? 'border-red-200' : 'border-gray-200'} bg-white`}>
      <div className={`text-2xl font-bold ${bad ? 'text-red-600' : 'text-gray-900'}`}>{v}</div>
      <div className="text-xs text-gray-500">{l}</div>
    </div>
  );
  return (
    <div className="h-full overflow-y-auto bg-[#f1f4f9] p-3 space-y-3" dir="rtl">
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-lg">סיכום סופ"ש</h2><span className="text-sm text-gray-500">{weekend.label}</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {tile(t?.jobs ?? '—', 'עבודות')}
        {tile(s?.kpis.captures?.value ?? '—', 'תפיסות')}
        {tile(s?.kpis.shorts?.value != null ? `${s.kpis.shorts.approx ? '≈' : ''}${s.kpis.shorts.value}` : '—', 'מקצרים')}
        {tile(t?.coverage != null ? `${t.coverage}%` : '—', 'כיסוי דרישות', t?.coverage != null && t.coverage < 100)}
      </div>

      {!!s?.resources.length && (
        <section className="bg-white rounded-2xl border border-gray-200 p-3">
          <h3 className="font-bold mb-2">משאבים</h3>
          <div className="space-y-2.5">
            {s.resources.filter(r => r.demand && r.actual != null).map(r => {
              const ok = isCovered(r);   // one person can fill more than one place
              return (
                <div key={r.name}>
                  <div className="flex justify-between text-sm">
                    <span className="font-medium">{r.name}</span>
                    <span className="text-gray-500">דרישה {r.demand} · בפועל <b className={ok ? 'text-green-600' : 'text-red-600'}>{r.actual}</b>{ok ? ' · ✓ מלא' : ''}</span>
                  </div>
                  <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden mt-1">
                    <div className="h-full rounded-full" style={{ width: ok ? '100%' : `${Math.min(100, Math.round(((r.actual ?? 0) / (r.demand || 1)) * 100))}%`, background: ok ? '#16a34a' : '#dc2626' }} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
      {!s && <p className="text-sm text-gray-500 bg-white rounded-2xl border border-dashed border-gray-300 p-3 text-center">עוד לא הועלה קובץ נתונים לסופ"ש הזה. העלאה נעשית מהדשבורד.</p>}

      <section className="bg-white rounded-2xl border border-gray-200 p-3">
        <div className="flex items-baseline justify-between mb-1.5">
          <h3 className="font-bold">הסדרי תנועה</h3><span className="text-xs text-gray-400">{rows.length} מיקומים</span>
        </div>
        <p className="text-sm text-gray-600">🟡 {kinds['זמני']} זמניים · 🔵 {kinds['קבוע']} קבוע · <span className="text-green-700">{counts.active} פעילים</span></p>
        <ul className="mt-1.5 space-y-1 text-sm">
          {alerts.map((a, i) => (
            <li key={i} className={`flex items-center gap-1.5 ${a.icon === 'missing' ? 'text-red-700' : 'text-amber-700'}`}>
              {a.icon === 'pending' ? <Hourglass size={13} /> : <AlertTriangle size={13} />}<span><b>{a.strong}</b> - {a.icon === 'missing' ? 'אין הסדר במערכת' : a.text}</span>
            </li>
          ))}
        </ul>
      </section>

      <button onClick={() => printWeekendSummary(weekend, rows, attention, s)}
        className="w-full flex items-center justify-center gap-2 bg-blue-600 text-white font-semibold rounded-xl py-3 active:bg-blue-700">
        <Download size={16} /> שליחת PDF להנהלה
      </button>
    </div>
  );
}
