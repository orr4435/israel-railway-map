import { Check } from 'lucide-react';
import { WeekendSummary, totals, isCovered, coverageNote } from '../../lib/weekendData';

const Section = ({ children }: { children: string }) => <h3 className="text-[13px] font-bold text-indigo-700 mb-1.5">{children}</h3>;

const Full = ({ label = 'מלא' }: { label?: string }) => (
  <span className="inline-flex items-center gap-1 font-bold text-green-600">
    <span className="w-4 h-4 rounded-full bg-green-100 inline-flex items-center justify-center"><Check size={11} strokeWidth={3} /></span>{label}
  </span>
);

/**
 * (6) "סיכום דרישות פתוחות כללי ועבודות חוץ" in one card, in the order of the Excel file:
 * חטיבת פיתוח (demand / actual / coverage) and חטיבות נוספות on the right, the totals on the left.
 */
export function DemandSummary({ s }: { s: WeekendSummary }) {
  const t = totals(s)!;
  const allCovered = s.resources.every(isCovered);
  const extra = s.extraResources ?? [];
  const shorts = s.kpis.shorts;
  const tools = s.kpis.mobileTools;
  const rows: { label: string; value: React.ReactNode; strong?: boolean; warn?: boolean }[] = [
    { label: 'סה"כ משאבים דרישה', value: t.demand || '-' },
    { label: 'סה"כ משאבים בפועל', value: t.actual || '-' },
    { label: 'סה"כ כמות תפיסות', value: s.kpis.captures?.value ?? '-' },
    { label: 'סה"כ מקצרים להתקנה', value: shorts?.value != null
        ? <span>{shorts.approx ? '~' : ''}{shorts.value}{shorts.approx && <span className="text-[10px] text-gray-400 font-normal mr-1">יעודכן בהמשך</span>}</span>
        : shorts?.text || '-' },
    { label: 'סה"כ כלים ניידים בסופ"ש', value: tools?.value ?? 'טרם הוזן', warn: tools?.value == null },
    ...s.external.map(e => ({ label: e.name, value: e.count as React.ReactNode })),
    { label: 'סה"כ כמות עבודות', value: t.jobs ?? '-', strong: true },
  ];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[1.45fr_1fr] gap-5">
      {/* right: resources */}
      <div className="space-y-4 min-w-0">
        {s.resources.length > 0 && (
          <div>
            <Section>{s.resourcesTitle ?? 'חטיבת פיתוח'}</Section>
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[440px]">
                <thead className="bg-gray-50 text-xs text-gray-600"><tr>
                  <th className="text-right px-3 py-1.5 font-semibold">סוג משאב</th>
                  <th className="px-2 py-1.5 font-semibold w-16">דרישה</th>
                  <th className="px-2 py-1.5 font-semibold w-16">בפועל</th>
                  <th className="text-right px-2 py-1.5 font-semibold">כיסוי<span className="block text-[9px] font-normal text-gray-400">אדם אחד יכול למלא יותר ממקום אחד</span></th>
                </tr></thead>
                <tbody>
                  {s.resources.map(r => (
                    <tr key={r.name} className="border-t border-gray-100">
                      <td className="px-3 py-1.5 text-gray-800">{r.name}</td>
                      <td className="px-2 py-1.5 text-center tabular-nums">{r.demand ?? '-'}</td>
                      <td className="px-2 py-1.5 text-center tabular-nums">{r.actual ?? '-'}</td>
                      <td className="px-2 py-1.5">
                        <span className="flex items-center gap-2 flex-wrap">
                          {isCovered(r) ? <Full /> : <span className="font-bold text-red-600">{r.coverage}</span>}
                          {isCovered(r) && coverageNote(r) && <span className="text-[10px] text-gray-400">{coverageNote(r)}</span>}
                        </span>
                      </td>
                    </tr>
                  ))}
                  <tr className="border-t-2 border-gray-200 bg-gray-50 font-bold">
                    <td className="px-3 py-1.5">סה"כ כמות עובדים</td>
                    <td className="px-2 py-1.5 text-center tabular-nums">{t.devDemand}</td>
                    <td className="px-2 py-1.5 text-center tabular-nums">{t.devActual}</td>
                    <td className="px-2 py-1.5">{allCovered ? <Full label="כיסוי מלא" /> : <span className="text-red-600">כיסוי חלקי</span>}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}
        {extra.map(g => (
          <div key={g.title}>
            <Section>{g.title}</Section>
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-xs text-gray-600"><tr>
                <th className="text-right px-3 py-1.5 font-semibold">סוג משאב</th>
                <th className="text-right px-2 py-1.5 font-semibold w-1/2">בפועל</th>
              </tr></thead>
              <tbody>
                {g.rows.map(r => (
                  <tr key={r.name} className="border-t border-gray-100">
                    <td className="px-3 py-1.5 text-gray-800">{r.name}</td>
                    <td className="px-2 py-1.5 tabular-nums">{r.actual ?? '-'}</td>
                  </tr>
                ))}
                <tr className="border-t-2 border-gray-200 bg-gray-50 font-bold">
                  <td className="px-3 py-1.5">סה"כ כמות עובדים</td>
                  <td className="px-2 py-1.5 tabular-nums">{g.rows.reduce((a, r) => a + (r.actual ?? 0), 0)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        ))}
      </div>

      {/* left: totals */}
      <div className="min-w-0 xl:border-r xl:border-gray-100 xl:pr-5">
        <Section>עבודות חוץ / סה"כ</Section>
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-xs text-gray-600"><tr>
            <th className="text-right px-3 py-1.5 font-semibold">נושא</th>
            <th className="px-2 py-1.5 font-semibold w-24">כמות</th>
          </tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.label} className={`border-t ${r.strong ? 'border-t-2 border-gray-200 bg-gray-50 font-bold' : 'border-gray-100'}`}>
                <td className="px-3 py-1.5 text-gray-800">{r.label}</td>
                <td className={`px-2 py-1.5 text-center tabular-nums ${r.warn ? 'bg-yellow-100 text-yellow-800 text-xs' : ''}`}>{r.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
