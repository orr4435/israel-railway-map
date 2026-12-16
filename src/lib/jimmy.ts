import { Project } from '../types';
import { Weekend, dayTime, arrangementSpan, hasDates } from './weekend';
import { WeekendRow, AttentionItem, ROW_STATUS, countBy } from './weekendModel';
import { WeekendSummary, totals, coverageOf } from './weekendData';
import { formatDateTime, isTraffic } from './traffic';
import { accessToken } from './db';

export type ItemIcon = 'missing' | 'pending' | 'cancelled' | 'gap' | 'info' | 'date' | 'active' | 'dot';
export interface AnswerItem { icon: ItemIcon; strong: string; text?: string; sub?: string }
export type Action =
  | { kind: 'dashboard'; label: string; section?: string }
  | { kind: 'traffic'; label: string }
  | { kind: 'map'; label: string }
  | { kind: 'mark'; label: string; ids: string[] }
  | { kind: 'more'; label: string; items: AnswerItem[] }
  | { kind: 'tour'; label: string };
export interface Answer { intro: string; items?: AnswerItem[]; actions?: Action[]; source?: string; tour?: boolean }
export interface ChatMsg { role: 'user' | 'assistant'; text?: string; answer?: Answer; pending?: boolean }

export interface JimmyData {
  weekend: Weekend; rows: WeekendRow[]; attention: AttentionItem[]; summary?: WeekendSummary;
  arrangements: Project[]; now: Date;
}

export const PRESETS = [
  'מה דורש טיפול בסופ"ש?',
  'איזה הסדרים פעילים עכשיו?',
  'הסבר לי את כל הדשבורד',
  'מה ההבדל בין דרישה לבפועל?',
  'מה זה "תפיסות"?',
  'עבודות לפי מנהלת',
];

const iconOf = (a: AttentionItem): ItemIcon => a.icon;
const span = (p?: Project) => {
  if (!p || !hasDates(p)) return 'אין תאריכים במערכת';
  const { start, end } = arrangementSpan(p);
  return `${start ? dayTime(start) : ''} עד ${end ? dayTime(end) : '—'}`;
};

