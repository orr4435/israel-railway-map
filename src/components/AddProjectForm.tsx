import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, CircleMarker, Tooltip, Polyline, useMap } from 'react-leaflet';
import { X, Upload, Loader2, FileText, Copy, Pencil, Trash2 } from 'lucide-react';
import { Project, ProjectType, GeoGeometry, StoryPoint, ProjectExtra, locationFromGeometry } from '../types';
import { GeoPickerMap } from './GeoPickerMap';
import { toDirectImageUrl, isUnsupportedImageUrl } from '../lib/image';
import { toInputDate, hasCoords, combineDateTime, normalizeTime, matchStation, isTraffic, getTrafficStatus, TRAFFIC_STATUS } from '../lib/traffic';
import { weekendOptions, currentWeekend, inWeekend } from '../lib/weekend';
import * as db from '../lib/db';

interface AddProjectFormProps {
  onSubmit: (project: Omit<Project, 'id'>) => Promise<void> | void;
  onClose: () => void;
  initial?: Project;              // edit mode
  projects?: Project[];           // for lists and "similar arrangement"
  stations?: StoryPoint[];
  presetStation?: StoryPoint | null;
}

const TYPES: { type: ProjectType; label: string; icon: string }[] = [
  { type: 'פיתוח_תחנה', label: 'פיתוח תחנה', icon: '🚉' },
  { type: 'הקמת_מסילה', label: 'הקמת מסילה', icon: '🛤️' },
  { type: 'הסדרי_תנועה', label: 'הסדר תנועה', icon: '🚦' },
  { type: 'שדרוג_תשתית', label: 'חסם', icon: '🚧' },
  { type: 'אחר', label: 'אחר', icon: '📋' },
];

const HANDLING = ['בתכנון', 'ממתין לאישור', 'מאושר', 'בביצוע', 'מושהה', 'הסתיים', 'בוטל'];
const BLOCKAGE_STATUS = ['תיאום תכנון', 'תאום תכנון מפורט', 'בתכנון', 'ביצוע', 'מסירות', 'השלמות', 'זומן לשימוע'];
const DEFAULT_DEPTS = ['ביצוע', 'מנהלת חשמול', 'מסילה מזרחית', 'מסילה רביעית', 'הארכת רציפים', 'איתות וטכנולוגיה', 'השדרה המהירה'];
const DEFAULT_COMPANIES = ['חפת', 'פרימוורה', 'אפשטיין', 'WXG', 'גיאוכום'];
const DEFAULT_INITIATORS = ['רכבת ישראל', 'נת"י', 'עיריה', 'מינהל'];
const DRAFT_KEY = 'vonomap.projectDraft';

/** The record's own geometry, or a point at its own coordinates. A position borrowed from a matched station is not its own. */
function initialGeometry(p?: Project): GeoGeometry | null {
  if (!p) return null;
  if (p.geometry) return p.geometry;
  if (p.locationSource !== 'station' && hasCoords(p.location)) return { type: 'Point', coordinates: [p.location] };
  return null;
}

function lineKm(g: GeoGeometry | null): string {
  if (!g || g.type !== 'LineString' || g.coordinates.length < 2) return '';
  let m = 0;
  for (let i = 1; i < g.coordinates.length; i++) {
    const a = g.coordinates[i - 1], b = g.coordinates[i];
    const R = 6371000, dLat = (b.lat - a.lat) * Math.PI / 180, dLng = (b.lng - a.lng) * Math.PI / 180;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
    m += 2 * R * Math.asin(Math.sqrt(h));
  }
  return (m / 1000).toFixed(1);
}

type State = {
  projectType: ProjectType; title: string; handling: string; department: string; manager: string; adminHead: string;
  company: string; stations: string[]; locationName: string;
  startDate: string; startTime: string; endDate: string; endTime: string; weekendId: string;
  kind: 'זמני' | 'קבוע'; initiator: string; duration: string; purpose: string; requestNumbers: string; contacts: string;
  stage: string; budget: string; fundingSource: string; targetYear: string;
  planningStage: string; lengthKm: string;
  subProject: string; representative: string; nextStep: string; dueDate: string;
  description: string; notes: string; image: string; files: { name: string; url: string }[];
};

