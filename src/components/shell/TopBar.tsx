import { useEffect, useMemo, useRef, useState } from 'react';
import { Menu, Search, CalendarDays, Plus, ChevronDown, LogIn, LogOut, Users, RefreshCw, Sparkles, MapPin, Train, TrafficCone } from 'lucide-react';
import { StoryPoint, Project, RailSegment } from '../../types';
import { Weekend } from '../../lib/weekend';
import { isTraffic } from '../../lib/traffic';

export type View = 'dashboard' | 'stations' | 'rail' | 'traffic' | 'map' | 'summary';
export const VIEW_LABEL: Record<View, string> = {
  dashboard: 'דשבורד', stations: 'תחנות', rail: 'מסילות', traffic: 'הסדרי תנועה', map: 'מפה מלאה', summary: 'סיכום סופ"ש',
};

type Hit = { kind: 'station'; item: StoryPoint } | { kind: 'rail'; item: RailSegment } | { kind: 'project'; item: Project };

interface Props {
  view: View;
  onMenu: () => void;
  points: StoryPoint[]; segments: RailSegment[]; projects: Project[];
  onPick: (hit: Hit) => void;
  weekend: Weekend; weekends: Weekend[]; onWeekend: (id: string) => void; weekendsWithData: Set<string>;
  onAddStation: () => void; onAddProject: () => void;
  userEmail: string | null; roleLabel: string | null; isSuperadmin: boolean;
  onLogin: () => void; onLogout: () => void; onEditors: () => void; onRefresh: () => void;
  syncing: boolean;
  jimmyCount?: number; onJimmy?: () => void; jimmyOpen?: boolean;
}

export type { Hit };

function initials(email: string | null) {
  if (!email) return '';
  const name = email.split('@')[0].replace(/[._-]+/g, ' ').trim();
  const parts = name.split(' ').filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : name.slice(0, 2)).toUpperCase();
}

function useClickAway<T extends HTMLElement>(open: boolean, close: () => void) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open, close]);
  return ref;
}

