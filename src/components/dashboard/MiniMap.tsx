import { useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, CircleMarker, Tooltip, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { StoryPoint, Project } from '../../types';
import { hasCoords } from '../../lib/traffic';
import { WeekendRow, ROW_STATUS } from '../../lib/weekendModel';

function Fit({ pts }: { pts: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    setTimeout(() => map.invalidateSize(), 50);
    if (pts.length > 1) map.fitBounds(pts, { padding: [24, 24], maxZoom: 11 });
    else if (pts.length === 1) map.setView(pts[0], 11);
  }, [map, pts]);
  return null;
}

/** Small read-only map: the weekend's arrangements by status, stations as faint dots. */
export function MiniMap({ rows, points, onExpand, onSelect }: {
  rows: WeekendRow[]; points: StoryPoint[]; onExpand: () => void; onSelect: (p: Project) => void;
}) {
  const placed = rows.filter(r => r.arrangement && hasCoords(r.arrangement.location) && r.status !== 'cancelled');
  const pts = useMemo(() => placed.map(r => [r.arrangement!.location.lat, r.arrangement!.location.lng] as [number, number]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [placed.map(r => r.key).join()]);
  return (
    <div className="relative h-[300px] rounded-xl overflow-hidden border border-gray-100">
      <MapContainer center={[32.0, 34.85]} zoom={9} className="w-full h-full" zoomControl={false} attributionControl={false}>
        <TileLayer url="https://il-livemap-tiles3.waze.com/tiles/{z}/{x}/{y}.png" />
        <Fit pts={pts} />
        {points.filter(p => p.status === 'נוסעים').map(p => (
          <CircleMarker key={p.id} center={[p.location.lat, p.location.lng]} radius={3} pathOptions={{ color: '#2563eb', weight: 0, fillOpacity: 0.55 }} />
        ))}
        {placed.map(r => (
          <CircleMarker key={r.key} center={[r.arrangement!.location.lat, r.arrangement!.location.lng]} radius={8}
            pathOptions={{ color: '#fff', weight: 2, fillColor: ROW_STATUS[r.status].color, fillOpacity: 1 }}
            eventHandlers={{ click: () => onSelect(r.arrangement!) }}>
            <Tooltip direction="top">{r.location} · {ROW_STATUS[r.status].label}</Tooltip>
          </CircleMarker>
        ))}
      </MapContainer>
      <button onClick={onExpand} className="absolute top-2 right-2 z-[500] bg-white rounded-lg shadow px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50">⤢ הגדל מפה</button>
      <div className="absolute bottom-2 inset-x-2 z-[500] bg-white/95 rounded-lg shadow px-2 py-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-gray-600">
        {(['active', 'upcoming', 'ended'] as const).map(s => (
          <span key={s} className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full" style={{ background: ROW_STATUS[s].color }} />{s === 'active' ? 'הסדר פעיל' : ROW_STATUS[s].label}</span>
        ))}
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-600 opacity-60" />תחנות</span>
      </div>
    </div>
  );
}
