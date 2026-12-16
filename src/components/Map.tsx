import { useEffect, useMemo, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap, GeoJSON as LeafletGeoJSON } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { StoryPoint, Project, RailSegment, getStatusStyle, getSegmentStyle, STATUS_COLORS, SEGMENT_STATUS_COLORS, PROJECT_TYPES } from '../types';
import { toDirectImageUrl } from '../lib/image';
import { TRAFFIC_STATUS, TRAFFIC_STATUS_ORDER, TrafficStatus, emptyStatusCounts, getTrafficStatus, formatDateTime, isTraffic, hasCoords, useMinuteTick } from '../lib/traffic';
import L from 'leaflet';
import { ImageLightbox, ImageThumb } from './ImageLightbox';
// ── Icons ─────────────────────────────────────────────────────────────────────
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl:       'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl:     'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

// Pulsing halo behind an active marker
function pulseRing(color: string, size: number): string {
  return `<span class="marker-pulse-ring" style="width:${size * 1.6}px;height:${size * 1.6}px;background:${color}"></span>`;
}

function makeCircleIcon(color: string, size: number, pulse = false) {
  const ring = pulse ? pulseRing(color, size) : '';
  return L.divIcon({
    html: `<div style="position:relative;width:${size}px;height:${size}px">${ring}<div style="position:relative;width:${size}px;height:${size}px;background:${color};border:2.5px solid white;border-radius:50%;box-shadow:0 1px 4px rgba(0,0,0,0.35)"></div></div>`,
    className: '', iconSize: [size, size], iconAnchor: [size / 2, size / 2], popupAnchor: [0, -size / 2 - 4],
  });
}

function projectTypeColor(type?: string): string {
  return PROJECT_TYPES.find(t => t.type === type)?.color ?? '#16a34a';
}

function makeProjectIcon(projectType: string | undefined, isActive: boolean): L.DivIcon {
  const color = projectTypeColor(projectType);
  const size  = isActive ? 20 : 14;

  const ring = isActive ? pulseRing(color, size) : '';

  if (projectType === 'הסדרי_תנועה') {
    // diamond shape for traffic arrangements
    return L.divIcon({
      html: `<div style="position:relative;width:${size}px;height:${size}px">${ring}<div style="position:relative;width:${size}px;height:${size}px;background:${color};border:2.5px solid white;transform:rotate(45deg);box-shadow:0 1px 4px rgba(0,0,0,0.35)"></div></div>`,
      className: '', iconSize: [size, size], iconAnchor: [size / 2, size / 2], popupAnchor: [0, -size / 2 - 4],
    });
  }

  if (projectType === 'הקמת_מסילה') {
    // triangle for rail construction
    const h = Math.round(size * 0.87);
    return L.divIcon({
      html: `<div style="position:relative;width:${size}px;height:${h}px;display:flex;align-items:center;justify-content:center">${ring}<div style="position:relative;width:0;height:0;border-left:${size / 2}px solid transparent;border-right:${size / 2}px solid transparent;border-bottom:${h}px solid ${color};filter:drop-shadow(0 1px 2px rgba(0,0,0,0.3))"></div></div>`,
      className: '', iconSize: [size, h], iconAnchor: [size / 2, h / 2], popupAnchor: [0, -h / 2 - 4],
    });
  }

  if (projectType === 'שדרוג_תשתית') {
    // road-barrier stripe pattern for blockages
    return L.divIcon({
      html: `<div style="position:relative;width:${size}px;height:${size}px">${ring}<div style="position:relative;width:${size}px;height:${size}px;background:repeating-linear-gradient(-45deg,${color},${color} 3px,#fff 3px,#fff 6px);border:2px solid white;border-radius:3px;box-shadow:0 1px 4px rgba(0,0,0,0.35)"></div></div>`,
      className: '', iconSize: [size, size], iconAnchor: [size / 2, size / 2], popupAnchor: [0, -size / 2 - 4],
    });
  }

  return makeCircleIcon(color, size, isActive);
}

// Traffic arrangements: a dot coloured by date status; a yellow "!" badge when the end date is missing
function makeTrafficIcon(status: TrafficStatus, isActive: boolean): L.DivIcon {
  const color = TRAFFIC_STATUS[status].color;
  const size  = isActive ? 24 : 18;
  const ring  = isActive ? pulseRing(color, size) : '';
  // white border plus a dark outer ring keeps these apart from the (smaller, borderless-ring) station dots
  const shadow = '0 0 0 1.5px #1f2937, 0 2px 5px rgba(0,0,0,0.45)';
  const inner = status === 'cancelled'
    ? `<div style="position:relative;width:${size}px;height:${size}px;background:${color};border:2.5px solid white;border-radius:50%;box-shadow:${shadow};opacity:.85;display:flex;align-items:center;justify-content:center;color:#fff;font:900 ${Math.round(size * 0.6)}px/1 system-ui,sans-serif">⊘</div>`
    : status === 'no_end'
    ? `<div style="position:relative;width:${size}px;height:${size}px;background:${color};border:2.5px solid white;border-radius:50%;box-shadow:${shadow};display:flex;align-items:center;justify-content:center;color:#422006;font:900 ${Math.round(size * 0.62)}px/1 system-ui,sans-serif">!</div>`
    : `<div style="position:relative;width:${size}px;height:${size}px;background:${color};border:2.5px solid white;border-radius:50%;box-shadow:${shadow}"></div>`;
  return L.divIcon({
    html: `<div style="position:relative;width:${size}px;height:${size}px">${ring}${inner}</div>`,
    className: '', iconSize: [size, size], iconAnchor: [size / 2, size / 2], popupAnchor: [0, -size / 2 - 4],
  });
}

