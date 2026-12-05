import { View } from './TopBar';

interface Item { view: View; label: string; icon: string; badge?: number }

/** Desktop: vertical icon rail on the right. */
export function SideNav({ view, onView, badge, collapsed }: { view: View; onView: (v: View) => void; badge: number; collapsed: boolean }) {
  const items: Item[] = [
    { view: 'dashboard', label: 'דשבורד', icon: '📊' },
    { view: 'stations', label: 'תחנות', icon: '📍' },
    { view: 'rail', label: 'מסילות', icon: '🛤️' },
    { view: 'traffic', label: 'הסדרי תנועה', icon: '🚧', badge },
    { view: 'summary', label: 'סיכום דרישות', icon: '📋' },
    { view: 'map', label: 'מפה מלאה', icon: '🗺️' },
  ];
  if (collapsed) return null;
  return (
    <nav className="hidden md:flex flex-col gap-1 w-[86px] shrink-0 bg-white border-l border-gray-200 py-3 px-1.5 overflow-y-auto" dir="rtl">
      {items.map(it => {
        const on = view === it.view;
        return (
          <button key={it.view} onClick={() => onView(it.view)}
            className={`relative flex flex-col items-center gap-1 rounded-xl py-2.5 px-1 text-[11px] font-semibold leading-tight transition-colors
              ${on ? 'bg-blue-50 text-blue-700' : 'text-gray-500 hover:bg-gray-50 hover:text-gray-700'}`}>
            <span className="text-xl leading-none">{it.icon}</span>
            <span className="text-center">{it.label}</span>
            {!!it.badge && <span className="absolute top-1 right-2 bg-red-500 text-white text-[10px] rounded-full min-w-[17px] h-[17px] flex items-center justify-center px-1">{it.badge}</span>}
          </button>
        );
      })}
    </nav>
  );
}

/** Phone: fixed bottom bar with five views. */
export function MobileNav({ view, onView, badge }: { view: View; onView: (v: View) => void; badge: number }) {
  const items: Item[] = [
    { view: 'map', label: 'מפה', icon: '🗺️' },
    { view: 'stations', label: 'תחנות', icon: '📍' },
    { view: 'traffic', label: 'הסדרים', icon: '🚧', badge },
    { view: 'summary', label: 'סיכום', icon: '📋' },
    { view: 'dashboard', label: 'דשבורד', icon: '📊' },
  ];
  return (
    <nav className="md:hidden shrink-0 bg-white border-t border-gray-200 grid grid-cols-5 pb-[env(safe-area-inset-bottom)] z-[1100]" dir="rtl">
      {items.map(it => {
        const on = view === it.view || (it.view === 'stations' && view === 'rail');
        return (
          <button key={it.view} onClick={() => onView(it.view)}
            className={`relative flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold ${on ? 'text-blue-700' : 'text-gray-500'}`}>
            <span className="text-lg leading-none">{it.icon}</span>
            {it.label}
            {!!it.badge && <span className="absolute top-1 left-1/2 ml-[-22px] bg-red-500 text-white text-[9px] rounded-full min-w-[15px] h-[15px] flex items-center justify-center px-1">{it.badge}</span>}
          </button>
        );
      })}
    </nav>
  );
}
