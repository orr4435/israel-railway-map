import { createClient, type Session } from '@supabase/supabase-js';
import { Project, StoryPoint, ProjectType, GeoGeometry, ProjectExtra } from '../types';

// ── Supabase client (publishable key: safe in the browser, access is enforced by RLS) ──
// Defaults point at the production project (rail2). VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY override them;
// set VITE_DATA_SOURCE=sheets to fall back to the published Google Sheet.
const DEFAULT_URL = 'https://ldvptjhoswthnodevknt.supabase.co';
const DEFAULT_KEY = 'sb_publishable_zin7isT-7qftVTIPVBfg3w_WJHn8X9F';
const useSheets = (import.meta.env.VITE_DATA_SOURCE as string | undefined) === 'sheets';
const URL = useSheets ? '' : ((import.meta.env.VITE_SUPABASE_URL as string | undefined) || DEFAULT_URL);
const KEY = useSheets ? '' : ((import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || DEFAULT_KEY);

export const supabaseEnabled = !!URL && !!KEY;
export const supabase = supabaseEnabled
  ? createClient(URL, KEY, { auth: { persistSession: true, autoRefreshToken: true } })
  : null;

function client() {
  if (!supabase) throw new Error('Supabase לא מוגדר');
  return supabase;
}

// ── Row mapping (snake_case columns ↔ app objects) ─────────────────────────────
type Row = Record<string, unknown>;
const s = (v: unknown) => (v === null || v === undefined || v === '' ? undefined : String(v));
const n = (v?: string) => (v && v.trim() ? v.trim() : null);

/** Dates are stored as SQL dates; anything that is not yyyy-mm-dd after normalising is rejected. */
function toSqlDate(v?: string): string | null {
  if (!v || !v.trim()) return null;
  const t = v.trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = t.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
  if (m) { const y = m[3].length === 2 ? `20${m[3]}` : m[3]; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  throw new Error(`תאריך לא תקין: ${t}`);
}

export function rowToProject(r: Row): Project {
  return {
    id:                     String(r.id),
    title:                  String(r.title ?? ''),
    projectType:            (s(r.project_type) as ProjectType) || undefined,
    location:               { lat: Number(r.lat) || 0, lng: Number(r.lng) || 0 },
    geometry:               (r.geometry as GeoGeometry | null) ?? undefined,
    targetYear:             s(r.target_year),
    cost:                   s(r.cost),
    trafficPurpose:         s(r.traffic_purpose),
    trafficStartDate:       s(r.traffic_start_date),
    trafficStartTime:       s(r.traffic_start_time)?.slice(0, 5),
    trafficEndTime:         s(r.traffic_end_time)?.slice(0, 5),
    trafficClosureDate:     s(r.traffic_end_date),
    trafficClosureDuration: s(r.traffic_closure_duration),
    locationName:           s(r.location_name),
    contacts:               s(r.contacts),
    department:             s(r.department),
    adminHead:              s(r.admin_head),
    arrangementStatus:      s(r.arrangement_status),
    initiator:              s(r.initiator),
    contractor:             s(r.contractor),
    managementCompany:      s(r.management_company),
    subProject:             s(r.sub_project),
    representative:         s(r.representative),
    blockageStatus:         s(r.blockage_status),
    image:                  s(r.image),
    notes:                  s(r.notes),
    extra:                  (r.extra as ProjectExtra | null) ?? undefined,
  };
}

/** True once the "extra" column exists (supabase/setup_weekend.sql). Checked on load; until then extra fields are not sent. */
export let hasExtraColumn = false;
export async function probeSchema(): Promise<{ extra: boolean; weekendFiles: boolean }> {
  if (!supabase) return { extra: false, weekendFiles: false };
  const [a, b] = await Promise.all([
    supabase.from('projects').select('extra').limit(1),
    supabase.from('weekend_files').select('weekend_id').limit(1),
  ]);
  hasExtraColumn = !a.error;
  return { extra: !a.error, weekendFiles: !b.error };
}

function cleanExtra(e?: ProjectExtra): ProjectExtra {
  const out: Record<string, unknown> = {};
  Object.entries(e ?? {}).forEach(([k, v]) => {
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)) return;
    out[k] = typeof v === 'string' ? v.trim() : v;
  });
  return out as ProjectExtra;
}

