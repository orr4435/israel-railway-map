import { useState, useEffect, useMemo, useCallback } from 'react';
import { Map } from './components/Map';
import { StoryPanel } from './components/StoryPanel';
import { StoryPoint, Project, RailSegment } from './types';
import { Maximize2, Minimize2 } from 'lucide-react';
import { AddStationForm } from './components/AddStationForm';
import { AddProjectForm } from './components/AddProjectForm';
import { loadProjects as loadSheetProjects, loadCustomStations as loadSheetStations } from './lib/sheets';
import * as db from './lib/db';
import { LoginModal, LoginScreen, NoAccessScreen } from './components/LoginModal';
import { EditorsModal } from './components/EditorsModal';
import { resolveTrafficLocations, useMinuteTick, isTraffic, matchStation, isCancelledArrangement } from './lib/traffic';
import { TopBar, View, Hit } from './components/shell/TopBar';
import { SideNav, MobileNav } from './components/shell/SideNav';
import { DashboardView } from './components/dashboard/DashboardView';
import { TrafficView } from './components/TrafficView';
import { StationCard } from './components/StationCard';
import { MobileStations, MobileSummary, useIsMobile } from './components/mobile/MobileScreens';
import { printWeekendSummary } from './lib/printSummary';
import { Jimmy, TourBubble } from './components/Jimmy';
import { TOUR, JimmyData, Action } from './lib/jimmy';
import { currentWeekend, weekendFromId, weekendOptions } from './lib/weekend';
import { useWeekendFiles } from './lib/useWeekendFiles';
import { buildWeekendRows, attentionItems, WeekendRow } from './lib/weekendModel';

type SyncStatus = 'idle' | 'loading' | 'ok' | 'error';

const LIST_VIEWS: View[] = ['stations', 'rail', 'traffic'];

function readView(): View {
  const h = window.location.hash.replace('#', '') as View;
  return ['dashboard', 'stations', 'rail', 'traffic', 'map', 'summary'].includes(h) ? h : 'dashboard';
}