// One legend along the bottom of the map: station colours, then traffic statuses with counts (click to hide/show)
function MapLegend({ counts, visible, onToggle, showTraffic, showStations }: {
  counts: Record<TrafficStatus, number>; visible: Record<TrafficStatus, boolean>; onToggle: (s: TrafficStatus) => void;
  showTraffic: boolean; showStations: boolean;
}) {
  if (!showTraffic && !showStations) return null;
  return (
    <div className="absolute bottom-3 left-3 right-3 md:right-auto md:max-w-[calc(100%-1.5rem)] bg-white/95 rounded-xl shadow-lg z-[1000] px-3 py-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] sm:text-xs" dir="rtl"
      onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
      {showStations && (
        <>
          <span className="font-bold text-gray-700">תחנות</span>
          {Object.entries(STATUS_COLORS).map(([k, st]) => (
            <span key={k} className="flex items-center gap-1 text-gray-600"><span className="w-2.5 h-2.5 rounded-full" style={{ background: st.color }} />{st.label}</span>
          ))}
        </>
      )}
      {showStations && showTraffic && <span className="w-px h-4 bg-gray-200" />}
      {showTraffic && (
        <>
          <span className="font-bold text-gray-700">הסדרי תנועה</span>
          {TRAFFIC_STATUS_ORDER.filter(s => counts[s] > 0 || (s !== 'upcoming' && s !== 'cancelled')).map(s => {
            const st = TRAFFIC_STATUS[s], on = visible[s];
            return (
              <button key={s} type="button" onClick={() => onToggle(s)} title={on ? 'הסתר במפה' : 'הצג במפה'}
                className={`flex items-center gap-1 text-gray-700 ${on ? '' : 'opacity-35 line-through'}`}>
                <span className="w-2.5 h-2.5 rounded-full inline-flex items-center justify-center text-[8px] font-black text-yellow-900" style={{ background: st.color, boxShadow: '0 0 0 1px #1f2937' }}>{s === 'no_end' ? '!' : s === 'cancelled' ? <span className="text-white">⊘</span> : ''}</span>
                {s === 'no_end' ? 'חסר תאריך' : st.label} <b className="tabular-nums">{counts[s]}</b>
              </button>
            );
          })}
        </>
      )}
    </div>
  );
}

// "My location" button under the zoom control
function LocateButton() {
  const map = useMap();
  const [busy, setBusy] = useState(false);
  const [marker, setMarker] = useState<L.LatLng | null>(null);
  const go = () => {
    if (!navigator.geolocation) return;
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      pos => { const ll = L.latLng(pos.coords.latitude, pos.coords.longitude); setMarker(ll); map.flyTo(ll, 14); setBusy(false); },
      () => setBusy(false), { enableHighAccuracy: true, timeout: 10000 });
  };
  return (
    <>
      <button type="button" onClick={go} title="המיקום שלי"
        className="absolute top-[84px] left-[10px] z-[1000] w-[34px] h-[34px] bg-white rounded-md border-2 border-black/20 flex items-center justify-center text-base hover:bg-gray-50">
        {busy ? '…' : '📍'}
      </button>
      {marker && <Marker position={marker} icon={makeCircleIcon('#2563eb', 16, true)} />}
    </>
  );
}

// ── Fly-to ────────────────────────────────────────────────────────────────────
function MapTransition({ target }: { target?: { lat: number; lng: number } }) {
  const map = useMap();
  useEffect(() => {
    if (target) map.flyTo([target.lat, target.lng], 11, { duration: 1.4, easeLinearity: 0.25 });
  }, [target, map]);
  return null;
}

