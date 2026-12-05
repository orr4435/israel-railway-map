import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { X, Sparkles, ArrowUp, AlertTriangle, Hourglass, Info, CalendarX, Check, Compass } from 'lucide-react';
import { Answer, Action, AnswerItem, ChatMsg, JimmyData, PRESETS, TOUR, askModel, localAnswer, ItemIcon } from '../lib/jimmy';

const HISTORY_KEY = 'vonomap.jimmyHistory';
interface Convo { id: string; title: string; at: string; messages: ChatMsg[] }
const readHistory = (): Convo[] => { try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); } catch { return []; } };
const writeHistory = (h: Convo[]) => { try { localStorage.setItem(HISTORY_KEY, JSON.stringify(h.slice(0, 30))); } catch { /* storage blocked */ } };

const ICONS: Record<ItemIcon, JSX.Element> = {
  missing: <AlertTriangle size={14} className="text-red-400" />, gap: <AlertTriangle size={14} className="text-red-400" />,
  pending: <Hourglass size={14} className="text-amber-300" />, cancelled: <X size={14} className="text-gray-400" />,
  info: <Info size={14} className="text-orange-300" />, date: <CalendarX size={14} className="text-yellow-300" />,
  active: <span className="w-2.5 h-2.5 rounded-full bg-green-500 inline-block" />, dot: <span className="w-1.5 h-1.5 rounded-full bg-gray-400 inline-block" />,
};