export function TopBar(p: Props) {
  const [q, setQ] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);
  const [phoneSearch, setPhoneSearch] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const searchRef = useClickAway<HTMLDivElement>(searchOpen, () => setSearchOpen(false));
  const addRef = useClickAway<HTMLDivElement>(addOpen, () => setAddOpen(false));
  const userRef = useClickAway<HTMLDivElement>(userOpen, () => setUserOpen(false));

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); inputRef.current?.focus(); setSearchOpen(true); }
      if (e.key === 'Escape') setSearchOpen(false);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const hits = useMemo<Hit[]>(() => {
    const s = q.trim().toLowerCase();
    if (s.length < 2) return [];
    const m = (v?: string) => !!v && v.toLowerCase().includes(s);
    return [
      ...p.projects.filter(x => m(x.title) || m(x.locationName) || m(x.adminHead) || m(x.department) || m(x.managementCompany) || m(x.extra?.projectManager))
        .slice(0, 6).map(item => ({ kind: 'project' as const, item })),
      ...p.points.filter(x => m(x.title)).slice(0, 6).map(item => ({ kind: 'station' as const, item })),
      ...p.segments.filter(x => m(x.note) || m(x.planNum)).slice(0, 5).map(item => ({ kind: 'rail' as const, item })),
    ];
  }, [q, p.points, p.segments, p.projects]);

  const pick = (h: Hit) => { p.onPick(h); setSearchOpen(false); setQ(''); setPhoneSearch(false); };

  return (
    <header className="bg-[#16244a] text-white h-14 shrink-0 flex items-center gap-2 sm:gap-3 px-2 sm:px-4 relative z-[1100]" dir="rtl">
      <button onClick={p.onMenu} className="p-2 rounded-lg hover:bg-white/10 hidden md:block" title="תפריט"><Menu size={22} /></button>
      <div className="flex flex-col leading-tight shrink-0">
        <span className="font-bold text-base sm:text-lg">תחנות הרכבת בישראל</span>
        <span className="text-[10px] text-blue-200 tracking-wider">VONOMAP</span>
      </div>
      <div className="hidden lg:flex items-center text-sm text-blue-100 border-r border-white/20 pr-3 mr-1">
        <span className="font-semibold text-white">{VIEW_LABEL[p.view]}</span>
        {p.view === 'dashboard' && <span className="text-blue-200 mr-1">· מבט על</span>}
      </div>

      {/* search (phones: opens as a row under the bar) */}
      <button onClick={() => { setPhoneSearch(s => !s); setTimeout(() => inputRef.current?.focus(), 50); }} className="sm:hidden p-2 rounded-lg hover:bg-white/10 mr-auto" title="חיפוש"><Search size={19} /></button>
      <div ref={searchRef} className={`flex-1 max-w-xl mx-auto ${phoneSearch ? 'absolute top-full inset-x-0 bg-[#16244a] px-2 pb-2 max-w-none block' : 'relative hidden sm:block'}`}>
        <div className="relative">
        <Search size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input ref={inputRef} value={q} onChange={e => { setQ(e.target.value); setSearchOpen(true); }} onFocus={() => setSearchOpen(true)}
          placeholder='חיפוש תחנה, מסילה, פרויקט או מנה"פ...'
          className="w-full rounded-lg bg-white text-gray-800 text-sm pr-9 pl-14 py-2 focus:outline-none focus:ring-2 focus:ring-blue-300" />
        <kbd className="hidden sm:block absolute left-2 top-1/2 -translate-y-1/2 text-[10px] text-gray-400 border border-gray-200 rounded px-1.5 py-0.5 font-sans" dir="ltr">Ctrl K</kbd>
        </div>
        {searchOpen && q.trim().length >= 2 && (
          <div className="absolute top-full mt-1 inset-x-0 bg-white text-gray-800 rounded-xl shadow-2xl border border-gray-100 max-h-[60vh] overflow-y-auto py-1">
            {hits.length === 0 && <p className="text-sm text-gray-400 px-4 py-3">לא נמצאו תוצאות</p>}
            {hits.map(h => (
              <button key={`${h.kind}-${h.item.id}`} onClick={() => pick(h)}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm text-right hover:bg-blue-50">
                {h.kind === 'station' ? <MapPin size={14} className="text-blue-600 shrink-0" />
                  : h.kind === 'rail' ? <Train size={14} className="text-indigo-600 shrink-0" />
                  : <TrafficCone size={14} className="text-orange-600 shrink-0" />}
                <span className="truncate font-medium">{h.kind === 'rail' ? (h.item as RailSegment).note : (h.item as StoryPoint | Project).title}</span>
                <span className="mr-auto text-[11px] text-gray-400 shrink-0">
                  {h.kind === 'station' ? 'תחנה' : h.kind === 'rail' ? 'מסילה' : isTraffic(h.item as Project) ? ((h.item as Project).locationName || 'הסדר תנועה') : 'פרויקט'}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 sm:mr-0">
        {/* weekend picker */}
        <label className="relative flex items-center gap-1.5 bg-white/10 hover:bg-white/15 rounded-lg px-2.5 py-1.5 text-sm font-semibold cursor-pointer" title="סוף השבוע המוצג">
          <CalendarDays size={15} className="text-blue-200" />
          <span className="whitespace-nowrap">סופ"ש {p.weekend.label}</span>
          <select value={p.weekend.id} onChange={e => p.onWeekend(e.target.value)} className="absolute inset-0 opacity-0 cursor-pointer" aria-label="בחירת סוף שבוע">
            {p.weekends.map(w => <option key={w.id} value={w.id}>סופ"ש {w.fullLabel}{p.weekendsWithData.has(w.id) ? ' · יש קובץ' : ''}</option>)}
          </select>
        </label>

        {p.onJimmy && (
          <button onClick={p.onJimmy} className={`relative flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm font-semibold bg-violet-600 hover:bg-violet-500 ${p.jimmyOpen ? 'ring-2 ring-violet-300' : ''}`}>
            <Sparkles size={14} /> ג'ימי<span className="hidden xl:inline"> - עוזר AI</span>
            {!!p.jimmyCount && <span className="absolute -top-2 -right-2 bg-red-500 text-[10px] rounded-full min-w-[18px] h-[18px] flex items-center justify-center px-1">{p.jimmyCount}</span>}
          </button>
        )}

        {/* add menu */}
        <div ref={addRef} className="relative hidden sm:block">
          <button onClick={() => setAddOpen(o => !o)} className="flex items-center gap-1 bg-blue-600 hover:bg-blue-500 rounded-lg px-3 py-1.5 text-sm font-semibold">
            <Plus size={15} /> הוסף <ChevronDown size={13} />
          </button>
          {addOpen && (
            <div className="absolute top-full mt-1 left-0 bg-white text-gray-800 rounded-xl shadow-2xl border border-gray-100 py-1 w-44">
              <button onClick={() => { setAddOpen(false); p.onAddProject(); }} className="w-full text-right px-3 py-2 text-sm hover:bg-gray-50">פרויקט / הסדר תנועה</button>
              <button onClick={() => { setAddOpen(false); p.onAddStation(); }} className="w-full text-right px-3 py-2 text-sm hover:bg-gray-50">תחנה</button>
            </div>
          )}
        </div>

        {/* user */}
        <div ref={userRef} className="relative">
          <button onClick={() => (p.userEmail ? setUserOpen(o => !o) : p.onLogin())}
            className="w-9 h-9 rounded-full bg-blue-500 hover:bg-blue-400 flex items-center justify-center text-xs font-bold" title={p.userEmail ?? 'כניסה'}>
            {p.userEmail ? initials(p.userEmail) : <LogIn size={16} />}
          </button>
          {userOpen && p.userEmail && (
            <div className="absolute top-full mt-1 left-0 bg-white text-gray-800 rounded-xl shadow-2xl border border-gray-100 py-1 w-56">
              <div className="px-3 py-2 border-b border-gray-100">
                <p className="text-sm font-semibold truncate" dir="ltr">{p.userEmail}</p>
                {p.roleLabel && <p className="text-[11px] text-gray-400">{p.roleLabel}</p>}
              </div>
              <button onClick={() => { setUserOpen(false); p.onAddProject(); }} className="sm:hidden w-full flex items-center gap-2 text-right px-3 py-2 text-sm hover:bg-gray-50"><Plus size={14} /> הוסף פרויקט / הסדר</button>
              <button onClick={() => { setUserOpen(false); p.onAddStation(); }} className="sm:hidden w-full flex items-center gap-2 text-right px-3 py-2 text-sm hover:bg-gray-50"><Plus size={14} /> הוסף תחנה</button>
              <button onClick={() => { setUserOpen(false); p.onRefresh(); }} className="w-full flex items-center gap-2 text-right px-3 py-2 text-sm hover:bg-gray-50">
                <RefreshCw size={14} className={p.syncing ? 'animate-spin' : ''} /> רענון נתונים
              </button>
              {p.isSuperadmin && (
                <button onClick={() => { setUserOpen(false); p.onEditors(); }} className="w-full flex items-center gap-2 text-right px-3 py-2 text-sm hover:bg-gray-50">
                  <Users size={14} /> ניהול משתמשים
                </button>
              )}
              <button onClick={() => { setUserOpen(false); p.onLogout(); }} className="w-full flex items-center gap-2 text-right px-3 py-2 text-sm hover:bg-gray-50 text-red-600">
                <LogOut size={14} /> התנתקות
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