function App() {
  const [points,        setPoints]        = useState<StoryPoint[]>([]);
  const [activePoint,   setActivePoint]   = useState<StoryPoint | undefined>();
  const [projects,      setProjects]      = useState<Project[]>([]);
  const [activeProject, setActiveProject] = useState<Project | undefined>();
  const [segments,      setSegments]      = useState<RailSegment[]>([]);
  const [activeSegment, setActiveSegment] = useState<RailSegment | undefined>();
  const [statusGeoJSON, setStatusGeoJSON] = useState<any>(null);
  const [isExpanded,    setIsExpanded]    = useState(false);
  const [showAddStation,  setShowAddStation]  = useState(false);
  const [showAddProject,  setShowAddProject]  = useState(false);
  const [error,         setError]         = useState<string | null>(null);
  const [syncStatus,    setSyncStatus]    = useState<SyncStatus>('idle');

  const [view, setViewState] = useState<View>(readView);
  const isMobile = useIsMobile();
  const [navCollapsed, setNavCollapsed] = useState(false);
  const [scrollTarget, setScrollTarget] = useState<string | null>(null);
  const setView = useCallback((v: View) => {
    setViewState(v);
    if (window.location.hash !== `#${v}`) history.replaceState(null, '', `#${v}`);
    setScrollTarget(v === 'summary' ? `demand-${Date.now()}` : null);
  }, []);

  // Supabase is the data source; the published Google Sheet stays as a fallback (VITE_DATA_SOURCE=sheets)
  const useDb = db.supabaseEnabled;
  const [userEmail,  setUserEmail]  = useState<string | null>(null);
  const [role,       setRole]       = useState<db.Role | null>(null);
  const [authChecked, setAuthChecked] = useState(!useDb);   // the whole system needs a signed-in user (Supabase mode)
  const editor = db.canEditRole(role);
  const hasAccess = !useDb || role !== null;
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [showEditors,    setShowEditors]    = useState(false);
  const [login,      setLogin]      = useState<{ reason?: string; then?: () => void } | null>(null);

  useEffect(() => {
    if (!useDb) return;
    const apply = async (email: string | null) => {
      const r = email ? await db.myRole() : null;
      setUserEmail(email); setRole(r); setAuthChecked(true);
    };
    db.getSession().then(s => apply(s?.user.email ?? null));
    return db.onAuthChange(s => { apply(s?.user.email ?? null); });
  }, [useDb]);

  /** Runs an editing action, asking the user to sign in first when needed. */
  const requireEditor = (action: () => void) => {
    if (!useDb || editor) { action(); return; }
    setLogin({
      reason: userEmail ? `המשתמש ${userEmail} אינו מוגדר כעורך. יש להתחבר עם משתמש עורך.` : 'כדי להוסיף או לערוך יש להתחבר כעורך.',
      then: action,
    });
  };

  // Traffic arrangements without coordinates are placed on the station named in their "מיקום" field
  const resolvedProjects = useMemo(() => resolveTrafficLocations(projects, points), [projects, points]);

  // ── weekend ───────────────────────────────────────────────────────────────
  const tick = useMinuteTick();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const now = useMemo(() => new Date(), [tick]);
  const weekendData = useWeekendFiles(useDb && hasAccess, userEmail);
  const [weekendId, setWeekendId] = useState(() => currentWeekend().id);
  const weekend = useMemo(() => weekendFromId(weekendId), [weekendId]);
  const weekends = useMemo(() => weekendOptions(Object.keys(weekendData.files)), [weekendData.files]);
  const weekendFile = weekendData.files[weekendId];
  const weekendRows = useMemo(
    () => buildWeekendRows(resolvedProjects, weekendFile?.data, points, weekend, now),
    [resolvedProjects, weekendFile, points, weekend, now]);
  const attention = useMemo(() => attentionItems(weekendRows, weekendFile?.data), [weekendRows, weekendFile]);
  const weekendIds = useMemo(() => new Set(weekendRows.filter(r => r.arrangement && r.status !== 'cancelled').map(r => r.arrangement!.id)), [weekendRows]);

  // arrangements per station title (by the linked stations, the matched station, or the location name)
  const byStation = useMemo(() => {
    const m: Record<string, Project[]> = {};
    resolvedProjects.filter(isTraffic).forEach(p => {
      const names = new Set<string>(p.extra?.stations ?? []);
      const st = p.matchedStation ?? (p.locationName ? matchStation(p.locationName, points)?.title : undefined);
      if (st) names.add(st);
      names.forEach(n => { (m[n] ??= []).push(p); });
    });
    return m;
  }, [resolvedProjects, points]);
  const weekendStations = useMemo(() => new Set(Object.entries(byStation).filter(([, ps]) => ps.some(p => weekendIds.has(p.id))).map(([n]) => n)), [byStation, weekendIds]);
  const [stationCard, setStationCard] = useState<StoryPoint | null>(null);

  // ── ג'ימי ─────────────────────────────────────────────────────────────────
  const [jimmyOpen, setJimmyOpen] = useState(false);
  const [marked, setMarked] = useState<Set<string>>(new Set());
  const [tourIndex, setTourIndex] = useState<number | null>(null);
  const jimmyData: JimmyData = useMemo(() => ({
    weekend, rows: weekendRows, attention, summary: weekendFile?.data, arrangements: resolvedProjects, now,
  }), [weekend, weekendRows, attention, weekendFile, resolvedProjects, now]);
  const [presetStation, setPresetStation] = useState<StoryPoint | null>(null);

  // shared link: /?station=<id>#map opens that station's card
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('station');
    if (!id || !points.length) return;
    const st = points.find(p => p.id === id);
    if (st) { setActivePoint(st); setStationCard(st); }
    history.replaceState(null, '', window.location.pathname + window.location.hash);
  }, [points]);

  useEffect(() => {
    fetchStations();
    fetchSegments();
    if (!useDb) fetchFromSheets();
    const onHash = () => setViewState(readView());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Database records load only for a signed-in user on the list, and are cleared on sign-out
  useEffect(() => {
    if (!useDb) return;
    if (role !== null) { fetchFromDb(); return; }
    setProjects([]); setActiveProject(undefined); setEditingProject(null);
    setPoints(prev => prev.filter(p => !p.id.startsWith('stn-')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useDb, role !== null, userEmail]);

  // ── GeoJSON loaders ────────────────────────────────────────────────────────

  const fetchStations = async () => {
    try {
      const res = await fetch('/station.geojson');
      if (!res.ok) throw new Error();
      const geo = await res.json();
      const pts: StoryPoint[] = geo.features
        .filter((f: any) => f.geometry?.type === 'Point')
        .map((f: any) => ({
          id:          String(f.properties.OBJECTID || f.properties.MAAGAN_ID),
          title:       f.properties.ASSET_NAME,
          status:      f.properties.STATUS_1 || 'אחר',
          description: f.properties.STATUS_1 || 'לא ידוע',
          location:    { lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] },
        }));
      setPoints(prev => [...pts, ...prev.filter(p => !pts.some(x => x.id === p.id))]);
    } catch {
      setError('שגיאה בטעינת נתוני התחנות');
    }
  };

  const fetchSegments = async () => {
    try {
      const res = await fetch('/status.geojson');
      if (!res.ok) throw new Error();
      const geo = await res.json();
      setStatusGeoJSON(geo);
      const segs: RailSegment[] = geo.features
        .filter((f: any) => f.geometry?.type === 'LineString')
        .map((f: any) => {
          const p     = f.properties;
          const coords: number[][] = f.geometry.coordinates;
          const mid   = coords[Math.floor(coords.length / 2)];
          return {
            id:         String(p.OBJECTID),
            note:       p.NOTE       || 'לא ידוע',
            statusName: p.STATUS_NAM || 'לא ידוע',
            planNum:    p.PLAN_NUM   || '—',
            lengthM:    p.TTLLENKM  ?? 0,
            updDate:    p.MGN_UPD    || '',
            branchNo:   p.BRANCHNO   ?? 0,
            midpoint:   { lat: mid[1], lng: mid[0] },
            feature:    f,
          };
        });
      setSegments(segs);
    } catch {
      setError('שגיאה בטעינת נתוני המסילות');
    }
  };

  const fetchFromDb = async () => {
    setSyncStatus('loading');
    try {
      await db.probeSchema().catch(() => undefined);
      const [dbProjects, dbStations] = await Promise.all([db.loadProjects(), db.loadCustomStations()]);
      setProjects(dbProjects);
      if (dbStations.length > 0) {
        setPoints(prev => {
          const existingIds = new Set(prev.map(p => p.id));
          return [...prev, ...dbStations.filter(s => !existingIds.has(s.id))];
        });
      }
      setSyncStatus('ok');
    } catch (e) {
      setSyncStatus('error');
      setError(`שגיאה בטעינת הנתונים: ${e instanceof Error ? e.message : e}`);
    }
  };

  const fetchFromSheets = async () => {
    setSyncStatus('loading');
    try {
      const [sp, ss] = await Promise.all([loadSheetProjects(), loadSheetStations()]);
      setProjects(sp);
      if (ss.length) setPoints(prev => [...prev, ...ss.filter(s => !prev.some(p => p.id === s.id))]);
      setSyncStatus('ok');
    } catch { setSyncStatus('error'); }
  };

  // ── Add / edit handlers ────────────────────────────────────────────────────

  const handleAddStation = async (s: Omit<StoryPoint, 'id'>) => {
    setShowAddStation(false);
    try {
      const saved = await db.saveStation(s);
      setPoints(prev => [...prev, saved]); setActivePoint(saved); setSyncStatus('ok');
    } catch (e) { setSyncStatus('error'); setError(`שגיאה בשמירת תחנה: ${e instanceof Error ? e.message : e}`); }
  };

  const handleUpdateProject = async (data: Omit<Project, 'id'>) => {
    const target = editingProject;
    setEditingProject(null);
    if (!target) return;
    try {
      const saved = await db.updateProject({ ...data, id: target.id });
      setProjects(prev => prev.map(p => (p.id === saved.id ? saved : p)));
      setActiveProject(saved); setSyncStatus('ok');
    } catch (e) { setSyncStatus('error'); setError(`שגיאה בעדכון: ${e instanceof Error ? e.message : e}`); }
  };

  const handleDeleteProject = async (p: Project) => {
    try {
      await db.deleteProject(p.id);
      setProjects(prev => prev.filter(x => x.id !== p.id));
      setActiveProject(a => (a?.id === p.id ? undefined : a)); setSyncStatus('ok');
    } catch (e) { setSyncStatus('error'); setError(`שגיאה במחיקה: ${e instanceof Error ? e.message : e}`); }
  };

  // ── "⊘ בוטל": cancelling marks an arrangement (or a row of the weekend file) and never deletes it ──
  const whoAmI = () => (userEmail ? userEmail.split('@')[0] : undefined);
  const saveArrangement = async (p: Project) => {
    const saved = await db.updateProject(p);
    setProjects(prev => prev.map(x => (x.id === saved.id ? saved : x)));
    setActiveProject(a => (a?.id === saved.id ? saved : a)); setSyncStatus('ok');
  };
  const cancelArrangement = async (p: Project, reason: string) => {
    const base = projects.find(x => x.id === p.id) ?? p;
    await saveArrangement({ ...base, extra: { ...base.extra, cancelled: { at: new Date().toISOString(), by: whoAmI(), reason: reason || undefined, weekend: weekendId } } });
  };
  const restoreArrangement = async (p: Project) => {
    const base = projects.find(x => x.id === p.id) ?? p;
    const extra = { ...base.extra };
    delete extra.cancelled;
    if (/בוטל|מבוטל/.test(extra.handlingStatus ?? '')) delete extra.handlingStatus;
    await saveArrangement({ ...base, extra, arrangementStatus: /^\s*(בוטל|מבוטל)/.test(base.arrangementStatus ?? '') ? undefined : base.arrangementStatus });
  };
  const cancelWeekendRow = async (r: WeekendRow, reason: string) => {
    if (r.arrangement) return cancelArrangement(r.arrangement, reason);
    if (r.overrideKey) await weekendData.setOverride(weekendId, r.overrideKey, { cancelled: true, at: new Date().toISOString(), by: whoAmI(), reason: reason || undefined });
  };
  const restoreWeekendRow = async (r: WeekendRow) => {
    if (r.arrangement && isCancelledArrangement(r.arrangement)) await restoreArrangement(r.arrangement);
    if (r.overrideKey && (r.cancel?.source === 'file' || r.cancel?.source === 'manual' || weekendFile?.data.overrides?.[r.overrideKey])) {
      const fileSaysCancelled = /בוטל|מבוטל/.test(r.note ?? '');
      await weekendData.setOverride(weekendId, r.overrideKey, fileSaysCancelled ? { cancelled: false, at: new Date().toISOString(), by: whoAmI() } : null);
    }
  };
  const withError = <A extends unknown[]>(fn: (...a: A) => Promise<void>) => async (...a: A) => {
    try { await fn(...a); } catch (e) { setSyncStatus('error'); setError(`שגיאה בעדכון הביטול: ${e instanceof Error ? e.message : e}`); throw e; }
  };

  const handleAddProject = async (s: Omit<Project, 'id'>) => {
    try {
      const saved = await db.saveProject(s);
      setProjects(prev => [...prev, saved]); setActiveProject(saved); setSyncStatus('ok');
    } catch (e) { setSyncStatus('error'); setError(`שגיאה בשמירה: ${e instanceof Error ? e.message : e}`); }
  };

  // ── Selection ──────────────────────────────────────────────────────────────

  const selectStation = (p: StoryPoint) => { setActivePoint(p); setActiveProject(undefined); setActiveSegment(undefined); };
  const selectProject = (p: Project) => { setActiveProject(p); setActivePoint(undefined); setActiveSegment(undefined); };
  const selectSegment = (s: RailSegment) => { setActiveSegment(s); setActivePoint(undefined); setActiveProject(undefined); };

  /** From the dashboard: open the arrangement in the traffic view, with the map. */
  const openProject = (p: Project) => { selectProject(p); setView('traffic'); };

  const onSearchPick = (h: Hit) => {
    if (h.kind === 'station') { selectStation(h.item); setView('stations'); }
    else if (h.kind === 'rail') { selectSegment(h.item); setView('rail'); }
    else { selectProject(h.item); setView('traffic'); }
  };

  const goDashboard = (section?: string) => {
    setViewState('dashboard');
    if (window.location.hash !== '#dashboard') history.replaceState(null, '', '#dashboard');
    setScrollTarget(section ? `${section}-${Date.now()}` : null);
  };
  const onJimmyAction = (a: Action) => {
    if (a.kind === 'dashboard') goDashboard(a.section);
    else if (a.kind === 'traffic') setView('traffic');
    else if (a.kind === 'map') { setView('map'); if (isMobile) setJimmyOpen(false); }
    else if (a.kind === 'mark') { setMarked(new Set(a.ids)); setTourIndex(null); goDashboard('timeline'); if (isMobile) setJimmyOpen(false); }
  };
  const onTour = (i: number | null) => {
    setTourIndex(i); setMarked(new Set());
    if (i !== null && view !== 'dashboard') goDashboard();
    if (i !== null && isMobile) setJimmyOpen(false);
  };
  const closeJimmy = () => { setJimmyOpen(false); setMarked(new Set()); setTourIndex(null); };

  const isList = LIST_VIEWS.includes(view);
  const showMap = isList || view === 'map';
  const panelTab = view === 'traffic' ? 'projects' : view === 'rail' ? 'rail' : 'stations';

  // The system is private: nothing is shown until a user on the list signs in
  if (useDb && !authChecked) return <LoginScreen checking />;
  if (useDb && !userEmail) return <LoginScreen />;
  if (useDb && !hasAccess) return <NoAccessScreen email={userEmail!} onSignOut={() => db.signOut()} />;

  return (
    <div className="h-[100dvh] flex flex-col overflow-hidden bg-[#f1f4f9]" dir="rtl">
      <TopBar
        view={view} onMenu={() => setNavCollapsed(c => !c)}
        points={points} segments={segments} projects={resolvedProjects} onPick={onSearchPick}
        weekend={weekend} weekends={weekends} onWeekend={setWeekendId} weekendsWithData={new Set(Object.keys(weekendData.files))}
        onAddStation={() => requireEditor(() => setShowAddStation(true))}
        onAddProject={() => requireEditor(() => setShowAddProject(true))}
        userEmail={userEmail} roleLabel={role ? db.ROLE_LABEL[role] : 'צפייה בלבד'} isSuperadmin={role === 'superadmin'}
        onLogin={() => setLogin({})} onLogout={() => db.signOut()} onEditors={() => setShowEditors(true)}
        onRefresh={() => { fetchFromDb(); weekendData.reload(); }} syncing={syncStatus === 'loading'}
        onJimmy={() => (jimmyOpen ? closeJimmy() : setJimmyOpen(true))} jimmyOpen={jimmyOpen} jimmyCount={attention.length}
      />

      {error && (
        <div className="bg-red-100 border-b border-red-300 text-red-700 px-4 py-2 text-sm shrink-0 flex justify-between">
          <span>{error}</span><button onClick={() => setError(null)} className="text-red-400 hover:text-red-700">✕</button>
        </div>
      )}

      <div className="relative flex-1 flex overflow-hidden min-h-0">
        <SideNav view={view} onView={setView} badge={attention.length} collapsed={navCollapsed} />

        {isMobile && view === 'summary' && (
          <main className="flex-1 min-w-0">
            <MobileSummary weekend={weekend} file={weekendFile} rows={weekendRows} attention={attention} />
          </main>
        )}
        {isMobile && view === 'stations' && (
          <main className="flex-1 min-w-0">
            <MobileStations points={points} weekendStations={weekendStations}
              onPick={st => { selectStation(st); setStationCard(st); setView('map'); }} />
          </main>
        )}

        {(view === 'dashboard' || (view === 'summary' && !isMobile)) && (
          <main className={`flex-1 min-w-0 transition-[padding] ${jimmyOpen ? 'md:pl-[440px]' : ''}`}>
            <DashboardView
              points={points} weekend={weekend} file={weekendFile} rows={weekendRows} attention={attention} now={now}
              canEdit={useDb && editor} shared={weekendData.shared}
              onUpload={f => weekendData.upload(weekendId, f)} onRemove={() => weekendData.remove(weekendId)}
              requireEditor={requireEditor} onOpenMap={() => setView('map')} onSelectProject={openProject}
              scrollTarget={scrollTarget}
              onPdf={() => printWeekendSummary(weekend, weekendRows, attention, weekendFile?.data)}
              marked={marked} highlightCard={tourIndex !== null ? TOUR[tourIndex].card : null}
            />
          </main>
        )}

        {isList && !(isMobile && view === 'stations') && (
          <div className={`transition-all duration-300 border-l border-gray-200 flex flex-col shrink-0 bg-white w-full ${isExpanded ? 'md:w-2/3' : view === 'traffic' ? 'md:w-[56%]' : 'md:w-[38%]'}`}>
            <div className="relative flex-1 overflow-hidden flex flex-col">
              <button onClick={() => setIsExpanded(!isExpanded)} title={isExpanded ? 'הקטן' : 'הרחב'}
                className="hidden md:block absolute top-2 left-3 p-1.5 bg-white rounded-full shadow-md hover:bg-gray-50 z-10">
                {isExpanded ? <Minimize2 className="w-4 h-4 text-gray-600" /> : <Maximize2 className="w-4 h-4 text-gray-600" />}
              </button>
              {view === 'traffic' ? (
                <TrafficView arrangements={resolvedProjects.filter(isTraffic)} rows={weekendRows} weekend={weekend} file={weekendFile}
                  activeProject={activeProject} onSelect={p => { selectProject(p); if (isMobile) setView('map'); }} isExpanded={isExpanded}
                  canEdit={useDb && editor} onEdit={p => setEditingProject(p)} onDelete={handleDeleteProject}
                  onCancelRow={withError(cancelWeekendRow)} onRestoreRow={withError(restoreWeekendRow)}
                  onCancelArrangement={withError(cancelArrangement)} onRestoreArrangement={withError(restoreArrangement)} />
              ) : <StoryPanel tab={panelTab}
                points={points}         activePoint={activePoint}    onPointSelect={selectStation}
                projects={resolvedProjects} activeProject={activeProject} onProjectSelect={selectProject}
                segments={segments}     activeSegment={activeSegment} onSegmentSelect={selectSegment}
                isExpanded={isExpanded}
                canEdit={useDb && editor} onEditProject={p => setEditingProject(p)} onDeleteProject={handleDeleteProject}
              />}
            </div>
          </div>
        )}

        {showMap && (
          <div className={`relative flex-1 min-w-0 ${isList ? 'hidden md:block' : ''}`}>
            <Map
              points={points}         activePoint={activePoint}    onMarkerClick={selectStation}
              projects={resolvedProjects} activeProject={activeProject} onProjectClick={selectProject}
              statusGeoJSON={statusGeoJSON}
              activeSegment={activeSegment}               onSegmentClick={selectSegment}
              canEdit={useDb && editor} onEditProject={p => setEditingProject(p)} onDeleteProject={handleDeleteProject}
              weekendIds={weekendIds} weekendStations={weekendStations} weekendLabel={weekend.label}
              onOpenStation={st => { selectStation(st); setStationCard(st); }}
            />
            {stationCard && (
              <StationCard station={stationCard} arrangements={byStation[stationCard.title] ?? []}
                weekendIds={weekendIds} weekendLabel={weekend.label} onClose={() => setStationCard(null)}
                onSelectProject={p => { setStationCard(null); openProject(p); }}
                canEdit={useDb && editor}
                onAddArrangement={st => requireEditor(() => { setPresetStation(st); setShowAddProject(true); })} />
            )}
            {view === 'map' && (
              <button onClick={() => setView('dashboard')}
                className="hidden md:flex absolute top-3 left-14 z-[1000] bg-white rounded-lg shadow-md px-3 py-1.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 items-center gap-1">
                <Minimize2 size={14} /> הקטן מפה
              </button>
            )}
          </div>
        )}

        <Jimmy open={jimmyOpen} onClose={closeJimmy} data={jimmyData} onAction={onJimmyAction} tourIndex={tourIndex} onTour={onTour} />
      </div>

      {tourIndex !== null && view === 'dashboard' && <TourBubble index={tourIndex} data={jimmyData} onTour={onTour} />}
      {!jimmyOpen && (
        <button onClick={() => setJimmyOpen(true)}
          className="md:hidden fixed left-3 bottom-[72px] z-[1200] bg-violet-600 text-white rounded-full shadow-xl px-4 py-2.5 font-semibold text-sm flex items-center gap-1">
          ✦ ג'ימי{attention.length ? <span className="bg-red-500 text-[10px] rounded-full min-w-[18px] h-[18px] flex items-center justify-center px-1">{attention.length}</span> : null}
        </button>
      )}

      <MobileNav view={view} onView={setView} badge={attention.length} />

      {login && (
        <LoginModal reason={login.reason} onClose={() => setLogin(null)}
          onSignedIn={async () => {
            const r = await db.myRole();
            setRole(r);
            if (db.canEditRole(r)) { const then = login.then; setLogin(null); then?.(); }
            else setLogin({ reason: 'ההתחברות הצליחה, אבל המשתמש אינו מוגדר כעורך. פנה למנהל המערכת.' });
          }} />
      )}
      {showAddStation && <AddStationForm onSubmit={handleAddStation} onClose={() => setShowAddStation(false)} />}
      {showAddProject && (
        <AddProjectForm onSubmit={handleAddProject} onClose={() => { setShowAddProject(false); setPresetStation(null); }}
          projects={resolvedProjects} stations={points} presetStation={presetStation} />
      )}
      {editingProject && (
        <AddProjectForm key={editingProject.id} initial={editingProject} projects={resolvedProjects} stations={points}
          onSubmit={handleUpdateProject} onClose={() => setEditingProject(null)} />
      )}
      {showEditors && userEmail && <EditorsModal myEmail={userEmail} onClose={() => setShowEditors(false)} />}
    </div>
  );
}

export default App;
