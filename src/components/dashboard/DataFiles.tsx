import { useRef, useState } from 'react';
import { Upload, Loader2, FileSpreadsheet, Download, Trash2 } from 'lucide-react';
import { WeekendFile } from '../../lib/useWeekendFiles';
import { Weekend } from '../../lib/weekend';
import { downloadTemplate, totals } from '../../lib/weekendData';
import { Card } from './parts';

const fmt = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** (10) The weekend's data file: drop or pick an Excel/CSV file; the dashboard reads its numbers from it. */
export function DataFiles({ weekend, file, canEdit, shared, onUpload, onRemove, requireEditor, highlight }: {
  weekend: Weekend; file?: WeekendFile; canEdit: boolean; shared: boolean;
  onUpload: (f: File) => Promise<unknown>; onRemove: () => Promise<void>;
  requireEditor: (action: () => void) => void; highlight?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);

  const take = async (f?: File | null) => {
    if (!f) return;
    if (!/\.(xlsx|xls|csv)$/i.test(f.name)) { setErr('אפשר להעלות קובץ Excel ‏(xlsx/xls) או CSV בלבד'); return; }
    setBusy(true); setErr(null);
    try { await onUpload(f); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  };
  const pick = () => requireEditor(() => input.current?.click());

  const t = totals(file?.data);
  // the job sheet's dates ("03-05.12.2026") against the weekend the file was uploaded to
  const unpad = (x: string) => x.replace(/\b0(\d)/g, '$1').replace(/\//g, '.');
  const otherWeekend = file?.data.period && unpad(file.data.period) !== unpad(weekend.fullLabel) ? file.data.period : null;
  const feeds = [
    ['מדדי סופ"ש', 1], ['סיכום דרישות ועבודות חוץ', 6], ['עבודות לפי מנהלת', 8],
  ] as const;

  return (
    <Card n={10} id="files" highlight={highlight}
      title={<span className="flex items-center gap-2">📂 קבצי נתונים</span>}
      sub={`הדשבורד נבנה מהקובץ שהועלה לסופ"ש ${weekend.fullLabel}`}>
      <div className="flex flex-col lg:flex-row gap-3 items-stretch">
        {file ? (
          <div className="flex-1 flex items-center gap-3 bg-green-50 border border-green-200 rounded-xl px-3 py-2.5 min-w-0">
            <span className="w-10 h-10 rounded-lg bg-green-700 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
              {/\.csv$/i.test(file.fileName) ? 'CSV' : 'XLS'}
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-sm text-gray-800 truncate" dir="auto">{file.fileName}</p>
              <p className="text-[11px] text-green-700">
                ✓ נקלט · {file.data.period ? `סופ"ש ${file.data.period} · ` : ''}{file.data.jobs.length ? `${file.data.jobs.length} עבודות` : `${file.data.rowCount} שורות`}{t && t.depts ? ` · ${t.depts} מנהלות` : ''}{file.data.locations.length ? ` · ${file.data.locations.length} מיקומים` : ''} · עודכן {fmt(file.uploadedAt)}
              </p>
            </div>
            <div className="flex gap-1.5 shrink-0">
              {canEdit && <button onClick={pick} className="text-xs border border-gray-300 bg-white rounded-lg px-2.5 py-1 hover:bg-gray-50">החלף</button>}
              {file.url && <a href={file.url} download className="text-xs border border-gray-300 bg-white rounded-lg px-2.5 py-1 hover:bg-gray-50">הורד</a>}
              {canEdit && (confirmDel
                ? <button onClick={async () => { await onRemove(); setConfirmDel(false); }} className="text-xs bg-red-600 text-white rounded-lg px-2.5 py-1">למחוק?</button>
                : <button onClick={() => setConfirmDel(true)} className="text-xs text-gray-400 hover:text-red-600 px-1" title="הסר קובץ"><Trash2 size={14} /></button>)}
            </div>
          </div>
        ) : (
          <div className="flex-1 flex items-center gap-3 bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-sm text-gray-500">
            <FileSpreadsheet size={22} className="text-gray-300 shrink-0" />
            <span>עוד לא הועלה קובץ לסופ"ש הזה. מדדי המשאבים והעבודות יוצגו אחרי ההעלאה.</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5 text-[11px] lg:max-w-[16rem]">
          <span className="text-gray-400">מזין את:</span>
          {feeds.map(([l, n]) => <span key={n} className="bg-violet-50 text-violet-700 rounded-full px-2 py-0.5 font-semibold">{l} ({n})</span>)}
        </div>

        <div
          onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
          onDrop={e => { e.preventDefault(); setDrag(false); requireEditor(() => take(e.dataTransfer.files?.[0])); }}
          onClick={pick} role="button" tabIndex={0}
          className={`lg:w-80 shrink-0 border-2 border-dashed rounded-xl px-4 py-3 text-center cursor-pointer transition-colors ${drag ? 'border-blue-500 bg-blue-50' : 'border-gray-300 hover:border-blue-400'}`}>
          {busy ? <Loader2 className="animate-spin mx-auto text-blue-600" size={20} /> : (
            <>
              <p className="text-sm text-gray-600 flex items-center justify-center gap-1.5"><Upload size={14} /> גרור לכאן קובץ <b className="text-blue-700">Excel</b> או CSV, או לחץ לבחירה</p>
              <p className="text-[11px] text-gray-400 mt-0.5">הנתונים מתעדכנים בדשבורד אוטומטית</p>
            </>
          )}
        </div>
        <input ref={input} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={e => { take(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      <div className="flex flex-wrap items-center gap-3 mt-2 text-[11px]">
        <button onClick={() => downloadTemplate(weekend.label)} className="flex items-center gap-1 text-blue-700 hover:underline"><Download size={12} /> הורד תבנית קובץ</button>
        {!shared && canEdit && <span className="text-amber-700">הקובץ נשמר בדפדפן הזה בלבד עד שיורץ קובץ ההגדרה supabase/setup_weekend.sql</span>}
        {otherWeekend && <span className="text-amber-700 font-semibold">שים לב: גיליון העבודות בקובץ הוא לסופ"ש {otherWeekend}, והקובץ הועלה לסופ"ש {weekend.fullLabel}. אפשר לבחור את הסופ"ש הנכון בבורר שבכותרת ולהעלות אליו.</span>}
        {err && <span className="text-red-600">{err}</span>}
      </div>
    </Card>
  );
}
