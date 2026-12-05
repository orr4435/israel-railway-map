import { ReactNode } from 'react';

/** White card with a numbered marker (the client's spec numbers each card) and an optional tag. */
export function Card({ n, title, sub, tag, right, children, className = '', id, highlight }: {
  n?: number; title: ReactNode; sub?: ReactNode; tag?: string; right?: ReactNode;
  children: ReactNode; className?: string; id?: string; highlight?: boolean;
}) {
  return (
    <section id={id} data-card={n}
      className={`relative bg-white rounded-2xl border shadow-sm p-4 sm:p-5 scroll-mt-4 transition-all ${highlight ? 'is-hl border-violet-500 ring-4 ring-violet-200 z-[5]' : 'border-gray-200'} ${className}`}>
      {tag && <span className="absolute -top-2.5 left-4 bg-violet-600 text-white text-[10px] font-bold rounded-full px-2 py-0.5">{tag}</span>}
      <header className="flex items-start justify-between gap-3 mb-3">
        <div className="min-w-0">
          <h2 className="font-bold text-gray-900 text-[15px] sm:text-base leading-tight">{title}</h2>
          {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
        </div>
        {right}
      </header>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="text-sm text-gray-400 text-center py-6 px-3 border border-dashed border-gray-200 rounded-xl">{children}</div>;
}

/** Ring chart (status share). Segments are separated by a 2px surface gap; each slice has a hover title. */
export function Donut({ parts, size = 170, center, sub }: {
  parts: { label: string; value: number; color: string }[]; size?: number; center: ReactNode; sub?: string;
}) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  const r = size / 2 - 14, c = 2 * Math.PI * r, stroke = 24;
  let acc = 0;
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#f1f5f9" strokeWidth={stroke} />
        {total > 0 && parts.filter(p => p.value > 0).map(p => {
          const len = (p.value / total) * c;
          const gap = parts.filter(x => x.value > 0).length > 1 ? 2 : 0;
          const el = (
            <circle key={p.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.color} strokeWidth={stroke}
              strokeDasharray={`${Math.max(len - gap, 0.1)} ${c}`} strokeDashoffset={-acc}>
              <title>{`${p.label}: ${p.value} (${Math.round((p.value / total) * 100)}%)`}</title>
            </circle>
          );
          acc += len;
          return el;
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
        <span className="text-3xl font-bold text-gray-900 leading-none">{center}</span>
        {sub && <span className="text-xs text-gray-400 mt-1">{sub}</span>}
      </div>
    </div>
  );
}

export function Kpi({ value, label, sub, tone = 'default', onClick }: {
  value: ReactNode; label: string; sub?: ReactNode; tone?: 'default' | 'good' | 'bad' | 'warn'; onClick?: () => void;
}) {
  const color = tone === 'good' ? 'text-green-600' : tone === 'bad' ? 'text-red-600' : tone === 'warn' ? 'text-orange-500' : 'text-gray-900';
  return (
    <button type="button" onClick={onClick} disabled={!onClick}
      className="text-right bg-white rounded-2xl border border-gray-200 shadow-sm px-4 py-3.5 min-w-0 enabled:hover:border-blue-300 enabled:cursor-pointer">
      <div className={`text-3xl font-bold leading-none ${color}`}>{value}</div>
      <div className="text-sm font-medium text-gray-700 mt-2 truncate">{label}</div>
      {sub && <div className="text-xs text-gray-400 mt-0.5 truncate">{sub}</div>}
    </button>
  );
}