function fromProject(p: Project | undefined, stations: StoryPoint[], preset?: StoryPoint | null): State {
  const e: ProjectExtra = p?.extra ?? {};
  const isTr = p?.projectType === 'הסדרי_תנועה', isBl = p?.projectType === 'שדרוג_תשתית';
  const legacyKind = p?.arrangementStatus === 'קבוע' ? 'קבוע' : 'זמני';
  let linked = e.stations ?? [];
  if (!linked.length && p?.locationName) { const st = matchStation(p.locationName, stations); if (st) linked = [st.title]; }
  if (!linked.length && preset) linked = [preset.title];
  return {
    projectType: p?.projectType ?? (preset ? 'הסדרי_תנועה' : 'הסדרי_תנועה'),
    title: p?.title?.trim() ?? '',
    handling: e.handlingStatus ?? (isBl ? p?.blockageStatus ?? '' : isTr && p?.arrangementStatus && !['זמני', 'קבוע'].includes(p.arrangementStatus) ? p.arrangementStatus : ''),
    department: p?.department ?? '', manager: e.projectManager ?? '', adminHead: p?.adminHead ?? '',
    company: p?.managementCompany ?? '', stations: linked, locationName: p?.locationName ?? '',
    startDate: toInputDate(p?.trafficStartDate), startTime: normalizeTime(p?.trafficStartTime),
    endDate: toInputDate(p?.trafficClosureDate), endTime: normalizeTime(p?.trafficEndTime),
    weekendId: e.weekendId ?? '',
    kind: e.kind ?? legacyKind, initiator: p?.initiator ?? '', duration: p?.trafficClosureDuration ?? '',
    purpose: p?.trafficPurpose ?? '', requestNumbers: e.requestNumbers ?? '', contacts: p?.contacts ?? '',
    stage: e.stage ?? '', budget: p?.cost ?? e.budget ?? '', fundingSource: e.fundingSource ?? '', targetYear: p?.targetYear ?? '',
    planningStage: e.planningStage ?? '', lengthKm: e.lengthKm ?? '',
    subProject: p?.subProject ?? '', representative: p?.representative ?? '', nextStep: e.nextStep ?? '', dueDate: e.dueDate ?? '',
    description: e.description ?? '', notes: p?.notes ?? '', image: p?.image ?? '', files: e.files ?? [],
  };
}

function FitStations({ pts }: { pts: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    setTimeout(() => map.invalidateSize(), 60);
    if (pts.length > 1) map.fitBounds(pts, { padding: [30, 30], maxZoom: 13 });
    else if (pts.length === 1) map.setView(pts[0], 13);
  }, [map, pts]);
  return null;
}

const Section = ({ n, title, sub, children, tint }: { n: number; title: string; sub?: string; children: React.ReactNode; tint?: boolean }) => (
  <section className={`rounded-2xl border p-4 ${tint ? 'border-blue-200 bg-blue-50/40' : 'border-gray-200 bg-white'}`}>
    <header className="flex items-baseline justify-between mb-3">
      <h3 className="font-bold text-gray-900">{n}. {title}</h3>
      {sub && <span className="text-[11px] text-gray-400">{sub}</span>}
    </header>
    {children}
  </section>
);

const Field = ({ label, children, req }: { label: string; children: React.ReactNode; req?: boolean }) => (
  <label className="block min-w-0">
    <span className="block text-xs font-medium text-gray-600 mb-1">{label}{req && <span className="text-red-500"> *</span>}</span>
    {children}
  </label>
);

const inp = 'w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-300 bg-white';