function Items({ items }: { items: AnswerItem[] }) {
  return (
    <ul className="bg-white/5 rounded-xl divide-y divide-white/10 my-2">
      {items.map((it, i) => (
        <li key={i} className="flex items-start gap-2.5 px-3 py-2">
          <span className="mt-1 shrink-0">{ICONS[it.icon]}</span>
          <span className="min-w-0">
            <span className="text-white"><b>{it.strong}</b>{it.text ? <span className="text-gray-300"> - {it.text}</span> : null}</span>
            {it.sub && <span className="block text-xs text-gray-400">{it.sub}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

export interface JimmyProps {
  open: boolean; onClose: () => void;
  data: JimmyData;
  onAction: (a: Action) => void;
  tourIndex: number | null; onTour: (i: number | null) => void;
}

/** ג'ימי: chat panel (side panel on desktop, full screen on phones) connected to the selected weekend. */
export function Jimmy({ open, onClose, data, onAction, tourIndex, onTour }: JimmyProps) {
  const [tab, setTab] = useState<'chat' | 'history'>('chat');
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [convoId, setConvoId] = useState(() => String(Date.now()));
  const [history, setHistory] = useState<Convo[]>(readHistory);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, AnswerItem[]>>({});
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [msgs, tourIndex, expanded]);

  // keep the conversation in the history list
  useEffect(() => {
    if (!msgs.length || msgs.some(m => m.pending)) return;
    const first = msgs.find(m => m.role === 'user')?.text ?? 'שיחה';
    setHistory(h => {
      const next = [{ id: convoId, title: first, at: new Date().toISOString(), messages: msgs }, ...h.filter(c => c.id !== convoId)];
      writeHistory(next);
      return next;
    });
  }, [msgs, convoId]);

  const ask = async (question: string) => {
    const text = question.trim();
    if (!text || busy) return;
    setQ('');
    const local = localAnswer(text, data);
    if (local) {
      setMsgs(m => [...m, { role: 'user', text }, { role: 'assistant', answer: local }]);
      if (local.tour) onTour(0);
      return;
    }
    const before = msgs;
    setMsgs(m => [...m, { role: 'user', text }, { role: 'assistant', pending: true }]);
    setBusy(true);
    let reply: Answer;
    try {
      const t = await askModel(text, data, before);
      const lines = t.split('\n');
      const srcIdx = lines.findIndex(l => /^\s*מקור:/.test(l));
      const source = srcIdx >= 0 ? lines.splice(srcIdx, 1)[0].trim() : undefined;
      reply = { intro: lines.join('\n').trim(), source };
    } catch (e) {
      const m = e instanceof Error ? e.message : '';
      reply = {
        intro: m === 'no_key' || m === 'no_function'
          ? 'שאלות חופשיות יהיו זמינות אחרי שיוגדר מפתח ה-API של ג\'ימי באתר. בינתיים אפשר לבחור אחת מהשאלות המוכנות למטה.'
          : 'לא הצלחתי לקבל תשובה כרגע. נסו שוב בעוד רגע.',
      };
    }
    setMsgs(m => [...m.slice(0, -1), { role: 'assistant', answer: reply }]);
    setBusy(false);
  };

  const newChat = () => { setMsgs([]); setConvoId(String(Date.now())); setTab('chat'); onTour(null); };

  if (!open) return null;
  const doneUpTo = tourIndex ?? -1;

  return (
    <aside className="fixed inset-0 z-[3000] md:absolute md:inset-auto md:top-0 md:bottom-0 md:left-0 md:w-[440px] bg-[#16213b] text-gray-100 flex flex-col shadow-2xl" dir="rtl">
      <header className="flex items-center gap-3 px-4 pt-3 pb-2 shrink-0">
        <h2 className="text-xl font-bold flex items-center gap-1.5"><Sparkles size={18} className="text-violet-300" /> ג'ימי</h2>
        <div className="flex bg-white/10 rounded-full p-0.5 text-sm">
          {(['chat', 'history'] as const).map(t => (
            <button key={t} onClick={() => setTab(t)} className={`px-3 py-1 rounded-full ${tab === t ? 'bg-white text-gray-900 font-semibold' : 'text-gray-300'}`}>{t === 'chat' ? 'צ\'אט' : 'היסטוריה'}</button>
          ))}
        </div>
        <button onClick={newChat} className="text-xs text-gray-300 hover:text-white mr-auto">שיחה חדשה</button>
        <button onClick={onClose} className="p-1.5 rounded-full hover:bg-white/10" title="סגור"><X size={20} /></button>
      </header>
      <div className="px-4 pb-2 shrink-0">
        <span className="inline-flex items-center gap-1.5 text-xs bg-white/10 rounded-full px-3 py-1">📅 מחובר לנתוני סופ"ש {data.weekend.label}</span>
      </div>

      {tab === 'history' ? (
        <div className="flex-1 overflow-y-auto px-4 space-y-2">
          {history.length === 0 && <p className="text-sm text-gray-400 text-center mt-8">עוד אין שיחות קודמות</p>}
          {history.map(c => (
            <button key={c.id} onClick={() => { setMsgs(c.messages); setConvoId(c.id); setTab('chat'); }}
              className="w-full text-right bg-white/5 hover:bg-white/10 rounded-xl px-3 py-2">
              <p className="text-sm font-medium truncate">{c.title}</p>
              <p className="text-[11px] text-gray-400">{new Date(c.at).toLocaleString('he-IL')} · {c.messages.filter(m => m.role === 'user').length} שאלות</p>
            </button>
          ))}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto px-4 space-y-3 text-sm leading-relaxed">
          {msgs.length === 0 && (
            <div className="text-gray-300 mt-2">
              <p>שלום! אני ג'ימי. אני עונה לפי נתוני סוף השבוע שנבחר בכותרת: הסדרי תנועה, משאבים, תפיסות ועבודות. אפשר לבחור שאלה מוכנה או לכתוב שאלה משלכם.</p>
            </div>
          )}
          {msgs.map((m, i) => m.role === 'user' ? (
            <div key={i} className="flex justify-start"><span className="bg-[#2c3a66] rounded-2xl px-4 py-2 max-w-[85%]">{m.text}</span></div>
          ) : m.pending ? (
            <p key={i} className="text-gray-400 animate-pulse">ג'ימי חושב…</p>
          ) : (
            <div key={i}>
              <p className="whitespace-pre-line">{m.answer!.intro}</p>
              {m.answer!.items && <Items items={m.answer!.items} />}
              {expanded[i] && <Items items={expanded[i]} />}
              {m.answer!.tour && (
                <div className="mt-2 rounded-2xl border border-violet-400/60 bg-white/5 p-3">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-bold flex items-center gap-1.5"><Compass size={15} /> סיור בדשבורד</span>
                    <span className="text-xs text-gray-400">{tourIndex !== null ? `כרטיס ${tourIndex + 1} מתוך ${TOUR.length}` : 'הסיור הסתיים'}</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {TOUR.map((s, k) => (
                      <button key={s.card} onClick={() => onTour(k)}
                        className={`flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-right ${k === tourIndex ? 'bg-violet-600 text-white font-semibold' : 'hover:bg-white/10 text-gray-300'}`}>
                        <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] shrink-0 ${k < doneUpTo ? 'bg-violet-500/40' : k === tourIndex ? 'bg-white text-violet-700' : 'bg-white/10'}`}>
                          {k < doneUpTo ? <Check size={10} /> : k + 1}
                        </span>
                        <span className="truncate">{s.title}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {!!m.answer!.actions?.length && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {m.answer!.actions.map((a, k) => (
                    <button key={k}
                      onClick={() => {
                        if (a.kind === 'more') setExpanded(x => ({ ...x, [i]: a.items }));
                        else onAction(a);
                      }}
                      disabled={a.kind === 'more' && !!expanded[i]}
                      className={`text-xs rounded-full px-3 py-1.5 border disabled:opacity-40 ${a.kind === 'mark' ? 'bg-violet-600 border-violet-500 text-white' : 'border-white/30 hover:bg-white/10'}`}>
                      {a.label}
                    </button>
                  ))}
                </div>
              )}
              {m.answer!.source && <p className="text-[11px] text-gray-400 mt-1.5">{m.answer!.source}</p>}
            </div>
          ))}
          <div ref={endRef} />
        </div>
      )}

      <div className="px-4 pt-2 pb-3 shrink-0 space-y-2 border-t border-white/10">
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {PRESETS.map(p => (
            <button key={p} onClick={() => { setTab('chat'); ask(p); }} className="shrink-0 text-xs border border-white/25 rounded-full px-3 py-1.5 hover:bg-white/10">{p}</button>
          ))}
        </div>
        <form onSubmit={e => { e.preventDefault(); setTab('chat'); ask(q); }} className="flex items-center gap-2 bg-white/5 border border-white/15 rounded-2xl px-3 py-2">
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="מה תרצו לשאול?" className="flex-1 bg-transparent text-sm focus:outline-none placeholder:text-gray-500" />
          <button type="submit" disabled={busy || !q.trim()} className="p-1.5 rounded-full bg-violet-600 disabled:opacity-40"><ArrowUp size={15} /></button>
        </form>
      </div>
    </aside>
  );
}

/** The tour bubble next to the highlighted dashboard card. */
export function TourBubble({ index, data, onTour }: { index: number; data: JimmyData; onTour: (i: number | null) => void }) {
  const step = TOUR[index];
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = document.querySelector(`[data-card="${step.card}"]`) as HTMLElement | null;
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const place = () => {
      const r = el.getBoundingClientRect();
      const h = ref.current?.offsetHeight ?? 260;
      const width = Math.min(560, window.innerWidth - 24);
      const below = r.bottom + 12 + h < window.innerHeight;
      const top = below ? r.bottom + 12 : Math.max(64, r.top - h - 12);
      const left = Math.min(Math.max(12, r.left + r.width / 2 - width / 2), window.innerWidth - width - 12);
      setPos({ top: Math.min(top, window.innerHeight - h - 8), left, width });
    };
    const t = setTimeout(place, 450);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => { clearTimeout(t); window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place); };
  }, [step.card]);

  const example = step.example?.(data);
  return (
    <div ref={ref} className="fixed z-[2500] bg-white rounded-2xl shadow-2xl border-2 border-violet-500 overflow-hidden transition-all" dir="rtl"
      style={pos ? { top: pos.top, left: pos.left, width: pos.width } : { visibility: 'hidden', top: 0, left: 0, width: 400 }}>
      <div className="bg-violet-600 text-white px-4 py-2 flex items-center justify-between text-sm font-semibold">
        <span>✦ ג'ימי · סיור בדשבורד</span><span>כרטיס {index + 1} מתוך {TOUR.length}</span>
      </div>
      <div className="p-4">
        <h3 className="font-bold text-gray-900 text-lg mb-1.5">{step.title}</h3>
        <p className="text-sm text-gray-700 leading-relaxed">{step.body(data)}</p>
        {example && <p className="mt-3 text-sm bg-violet-50 rounded-xl px-3 py-2 text-gray-800">💡 {example}</p>}
        <div className="flex items-center gap-2 mt-4">
          {index < TOUR.length - 1 ? (
            <button onClick={() => onTour(index + 1)} className="bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold rounded-lg px-4 py-2">הבא: {TOUR[index + 1].title} ←</button>
          ) : (
            <button onClick={() => onTour(null)} className="bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold rounded-lg px-4 py-2">סיום הסיור ✓</button>
          )}
          {index > 0 && <button onClick={() => onTour(index - 1)} className="border border-gray-300 text-sm rounded-lg px-3 py-2 hover:bg-gray-50">→ הקודם</button>}
          <button onClick={() => onTour(null)} className="mr-auto text-sm text-gray-500 hover:text-gray-800">סיום הסיור</button>
        </div>
      </div>
    </div>
  );
}
