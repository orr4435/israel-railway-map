/**
 * The weekly "סיכום דרישות פתוחות" file (Excel or CSV). The exact layout of the client's file is not fixed,
 * so tables are found by their header words, on any sheet and at any row:
 *  - resources:     סוג משאב | דרישה | בפועל [| כיסוי]   (titled by the row above, e.g. "חטיבת פיתוח")
 *  - other units:   סוג משאב | בפועל                     (e.g. "חטיבות נוספות")
 *  - jobs:          אגף/מנהלת | מנה"פ | מיקום | מהות עבודה | הערות   (one row per job; the sheet "סופ"ש 03-05.12.2026")
 *  - dept counts:   מנהלת / אגף | כמות עבודות            (only used when the file has no job rows)
 *  - locations:     מיקום | סוג / הערות                  (the weekend's traffic arrangements)
 *  - totals:        a label cell (סה"כ משאבים דרישה, תפיסות, מקצרים, כלים ניידים …) with the value in the next cell
 * "הורד תבנית" produces a file in this layout.
 */

export interface ResourceRow { name: string; demand: number | null; actual: number | null; coverage?: string }
export interface ResourceGroup { title: string; rows: { name: string; actual: number | null }[] }
export interface JobRow {
  dept: string;              // top level: "מנהלת חשמול", "ביצוע" …
  subtype?: string;          // sub-department: "הקמת חשמול" / "תחזוקת חשמול"
  requestNo?: string;
  manager?: string;
  title?: string;            // מהות העבודה (line breaks kept)
  location?: string;
  notes?: string;            // הערות (line breaks kept)
  redLines?: string[];       // note lines that are red in the file (tools, dual platforms, cranes)
}
export interface DeptCount { dept: string; count: number; subs?: { name: string; count: number }[] }
export interface LocationRow {
  location: string; project?: string; kind?: string; note?: string;
  dept?: string; adminHead?: string; company?: string; endDate?: string;
}
export interface Kpi { value: number | null; approx?: boolean; text?: string }
/** A cancellation (or restore) set by hand for a weekend row, keyed by locationKey(). */
export interface RowOverride { cancelled: boolean; at: string; by?: string; reason?: string }

export interface WeekendSummary {
  fileName: string;
  rowCount: number;
  period?: string;                      // "03-05.12.2026" - the dates the job list is for
  resourcesTitle?: string;              // "חטיבת פיתוח"
  resources: ResourceRow[];
  extraResources?: ResourceGroup[];     // "חטיבות נוספות" (actual only)
  external: { name: string; count: number }[];
  jobs: JobRow[];
  deptCounts?: DeptCount[];
  locations: LocationRow[];
  kpis: { jobs?: Kpi; captures?: Kpi; shorts?: Kpi; mobileTools?: Kpi; demandTotal?: Kpi; actualTotal?: Kpi };
  overrides?: Record<string, RowOverride>;
}

type Cell = string | number | null | undefined;
type Sheet = { name: string; rows: Cell[][]; red?: Record<string, string[]> };