/** Answers the site can give from its own data, without the API. Returns null when the question needs the model. */
export function localAnswer(q: string, d: JimmyData): Answer | null {
  const s = q.replace(/["״']/g, '');
  const w = d.weekend.label;
  if (/הסבר.*דשבורד|סיור/.test(s)) {
    return { intro: 'יוצאים לסיור קצר בדשבורד: אני מסמן כל כרטיס ומסביר לידו מה הוא מראה. אפשר לעצור בכל שלב ולשאול.', tour: true };
  }
  if (/טיפול|בעיות|חוסרים|פערים/.test(s)) {
    const items = d.attention.map(a => ({ icon: iconOf(a), strong: a.strong, text: a.text }));
    if (!items.length) return { intro: `אין פריטים פתוחים לסופ"ש ${w} ✓`, source: 'מקור: דורש טיפול בדשבורד' };
    const first = items.slice(0, 4), rest = items.slice(4);
    return {
      intro: `יש ${items.length} פריטים לטיפול בסופ"ש ${w}, הדחופים הם:`,
      items: first,
      actions: [{ kind: 'dashboard', label: 'פתח בדשבורד', section: 'attention' }, { kind: 'map', label: 'הצג במפה' },
        ...(rest.length ? [{ kind: 'more' as const, label: `עוד ${rest.length} פריטים`, items: rest }] : [])],
      source: 'מקור: "דורש טיפול" בדשבורד',
    };
  }
  if (/פעיל/.test(s)) {
    const live = d.rows.filter(r => r.arrangement && r.status !== 'cancelled');
    const act = live.filter(r => r.status === 'active');
    return {
      intro: `נכון לשעה ${dayTime(d.now)} פעילים ${act.length} מתוך ${live.length} הסדרים${act.length ? ':' : '.'}`,
      items: act.map(r => {
        const { start, end } = arrangementSpan(r.arrangement!);
        const long = start && end && end.getTime() - start.getTime() > 4 * 86400e3;
        return { icon: 'active' as const, strong: `${(r.project || r.arrangement!.title).trim()} - ${r.location}`, sub: long ? 'פעיל לאורך כל הסופ"ש' : span(r.arrangement) };
      }),
      actions: [
        ...(act.length ? [{ kind: 'mark' as const, label: 'סמן בציר הזמן', ids: act.map(r => r.arrangement!.id) }] : []),
        { kind: 'traffic', label: 'פתח הסדרי תנועה' },
      ],
      source: 'מקור: לשונית "הסדרי תנועה" · ציר זמן בדשבורד',
    };
  }
  if (/הבדל.*דריש|דריש.*בפועל/.test(s)) {
    const r = d.summary?.resources.find(x => x.demand && x.actual != null);
    const c = r ? coverageOf(r) : null;
    return {
      intro: '"דרישה" היא כמה מקומות צריך לכסות לפי סיכום הדרישות של סוף השבוע. "בפועל" הוא כמה אנשים שובצו. אדם אחד יכול למלא יותר ממקום אחד, ולכן "בפועל" קטן מהדרישה זה לא חוסר: הכיסוי מלא אלא אם בקובץ כתוב אחרת.',
      items: r ? [{ icon: 'active', strong: r.name, text: `דרישה ${r.demand}, בפועל ${r.actual} (${c}% מהמקומות במספר אנשים)` }] : undefined,
      actions: [{ kind: 'dashboard', label: 'פתח סיכום דרישות', section: 'demand' }],
      source: d.summary ? `מקור: ${d.summary.fileName}` : 'אין עדיין קובץ סיכום דרישות לסופ"ש הזה',
    };
  }
  if (/תפיסות/.test(s)) {
    const v = d.summary?.kpis.captures?.value;
    return {
      intro: `"תפיסות" הן חלונות העבודה על המסילה בסוף השבוע: כל תפיסה היא קטע מסילה שנסגר לתנועת רכבות לזמן מוגדר כדי שאפשר יהיה לעבוד בו.${v != null ? ` בסופ"ש ${w} יש ${v} תפיסות.` : ''}${d.summary?.kpis.shorts?.value != null ? ` לצורך זה צריך כ-${d.summary.kpis.shorts.value} מקצרים להתקנה.` : ''}`,
      actions: [{ kind: 'dashboard', label: 'פתח מדדי סופ"ש', section: 'kpis' }],
      source: d.summary ? `מקור: ${d.summary.fileName}` : 'אין עדיין קובץ נתונים לסופ"ש הזה',
    };
  }
  if (/מנהלת|עבודות של|חשמול|ביצוע/.test(s) && d.summary?.jobs.length) {
    const byDept = new Map<string, number>();
    d.summary.jobs.forEach(j => byDept.set(j.dept, (byDept.get(j.dept) ?? 0) + 1));
    const named = [...byDept.keys()].find(k => s.includes(k) || k.split(' ').some(x => x.length > 3 && s.includes(x)));
    if (named) {
      const jobs = d.summary.jobs.filter(j => j.dept === named);
      return {
        intro: `ל${named} ${jobs.length} עבודות בסופ"ש ${w}:`,
        items: jobs.slice(0, 8).map(j => ({ icon: 'dot' as const, strong: j.location || (j.requestNo ? `בקשה ${j.requestNo}` : 'עבודה'), text: [j.subtype, j.manager && `מנה"פ ${j.manager}`, j.title?.split('\n')[0]].filter(Boolean).join(' · ') })),
        actions: [{ kind: 'dashboard', label: 'פתח עבודות לפי מנהלת', section: 'depts' }],
        source: `מקור: ${d.summary.fileName}`,
      };
    }
    return {
      intro: `סה"כ ${d.summary.jobs.length} עבודות ב-${byDept.size} מנהלות:`,
      items: [...byDept.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ icon: 'dot' as const, strong: k, text: `${v} עבודות` })),
      actions: [{ kind: 'dashboard', label: 'פתח עבודות לפי מנהלת', section: 'depts' }],
      source: `מקור: ${d.summary.fileName}`,
    };
  }
  return null;
}

