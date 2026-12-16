import { useState } from 'react';
import { Ban, Loader2 } from 'lucide-react';

/** "⊘ לסמן את ההסדר כבוטל?" - name, weekend and an optional reason. */
export function CancelDialog({ name, weekendLabel, onConfirm, onClose }: {
  name: string; weekendLabel?: string;
  onConfirm: (reason: string) => Promise<void> | void; onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const confirm = async () => {
    setBusy(true); setErr(null);
    try { await onConfirm(reason.trim()); onClose(); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); setBusy(false); }
  };
  return (
    <div className="fixed inset-0 bg-black/30 z-[2100] flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-4" dir="rtl" onClick={e => e.stopPropagation()}>
        <h3 className="font-bold text-gray-900 flex items-center gap-1.5"><Ban size={17} /> לסמן את ההסדר כבוטל?</h3>
        <p className="text-sm font-semibold text-gray-700 mt-1.5">{name}</p>
        {weekendLabel && <p className="text-xs text-gray-500">סופ"ש {weekendLabel}</p>}
        <input autoFocus value={reason} onChange={e => setReason(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') confirm(); }}
          placeholder="סיבת הביטול (לא חובה) - למשל: העבודה נדחתה"
          className="w-full mt-3 text-sm border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-red-200" />
        <p className="text-xs text-gray-500 mt-2 leading-relaxed">הסטטוס ישתנה ל"בוטל" כאן ובלשונית "כל ההסדרים". ההסדר לא נמחק, ואפשר לשחזר אותו בכל רגע.</p>
        {err && <p className="text-xs text-red-600 mt-2">{err}</p>}
        <div className="flex gap-2 mt-3">
          <button onClick={confirm} disabled={busy}
            className="flex items-center gap-1 text-sm font-semibold bg-red-600 hover:bg-red-700 text-white rounded-lg px-4 py-1.5 disabled:opacity-60">
            {busy && <Loader2 size={14} className="animate-spin" />} כן, בוטל
          </button>
          <button onClick={onClose} className="text-sm border border-gray-300 rounded-lg px-4 py-1.5 hover:bg-gray-50">חזרה</button>
        </div>
      </div>
    </div>
  );
}

export const shortDate = (iso?: string, withTime = false) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}${withTime ? `/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}` : ''}`;
};