function projectToRow(p: Omit<Project, 'id'>): Row {
  const hasCoords = p.location && !(p.location.lat === 0 && p.location.lng === 0);
  return {
    title:                    p.title,
    project_type:             p.projectType ?? 'אחר',
    lat:                      hasCoords ? p.location.lat : null,
    lng:                      hasCoords ? p.location.lng : null,
    geometry:                 p.geometry ?? null,
    target_year:              n(p.targetYear),
    cost:                     n(p.cost),
    traffic_purpose:          n(p.trafficPurpose),
    traffic_start_date:       toSqlDate(p.trafficStartDate),
    traffic_start_time:       n(p.trafficStartTime),
    traffic_end_time:         n(p.trafficEndTime),
    traffic_end_date:         toSqlDate(p.trafficClosureDate),
    traffic_closure_duration: n(p.trafficClosureDuration),
    location_name:            n(p.locationName),
    contacts:                 n(p.contacts),
    department:               n(p.department),
    admin_head:               n(p.adminHead),
    arrangement_status:       n(p.arrangementStatus),
    initiator:                n(p.initiator),
    contractor:               n(p.contractor),
    management_company:       n(p.managementCompany),
    sub_project:              n(p.subProject),
    representative:           n(p.representative),
    blockage_status:          n(p.blockageStatus),
    image:                    n(unsign(p.image) ?? undefined),
    notes:                    n(p.notes),
    ...(hasExtraColumn ? { extra: cleanExtra(p.extra?.files ? { ...p.extra, files: p.extra.files.map(f => ({ ...f, url: unsign(f.url) ?? f.url })) } : p.extra) } : {}),
  };
}

export function rowToStation(r: Row): StoryPoint {
  return {
    id:          String(r.id),
    title:       String(r.title ?? ''),
    description: String(r.description ?? ''),
    status:      String(r.status ?? 'אחר'),
    location:    { lat: Number(r.lat) || 0, lng: Number(r.lng) || 0 },
    geometry:    (r.geometry as GeoGeometry | null) ?? undefined,
    image:       s(r.image),
    link:        r.link_url ? { url: String(r.link_url), label: String(r.link_label || r.link_url) } : undefined,
  };
}

function stationToRow(st: Omit<StoryPoint, 'id'>): Row {
  return {
    title: st.title, description: st.description ?? '', status: st.status || 'אחר',
    lat: st.location.lat, lng: st.location.lng, geometry: st.geometry ?? null,
    image: n(st.image), link_url: n(st.link?.url), link_label: n(st.link?.label),
  };
}

// ── Reads (users on the list only, once setup_private.sql has run) ─────────────
export async function loadProjects(): Promise<Project[]> {
  const { data, error } = await client().from('projects').select('*').order('created_at');
  if (error) throw new Error(error.message);
  return signProjects((data ?? []).map(rowToProject));
}

export async function loadCustomStations(): Promise<StoryPoint[]> {
  const { data, error } = await client().from('stations').select('*').order('created_at');
  if (error) throw new Error(error.message);
  return (data ?? []).map(rowToStation);
}

// ── Writes (editors only, enforced by the database) ───────────────────────────
function explain(message: string): Error {
  if (/[א-ת]/.test(message)) return new Error(message);   // our own Hebrew messages from the database functions
  if (/row-level security|permission denied/i.test(message)) return new Error('אין הרשאת עריכה. יש להתחבר עם משתמש עורך.');
  return new Error(message);
}

export async function saveProject(p: Omit<Project, 'id'>): Promise<Project> {
  const { data, error } = await client().from('projects').insert(projectToRow(p)).select().single();
  if (error) throw explain(error.message);
  return (await signProjects([rowToProject(data)]))[0];
}

export async function updateProject(p: Project): Promise<Project> {
  const { data, error } = await client().from('projects').update(projectToRow(p)).eq('id', p.id).select().single();
  if (error) throw explain(error.message);
  return (await signProjects([rowToProject(data)]))[0];
}

