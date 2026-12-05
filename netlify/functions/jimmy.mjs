// ג'ימי - the site's AI assistant. Answers questions about the selected weekend from the data the page sends.
// Needs the ANTHROPIC_API_KEY environment variable on Netlify (Site settings → Environment variables).
import Anthropic from '@anthropic-ai/sdk';

const SYSTEM = `אתה ג'ימי, העוזר של אתר VONOMAP (מפת תחנות הרכבת והסדרי התנועה של רכבת ישראל).
אתה עונה לצוות שמתאם עבודות סוף שבוע: הסדרי תנועה, משאבים (ממונה, משגיחים, מלווה פעולות קיצור), תפיסות, מקצרים ועבודות לפי מנהלת.

כללים:
- ענה בעברית, קצר וברור: משפט פתיחה ואחריו רשימה קצרה אם צריך. בלי כותרות ובלי טבלאות.
- הסתמך רק על הנתונים ב-<data>. אם הנתון לא שם, אמור שאין אותו במערכת ואל תנחש.
- "דרישה" = כמה נדרש לפי סיכום הדרישות; "בפועל" = כמה שובץ; פער שלילי = חוסר.
- "תפיסות" = מספר תפיסות המסילה (חלונות עבודה) בסוף השבוע. "מקצרים" = מקצרים להתקנה.
- סטטוס הסדר מחושב מהתאריכים: פעיל, טרם החל, הסתיים, חסר תאריך; ומהקובץ: ממתין לאישור, בוטל, לא קיים במערכת.
- בסוף התשובה כתוב שורה אחת: "מקור: ..." עם שם הנתון (למשל: סיכום הדרישות, לשונית הסדרי תנועה, ציר הזמן בדשבורד).`;

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// Same project and publishable key as the site (src/lib/db.ts); access is decided by the user's token.
const SB_URL = process.env.VITE_SUPABASE_URL || 'https://ldvptjhoswthnodevknt.supabase.co';
const SB_KEY = process.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_zin7isT-7qftVTIPVBfg3w_WJHn8X9F';

/** True when the bearer token belongs to a user on the site's users list (public.is_member). */
async function isMember(req) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return false;
  const headers = { apikey: SB_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  try {
    const r = await fetch(`${SB_URL}/rest/v1/rpc/is_member`, { method: 'POST', headers, body: '{}' });
    if (r.ok) return (await r.json()) === true;
    if (r.status !== 404) return false;
    // before supabase/setup_private.sql: any valid signed-in user
    const u = await fetch(`${SB_URL}/auth/v1/user`, { headers });
    return u.ok;
  } catch { return false; }
}

export default async (req) => {
  if (req.method === 'OPTIONS') return new Response('', { status: 204, headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'method' });
  if (!(await isMember(req))) return json(401, { error: 'auth' });
  if (!process.env.ANTHROPIC_API_KEY) return json(503, { error: 'no_key' });

  let body;
  try { body = await req.json(); } catch { return json(400, { error: 'bad_json' }); }
  const question = String(body?.question ?? '').slice(0, 1000).trim();
  const context = JSON.stringify(body?.context ?? {}).slice(0, 60000);
  const history = Array.isArray(body?.history) ? body.history.slice(-8) : [];
  if (!question) return json(400, { error: 'empty' });

  const messages = [
    ...history
      .filter(m => (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text.trim())
      .map(m => ({ role: m.role, content: m.text.slice(0, 4000) })),
    { role: 'user', content: `<data>\n${context}\n</data>\n\n${question}` },
  ];
  // the conversation must start with a user turn
  while (messages.length && messages[0].role !== 'user') messages.shift();

  const client = new Anthropic();
  try {
    const res = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 4000,
      system: SYSTEM,
      output_config: { effort: 'low' },          // short chat answers
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',                       // on a safety decline, the API retries on a fallback model
      messages,
    });
    if (res.stop_reason === 'refusal') return json(200, { text: 'לא אוכל לענות על השאלה הזו. אפשר לנסח אותה אחרת?' });
    const text = res.content.filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
    return json(200, { text: text || 'לא התקבלה תשובה.' });
  } catch (e) {
    const status = e instanceof Anthropic.RateLimitError ? 429 : e instanceof Anthropic.APIError ? 502 : 500;
    console.error('jimmy error', e?.status, e?.message);
    return json(status, { error: 'upstream' });
  }
};

// served at /.netlify/functions/jimmy
