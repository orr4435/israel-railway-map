/**
 * The weekly "סיכום דרישות סופ"ש" file (Excel or CSV). The exact layout of the client's file is not fixed,
 * so tables are found by their header words, on any sheet and at any row:
 *  - resources:  סוג משאב | דרישה | בפועל
 *  - external:   a header with "חוץ" (תפקיד | כמות)
 *  - jobs:       מנהלת/אגף | סוג עבודה | מספר בקשה | מנה"פ   (one row per job)
 *  - locations:  מיקום | שם פרויקט | סוג (זמני/קבוע) | הערה    (the weekend's traffic arrangements)
 *  - KPIs:       a label cell (תפיסות, מקצרים, כלים ניידים, עבודות) with the value in the next cell
 * "הורד תבנית" produces a file in exactly this layout.
 */

export interface ResourceRow { name: string; demand: number | null; actual: number | null }
export interface JobRow { dept: string; subtype?: string; requestNo?: string; manager?: string; title?: string; location?: string }
export interface LocationRow {
  location: string; project?: string; kind?: string; note?: string;
  dept?: string; adminHead?: string; company?: string; endDate?: string;
}
export interface Kpi { value: number | null; approx?: boolean; text?: string }

export interface WeekendSummary {
  fileName: string;
  rowCount: number;
  resources: ResourceRow[];
  external: { name: string; count: number }[];
  jobs: JobRow[];
  locations: LocationRow[];
  kpis: { jobs?: Kpi; captures?: Kpi; shorts?: Kpi; mobileTools?: Kpi };
}

type Cell = string | number | null | undefined;
type Sheet = { name: string; rows: Cell[][] };