const txt = (c: Cell) => (c === null || c === undefined ? '' : String(c).replace(/\s+/g, ' ').trim());
const norm = (c: Cell) => txt(c).replace(/["'״׳]/g, '').toLowerCase();
/** Keeps line breaks: trims each line and drops empty ones. */
const multi = (c: Cell) => (c === null || c === undefined ? '' : String(c))
  .split(/\r?\n/).map(l => l.replace(/[\t ]+/g, ' ').trim()).filter(Boolean).join('\n');

function num(c: Cell): Kpi {
  const s = txt(c);
  if (!s) return { value: null };
  const approx = /[~≈]|בערך|כ-|כ־|יעודכן/.test(s);
  const m = s.replace(/,/g, '').match(/-?\d+(\.\d+)?/);
  return m ? { value: Number(m[0]), approx, text: s } : { value: null, text: s };
}
const n = (c: Cell) => num(c).value;

const has = (row: Cell[], re: RegExp) => row.findIndex(c => re.test(norm(c)));
const PERIOD = /(\d{1,2}(?:\s*-\s*\d{1,2})?[./]\d{1,2}[./]\d{2,4})/;
const periodOf = (s: string) => s.match(PERIOD)?.[1].replace(/\s+/g, '');

/** Reads the rows below a header row until the first fully empty row. */
function body(rows: Cell[][], headerIdx: number): Cell[][] {
  const out: Cell[][] = [];
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const r = rows[i] ?? [];
    if (r.every(c => !txt(c))) { if (out.length) break; else continue; }
    out.push(r);
  }
  return out;
}

/** "הקמת חשמול" → מנהלת חשמול / הקמת חשמול; "איתות וטכ'" → איתות וטכנולוגיה. */
export function deptOf(raw: string): { dept: string; sub?: string } {
  const s = raw.replace(/\s+/g, ' ').trim();
  if (/^איתות/.test(s)) return { dept: 'איתות וטכנולוגיה' };
  const m = s.match(/^(הקמת|תחזוקת)\s+(.+)$/);
  if (m) return { dept: `מנהלת ${m[2]}`, sub: s };
  return { dept: s };
}

/** A location from the file, with a status word at its end split off: "סבידור - הארכת רציפים בוטל". */
function splitLocation(raw: string): { location: string; project?: string; note?: string } {
  let s = raw.replace(/[:：]\s*$/, '').trim();
  let note: string | undefined;
  const st = s.match(/\s*[-–(]?\s*(בוטל|מבוטל|טרם התקבל אישור|טרם אושר|ממתין לאישור)\s*\)?\s*$/);
  if (st && st.index! > 0) { note = st[1]; s = s.slice(0, st.index).trim(); }
  const parts = s.split(/\s+[-–]\s+/);
  return parts.length > 1 ? { location: parts[0], project: parts.slice(1).join(' - '), note } : { location: s, note };
}

/** Key of a weekend row, for hand-set cancellations. */
export const locationKey = (location: string, project?: string) =>
  `${location} ${project ?? ''}`.replace(/["'״׳]/g, '').replace(/\s+/g, ' ').trim();

export function parseSheets(fileName: string, sheets: Sheet[]): WeekendSummary {
  const res: WeekendSummary = { fileName, rowCount: 0, resources: [], extraResources: [], external: [], jobs: [], locations: [], kpis: {} };
  const used = new Set<string>();   // sheet:row of header rows already consumed
  let countsPeriod: string | undefined;

  for (const sh of sheets) {
    res.rowCount += sh.rows.filter(r => r.some(c => txt(c))).length;
    /** The nearest text above the header in the given column (a table title such as "חטיבת פיתוח"). */
    const titleAbove = (ri: number, ci: number) => {
      for (let i = ri - 1; i >= Math.max(0, ri - 2); i--) { const t = txt(sh.rows[i]?.[ci]); if (t) return t; }
      return undefined;
    };
    sh.rows.forEach((row, ri) => {
      const key = `${sh.name}:${ri}`;
      if (used.has(key)) return;
      const iDemand = has(row, /^דריש|^דרישה/);
      const iActual = has(row, /^בפועל/);
      const iLoc    = has(row, /^מיקום/);
      const iDept   = has(row, /מנהלת|^אגף/);
      const iReq    = has(row, /מספר בקשה|^בקשה/);
      const iMgr    = has(row, /^מנהפ|מנהל פרויקט|מנה פ/);
      const iExt    = has(row, /חוץ/);
      const iType   = has(row, /^סוג משאב/);
      const stop = (name: string) => /^סהכ|^חטיב|^סוג משאב/.test(norm(name));

      // resources: name | demand | actual [| coverage]
      if (iDemand >= 0 && iActual >= 0) {
        used.add(key);
        const iName = iType >= 0 ? iType : row.findIndex((c, i) => i !== iDemand && i !== iActual && txt(c));
        const iCov = has(row, /^כיסוי/);
        res.resourcesTitle ??= titleAbove(ri, iName >= 0 ? iName : 0);
        for (const r of body(sh.rows, ri)) {
          const name = txt(r[iName >= 0 ? iName : 0]);
          if (!name) continue;
          if (stop(name)) break;
          res.resources.push({ name, demand: n(r[iDemand]), actual: n(r[iActual]), coverage: iCov >= 0 ? txt(r[iCov]) || undefined : undefined });
        }
        return;
      }
      // other units: name | actual
      if (iType >= 0 && iActual >= 0) {
        used.add(key);
        const g: ResourceGroup = { title: titleAbove(ri, iType) ?? 'חטיבות נוספות', rows: [] };
        for (const r of body(sh.rows, ri)) {
          const name = txt(r[iType]);
          if (!name) continue;
          if (stop(name)) break;
          g.rows.push({ name, actual: n(r[iActual]) });
        }
        if (g.rows.length) res.extraResources!.push(g);
        return;
      }
      // jobs: one row per job
      if (iDept >= 0 && (iReq >= 0 || iMgr >= 0)) {
        used.add(key);
        // a header merged over two rows repeats in the row below it
        const same = (r?: Cell[]) => !!r && r.map(norm).join('|') === row.map(norm).join('|');
        let hdr = ri;
        while (same(sh.rows[hdr + 1])) used.add(`${sh.name}:${++hdr}`);
        const iSub = has(row, /סוג עבודה|^סוג|הקמה|תחזוקה/);
        const iTitle = has(row, /מהות|תיאור|שם עבודה|שם פרויקט/);
        const iWhere = has(row, /^מיקום|^תחנה/);
        const iNotes = has(row, /^הער/);
        if (!res.period) {
          for (let i = ri - 1; i >= 0 && !res.period; i--) res.period = periodOf(sh.rows[i].map(txt).join(' '));
          res.period ??= periodOf(sh.name);
        }
        const rows = body(sh.rows, hdr);
        const start = sh.rows.indexOf(rows[0]);
        rows.forEach((_, k) => used.add(`${sh.name}:${start + k}`));   // job rows are not KPI labels
        rows.forEach((r, k) => {
          const raw = txt(r[iDept]);
          if (!raw || /^סה.?כ/.test(norm(raw))) return;
          const { dept, sub } = deptOf(raw);
          const notes = iNotes >= 0 ? multi(r[iNotes]) : '';
          const red = iNotes >= 0 ? sh.red?.[`${start + k},${iNotes}`] : undefined;
          const typeCell = iSub >= 0 ? txt(r[iSub]) : '';
          res.jobs.push({
            dept,
            subtype: sub ?? (typeCell || undefined),
            requestNo: iReq >= 0 ? txt(r[iReq]) || undefined : undefined,
            manager: iMgr >= 0 ? txt(r[iMgr]) || undefined : undefined,
            title: iTitle >= 0 ? multi(r[iTitle]) || undefined : undefined,
            location: iWhere >= 0 ? txt(r[iWhere]) || undefined : undefined,
            notes: notes || undefined,
            redLines: red?.length ? red : undefined,
          });
        });
        return;
      }
      // jobs per department as a summary table: מנהלת / אגף | כמות עבודות
      const iCount = has(row, /כמות עבודות/);
      if (iDept >= 0 && iCount >= 0) {
        used.add(key);
        countsPeriod ??= periodOf(txt(sh.rows[ri - 1]?.[iDept]) || txt(sh.rows[ri - 1]?.[0]));
        res.deptCounts = [];
        body(sh.rows, ri).forEach(r => {
          const dept = txt(r[iDept]);
          if (!dept || /^סה.?כ/.test(norm(dept))) return;
          const cell = r[iCount];
          const subs = String(cell ?? '').split(/\r?\n/).map(l => l.match(/^\s*(.+?)\s*[-–:]\s*(\d+)\s*$/)).filter(Boolean)
            .map(m => ({ name: m![1], count: Number(m![2]) }));
          const count = subs.length ? subs.reduce((a, s) => a + s.count, 0) : n(cell);
          if (count !== null) res.deptCounts!.push({ dept: deptOf(dept).dept, count, subs: subs.length ? subs : undefined });
        });
        return;
      }
      // traffic arrangements of the weekend: מיקום | סוג / הערות
      if (iLoc >= 0 && (has(row, /^סוג|^סטטוס|^הער/) >= 0 || has(row, /שם פרויקט/) >= 0)) {
        used.add(key);
        const col = (re: RegExp) => has(row, re);
        const c = {
          project: col(/שם פרויקט|^פרויקט/), kind: col(/^סוג/), status: col(/^סטטוס/), note: col(/^הער/),
          dept: col(/^אגף/), head: col(/ראש מנהלת/), company: col(/חברת ניהול/), end: col(/תאריך סיום/),
        };
        body(sh.rows, ri).forEach(r => {
          const raw = txt(r[iLoc]);
          if (!raw) return;
          const sp = splitLocation(raw);
          const kindCell = txt(r[c.kind >= 0 ? c.kind : c.status]);
          let note = c.note >= 0 ? txt(r[c.note]) || undefined : undefined;
          let kind = /קבוע/.test(kindCell) ? 'קבוע' : /זמני/.test(kindCell) ? 'זמני' : kindCell || undefined;
          if (!kind && note && /^(זמני|קבוע)$/.test(note)) { kind = note; note = undefined; }
          res.locations.push({
            location: sp.location,
            project: (c.project >= 0 ? txt(r[c.project]) || undefined : undefined) ?? sp.project,
            kind,
            note: [sp.note, note].filter(Boolean).join(' · ') || undefined,
            dept: c.dept >= 0 ? txt(r[c.dept]) || undefined : undefined,
            adminHead: c.head >= 0 ? txt(r[c.head]) || undefined : undefined,
            company: c.company >= 0 ? txt(r[c.company]) || undefined : undefined,
            endDate: c.end >= 0 ? txt(r[c.end]) || undefined : undefined,
          });
        });
        return;
      }
      // external works: header mentions "חוץ", rows are name | count
      if (iExt >= 0 && row.filter(c => txt(c)).length <= 3) {
        used.add(key);
        body(sh.rows, ri).forEach(r => {
          const name = txt(r.find(c => txt(c) && !/^-?\d/.test(txt(c))));
          const count = r.map(n).find(v => v !== null);
          if (name && count !== undefined && count !== null && !/^סה.?כ/.test(norm(name))) res.external.push({ name, count });
        });
        return;
      }
      // KPI label + value in the next non-empty cell
      row.forEach((c, ci) => {
        const label = norm(c);
        const next = row.slice(ci + 1).find(v => txt(v));
        if (!label || next === undefined) return;
        const v = num(next);
        if (/משאבים.*דרישה/.test(label) && !res.kpis.demandTotal) res.kpis.demandTotal = v;
        else if (/משאבים.*בפועל/.test(label) && !res.kpis.actualTotal) res.kpis.actualTotal = v;
        else if (/תפיסות/.test(label) && !res.kpis.captures) res.kpis.captures = v;
        else if (/מקצרים/.test(label) && !res.kpis.shorts) res.kpis.shorts = v;
        else if (/כלים ניידים/.test(label) && !res.kpis.mobileTools) res.kpis.mobileTools = v;
        else if (/^(סהכ (כמות )?עבודות|כמות עבודות$|עבודות( בסופש)?$)/.test(label) && !/חוץ/.test(label) && !res.kpis.jobs) res.kpis.jobs = v;
      });
    });
  }
  res.period ??= countsPeriod;
  return res;
}

// ── reading the workbook ───────────────────────────────────────────────────────
const decodeXml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const isRed = (argb?: string) => {
  if (!argb || argb.length < 6) return false;
  const h = argb.slice(-6), r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  return r >= 0xc0 && g < 0x70 && b < 0x70;
};
/** The lines of a rich-text cell that are written in red (most of their letters red). */
export function redLinesOf(richXml: string): string[] {
  const chars: { ch: string; red: boolean }[] = [];
  for (const m of richXml.matchAll(/<r>([\s\S]*?)<\/r>/g)) {
    const red = isRed(m[1].match(/<color[^>]*rgb="([0-9A-Fa-f]{6,8})"/)?.[1]);
    const t = decodeXml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join(''));
    for (const ch of t) chars.push({ ch, red });
  }
  const out: string[] = [];
  let line: typeof chars = [];
  const flush = () => {
    const text = line.map(c => c.ch).join('').replace(/[\t ]+/g, ' ').trim();
    const letters = line.filter(c => c.ch.trim());
    if (text && letters.filter(c => c.red).length * 2 > letters.length) out.push(text);
    line = [];
  };
  chars.forEach(c => { if (c.ch === '\n') flush(); else if (c.ch !== '\r') line.push(c); });
  flush();
  return out;
}

/** Reads an .xlsx/.xls/.csv file in the browser. */
export async function parseWeekendFile(file: File): Promise<WeekendSummary> {
  const XLSX = await import('xlsx');
  const buf = await file.arrayBuffer();
  const wb = /\.csv$/i.test(file.name)
    ? XLSX.read(new TextDecoder('utf-8').decode(buf), { type: 'string' })
    : XLSX.read(buf, { type: 'array' });
  const sheets = wb.SheetNames.map(name => {
    const ws = wb.Sheets[name];
    const rows = XLSX.utils.sheet_to_json<Cell[]>(ws, { header: 1, raw: true, defval: null, blankrows: true });
    const start = ws['!ref'] ? XLSX.utils.decode_range(ws['!ref']).s : { r: 0, c: 0 };
    // a value merged down several rows (e.g. "זמני" for a block of locations) counts for each of them
    (ws['!merges'] ?? []).forEach(m => {
      if (m.s.c !== m.e.c) return;
      const top = rows[m.s.r - start.r]?.[m.s.c - start.c];
      if (top === null || top === undefined) return;
      for (let r = m.s.r + 1; r <= m.e.r; r++) {
        const row = rows[r - start.r];
        if (row && (row[m.s.c - start.c] === null || row[m.s.c - start.c] === undefined)) row[m.s.c - start.c] = top;
      }
    });
    const red: Record<string, string[]> = {};
    Object.entries(ws).forEach(([addr, cell]) => {
      if (addr[0] === '!' || !cell || typeof (cell as { r?: unknown }).r !== 'string') return;
      const lines = redLinesOf((cell as { r: string }).r);
      if (!lines.length) return;
      const a = XLSX.utils.decode_cell(addr);
      red[`${a.r - start.r},${a.c - start.c}`] = lines;
    });
    return { name, rows, red };
  });
  const parsed = parseSheets(file.name, sheets);
  if (!parsed.resources.length && !parsed.jobs.length && !parsed.locations.length && !parsed.external.length && !Object.keys(parsed.kpis).length) {
    throw new Error('לא נמצאו בקובץ טבלאות מוכרות. אפשר להוריד את התבנית ולמלא לפיה.');
  }
  return parsed;
}

/** A blank file in the layout of the client's file: a summary sheet and a "סופ"ש" sheet of jobs. */
export async function downloadTemplate(label: string): Promise<void> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const add = (name: string, rows: Cell[][], widths: number[]) => {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = widths.map(wch => ({ wch }));
    (ws as unknown as { '!views': unknown })['!views'] = [{ RTL: true }];
    XLSX.utils.book_append_sheet(wb, ws, name);
  };
  add('סיכום דרישות', [
    ['סיכום דרישות פתוחות כללי', null, null, null, 'הסדרי תנועה:'],
    ['חטיבת פיתוח', null, null, null, 'מיקום:', 'הערות'],
    ['סוג משאב', 'דרישה', 'בפועל', null, null, 'זמני'],
    ['ממונה', null, null],
    ['משגיחים', null, null],
    ['מלווה פעולות קיצור', null, null],
    ['חטיבות נוספות'],
    ['סוג משאב', 'בפועל'],
    ['ממונה', null],
    ['מלווה פעולות קיצור', null],
    ['סה"כ'],
    ['סה"כ משאבים דרישה', null],
    ['סה"כ משאבים בפועל', null],
    ['סה"כ כמות תפיסות', null],
    ['סה"כ כמות מקצרים להתקנה', null],
    ['סה"כ כמות כלים ניידים בסופ"ש', null],
  ], [26, 10, 10, 4, 30, 10]);
  add(`סופ"ש ${label}`, [
    [label],
    ['אגף', 'מנה"פ', 'מיקום', 'מהות עבודה', 'הערות'],
  ], [16, 16, 30, 50, 50]);
  XLSX.writeFile(wb, `סיכום דרישות פתוחות ${label}.xlsx`);
}

// ── derived numbers ────────────────────────────────────────────────────────────
/**
 * "דרישה" is how many places need covering, "בפועל" how many people were assigned; one person can fill more
 * than one place, so a smaller "בפועל" is not a shortage. A row counts as covered unless the file's "כיסוי"
 * column says otherwise.
 */
export const isCovered = (r: ResourceRow) => !r.coverage || /מלא|כן|✓|v/i.test(r.coverage);
export const coverageNote = (r: ResourceRow) => {
  if (!isCovered(r)) return r.coverage ?? '';
  if (r.demand !== null && r.actual !== null && r.actual > r.demand) return 'שובצו יותר מהדרישה';
  if (r.demand !== null && r.actual !== null && r.actual < r.demand) return `כל ${r.name.split(' ')[0]} מילא יותר ממקום אחד`;
  return '';
};

export function totals(s?: WeekendSummary) {
  if (!s) return null;
  const withBoth = s.resources.filter(r => r.demand !== null && r.actual !== null);
  const devDemand = withBoth.reduce((a, r) => a + (r.demand ?? 0), 0);
  const devActual = withBoth.reduce((a, r) => a + (r.actual ?? 0), 0);
  const extraActual = (s.extraResources ?? []).reduce((a, g) => a + g.rows.reduce((b, r) => b + (r.actual ?? 0), 0), 0);
  const demand = s.kpis.demandTotal?.value ?? devDemand + extraActual;
  const actual = s.kpis.actualTotal?.value ?? devActual;
  const covered = s.resources.filter(isCovered).length;
  const depts = new Set(s.jobs.length ? s.jobs.map(j => j.dept) : (s.deptCounts ?? []).map(d => d.dept));
  const countsTotal = (s.deptCounts ?? []).reduce((a, d) => a + d.count, 0);
  return {
    demand, actual, devDemand, devActual, extraActual,
    coverage: s.resources.length ? Math.round((covered / s.resources.length) * 100) : null,
    jobs: s.jobs.length || countsTotal || s.kpis.jobs?.value || null,
    depts: depts.size,
    externalTotal: s.external.reduce((a, e) => a + e.count, 0),
  };
}

export const coverageOf = (r: ResourceRow) =>
  r.demand && r.actual !== null ? Math.round((r.actual / r.demand) * 100) : null;

// ── jobs per department ────────────────────────────────────────────────────────
export const DEPT_COLORS: Record<string, string> = {
  'ביצוע': '#3b63e0',
  'מנהלת חשמול': '#14a08a', 'הקמת חשמול': '#14a08a', 'תחזוקת חשמול': '#5ec8b8',
  'מסילה מזרחית': '#d4812e',
  'איתות וטכנולוגיה': '#7c3aed',
  'השדרה המהירה': '#e0457b',
};
const SPARE = ['#0ea5e9', '#65a30d', '#b45309', '#db2777', '#475569', '#0891b2', '#9333ea'];

export interface DeptStat { dept: string; total: number; subs: { name: string; count: number; color: string }[]; color: string }

/** Jobs per department (from the job rows, or the summary table when the file has none), most first. */
export function deptStats(s?: WeekendSummary): DeptStat[] {
  if (!s) return [];
  const m = new Map<string, { total: number; subs: Map<string, number> }>();
  if (s.jobs.length) {
    s.jobs.forEach(j => {
      const d = m.get(j.dept) ?? { total: 0, subs: new Map<string, number>() };
      d.total++;
      if (j.subtype && j.subtype !== j.dept) d.subs.set(j.subtype, (d.subs.get(j.subtype) ?? 0) + 1);
      m.set(j.dept, d);
    });
  } else {
    (s.deptCounts ?? []).forEach(dc => {
      const d = m.get(dc.dept) ?? { total: 0, subs: new Map<string, number>() };
      d.total += dc.count;
      dc.subs?.forEach(x => d.subs.set(x.name, (d.subs.get(x.name) ?? 0) + x.count));
      m.set(dc.dept, d);
    });
  }
  let spare = 0;
  const next = () => SPARE[spare++ % SPARE.length];
  return [...m.entries()]
    .sort((a, b) => b[1].total - a[1].total)
    .map(([dept, d]) => {
      const color = DEPT_COLORS[dept] ?? next();
      // a single sub-department that covers all the jobs adds nothing
      const split = d.subs.size > 1 || (d.subs.size === 1 && [...d.subs.values()][0] < d.total);
      const subs = split
        ? [...d.subs.entries()].sort((a, b) => a[0].localeCompare(b[0], 'he'))
            .map(([name, count], i) => ({ name, count, color: DEPT_COLORS[name] ?? (i === 0 ? color : `${color}99`) }))
        : [];
      return { dept, total: d.total, subs, color };
    });
}