export async function deleteProject(id: string): Promise<void> {
  const { error } = await client().from('projects').delete().eq('id', id);
  if (error) throw explain(error.message);
}

export async function saveStation(st: Omit<StoryPoint, 'id'>): Promise<StoryPoint> {
  const { data, error } = await client().from('stations').insert(stationToRow(st)).select().single();
  if (error) throw explain(error.message);
  return rowToStation(data);
}

// ── Auth ───────────────────────────────────────────────────────────────────────
export async function getSession(): Promise<Session | null> {
  if (!supabase) return null;
  return (await supabase.auth.getSession()).data.session;
}

export function onAuthChange(cb: (session: Session | null) => void): () => void {
  if (!supabase) return () => {};
  const { data } = supabase.auth.onAuthStateChange((_event, session) => cb(session));
  return () => data.subscription.unsubscribe();
}

/** Editors may sign in with a short username: "maor" means maor@vonomap.app. */
export const USERNAME_DOMAIN = 'vonomap.app';
export function toLoginEmail(userOrEmail: string): string {
  const v = userOrEmail.trim().toLowerCase();
  return v.includes('@') ? v : `${v}@${USERNAME_DOMAIN}`;
}

export async function signIn(userOrEmail: string, password: string): Promise<void> {
  const { error } = await client().auth.signInWithPassword({ email: toLoginEmail(userOrEmail), password });
  if (error) throw new Error(/invalid login/i.test(error.message) ? 'אימייל או סיסמה שגויים' : error.message);
}

export async function signOut(): Promise<void> {
  if (supabase) await supabase.auth.signOut();
}

/** True when the signed-in user is listed in public.editors. */
export async function isEditor(): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc('is_editor');
  return !error && data === true;
}

// ── Roles: viewer (sees everything), editor (adds, edits, deletes), superadmin (also manages users) ──
export type Role = 'viewer' | 'editor' | 'superadmin';
export const ROLE_LABEL: Record<Role, string> = { viewer: 'צפייה בלבד', editor: 'עורך', superadmin: 'מנהל על' };
export const canEditRole = (r: Role | null) => r === 'editor' || r === 'superadmin';

/**
 * The signed-in user's role, or null when the user is not on the users list (no access).
 * Before supabase/setup_private.sql has run there is no is_member(); any signed-in user is then a viewer.
 */
export async function myRole(): Promise<Role | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('is_superadmin');
  if (!error && data === true) return 'superadmin';
  if (await isEditor()) return 'editor';
  const m = await supabase.rpc('is_member');
  if (m.error) return /is_member|function|PGRST202/i.test(`${m.error.code} ${m.error.message}`) ? 'viewer' : null;
  return m.data === true ? 'viewer' : null;
}

/** The current access token, for calls to our own Netlify functions. */
export async function accessToken(): Promise<string | null> {
  if (!supabase) return null;
  return (await supabase.auth.getSession()).data.session?.access_token ?? null;
}

export interface EditorRow { email: string; role: Role; has_login: boolean; last_sign_in_at: string | null }

// These call SECURITY DEFINER functions (supabase/setup_user_admin.sql) that check the caller is a superadmin.
export async function listEditors(): Promise<EditorRow[]> {
  const { data, error } = await client().rpc('admin_list_editors');
  if (error) throw explain(error.message);
  return (data ?? []) as EditorRow[];
}

/** Creates the editor with a login and password, or updates the role (and the password when one is given). */
export async function saveEditor(userOrEmail: string, password: string, role: Role): Promise<string> {
  const { data, error } = await client().rpc('admin_save_editor', { p_user: userOrEmail, p_password: password, p_role: role });
  if (error) throw explain(error.message);
  return String(data);
}

export async function setEditorPassword(email: string, password: string): Promise<void> {
  const { error } = await client().rpc('admin_set_password', { p_email: email, p_password: password });
  if (error) throw explain(error.message);
}

/** Removes the editor's rights and login account. */
export async function removeEditor(email: string): Promise<void> {
  const { error } = await client().rpc('admin_remove_editor', { p_email: email });
  if (error) throw explain(error.message);
}