/** Compact data sent with a free-text question. */
export function buildContext(d: JimmyData) {
  const t = totals(d.summary);
  return {
    now: dayTime(d.now) + ' ' + d.now.toLocaleDateString('he-IL'),
    weekend: d.weekend.fullLabel,
    statusCounts: Object.fromEntries(Object.entries(countBy(d.rows)).filter(([, v]) => v).map(([k, v]) => [ROW_STATUS[k as keyof typeof ROW_STATUS].label, v])),
    weekendArrangements: d.rows.map(r => ({
      location: r.location, project: r.project ?? r.arrangement?.title?.trim(), kind: r.kind, note: r.note,
      status: ROW_STATUS[r.status].label,
      start: r.arrangement ? formatDateTime(r.arrangement.trafficStartDate, r.arrangement.trafficStartTime) : undefined,
      end: r.arrangement ? formatDateTime(r.arrangement.trafficClosureDate, r.arrangement.trafficEndTime) : undefined,
      department: r.arrangement?.department, adminHead: r.arrangement?.adminHead, company: r.arrangement?.managementCompany,
    })),
    needsAttention: d.attention.map(a => `${a.strong} - ${a.text}`),
    allArrangements: d.arrangements.filter(isTraffic).map(p => ({
      title: p.title.trim(), location: p.locationName, start: formatDateTime(p.trafficStartDate, p.trafficStartTime),
      end: formatDateTime(p.trafficClosureDate, p.trafficEndTime), department: p.department, initiator: p.initiator, contacts: p.contacts,
    })),
    summaryFile: d.summary ? {
      fileName: d.summary.fileName,
      resources: d.summary.resources, external: d.summary.external, kpis: d.summary.kpis,
      totals: t, jobs: d.summary.jobs.slice(0, 400),
    } : 'לא הועלה קובץ סיכום דרישות לסופ"ש הזה',
  };
}

export async function askModel(question: string, d: JimmyData, history: ChatMsg[]): Promise<string> {
  const token = await accessToken();
  const res = await fetch('/.netlify/functions/jimmy', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({
      question, context: buildContext(d),
      history: history.filter(m => !m.pending).map(m => ({ role: m.role, text: m.text ?? (m.answer ? [m.answer.intro, ...(m.answer.items ?? []).map(i => `${i.strong} ${i.text ?? i.sub ?? ''}`)].join('\n') : '') })),
    }),
  });
  if (res.status === 503) throw new Error('no_key');
  if (res.status === 404) throw new Error('no_function');
  if (!res.ok) throw new Error(`http_${res.status}`);
  return (await res.json()).text as string;
}

// ── dashboard tour ─────────────────────────────────────────────────────────────
export interface TourStep { card: number; title: string; body: (d: JimmyData) => string; example?: (d: JimmyData) => string | null }