export function AddProjectForm({ onSubmit, onClose, initial, projects = [], stations = [], presetStation }: AddProjectFormProps) {
  const editing = !!initial;
  const [f, setF] = useState<State>(() => {
    if (!initial && !presetStation) {
      try { const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); if (d?.title !== undefined) return { ...fromProject(undefined, stations), ...d }; } catch { /* no draft */ }
    }
    return fromProject(initial, stations, presetStation);
  });
  const set = <K extends keyof State>(k: K, v: State[K]) => setF(s => ({ ...s, [k]: v }));
  const [geometry, setGeometry] = useState<GeoGeometry | null>(() => initialGeometry(initial));
  const [drawMode, setDrawMode] = useState<'point' | 'polyline'>(initial?.geometry?.type === 'LineString' || initial?.projectType === 'הקמת_מסילה' ? 'polyline' : 'point');
  const [manualMap, setManualMap] = useState(() => !!initialGeometry(initial));
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadErr, setUploadErr] = useState<string | null>(null);
  const [stationQ, setStationQ] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  const t = f.projectType;
  const isTr = t === 'הסדרי_תנועה', isBl = t === 'שדרוג_תשתית', isSt = t === 'פיתוח_תחנה', isRail = t === 'הקמת_מסילה', isOther = t === 'אחר';

  // draft autosave (new records only)
  useEffect(() => {
    if (editing) return;
    const id = setTimeout(() => { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(f)); } catch { /* storage blocked */ } }, 400);
    return () => clearTimeout(id);
  }, [f, editing]);
  const clearDraft = () => { try { localStorage.removeItem(DRAFT_KEY); } catch { /* storage blocked */ } };

  // option lists: defaults plus values already in the data
  const distinct = (pick: (p: Project) => string | undefined, defaults: string[]) =>
    [...new Set([...defaults, ...projects.map(pick).map(v => v?.trim()).filter(Boolean) as string[]])].sort((a, b) => a.localeCompare(b, 'he'));
  const depts = useMemo(() => distinct(p => p.department, DEFAULT_DEPTS), [projects]);          // eslint-disable-line react-hooks/exhaustive-deps
  const companies = useMemo(() => distinct(p => p.managementCompany, DEFAULT_COMPANIES), [projects]); // eslint-disable-line react-hooks/exhaustive-deps
  const managers = useMemo(() => distinct(p => p.extra?.projectManager, []), [projects]);       // eslint-disable-line react-hooks/exhaustive-deps
  const heads = useMemo(() => distinct(p => p.adminHead, []), [projects]);                       // eslint-disable-line react-hooks/exhaustive-deps
  const initiators = useMemo(() => distinct(p => p.initiator, DEFAULT_INITIATORS), [projects]);  // eslint-disable-line react-hooks/exhaustive-deps
  const weekends = useMemo(() => weekendOptions(), []);

  const linkedPts = useMemo(() => f.stations.map(n => stations.find(s => s.title === n)).filter(Boolean) as StoryPoint[], [f.stations, stations]);
  const stationHits = useMemo(() => {
    const q = stationQ.trim();
    if (q.length < 1) return [];
    return stations.filter(s => s.title?.includes(q) && !f.stations.includes(s.title)).slice(0, 8);
  }, [stationQ, stations, f.stations]);

  // a traffic arrangement at the same station, to copy from
  const similar = useMemo(() => {
    if (!isTr || editing || !f.stations.length) return undefined;
    return projects.filter(isTraffic).find(p => {
      const st = p.extra?.stations ?? [];
      const m = p.matchedStation ?? (p.locationName ? matchStation(p.locationName, stations)?.title : undefined);
      return f.stations.some(s => st.includes(s) || s === m);
    });
  }, [isTr, editing, f.stations, projects, stations]);

  const copyFrom = (p: Project) => {
    const src = fromProject(p, stations);
    setF(s => ({ ...src, projectType: 'הסדרי_תנועה', stations: s.stations.length ? s.stations : src.stations,
      startDate: '', startTime: '', endDate: '', endTime: '', weekendId: s.weekendId, files: [], image: '' }));
  };

  const startAt = combineDateTime(f.startDate, f.startTime, false);
  const endAt = combineDateTime(f.endDate, f.endTime, true);
  const datesInvalid = !!startAt && !!endAt && endAt < startAt;
  const timeWithoutDate = (!!f.startTime && !f.startDate) || (!!f.endTime && !f.endDate);
  const hasLocation = !!geometry || linkedPts.length > 0 || (isTr && !!f.locationName.trim());
  const valid = !!f.title.trim() && hasLocation && !datesInvalid && !timeWithoutDate &&
    !(geometry?.type === 'LineString' && geometry.coordinates.length < 2);

  // the weekend this record falls in by its dates (shown as the "automatic" option)
  const autoWeekend = useMemo(() => {
    if (!isTr || !endAt) return undefined;
    const probe = { projectType: 'הסדרי_תנועה', trafficStartDate: f.startDate, trafficStartTime: f.startTime, trafficClosureDate: f.endDate, trafficEndTime: f.endTime } as Project;
    return weekends.find(w => inWeekend(probe, w));
  }, [isTr, endAt, f.startDate, f.startTime, f.endDate, f.endTime, weekends]);

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true); setUploadErr(null);
    try {
      const added: { name: string; url: string }[] = [];
      for (const file of Array.from(files)) {
        const r = await db.uploadFile('projects', file);
        added.push({ name: file.name, url: r.url });
      }
      setF(s => ({ ...s, files: [...s.files, ...added], image: s.image || added.find(a => /\.(png|jpe?g|webp|gif)$/i.test(a.name))?.url || '' }));
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setUploadErr(/bucket|not found/i.test(m) ? 'אחסון הקבצים עוד לא הוגדר. יש להריץ את supabase/setup_weekend.sql.' : `ההעלאה נכשלה: ${m}`);
    }
    setUploading(false);
  };

  const build = (): Omit<Project, 'id'> => {
    const first = linkedPts[0];
    const location = geometry ? locationFromGeometry(geometry) : first ? first.location : { lat: 0, lng: 0 };
    const extra: ProjectExtra = {
      ...(initial?.extra ?? {}),
      handlingStatus: f.handling || undefined, projectManager: f.manager || undefined,
      stations: f.stations, weekendId: isTr ? f.weekendId || undefined : undefined, files: f.files,
      kind: isTr ? f.kind : undefined, requestNumbers: isTr ? f.requestNumbers || undefined : undefined,
      stage: isSt ? f.stage || undefined : undefined, fundingSource: isSt ? f.fundingSource || undefined : undefined,
      planningStage: isRail ? f.planningStage || undefined : undefined, lengthKm: isRail ? (lineKm(geometry) || f.lengthKm || undefined) : undefined,
      nextStep: isBl ? f.nextStep || undefined : undefined, dueDate: isBl ? f.dueDate || undefined : undefined,
      description: isOther ? f.description || undefined : undefined,
    };
    return {
      title: f.title.trim(), projectType: t, location, geometry: geometry ?? undefined,
      image: f.image || undefined, notes: f.notes || (isOther ? f.description : '') || undefined,
      department: f.department || undefined, adminHead: f.adminHead || undefined, managementCompany: f.company || undefined,
      locationName: f.locationName.trim() || f.stations.join(' / ') || undefined,
      trafficStartDate: f.startDate || undefined, trafficStartTime: f.startTime || undefined,
      trafficClosureDate: f.endDate || undefined, trafficEndTime: f.endTime || undefined,
      // traffic: the kind also goes to arrangement_status so it survives before the "extra" column exists
      arrangementStatus: isTr ? f.kind : undefined,
      initiator: isTr || isBl ? f.initiator || undefined : undefined,
      trafficClosureDuration: isTr ? f.duration || undefined : undefined,
      trafficPurpose: isTr ? f.purpose || undefined : undefined,
      contacts: isTr ? f.contacts || undefined : undefined,
      contractor: initial?.contractor,
      targetYear: isSt || isRail ? f.targetYear || undefined : undefined,
      cost: isSt ? f.budget || undefined : undefined,
      subProject: isBl ? f.subProject || undefined : undefined,
      representative: isBl ? f.representative || undefined : undefined,
      blockageStatus: isBl ? f.handling || undefined : undefined,
      extra,
    };
  };

  const submit = async (another: boolean) => {
    setSubmitted(true);
    if (!valid || saving) return;
    setSaving(true);
    try { await onSubmit(build()); } finally { setSaving(false); }
    clearDraft();
    if (another) {
      setF(s => ({ ...fromProject(undefined, stations), projectType: s.projectType, department: s.department, company: s.company, manager: s.manager }));
      setGeometry(null); setManualMap(false); setSubmitted(false);
    } else onClose();
  };

  const changeType = (nt: ProjectType) => {
    set('projectType', nt);
    if (nt === 'הקמת_מסילה') setDrawMode('polyline');
    else if (geometry?.type !== 'LineString') setDrawMode('point');
  };

  const dl = (id: string, opts: string[]) => <datalist id={id}>{opts.map(o => <option key={o} value={o} />)}</datalist>;
  const linePts = geometry?.coordinates.map(c => [c.lat, c.lng] as [number, number]) ?? [];
  const fitPts = linkedPts.length ? linkedPts.map(s => [s.location.lat, s.location.lng] as [number, number]) : linePts;

  return (
    <div className="fixed inset-0 bg-gray-900/50 flex items-end sm:items-center justify-center z-[9999] sm:p-4" dir="rtl">
      <div className="bg-white sm:rounded-2xl rounded-t-2xl w-full max-w-6xl max-h-[100dvh] sm:max-h-[94vh] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-5 pt-4 pb-3">
          <h2 className="text-xl font-bold text-gray-900">{editing ? `עריכה: ${initial!.title.trim()}` : 'פרויקט חדש'}</h2>
          <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-full"><X className="w-5 h-5 text-gray-500" /></button>
        </div>
        <div className="grid grid-cols-5 gap-1.5 sm:gap-2 px-3 sm:px-5 pb-3 border-b border-gray-100">
          {TYPES.map(x => (
            <button key={x.type} type="button" onClick={() => changeType(x.type)}
              className={`rounded-xl border py-2 text-[11px] sm:text-sm font-semibold flex flex-col sm:flex-row items-center justify-center gap-1 transition-colors
                ${t === x.type ? 'border-blue-600 bg-blue-50 text-blue-800 ring-1 ring-blue-600' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
              <span>{x.icon}</span>{x.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-3 sm:p-5">
          <div className="grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] gap-4">
            {/* ── form ── */}
            <div className="space-y-4 min-w-0">
              <Section n={1} title="פרטים בסיסיים" sub="משותף לכל סוגי הפרויקטים">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="שם" req>
                    <input value={f.title} onChange={e => set('title', e.target.value)} className={`${inp} ${submitted && !f.title.trim() ? 'border-red-400' : ''}`}
                      placeholder={isTr ? 'לדוגמה: הארכת רציפים · תל אביב השלום' : 'שם הפרויקט'} />
                  </Field>
                  <Field label="סטטוס טיפול">
                    <input list="dl-handling" value={f.handling} onChange={e => set('handling', e.target.value)} className={inp} placeholder="בחר או הקלד" />
                    {dl('dl-handling', isBl ? BLOCKAGE_STATUS : HANDLING)}
                  </Field>
                  <Field label="אגף / מנהלת">
                    <input list="dl-dept" value={f.department} onChange={e => set('department', e.target.value)} className={inp} placeholder="בחירה מרשימה קבועה" />
                    {dl('dl-dept', depts)}
                  </Field>
                  <Field label={'מנה"פ / אחראי'}>
                    <input list="dl-mgr" value={f.manager} onChange={e => set('manager', e.target.value)} className={inp} placeholder="בחר מאנשי הקשר..." />
                    {dl('dl-mgr', managers)}
                  </Field>
                  <Field label="ראש מנהלת">
                    <input list="dl-head" value={f.adminHead} onChange={e => set('adminHead', e.target.value)} className={inp} />
                    {dl('dl-head', heads)}
                  </Field>
                  <Field label="חברת ניהול">
                    <input list="dl-company" value={f.company} onChange={e => set('company', e.target.value)} className={inp} placeholder="בחר..." />
                    {dl('dl-company', companies)}
                  </Field>
                </div>
                <div className="mt-3">
                  <span className="block text-xs font-medium text-gray-600 mb-1">תחנות מקושרות - המיקום במפה נקבע אוטומטית</span>
                  <div className={`relative flex flex-wrap items-center gap-1.5 border rounded-lg px-2 py-1.5 ${submitted && !hasLocation ? 'border-red-400' : 'border-gray-300'}`}>
                    {f.stations.map(n => (
                      <span key={n} className="flex items-center gap-1 bg-blue-50 text-blue-800 text-xs font-semibold rounded-full px-2 py-0.5">
                        {n}<button type="button" onClick={() => set('stations', f.stations.filter(x => x !== n))} className="hover:text-red-600">×</button>
                      </span>
                    ))}
                    <input value={stationQ} onChange={e => setStationQ(e.target.value)} placeholder="הקלד שם תחנה..."
                      onKeyDown={e => { if (e.key === 'Enter' && stationHits[0]) { e.preventDefault(); set('stations', [...f.stations, stationHits[0].title]); setStationQ(''); } }}
                      className="flex-1 min-w-[8rem] text-sm py-0.5 focus:outline-none" />
                    {stationHits.length > 0 && (
                      <div className="absolute top-full right-0 left-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg z-20 py-1 max-h-56 overflow-y-auto">
                        {stationHits.map(s => (
                          <button key={s.id} type="button" onClick={() => { set('stations', [...f.stations, s.title]); setStationQ(''); }}
                            className="w-full text-right px-3 py-1.5 text-sm hover:bg-blue-50">{s.title}</button>
                        ))}
                      </div>
                    )}
                  </div>
                  {isTr && !f.stations.length && (
                    <input value={f.locationName} onChange={e => set('locationName', e.target.value)} className={`${inp} mt-2`} placeholder="או מיקום חופשי (אתר, צומת, כביש)" />
                  )}
                  {submitted && !hasLocation && <p className="text-xs text-red-600 mt-1">יש לקשר תחנה או לסמן מיקום במפה</p>}
                </div>
              </Section>

              <Section n={2} title="זמנים">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="התחלה">
                    <div className="flex gap-1.5">
                      <input type="date" value={f.startDate} onChange={e => set('startDate', e.target.value)} className={inp} />
                      <input type="time" value={f.startTime} onChange={e => set('startTime', e.target.value)} className={`${inp} max-w-[6.5rem]`} />
                    </div>
                  </Field>
                  <Field label={isBl ? 'סיום משוער' : 'סיום'}>
                    <div className="flex gap-1.5">
                      <input type="date" value={f.endDate} onChange={e => set('endDate', e.target.value)} className={`${inp} ${datesInvalid ? 'border-red-400' : ''}`} />
                      <input type="time" value={f.endTime} onChange={e => set('endTime', e.target.value)} className={`${inp} max-w-[6.5rem]`} />
                    </div>
                  </Field>
                  {isTr ? (
                    <Field label="שיוך לסוף שבוע">
                      <select value={f.weekendId} onChange={e => set('weekendId', e.target.value)} className={inp}>
                        <option value="">{autoWeekend ? `אוטומטי לפי התאריכים (סופ"ש ${autoWeekend.label})` : 'אוטומטי לפי התאריכים'}</option>
                        {weekends.map(w => <option key={w.id} value={w.id}>סופ"ש {w.fullLabel}{w.id === currentWeekend().id ? ' (הקרוב)' : ''}</option>)}
                      </select>
                    </Field>
                  ) : isBl ? (
                    <Field label="תאריך יעד לצעד הבא">
                      <input type="date" value={f.dueDate} onChange={e => set('dueDate', e.target.value)} className={inp} />
                    </Field>
                  ) : (
                    <Field label="שנת יעד">
                      <input value={f.targetYear} onChange={e => set('targetYear', e.target.value)} className={inp} placeholder="2028" inputMode="numeric" />
                    </Field>
                  )}
                </div>
                {datesInvalid && <p className="text-xs text-red-600 mt-2">מועד הסיום מוקדם ממועד ההתחלה</p>}
                {timeWithoutDate && <p className="text-xs text-red-600 mt-2">הוזנה שעה בלי תאריך</p>}
                {isTr && !f.endDate && <p className="text-[11px] text-yellow-700 mt-2">בלי תאריך סיום ההסדר יסומן "חסר תאריך" במפה ובדשבורד</p>}
              </Section>

              <Section n={3} tint title={`פרטי ${TYPES.find(x => x.type === t)!.label}`} sub="החלק הזה משתנה לפי סוג הפרויקט">
                {isTr && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field label="סוג ההסדר">
                      <div className="grid grid-cols-2 rounded-lg border border-gray-300 overflow-hidden">
                        {(['זמני', 'קבוע'] as const).map(k => (
                          <button key={k} type="button" onClick={() => set('kind', k)}
                            className={`py-2 text-sm font-semibold ${f.kind === k ? 'bg-[#16244a] text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}>{k}</button>
                        ))}
                      </div>
                    </Field>
                    <Field label="יזם">
                      <input list="dl-init" value={f.initiator} onChange={e => set('initiator', e.target.value)} className={inp} />
                      {dl('dl-init', initiators)}
                    </Field>
                    <Field label="משך סגירה משוער"><input value={f.duration} onChange={e => set('duration', e.target.value)} className={inp} placeholder="לדוגמה: 12 שעות" /></Field>
                    <Field label="מספרי בקשה"><input value={f.requestNumbers} onChange={e => set('requestNumbers', e.target.value)} className={inp} placeholder="הדבק מספרים..." /></Field>
                    <Field label="מטרת ההסדר"><input value={f.purpose} onChange={e => set('purpose', e.target.value)} className={inp} placeholder="תיאור קצר..." /></Field>
                    <Field label="נציג / אנשי קשר"><textarea rows={2} value={f.contacts} onChange={e => set('contacts', e.target.value)} className={`${inp} resize-none`} placeholder="שם, תפקיד, טלפון" /></Field>
                  </div>
                )}
                {isSt && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <Field label="שלב"><input list="dl-stage" value={f.stage} onChange={e => set('stage', e.target.value)} className={inp} />{dl('dl-stage', ['תכנון', 'תכנון מפורט', 'מכרז', 'ביצוע', 'מסירה'])}</Field>
                    <Field label="תקציב (לא חובה)"><input value={f.budget} onChange={e => set('budget', e.target.value)} className={inp} placeholder="₪" /></Field>
                    <Field label="מקור תקציב"><input value={f.fundingSource} onChange={e => set('fundingSource', e.target.value)} className={inp} /></Field>
                  </div>
                )}
                {isRail && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field label="שלב תכנון"><input list="dl-pstage" value={f.planningStage} onChange={e => set('planningStage', e.target.value)} className={inp} />{dl('dl-pstage', ['תמ"א 23', 'תכנית מפורטת', 'בהפקדה', 'מאושר', 'בהקמה'])}</Field>
                    <Field label={'ק"מ (מחושב מהקו במפה)'}><input value={lineKm(geometry) || f.lengthKm} onChange={e => set('lengthKm', e.target.value)} readOnly={!!lineKm(geometry)} className={`${inp} ${lineKm(geometry) ? 'bg-gray-50' : ''}`} /></Field>
                    <p className="text-[11px] text-gray-400 sm:col-span-2">התחנות בתוואי הן התחנות המקושרות בחלק 1. את המסלול משרטטים במפה ("סמן ידנית").</p>
                  </div>
                )}
                {isBl && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field label="תת פרויקט"><input value={f.subProject} onChange={e => set('subProject', e.target.value)} className={inp} placeholder="לדוגמה: גשר 444" /></Field>
                    <Field label="יזם"><input list="dl-init" value={f.initiator} onChange={e => set('initiator', e.target.value)} className={inp} />{dl('dl-init', initiators)}</Field>
                    <Field label="נציג"><input value={f.representative} onChange={e => set('representative', e.target.value)} className={inp} /></Field>
                    <Field label="הצעד הבא"><input value={f.nextStep} onChange={e => set('nextStep', e.target.value)} className={inp} /></Field>
                  </div>
                )}
                {isOther && (
                  <Field label="תיאור חופשי"><textarea rows={3} value={f.description} onChange={e => set('description', e.target.value)} className={`${inp} resize-none`} /></Field>
                )}
                {!isOther && (
                  <div className="mt-3"><Field label="הערות"><textarea rows={2} value={f.notes} onChange={e => set('notes', e.target.value)} className={`${inp} resize-none`} /></Field></div>
                )}
              </Section>

              <Section n={4} title="קבצים ותמונות">
                <div onClick={() => fileInput.current?.click()} role="button" tabIndex={0}
                  onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); upload(e.dataTransfer.files); }}
                  className="border-2 border-dashed border-gray-300 hover:border-blue-400 rounded-xl py-4 text-center text-sm text-gray-500 cursor-pointer">
                  {uploading ? <Loader2 className="animate-spin mx-auto text-blue-600" size={18} /> : <span className="flex items-center justify-center gap-1.5"><Upload size={14} /> גרור לכאן תמונה, PDF או תשריט - במקום להדביק קישור</span>}
                </div>
                <input ref={fileInput} type="file" multiple accept="image/*,.pdf,.dwg,.dxf" className="hidden" onChange={e => { upload(e.target.files); e.target.value = ''; }} />
                {uploadErr && <p className="text-xs text-red-600 mt-1">{uploadErr}</p>}
                {f.files.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {f.files.map(file => (
                      <li key={file.url} className="flex items-center gap-2 text-sm">
                        <FileText size={14} className="text-gray-400" />
                        <a href={file.url} target="_blank" rel="noopener noreferrer" className="text-blue-700 hover:underline truncate">{file.name}</a>
                        {f.image === file.url && <span className="text-[10px] bg-green-100 text-green-700 rounded px-1">תמונה ראשית</span>}
                        <button type="button" onClick={() => setF(s => ({ ...s, files: s.files.filter(x => x.url !== file.url), image: s.image === file.url ? '' : s.image }))}
                          className="mr-auto text-gray-400 hover:text-red-600"><Trash2 size={13} /></button>
                      </li>
                    ))}
                  </ul>
                )}
                <details className="mt-2 text-xs text-gray-500" open={!!f.image && !f.files.some(x => x.url === f.image)}>
                  <summary className="cursor-pointer">או קישור לתמונה</summary>
                  <input type="url" value={f.image} onChange={e => set('image', e.target.value)} className={`${inp} mt-1`} placeholder="https://..." />
                  {isUnsupportedImageUrl(f.image) && <p className="text-amber-700 mt-1">קישור Google Photos לא נתמך. השתמש ב-Google Drive או בהעלאת קובץ.</p>}
                  {f.image && !isUnsupportedImageUrl(f.image) && <img src={toDirectImageUrl(f.image)} alt="" className="mt-2 h-24 rounded-lg object-cover" onError={e => { e.currentTarget.style.display = 'none'; }} />}
                </details>
              </Section>
            </div>

            {/* ── side: map, similar arrangement, help ── */}
            <div className="space-y-3 min-w-0">
              {manualMap ? (
                <div className="rounded-2xl border border-gray-200 p-2">
                  <div className="flex items-center justify-between px-1 pb-2">
                    <span className="text-sm font-semibold text-gray-700">סימון ידני במפה</span>
                    {linkedPts.length > 0 && <button type="button" onClick={() => { setManualMap(false); setGeometry(null); }} className="text-xs text-blue-700 hover:underline">חזרה למיקום לפי התחנה</button>}
                  </div>
                  <GeoPickerMap mode={drawMode} onModeChange={setDrawMode} geometry={geometry} onGeometryChange={setGeometry}
                    required={!linkedPts.length} touched={submitted && !hasLocation} />
                </div>
              ) : (
                <div className="relative h-[260px] lg:h-[300px] rounded-2xl overflow-hidden border border-gray-200">
                  <MapContainer center={[31.9, 34.85]} zoom={8} className="w-full h-full" zoomControl={false} attributionControl={false}>
                    <TileLayer url="https://il-livemap-tiles3.waze.com/tiles/{z}/{x}/{y}.png" />
                    <FitStations pts={fitPts} />
                    {linkedPts.map(s => (
                      <CircleMarker key={s.id} center={[s.location.lat, s.location.lng]} radius={9} pathOptions={{ color: '#fff', weight: 2, fillColor: '#2563eb', fillOpacity: 1 }}>
                        <Tooltip permanent direction="top">{s.title}</Tooltip>
                      </CircleMarker>
                    ))}
                    {linePts.length > 1 && <Polyline positions={linePts} color="#7c3aed" weight={4} />}
                  </MapContainer>
                  <span className="absolute top-2 right-2 z-[500] bg-white/95 rounded-lg shadow px-2 py-1 text-xs font-semibold text-gray-700">
                    📍 {linkedPts.length ? 'המיקום נקבע לפי התחנה' : 'קשר תחנה או סמן ידנית'}
                  </span>
                  <button type="button" onClick={() => setManualMap(true)}
                    className="absolute bottom-2 right-2 z-[500] bg-white rounded-lg shadow px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50 flex items-center gap-1">
                    <Pencil size={12} /> סמן ידנית
                  </button>
                </div>
              )}

              {similar && (
                <div className="rounded-2xl border border-yellow-300 bg-yellow-50 px-3 py-2.5 text-sm">
                  <p><b className="text-yellow-900">נמצא הסדר דומה:</b> {similar.title.trim()} · {similar.locationName || similar.matchedStation}
                    <span className="text-gray-500"> ({TRAFFIC_STATUS[getTrafficStatus(similar)].label})</span></p>
                  <button type="button" onClick={() => copyFrom(similar)} className="mt-1 text-blue-700 hover:underline flex items-center gap-1 text-xs font-semibold">
                    <Copy size={12} /> שכפל ממנו ועדכן תאריכים
                  </button>
                </div>
              )}

              <div className="rounded-2xl border border-gray-200 px-3 py-2.5 text-xs text-gray-600 space-y-1">
                <p className="font-bold text-gray-800 text-sm mb-1">מה מוצג בסוגים האחרים בחלק 3:</p>
                <p>🚉 פיתוח תחנה - שלב, תקציב (לא חובה), מקור תקציב, שנת יעד</p>
                <p>🛤️ הקמת מסילה - שלב תכנון, תחנות בתוואי, ק"מ (מחושב אוטומטית)</p>
                <p>🚦 הסדר תנועה - זמני/קבוע, יזם, משך, מטרה, מספרי בקשה</p>
                <p>🚧 חסם - תת פרויקט, יזם, נציג, הצעד הבא + תאריך יעד</p>
                <p>📋 אחר - תיאור חופשי</p>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 px-5 py-3 border-t border-gray-100">
          <button type="button" onClick={() => submit(false)} disabled={saving}
            className="px-5 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-semibold text-sm disabled:opacity-60">{saving ? 'שומר…' : 'שמור'}</button>
          {!editing && (
            <button type="button" onClick={() => submit(true)} disabled={saving}
              className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 text-sm font-semibold text-gray-700">שמור והוסף עוד</button>
          )}
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-gray-500 hover:text-gray-800">ביטול</button>
          {submitted && !valid && <span className="text-xs text-red-600">יש להשלים את השדות המסומנים</span>}
          {!editing && (
            <span className="mr-auto text-[11px] text-gray-400 hidden sm:flex items-center gap-2">
              הטיוטה נשמרת אוטומטית
              <button type="button" onClick={() => { clearDraft(); setF(fromProject(undefined, stations)); setGeometry(null); }} className="underline hover:text-gray-600">נקה טופס</button>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