// ── Popup helper ──────────────────────────────────────────────────────────────
function segmentPopupHTML(p: any): string {
  const st    = getSegmentStyle(p.STATUS_NAM || '');
  const lenKm = p.TTLLENKM ? (p.TTLLENKM / 1000).toFixed(2) : '—';
  return `
    <div dir="rtl" style="min-width:200px;font-family:inherit">
      <div style="font-size:14px;font-weight:700;margin-bottom:6px">${p.NOTE || '—'}</div>
      <span style="display:inline-block;background:${st.color}22;color:${st.color};border:1px solid ${st.color}55;
        border-radius:999px;padding:1px 8px;font-size:11px;font-weight:600;margin-bottom:6px">
        ${st.label}
      </span>
      <table style="font-size:12px;color:#555;width:100%;border-collapse:collapse">
        <tr><td style="padding:2px 0;color:#888">מספר תכנית</td><td style="padding:2px 0 2px 8px;font-weight:600">${p.PLAN_NUM || '—'}</td></tr>
        <tr><td style="padding:2px 0;color:#888">אורך</td><td style="padding:2px 0 2px 8px;font-weight:600">${lenKm} ק"מ</td></tr>
        <tr><td style="padding:2px 0;color:#888">עדכון אחרון</td><td style="padding:2px 0 2px 8px;font-weight:600">${p.MGN_UPD || '—'}</td></tr>
        <tr><td style="padding:2px 0;color:#888">מסועף</td><td style="padding:2px 0 2px 8px;font-weight:600">${p.BRANCHNO ?? '—'}</td></tr>
      </table>
    </div>`;
}

// ── Layer-control panel ───────────────────────────────────────────────────────
interface LayerState { railLines: boolean; stations: boolean; projects: boolean }
interface StatusVisibility { [status: string]: boolean }

function FilterGroup({ title, on, total, children }: { title: string; on: number; total: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-t border-gray-100 first:border-t-0">
      <button type="button" onClick={() => setOpen(o => !o)} className="w-full flex items-center gap-1.5 py-1.5 text-sm text-gray-700 hover:text-gray-900">
        <span className="text-[10px] text-gray-400 w-3">{open ? '▼' : '◀'}</span>
        <span className="font-medium">{title}</span>
        <span className="mr-auto text-[11px] text-gray-400">{on} מתוך {total}</span>
      </button>
      {open && <div className="pr-4 pb-2">{children}</div>}
    </div>
  );
}