const txt = (c: Cell) => (c === null || c === undefined ? '' : String(c).replace(/\s+/g, ' ').trim());
const norm = (c: Cell) => txt(c).replace(/["'״׳]/g, '').toLowerCase();

function num(c: Cell): Kpi {
  const s = txt(c);
  if (!s) return { value: null };
  const approx = /[~≈]|בערך|כ-|כ־/.test(s);
  const m = s.replace(/,/g, '').match(/-?\d+(\.\d+)?/);
  return m ? { value: Number(m[0]), approx, text: s } : { value: null, text: s };
}
const n = (c: Cell) => num(c).value;

const has = (row: Cell[], re: RegExp) => row.findIndex(c => re.test(norm(c)));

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

export function parseSheets(fileName: string, sheets: Sheet[]): WeekendSummary {
  const res: WeekendSummary = { fileName, rowCount: 0, resources: [], external: [], jobs: [], locations: [], kpis: {} };
  const used = new Set<string>();   // sheet:row of header rows already consumed

  for (const sh of sheets) {
    res.rowCount += sh.rows.filter(r => r.some(c => txt(c))).length;
    sh.rows.forEach((row, ri) => {
      const key = `${sh.name}:${ri}`;
      if (used.has(key)) return;
      const iDemand = has(row, /^דריש|^דרישה/);
      const iActual = has(row, /בפועל/);
      const iLoc    = has(row, /^מיקום/);
      const iDept   = has(row, /מנהלת|^אגף/);
      const iReq    = has(row, /מספר בקשה|^בקשה/);
      const iMgr    = has(row, /^מנהפ|מנהל פרויקט|מנה פ/);
      const iExt    = has(row, /חוץ/);

      // resources: name | demand | actual
      if (iDemand >= 0 && iActual >= 0) {
        used.add(key);
        const iName = row.findIndex((c, i) => i !== iDemand && i !== iActual && txt(c));
        body(sh.rows, ri).forEach(r => {
          const name = txt(r[iName >= 0 ? iName : 0]);
          if (!name || /^סה.?כ/.test(norm(name))) return;
          res.resources.push({ name, demand: n(r[iDemand]), actual: n(r[iActual]) });
        });
        return;
      }
      // traffic arrangements of the weekend
      if (iLoc >= 0 && (has(row, /^סוג|^סטטוס/) >= 0 || has(row, /שם פרויקט/) >= 0)) {
        used.add(key);
        const col = (re: RegExp) => has(row, re);
        const c = {
          project: col(/שם פרויקט|^פרויקט/), kind: col(/^סוג/), status: col(/^סטטוס/), note: col(/^הער/),
          dept: col(/^אגף/), head: col(/ראש מנהלת/), company: col(/חברת ניהול/), end: col(/תאריך סיום/),
        };
        body(sh.rows, ri).forEach(r => {
          const location = txt(r[iLoc]);
          if (!location) return;
          const kindCell = txt(r[c.kind >= 0 ? c.kind : c.status]);
          res.locations.push({
            location,
            project: c.project >= 0 ? txt(r[c.project]) || undefined : undefined,
            kind: /קבוע/.test(kindCell) ? 'קבוע' : /זמני/.test(kindCell) ? 'זמני' : kindCell || undefined,
            note: c.note >= 0 ? txt(r[c.note]) || undefined : undefined,
            dept: c.dept >= 0 ? txt(r[c.dept]) || undefined : undefined,
            adminHead: c.head >= 0 ? txt(r[c.head]) || undefined : undefined,
            company: c.company >= 0 ? txt(r[c.company]) || undefined : undefined,
            endDate: c.end >= 0 ? txt(r[c.end]) || undefined : undefined,
          });
        });
        return;
      }
      // jobs: one row per job
      if (iDept >= 0 && (iReq >= 0 || iMgr >= 0)) {
        used.add(key);
        const iSub = has(row, /סוג עבודה|^סוג|הקמה|תחזוקה/);
        const iTitle = has(row, /תיאור|שם עבודה|שם פרויקט/);
        const iWhere = has(row, /^מיקום|^תחנה/);
        body(sh.rows, ri).forEach(r => {
          const dept = txt(r[iDept]);
          if (!dept || /^סה.?כ/.test(norm(dept))) return;
          res.jobs.push({
            dept,
            subtype: iSub >= 0 ? txt(r[iSub]) || undefined : undefined,
            requestNo: iReq >= 0 ? txt(r[iReq]) || undefined : undefined,
            manager: iMgr >= 0 ? txt(r[iMgr]) || undefined : undefined,
            title: iTitle >= 0 ? txt(r[iTitle]) || undefined : undefined,
            location: iWhere >= 0 ? txt(r[iWhere]) || undefined : undefined,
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
        if (/תפיסות/.test(label) && !res.kpis.captures) res.kpis.captures = v;
        else if (/מקצרים/.test(label) && !res.kpis.shorts) res.kpis.shorts = v;
        else if (/כלים ניידים/.test(label) && !res.kpis.mobileTools) res.kpis.mobileTools = v;
        else if (/^(סהכ |כמות )?עבודות( בסופש)?$/.test(label) && !res.kpis.jobs) res.kpis.jobs = v;
      });
    });
  }
  return res;
}

/** Reads an .xlsx/.xls/.csv file in the browser. */
export async function parseWeekendFile(file: File): Promise<WeekendSummary> {
  const XLSX = await import('xlsx');
  const buf = await file.arrayBuffer();
  const wb = /\.csv$/i.test(file.name)
    ? XLSX.read(new TextDecoder('utf-8').decode(buf), { type: 'string' })
    : XLSX.read(buf, { type: 'array' });
  const sheets = wb.SheetNames.map(name => ({
    name,
    rows: XLSX.utils.sheet_to_json<Cell[]>(wb.Sheets[name], { header: 1, raw: true, defval: null }),
  }));
  const parsed = parseSheets(file.name, sheets);
  if (!parsed.resources.length && !parsed.jobs.length && !parsed.locations.length && !parsed.external.length && !Object.keys(parsed.kpis).length) {
    throw new Error('לא נמצאו בקובץ טבלאות מוכרות. אפשר להוריד את התבנית ולמלא לפיה.');
  }
  return parsed;
}

/** A blank file in the layout the parser expects. */
export async function downloadTemplate(label: string): Promise<void> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const add = (name: string, rows: Cell[][]) => {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = rows[0].map(() => ({ wch: 22 }));
    (ws as unknown as { '!views': unknown })['!views'] = [{ RTL: true }];
    XLSX.utils.book_append_sheet(wb, ws, name);
  };
  add('משאבים', [['סוג משאב', 'דרישה', 'בפועל'], ['ממונה', null, null], ['משגיחים', null, null], ['מלווה פעולות קיצור', null, null]]);
  add('עבודות חוץ', [['עבודות חוץ - תפקיד', 'כמות'], ['ממונה', null], ['מלווה פעולות קיצור', null]]);
  add('עבודות', [['מנהלת', 'סוג עבודה', 'מספר בקשה', 'מנה"פ', 'תיאור', 'מיקום']]);
  add('הסדרי תנועה', [['מיקום', 'שם פרויקט', 'סוג', 'הערה', 'אגף', 'ראש מנהלת', 'חברת ניהול']]);
  add('מדדים', [['מדד', 'ערך'], ['תפיסות', null], ['מקצרים', null], ['כלים ניידים', null]]);
  XLSX.writeFile(wb, `סיכום דרישות סופש ${label}.xlsx`);
}

// ── derived numbers ────────────────────────────────────────────────────────────
export function totals(s?: WeekendSummary) {
  if (!s) return null;
  const withBoth = s.resources.filter(r => r.demand !== null && r.actual !== null);
  const demand = withBoth.reduce((a, r) => a + (r.demand ?? 0), 0);
  const actual = withBoth.reduce((a, r) => a + (r.actual ?? 0), 0);
  const depts = new Set(s.jobs.map(j => j.dept));
  return {
    demand, actual,
    coverage: demand > 0 ? Math.round((actual / demand) * 100) : null,
    jobs: s.kpis.jobs?.value ?? (s.jobs.length || null),
    depts: depts.size,
    externalTotal: s.external.reduce((a, e) => a + e.count, 0),
  };
}

export const coverageOf = (r: ResourceRow) =>
  r.demand && r.actual !== null ? Math.round((r.actual / r.demand) * 100) : null;