/** Lets any signed-in user change their own password. */
export async function changeMyPassword(password: string): Promise<void> {
  const { error } = await client().auth.updateUser({ password });
  if (error) throw new Error(error.message);
}

// ── Weekend data files and uploads (supabase/setup_weekend.sql) ────────────────
export interface WeekendFileRow {
  weekend_id: string; file_name: string; file_path: string | null;
  data: unknown; uploaded_by: string | null; uploaded_at: string;
}

export async function loadWeekendFiles(): Promise<WeekendFileRow[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from('weekend_files').select('*');
  if (error) throw new Error(error.message);
  return (data ?? []) as WeekendFileRow[];
}

export async function saveWeekendFile(row: Omit<WeekendFileRow, 'uploaded_at'>): Promise<WeekendFileRow> {
  const { data, error } = await client().from('weekend_files')
    .upsert({ ...row, uploaded_at: new Date().toISOString() }).select().single();
  if (error) throw explain(error.message);
  return data as WeekendFileRow;
}

export async function deleteWeekendFile(weekendId: string): Promise<void> {
  const { error } = await client().from('weekend_files').delete().eq('weekend_id', weekendId);
  if (error) throw explain(error.message);
}

const BUCKET = 'project-files';

// ── Private files ──────────────────────────────────────────────────────────────
// The bucket is private (setup_private.sql). The database stores "storage:<path>"; in memory the app
// works with signed links that expire, and saving maps them back to "storage:<path>".
const STORAGE = 'storage:';
const SIGN_SECONDS = 24 * 3600;
const signedToRef: Record<string, string> = {};
const linkPrefixes = () => ['public', 'sign'].map(k => `${URL}/storage/v1/object/${k}/${BUCKET}/`);

/** The bucket path of a stored reference, or of a public/signed link to our bucket; else null. */
function storagePath(v: string): string | null {
  if (v.startsWith(STORAGE)) return v.slice(STORAGE.length);
  const pre = URL ? linkPrefixes().find(x => v.startsWith(x)) : undefined;
  return pre ? decodeURIComponent(v.slice(pre.length).split('?')[0]) : null;
}

/** Signs every stored reference in one request: bucket path → signed link. */
async function signAll(values: string[]): Promise<Record<string, string>> {
  const paths = [...new Set(values.map(storagePath).filter((p): p is string => !!p))];
  const out: Record<string, string> = {};
  if (!paths.length || !supabase) return out;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, SIGN_SECONDS);
  if (error || !data) return out;
  data.forEach(d => { if (d.path && d.signedUrl) { out[d.path] = d.signedUrl; signedToRef[d.signedUrl] = STORAGE + d.path; } });
  return out;
}

/** Signed link → "storage:<path>" before saving; anything else unchanged. */
function unsign(v: string | null | undefined): string | null | undefined {
  if (!v) return v;
  if (signedToRef[v]) return signedToRef[v];
  const p = storagePath(v);
  return p !== null ? STORAGE + p : v;
}

/** Replaces stored file references in the projects' image and files with signed links. */
export async function signProjects(ps: Project[]): Promise<Project[]> {
  const refs = ps.flatMap(p => [p.image ?? '', ...(p.extra?.files ?? []).map(f => f.url)]).filter(Boolean);
  const signed = await signAll(refs);
  const sign = (v: string) => { const p = storagePath(v); return p && signed[p] ? signed[p] : v; };
  return ps.map(p => ({
    ...p,
    image: p.image ? sign(p.image) : p.image,
    extra: p.extra?.files?.length ? { ...p.extra, files: p.extra.files.map(f => ({ ...f, url: sign(f.url) })) } : p.extra,
  }));
}

/** A signed link for one stored file. */
export async function fileUrl(path: string): Promise<string | undefined> {
  return (await signAll([STORAGE + path]))[path];
}

/** Uploads a file to the private bucket; returns its path and a signed link (saved as "storage:<path>"). */
export async function uploadFile(folder: string, file: File): Promise<{ path: string; url: string }> {
  const ext = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.')).toLowerCase() : '';
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
  const { error } = await client().storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined, upsert: false });
  if (error) throw explain(error.message);
  return { path, url: (await fileUrl(path)) ?? STORAGE + path };
}
