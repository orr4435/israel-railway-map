import { useState } from 'react';
import { X, Navigation, Share2, Plus } from 'lucide-react';
import { StoryPoint, Project, getStatusStyle } from '../types';
import { RowBadge } from './TrafficView';
import { arrangementRowStatus } from '../lib/weekendModel';
import { formatDateTime } from '../lib/traffic';

/** Station card: a floating card on desktop, a bottom sheet on phones. */
export function StationCard({ station, arrangements, weekendIds, weekendLabel, onClose, onSelectProject, canEdit, onAddArrangement }: {
  station: StoryPoint;
  arrangements: Project[];                 // arrangements at this station
  weekendIds: Set<string>; weekendLabel: string;
  onClose: () => void;
  onSelectProject: (p: Project) => void;
  canEdit: boolean; onAddArrangement: (s: StoryPoint) => void;
}) {
  const [copied, setCopied] = useState(false);
  const st = getStatusStyle(station.status);
  const inWeekend = arrangements.filter(a => weekendIds.has(a.id));
  const { lat, lng } = station.location;

  const share = async () => {
    const url = `${window.location.origin}/?station=${encodeURIComponent(station.id)}#map`;
    try {
      if (navigator.share) { await navigator.share({ title: station.title, url }); return; }
      await navigator.clipboard.writeText(url);
      setCopied(true); setTimeout(() => setCopied(false), 1800);
    } catch { /* cancelled */ }
  };

  return (
    <div className="absolute z-[1050] inset-x-0 bottom-0 md:inset-x-auto md:left-3 md:bottom-14 md:w-[340px] bg-white md:rounded-2xl rounded-t-2xl shadow-2xl border border-gray-100" dir="rtl"
      onClick={e => e.stopPropagation()}>
      <div className="md:hidden flex justify-center pt-2"><span className="w-10 h-1 rounded-full bg-gray-300" /></div>
      <div className="p-4">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="font-bold text-lg text-gray-900 leading-tight">{station.title}</h3>
            <p className={`text-sm mt-0.5 ${inWeekend.length ? 'text-amber-700' : 'text-gray-500'}`}>
              {inWeekend.length ? `🚧 ${inWeekend.length} הסדרי תנועה בסופ"ש ${weekendLabel}` : 'אין הסדר תנועה בסופ"ש הקרוב'}
            </p>
          </div>
          <span className={`text-xs font-semibold rounded-full px-2 py-0.5 ${st.bgClass} ${st.textClass}`}>{st.label}</span>
          <button onClick={onClose} className="p-1 -mt-1 -ml-1 rounded-full hover:bg-gray-100 text-gray-400"><X size={18} /></button>
        </div>

        {arrangements.length > 0 && (
          <ul className="mt-3 space-y-1.5 max-h-40 overflow-y-auto">
            {arrangements.map(a => (
              <li key={a.id}>
                <button onClick={() => onSelectProject(a)} className="w-full flex items-center gap-2 text-right rounded-lg bg-gray-50 hover:bg-blue-50 px-2.5 py-1.5">
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-gray-800 truncate">{a.title.trim()}</span>
                    <span className="block text-[11px] text-gray-400 tabular-nums"><bdi>{formatDateTime(a.trafficStartDate, a.trafficStartTime)}</bdi> - <bdi>{formatDateTime(a.trafficClosureDate, a.trafficEndTime)}</bdi></span>
                  </span>
                  <RowBadge status={arrangementRowStatus(a)} />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap gap-2 mt-3">
          <a href={`https://waze.com/ul?ll=${lat},${lng}&navigate=yes`} target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-1 text-sm border border-gray-200 rounded-full px-3 py-1 hover:bg-gray-50"><Navigation size={14} className="text-amber-600" /> ניווט</a>
          {canEdit && (
            <button onClick={() => onAddArrangement(station)} className="flex items-center gap-1 text-sm border border-gray-200 rounded-full px-3 py-1 hover:bg-gray-50">
              <Plus size={14} className="text-blue-600" /> הסדר בתחנה
            </button>
          )}
          <button onClick={share} className="flex items-center gap-1 text-sm border border-gray-200 rounded-full px-3 py-1 hover:bg-gray-50">
            <Share2 size={14} className="text-blue-600" /> {copied ? 'הקישור הועתק' : 'שיתוף'}
          </button>
        </div>
      </div>
    </div>
  );
}