export const TOUR: TourStep[] = [
  { card: 10, title: 'קבצי נתונים',
    body: () => 'מכאן נכנסים נתוני סוף השבוע. מעלים את קובץ האקסל או ה-CSV של סיכום הדרישות (גרירה או לחיצה), והדשבורד קורא ממנו את המשאבים, התפיסות והעבודות. ליד הקובץ רואים מה נקלט ומתי עודכן, ואפשר להחליף אותו או להוריד. מי שאין לו קובץ בפורמט הנכון יכול להוריד תבנית.',
    example: d => d.summary ? `בסופ"ש ${d.weekend.label} נקלט "${d.summary.fileName}" עם ${d.summary.rowCount} שורות.` : `לסופ"ש ${d.weekend.label} עוד לא הועלה קובץ, לכן חלק מהכרטיסים ריקים.` },
  { card: 1, title: 'מדדי סופ"ש',
    body: () => 'חמשת המספרים הראשיים של סוף השבוע: כמה הסדרי תנועה פעילים עכשיו, כמה עבודות, כמה תפיסות, איזה אחוז מהמשאבים מכוסה, וכמה פריטים דורשים טיפול. מספר באדום או בכתום אומר שכדאי להסתכל.',
    example: d => { const t = totals(d.summary); return t?.coverage != null ? `כיסוי המשאבים הוא ${t.coverage}% (${t.actual} מתוך ${t.demand}), ולכן הוא מוצג ${t.coverage >= 90 ? 'בירוק' : 'באדום'}.` : null; } },
  { card: 2, title: 'הסדרי תנועה לפי סטטוס',
    body: () => 'הטבעת מחלקת את הסדרי סוף השבוע לפי סטטוס: כל צבע הוא סטטוס, וגודל הקטע הוא החלק שלו מכלל ההסדרים. מתחת יש מספר ואחוז לכל סטטוס. "ממתין לאישור" ו"בוטל" מגיעים מעמודת ההערה בקובץ, והשאר מחושבים מהתאריכים.',
    example: d => { const c = countBy(d.rows); return `כרגע: ${c.active} פעילים, ${c.ended} הסתיימו ו-${c.no_end} חסרי תאריך, מתוך ${d.rows.length}.`; } },
  { card: 3, title: 'מפה',
    body: () => 'כל הסדר של סוף השבוע מופיע כנקודה בצבע הסטטוס שלו, על רקע התחנות. לחיצה על נקודה פותחת את ההסדר, ו"הגדל מפה" פותח את המפה המלאה עם השכבות והסינון.' },
  { card: 4, title: 'דורש טיפול',
    body: () => 'רשימת מה שצריך לטפל בו לפני סוף השבוע. משולש אדום = חוסר (אין הסדר, או כיסוי משאבים נמוך), שעון = ממתין לאישור, i = נתון חסר או משוער, לוח שנה = הסדר בלי תאריכים. לחיצה על שורה מובילה למקום הרלוונטי.',
    example: d => d.attention[0] ? `לדוגמה: "${d.attention[0].strong} - ${d.attention[0].text}".` : null },
  { card: 5, title: 'ציר זמן - הסדרי תנועה בסופ"ש',
    body: d => `כל שורה היא הסדר תנועה, והפס מראה מתי הוא מתחיל ונגמר לאורך סוף השבוע (הציר מימין לשמאל, מיום ו' בבוקר עד א' בצהריים). ירוק = פעיל, אדום = הסתיים, כתום = טרם החל. הקו האדום האנכי הוא השעה עכשיו (${dayTime(d.now)}). שורה מקווקוות = להסדר אין תאריכים במערכת, או שאין הסדר בכלל וצריך להשלים.`,
    example: d => {
      const ended = d.rows.find(r => r.status === 'ended' && r.arrangement);
      const missing = d.rows.find(r => r.status === 'missing');
      const parts = [];
      if (ended) { const e = arrangementSpan(ended.arrangement!).end; parts.push(`"${(ended.project || ended.arrangement!.title).trim()} - ${ended.location}" אדום כי נגמר ב${e ? dayTime(e) : ''}, לפני הקו.`); }
      if (missing) parts.push(`"${missing.location}" מקווקו ורשום בו "אין הסדר במערכת": הוא מופיע בסיכום הדרישות אבל עוד לא הוזן לו הסדר תנועה.`);
      return parts.length ? `לדוגמה: ${parts.join(' ')}` : null;
    } },
  { card: 6, title: 'סיכום דרישות',
    body: () => 'בצד ימין "חטיבת פיתוח": לכל סוג משאב כמה מקומות צריך לכסות (דרישה), כמה אנשים שובצו (בפועל) והכיסוי. אדם אחד יכול למלא יותר ממקום אחד, ולכן בפועל קטן מהדרישה זה לא חוסר. מתחת "חטיבות נוספות". בצד שמאל הסה"כ: משאבים, תפיסות, מקצרים, כלים ניידים (צהוב = טרם הוזן) וכמות העבודות. "PDF להנהלה" מפיק דף סיכום.',
    example: d => { const r = d.summary?.resources.find(x => x.demand && x.actual != null && x.actual < x.demand); return r ? `לדוגמה: ${r.name} - ${r.demand} מקומות כוסו על ידי ${r.actual} אנשים, כי כל אחד מילא יותר ממקום אחד.` : null; } },
  { card: 8, title: 'עבודות לפי מנהלת',
    body: () => 'כמה עבודות יש לכל מנהלת או אגף בסוף השבוע, לפי גיליון הסופ"ש בקובץ, וטווח התאריכים שלו. אורך הפס הוא הכמות. מנהלת חשמול מוצגת בשתי רמות: שורה ראשית עם הסה"כ ושורה לכל תת-מנהלת (הקמה ותחזוקה). לחיצה על מנהלת או תת-מנהלת פותחת את רשימת העבודות שלה: מיקום, מנה"פ, מהות העבודה והערות.' },
];