function LayerControlPanel({
  layers, onToggle, counts,
  statusVis, onToggleStatus, statusCounts,
  blockageTitles, blockageVis, onToggleBlockage,
  onShowAll, onClear, onlyWeekend, onOnlyWeekend, weekendLabel,
}: {
  layers: LayerState; onToggle: (k: keyof LayerState) => void;
  counts: { rails: number; stations: number; projects: number };
  statusVis: StatusVisibility; onToggleStatus: (s: string) => void; statusCounts: Record<string, number>;
  blockageTitles: string[]; blockageVis: Record<string, boolean>; onToggleBlockage: (t: string) => void;
  onShowAll: () => void; onClear: () => void;
  onlyWeekend: boolean; onOnlyWeekend: () => void; weekendLabel?: string;
}) {
  const [open, setOpen] = useState(() => typeof window === 'undefined' || window.innerWidth >= 1024);
  const BLOCKAGE_COLOR = '#d97706';
  const line = (color: string) => <span style={{ display: 'inline-block', width: 14, height: 3, background: color, borderRadius: 2 }} />;
  const dot = (color: string) => <span style={{ display: 'inline-block', width: 10, height: 10, background: color, borderRadius: '50%' }} />;
  const segKeys = Object.keys(SEGMENT_STATUS_COLORS), stnKeys = Object.keys(STATUS_COLORS);
  const segOn = segKeys.filter(k => statusVis[k] ?? true).length;
  const stnOn = stnKeys.filter(k => statusVis[`stn_${k}`] ?? true).length;
  const blkOn = blockageTitles.filter(t => blockageVis[t] ?? true).length;
  const base: { key: keyof LayerState; label: string; count: number }[] = [
    { key: 'railLines', label: 'מסילות', count: counts.rails },
    { key: 'stations', label: 'תחנות', count: counts.stations },
    { key: 'projects', label: 'הסדרי תנועה וחסמים', count: counts.projects },
  ];

  return (
    <div className="absolute top-3 right-3 bg-white rounded-xl shadow-lg z-[1000] text-right w-[250px] max-h-[calc(100%-5rem)] overflow-y-auto" dir="rtl"
      onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()} onWheel={e => e.stopPropagation()}>
      <button type="button" onClick={() => setOpen(o => !o)} className="w-full flex items-center justify-between px-3 py-2 font-bold text-sm text-gray-800">
        <span>☰ שכבות</span><span className="text-[10px] text-gray-400">{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div className="px-3 pb-3">
          <p className="text-[11px] font-semibold text-gray-400 mb-1">בסיס</p>
          {base.map(b => (
            <label key={b.key} className="flex items-center gap-2 py-1 border-b border-gray-50 cursor-pointer select-none text-sm">
              <input type="checkbox" checked={layers[b.key]} onChange={() => onToggle(b.key)} className="w-3.5 h-3.5 accent-blue-600" />
              <span className="text-gray-700">{b.label}</span>
              <span className="mr-auto text-[11px] text-gray-400">{b.count}</span>
            </label>
          ))}
          <p className="text-[11px] font-semibold text-gray-400 mt-2">סינון</p>
          <FilterGroup title="מסילות לפי סטטוס" on={segOn} total={segKeys.length}>
            {Object.entries(SEGMENT_STATUS_COLORS).map(([status, st]) => (
              <label key={status} className="flex items-center gap-2 py-0.5 cursor-pointer select-none text-[13px]">
                <input type="checkbox" checked={statusVis[status] ?? true} onChange={() => onToggleStatus(status)} className="w-3.5 h-3.5" style={{ accentColor: st.color }} />
                {line(st.color)}<span className="text-gray-700">{st.label}</span>
                <span className="mr-auto text-[11px] text-gray-400">{statusCounts[status] ?? 0}</span>
              </label>
            ))}
          </FilterGroup>
          <FilterGroup title="תחנות לפי סטטוס" on={stnOn} total={stnKeys.length}>
            {Object.entries(STATUS_COLORS).map(([status, st]) => (
              <label key={status} className="flex items-center gap-2 py-0.5 cursor-pointer select-none text-[13px]">
                <input type="checkbox" checked={statusVis[`stn_${status}`] ?? true} onChange={() => onToggleStatus(`stn_${status}`)} className="w-3.5 h-3.5" style={{ accentColor: st.color }} />
                {dot(st.color)}<span className="text-gray-700">{st.label}</span>
                <span className="mr-auto text-[11px] text-gray-400">{statusCounts[`stn_${status}`] ?? 0}</span>
              </label>
            ))}
          </FilterGroup>
          {blockageTitles.length > 0 && (
            <FilterGroup title="חסמים לפי פרויקט" on={blkOn} total={blockageTitles.length}>
              {blockageTitles.map(title => (
                <label key={title} className="flex items-center gap-2 py-0.5 cursor-pointer select-none text-[13px]">
                  <input type="checkbox" checked={blockageVis[title] ?? true} onChange={() => onToggleBlockage(title)} className="w-3.5 h-3.5" style={{ accentColor: BLOCKAGE_COLOR }} />
                  <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: `repeating-linear-gradient(-45deg,${BLOCKAGE_COLOR},${BLOCKAGE_COLOR} 2px,#fff 2px,#fff 4px)`, border: `1.5px solid ${BLOCKAGE_COLOR}` }} />
                  <span className="text-gray-700">{title}</span>
                </label>
              ))}
            </FilterGroup>
          )}
          <div className="flex gap-1.5 mt-2">
            <button type="button" onClick={onShowAll} className="flex-1 text-xs border border-gray-200 rounded-full py-1 hover:bg-gray-50">הצג הכל</button>
            <button type="button" onClick={onClear} className="flex-1 text-xs border border-gray-200 rounded-full py-1 hover:bg-gray-50">נקה</button>
            {weekendLabel && (
              <button type="button" onClick={onOnlyWeekend} title={`רק מה שרלוונטי לסופ"ש ${weekendLabel}`}
                className={`flex-1 text-xs rounded-full py-1 border ${onlyWeekend ? 'bg-[#16244a] text-white border-[#16244a]' : 'border-gray-200 hover:bg-gray-50'}`}>רק סופ"ש</button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main Map ──────────────────────────────────────────────────────────────────
interface MapProps {
  points: StoryPoint[];         activePoint?: StoryPoint;     onMarkerClick: (p: StoryPoint) => void;
  projects: Project[];          activeProject?: Project;      onProjectClick: (p: Project) => void;
  statusGeoJSON: any;           activeSegment?: RailSegment;  onSegmentClick: (s: RailSegment) => void;
  canEdit?: boolean;
  onEditProject?: (p: Project) => void;
  onDeleteProject?: (p: Project) => Promise<void> | void;
  weekendIds?: Set<string>;               // arrangements of the selected weekend
  weekendStations?: Set<string>;          // station titles that have an arrangement that weekend
  weekendLabel?: string;
  onOpenStation?: (p: StoryPoint) => void; // "פתח כרטיס תחנה"
}

// Edit / delete buttons inside a project popup (editors only). Delete needs a second click.
function PopupActions({ project, onEdit, onDelete }: {
  project: Project; onEdit?: (p: Project) => void; onDelete?: (p: Project) => Promise<void> | void;
}) {
  const [confirm, setConfirm] = useState(false);
  const btn = { fontSize: 12, fontWeight: 600, padding: '4px 10px', borderRadius: 8, border: 'none', cursor: 'pointer' } as const;
  return (
    <div dir="rtl" style={{ display: 'flex', gap: 6, marginTop: 8, paddingTop: 8, borderTop: '1px solid #eee' }}>
      <button style={{ ...btn, background: '#eff6ff', color: '#1d4ed8' }} onClick={() => onEdit?.(project)}>✏️ עריכה</button>
      {confirm
        ? <button style={{ ...btn, background: '#dc2626', color: '#fff' }} onClick={() => onDelete?.(project)}>לאשר מחיקה</button>
        : <button style={{ ...btn, background: '#fef2f2', color: '#b91c1c' }} onClick={() => setConfirm(true)}>🗑 מחיקה</button>}
    </div>
  );
}

export function Map({ points, activePoint, onMarkerClick, projects: allProjects, activeProject, onProjectClick, statusGeoJSON, activeSegment, onSegmentClick, canEdit, onEditProject, onDeleteProject,
  weekendIds, weekendStations, weekendLabel, onOpenStation }: MapProps) {
  const center = { lat: 31.8, lng: 34.9 };

  const [layers, setLayers] = useState<LayerState>({ railLines: true, stations: true, projects: true });
  const [onlyWeekend, setOnlyWeekend] = useState(false);
  // "רק סופ"ש": only the weekend's arrangements, and only stations that have one
  const projects = useMemo(() => (onlyWeekend && weekendIds ? allProjects.filter(p => weekendIds.has(p.id)) : allProjects),
    [allProjects, onlyWeekend, weekendIds]);

  const [statusVis, setStatusVis] = useState<StatusVisibility>(() => ({
    ...Object.fromEntries(Object.keys(SEGMENT_STATUS_COLORS).map(s => [s, true])),
    ...Object.fromEntries(Object.keys(STATUS_COLORS).map(s => [`stn_${s}`, true])),
  }));

  // blockage sub-layers — keyed by unique project title
  const [blockageVis, setBlockageVis] = useState<Record<string, boolean>>({});

  const blockageTitles = useMemo(() => {
    const seen = new Set<string>();
    projects.filter(p => p.projectType === 'שדרוג_תשתית').forEach(p => seen.add(p.title));
    return [...seen].sort((a, b) => a.localeCompare(b, 'he'));
  }, [projects]);

  useEffect(() => {
    setBlockageVis(prev => {
      const next = { ...prev };
      blockageTitles.forEach(t => { if (!(t in next)) next[t] = true; });
      return next;
    });
  }, [blockageTitles]);

  const [zoomImage, setZoomImage] = useState<{ src: string; title: string } | null>(null);
  const [trafficVis, setTrafficVis] = useState<Record<TrafficStatus, boolean>>({ upcoming: true, active: true, ended: true, no_end: true, cancelled: true });
  const tick = useMinuteTick();   // statuses follow the clock (start and end times)
  const trafficStatusOf = useMemo(() => {
    const m: Record<string, TrafficStatus> = {};
    projects.filter(isTraffic).forEach(p => { m[p.id] = getTrafficStatus(p); });
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projects, tick]);
  const trafficCounts = useMemo(() => {
    const c = emptyStatusCounts();
    projects.filter(p => isTraffic(p) && hasCoords(p.location)).forEach(p => c[trafficStatusOf[p.id]]++);
    return c;
  }, [projects, trafficStatusOf]);

  const visibleProjects = useMemo(() =>
    layers.projects
      ? projects.filter(p =>
          isTraffic(p)
            ? hasCoords(p.location) && trafficVis[trafficStatusOf[p.id]]
            : p.projectType !== 'שדרוג_תשתית' || (blockageVis[p.title] ?? true)
        )
      : [],
    [projects, layers.projects, blockageVis, trafficVis, trafficStatusOf]
  );

  const segmentCounts = useMemo<Record<string, number>>(() => {
    const acc: Record<string, number> = {};
    (statusGeoJSON?.features ?? []).forEach((f: any) => {
      const s = f.properties?.STATUS_NAM || '';
      if (s) acc[s] = (acc[s] ?? 0) + 1;
    });
    points.forEach(p => { acc[`stn_${p.status}`] = (acc[`stn_${p.status}`] ?? 0) + 1; });
    return acc;
  }, [statusGeoJSON, points]);

  const toggleLayer        = (k: keyof LayerState) => setLayers(p => ({ ...p, [k]: !p[k] }));
  const toggleStatus       = (s: string)           => setStatusVis(p => ({ ...p, [s]: !p[s] }));
  const toggleBlockage     = (t: string)           => setBlockageVis(p => ({ ...p, [t]: !p[t] }));

  const setAll = (on: boolean) => {
    setLayers({ railLines: on, stations: on, projects: on });
    setStatusVis(prev => Object.fromEntries(Object.keys(prev).map(k => [k, on])));
    setBlockageVis(prev => Object.fromEntries(Object.keys(prev).map(k => [k, on])));
    setTrafficVis({ upcoming: on, active: on, ended: on, no_end: on, cancelled: on });
    if (on) setOnlyWeekend(false);
  };

  // ── GeoJSON style functions ──────────────────────────────────────────────────
  const railStyle = (feature: any) => {
    const statusName = feature?.properties?.STATUS_NAM || '';
    if (!statusVis[statusName]) return { opacity: 0, color: 'transparent', weight: 0 };
    const st = getSegmentStyle(statusName);
    return { color: st.color, weight: activeSegment?.id === String(feature?.properties?.OBJECTID) ? 5 : 2.5, opacity: 0.75 };
  };

  const activeFeatureCollection = useMemo(() => {
    if (!activeSegment) return null;
    return { type: 'FeatureCollection', features: [activeSegment.feature] };
  }, [activeSegment]);

  const highlightStyle = () => ({ color: '#f59e0b', weight: 6, opacity: 0.9 });

  const railOnEachFeature = (feature: any, layer: L.Layer) => {
    const p = feature.properties ?? {};
    layer.bindPopup(segmentPopupHTML(p));
    layer.on('click', () => {
      const coords: number[][] = feature.geometry?.coordinates ?? [];
      const mid = coords[Math.floor(coords.length / 2)] ?? [34.9, 31.8];
      onSegmentClick({
        id:         String(p.OBJECTID),
        note:       p.NOTE       || '—',
        statusName: p.STATUS_NAM || '—',
        planNum:    p.PLAN_NUM   || '—',
        lengthM:    p.TTLLENKM  ?? 0,
        updDate:    p.MGN_UPD    || '',
        branchNo:   p.BRANCHNO   ?? 0,
        midpoint:   { lat: mid[1], lng: mid[0] },
        feature,
      });
    });
  };

  const flyTarget = activeSegment?.midpoint
    ?? (activeProject && hasCoords(activeProject.location) ? activeProject.location : undefined)
    ?? activePoint?.location;

  const visiblePoints = useMemo(
    () => layers.stations
      ? points.filter(p => (statusVis[`stn_${p.status}`] ?? false) && (!onlyWeekend || !weekendStations || weekendStations.has(p.title)))
      : [],
    [points, statusVis, layers.stations, onlyWeekend, weekendStations]
  );

  return (
    <MapContainer center={[center.lat, center.lng]} zoom={8} className="w-full h-full">
      <TileLayer
        attribution='&copy; <a href="https://www.waze.com">Waze</a>'
        url="https://il-livemap-tiles3.waze.com/tiles/{z}/{x}/{y}.png"
      />
      <MapTransition target={flyTarget} />
      <LocateButton />

      {/* מסילות — colored by STATUS_NAM */}
      {statusGeoJSON && layers.railLines && (
        <LeafletGeoJSON key={`rail-${activeSegment?.id}`} data={statusGeoJSON} style={railStyle} onEachFeature={railOnEachFeature} />
      )}

      {/* הדגשת מסילה פעילה */}
      {activeFeatureCollection && layers.railLines && (
        <LeafletGeoJSON key={`highlight-${activeSegment?.id}`} data={activeFeatureCollection as any} style={highlightStyle} />
      )}

      {/* תחנות — polyline geometry (if drawn) */}
      {visiblePoints.filter(p => p.geometry?.type === 'LineString').map(point => {
        const st    = getStatusStyle(point.status);
        const active = activePoint?.id === point.id;
        const positions = (point.geometry!.coordinates).map(c => [c.lat, c.lng] as [number, number]);
        return (
          <Polyline key={`stn-line-${point.id}`} positions={positions}
            color={st.color} weight={active ? 4 : 2.5} opacity={0.8} dashArray={active ? undefined : '6 3'}
            eventHandlers={{ click: () => onMarkerClick(point) }}
          />
        );
      })}

      {/* תחנות — circle icon colored by status */}
      {visiblePoints.map(point => {
        const st     = getStatusStyle(point.status);
        const active = activePoint?.id === point.id;
        return (
          <Marker key={point.id} position={[point.location.lat, point.location.lng]}
            icon={makeCircleIcon(st.color, active ? 18 : 12, active)}
            eventHandlers={{ click: () => onMarkerClick(point) }}>
            <Popup>
              <div dir="rtl" style={{ minWidth: 180, fontFamily: 'inherit' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <strong style={{ fontSize: 14 }}>{point.title}</strong>
                  <span style={{ background: st.color + '1f', color: st.color, borderRadius: 999, padding: '1px 8px', fontSize: 11, fontWeight: 700 }}>{st.label}</span>
                </div>
                {weekendStations && (
                  <p style={{ fontSize: 12, color: weekendStations.has(point.title) ? '#b45309' : '#6b7280', margin: '4px 0 0' }}>
                    {weekendStations.has(point.title) ? `🚧 יש הסדר תנועה בסופ"ש ${weekendLabel ?? ''}` : 'אין הסדר תנועה בסופ"ש'}
                  </p>
                )}
                {onOpenStation && (
                  <button onClick={() => onOpenStation(point)} style={{ marginTop: 6, fontSize: 12, color: '#1d4ed8', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
                    פתח כרטיס תחנה ←
                  </button>
                )}
              </div>
            </Popup>
          </Marker>
        );
      })}

      {/* פרויקטים — polyline geometry */}
      {visibleProjects.filter(p => p.geometry?.type === 'LineString').map(project => {
        const typeClr = isTraffic(project) ? TRAFFIC_STATUS[trafficStatusOf[project.id]].color : projectTypeColor(project.projectType);
        const active  = activeProject?.id === project.id;
        const positions = (project.geometry!.coordinates).map(c => [c.lat, c.lng] as [number, number]);
        return (
          <Polyline key={`proj-line-${project.id}`} positions={positions}
            color={typeClr} weight={active ? 5 : 3} opacity={0.85}
            dashArray={project.projectType === 'הסדרי_תנועה' ? '8 4' : project.projectType === 'הקמת_מסילה' ? undefined : '5 3'}
            eventHandlers={{ click: () => onProjectClick(project) }}
          />
        );
      })}

      {/* פרויקטים — icon shape and color per projectType */}
      {visibleProjects.map(project => {
        const active   = activeProject?.id === project.id;
        const typeInfo = PROJECT_TYPES.find(t => t.type === project.projectType);
        const typeLbl  = typeInfo?.label ?? 'פרויקט';
        const typeClr  = projectTypeColor(project.projectType);
        return (
          <Marker key={project.id} position={[project.location.lat, project.location.lng]}
            icon={isTraffic(project) ? makeTrafficIcon(trafficStatusOf[project.id], active) : makeProjectIcon(project.projectType, active)}
            zIndexOffset={isTraffic(project) ? 500 : 0}
            eventHandlers={{ click: () => onProjectClick(project) }}>
            <Popup>
              {isTraffic(project) ? (
                <div dir="rtl" style={{ minWidth: 200, fontFamily: 'inherit' }}>
                  <strong style={{ display:'block', fontSize:14, marginBottom:4 }}>{project.title}</strong>
                  {project.image && (
                    <div style={{ margin: '4px 0 6px' }}>
                      <ImageThumb src={toDirectImageUrl(project.image)} title={project.title}
                        onOpen={() => setZoomImage({ src: toDirectImageUrl(project.image!), title: project.title })} />
                    </div>
                  )}
                  <span style={{ display:'inline-block', background: TRAFFIC_STATUS[trafficStatusOf[project.id]].color + '22',
                    color: trafficStatusOf[project.id] === 'no_end' ? '#854d0e' : TRAFFIC_STATUS[trafficStatusOf[project.id]].color,
                    border:`1px solid ${TRAFFIC_STATUS[trafficStatusOf[project.id]].color}66`, borderRadius:999, padding:'1px 8px',
                    fontSize:11, fontWeight:700, marginBottom:6 }}>
                    {trafficStatusOf[project.id] === 'no_end' ? '⚠ ' : trafficStatusOf[project.id] === 'cancelled' ? '⊘ ' : '● '}{TRAFFIC_STATUS[trafficStatusOf[project.id]].label}
                  </span>
                  <table style={{ fontSize:12, color:'#444', width:'100%', borderCollapse:'collapse' }}>
                    <tbody>
                      <tr><td style={{ color:'#888', padding:'2px 0' }}>התחלה</td><td style={{ paddingRight:10, fontWeight:600 }}>{formatDateTime(project.trafficStartDate, project.trafficStartTime)}</td></tr>
                      <tr><td style={{ color:'#888', padding:'2px 0' }}>סיום</td><td style={{ paddingRight:10, fontWeight:600 }}>{formatDateTime(project.trafficClosureDate, project.trafficEndTime)}</td></tr>
                      {(project.locationName || project.matchedStation) && (
                        <tr><td style={{ color:'#888', padding:'2px 0' }}>מיקום</td><td style={{ paddingRight:10, fontWeight:600 }}>{project.locationName || project.matchedStation}</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              ) : (
              <div dir="rtl" style={{ minWidth: 190, fontFamily: 'inherit' }}>
                <span style={{ display:'inline-block', background: typeClr + '22', color: typeClr,
                  border:`1px solid ${typeClr}55`, borderRadius:999, padding:'1px 8px',
                  fontSize:11, fontWeight:600, marginBottom:4 }}>
                  {typeInfo?.icon ?? ''} {typeLbl}
                </span>
                <strong style={{ display:'block', color:'#166534', marginTop:2, fontSize:14 }}>{project.title}</strong>

                {project.image && (
                  <div style={{ marginTop: 6 }}>
                    <ImageThumb src={toDirectImageUrl(project.image)} title={project.title}
                      onOpen={() => setZoomImage({ src: toDirectImageUrl(project.image!), title: project.title })} />
                  </div>
                )}

                {project.projectType === 'הסדרי_תנועה' ? (
                  <table style={{ fontSize:12, color:'#555', marginTop:6, width:'100%', borderCollapse:'collapse' }}>
                    {project.trafficPurpose         && <tr><td style={{ color:'#888', paddingBottom:2 }}>מטרת ההסדר</td><td style={{ paddingRight:8, fontWeight:600 }}>{project.trafficPurpose}</td></tr>}
                    {project.trafficClosureDate     && <tr><td style={{ color:'#888', paddingBottom:2 }}>מועד סגירה</td><td style={{ paddingRight:8, fontWeight:600 }}>{project.trafficClosureDate}</td></tr>}
                    {project.trafficClosureDuration && <tr><td style={{ color:'#888', paddingBottom:2 }}>משך סגירה</td><td style={{ paddingRight:8, fontWeight:600 }}>{project.trafficClosureDuration}</td></tr>}
                    {project.contractor             && <tr><td style={{ color:'#888', paddingBottom:2 }}>קבלן</td><td style={{ paddingRight:8, fontWeight:600 }}>{project.contractor}</td></tr>}
                    {project.managementCompany      && <tr><td style={{ color:'#888', paddingBottom:2 }}>חברת ניהול</td><td style={{ paddingRight:8, fontWeight:600 }}>{project.managementCompany}</td></tr>}
                    {project.notes                  && <tr><td style={{ color:'#888', paddingBottom:2 }}>הערות</td><td style={{ paddingRight:8 }}>{project.notes}</td></tr>}
                  </table>
                ) : project.projectType === 'שדרוג_תשתית' ? (
                  <table style={{ fontSize:12, color:'#555', marginTop:6, width:'100%', borderCollapse:'collapse' }}>
                    {project.subProject        && <tr><td style={{ color:'#888', paddingBottom:2 }}>תת פרויקט</td><td style={{ paddingRight:8, fontWeight:600 }}>{project.subProject}</td></tr>}
                    {project.initiator         && <tr><td style={{ color:'#888', paddingBottom:2 }}>יזם</td><td style={{ paddingRight:8, fontWeight:600 }}>{project.initiator}</td></tr>}
                    {project.representative    && <tr><td style={{ color:'#888', paddingBottom:2 }}>נציג</td><td style={{ paddingRight:8, fontWeight:600 }}>{project.representative}</td></tr>}
                    {project.managementCompany && <tr><td style={{ color:'#888', paddingBottom:2 }}>חברת ניהול</td><td style={{ paddingRight:8, fontWeight:600 }}>{project.managementCompany}</td></tr>}
                    {project.blockageStatus    && <tr><td style={{ color:'#888', paddingBottom:2 }}>סטטוס</td><td style={{ paddingRight:8, fontWeight:600 }}>{project.blockageStatus}</td></tr>}
                    {project.notes             && <tr><td style={{ color:'#888', paddingBottom:2 }}>הערות</td><td style={{ paddingRight:8 }}>{project.notes}</td></tr>}
                  </table>
                ) : (
                  <table style={{ fontSize:12, color:'#555', marginTop:6, width:'100%', borderCollapse:'collapse' }}>
                    {project.targetYear && <tr><td style={{ color:'#888', paddingBottom:2 }}>שנת יעד</td><td style={{ paddingRight:8, fontWeight:600 }}>{project.targetYear}</td></tr>}
                    {project.cost       && <tr><td style={{ color:'#888', paddingBottom:2 }}>עלות</td><td style={{ paddingRight:8, fontWeight:600 }}>{project.cost}</td></tr>}
                    {project.notes      && <tr><td style={{ color:'#888', paddingBottom:2 }}>הערות</td><td style={{ paddingRight:8 }}>{project.notes}</td></tr>}
                  </table>
                )}
              </div>
              )}
              {canEdit && <PopupActions project={project} onEdit={onEditProject} onDelete={onDeleteProject} />}
            </Popup>
          </Marker>
        );
      })}

      <MapLegend counts={trafficCounts} visible={trafficVis} showTraffic={layers.projects} showStations={layers.stations}
        onToggle={st => setTrafficVis(v => ({ ...v, [st]: !v[st] }))} />

      {zoomImage && <ImageLightbox src={zoomImage.src} title={zoomImage.title} onClose={() => setZoomImage(null)} />}

      <LayerControlPanel
        layers={layers} onToggle={toggleLayer}
        counts={{ rails: statusGeoJSON?.features?.length ?? 0, stations: points.length, projects: allProjects.length }}
        statusVis={statusVis} onToggleStatus={toggleStatus} statusCounts={segmentCounts}
        blockageTitles={blockageTitles} blockageVis={blockageVis} onToggleBlockage={toggleBlockage}
        onShowAll={() => setAll(true)} onClear={() => setAll(false)}
        onlyWeekend={onlyWeekend} onOnlyWeekend={() => setOnlyWeekend(o => !o)} weekendLabel={weekendIds ? weekendLabel : undefined}
      />
    </MapContainer>
  );
}
