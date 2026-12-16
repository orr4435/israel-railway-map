import { Weekend } from './weekend';
import { WeekendSummary, totals, isCovered, coverageNote, deptStats } from './weekendData';
import { WeekendRow, AttentionItem, ROW_STATUS, countBy, ROW_STATUS_ORDER } from './weekendModel';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/**
 * Opens a print-ready weekend summary in a new window. The browser's print dialog saves it as PDF
 * (on phones: Share → Print → PDF), which is what "שליחת PDF להנהלה" needs.
 */
export function printWeekendSummary(w: Weekend, rows: WeekendRow[], attention: AttentionItem[], s?: WeekendSummary) {
  const t = totals(s);
  const counts = countBy(rows);
  const win = window.open('', '_blank');
  if (!win) { alert('הדפדפן חסם את החלון. יש לאפשר חלונות קופצים לאתר.'); return; }
  const kpi = (v: unknown, l: string) => `<div class="kpi"><b>${esc(v)}</b><span>${esc(l)}</span></div>`;
  const html = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><title>סיכום סופ"ש ${esc(w.fullLabel)}</title>
<style>
  body{font-family:Arial,'Segoe UI',sans-serif;color:#111;margin:24px;font-size:13px}
  h1{font-size:20px;margin:0 0 2px}.sub{color:#666;margin-bottom:16px}
  h2{font-size:15px;margin:18px 0 6px;border-bottom:2px solid #16244a;padding-bottom:3px}
  .kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}.kpi{border:1px solid #ddd;border-radius:8px;padding:8px}
  .kpi b{display:block;font-size:20px}.kpi span{color:#555;font-size:12px}
  table{width:100%;border-collapse:collapse}th,td{text-align:right;padding:4px 6px;border-bottom:1px solid #eee}th{background:#f3f4f6;font-size:12px}
  .neg{color:#b91c1c;font-weight:bold}.pos{color:#15803d;font-weight:bold}.dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-left:4px}
  ul{margin:0;padding-right:18px}li{margin:2px 0}
  @media print{body{margin:12mm}}
</style></head><body>
<h1>סיכום סופ"ש ${esc(w.fullLabel)}</h1>
<div class="sub">VONOMAP · הופק ${esc(new Date().toLocaleString('he-IL'))}${s ? ` · מקור: ${esc(s.fileName)}` : ''}</div>
<div class="kpis">
  ${kpi(counts.active, 'הסדרי תנועה פעילים')}
  ${kpi(t?.jobs ?? '—', 'עבודות בסופ"ש')}
  ${kpi(s?.kpis.captures?.value ?? '—', 'תפיסות')}
  ${kpi(t?.coverage != null ? `${t.coverage}%` : '—', 'כיסוי דרישות')}
</div>
${s?.resources.length ? `<h2>${esc(s.resourcesTitle ?? 'משאבים')} - דרישה מול בפועל</h2><table><tr><th>סוג משאב</th><th>דרישה</th><th>בפועל</th><th>כיסוי</th></tr>
${s.resources.map(r => `<tr><td>${esc(r.name)}</td><td>${r.demand ?? '-'}</td><td>${r.actual ?? '-'}</td><td class="${isCovered(r) ? 'pos' : 'neg'}">${isCovered(r) ? `✓ מלא ${esc(coverageNote(r))}` : esc(r.coverage ?? '')}</td></tr>`).join('')}
</table>` : ''}
${(s?.extraResources ?? []).map(g => `<h2>${esc(g.title)}</h2><table><tr><th>סוג משאב</th><th>בפועל</th></tr>${g.rows.map(r => `<tr><td>${esc(r.name)}</td><td>${r.actual ?? '-'}</td></tr>`).join('')}</table>`).join('')}
${s && deptStats(s).length ? `<h2>עבודות לפי מנהלת / אגף${s.period ? ` (${esc(s.period)})` : ''}</h2><table><tr><th>מנהלת / אגף</th><th>עבודות</th></tr>
${deptStats(s).map(d => `<tr><td><b>${esc(d.dept)}</b>${d.subs.map(x => `<br>&nbsp;&nbsp;└ ${esc(x.name)} - ${x.count}`).join('')}</td><td>${d.total}</td></tr>`).join('')}</table>` : ''}
<h2>הסדרי תנועה (${rows.length})</h2>
<p>${ROW_STATUS_ORDER.filter(st => counts[st]).map(st => `<span class="dot" style="background:${ROW_STATUS[st].color}"></span>${ROW_STATUS[st].label} ${counts[st]}`).join(' &nbsp; ')}</p>
<table><tr><th>מיקום</th><th>הסדר</th><th>סוג</th><th>סטטוס</th></tr>
${rows.map(r => `<tr><td>${esc(r.location)}</td><td>${esc(r.arrangement?.title.trim() ?? r.project ?? '')}</td><td>${esc(r.kind ?? '')}</td><td>${esc(ROW_STATUS[r.status].label)}</td></tr>`).join('')}
</table>
${attention.length ? `<h2>דורש טיפול (${attention.length})</h2><ul>${attention.map(a => `<li><b>${esc(a.strong)}</b> - ${esc(a.text)}</li>`).join('')}</ul>` : ''}
<script>setTimeout(function(){window.print()},300)</script>
</body></html>`;
  win.document.open(); win.document.write(html); win.document.close();
}
