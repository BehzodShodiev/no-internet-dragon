// Do people come back? The numbers of the plan's last table, from a saved copy of the `scores` rows (one JSON object per
// line, as the artifact server's db_list writes with as_file). Prints totals only: no ids, no names.
//   node tools/players.mjs <rows.txt> [--since 2026-12-24]      (--since: only those who played on or after that day)
import fs from 'node:fs';

const file = process.argv[2], at = process.argv.indexOf('--since');
if (!file) { console.log('usage: node tools/players.mjs <rows.txt> [--since YYYY-MM-DD]'); process.exit(1); }
const since = at > 0 ? Date.parse(process.argv[at + 1]) / 864e5 : 0;
if (Number.isNaN(since)) { console.log('--since needs a date like 2026-12-24'); process.exit(1); }

const rows = fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.trim().startsWith('{')).map((l) => JSON.parse(l)).filter((o) => o.id && o.data);
const all = rows.map((o) => ({ st: o.data.progress?.stats || null, unlocked: o.data.progress?.unlocked || [], week: o.data.week, last: Math.max(o.data.progress?.stats?.lastDay || 0, Math.floor((Number(o.data.at) || 0) / 864e5)) }));
const list = all.filter((p) => p.last >= since);
const known = list.filter((p) => p.st);
const median = (a) => { a = [...a].sort((x, y) => x - y); return a.length ? (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2 : 0; };
const share = (f, of = known) => { const n = of.filter(f).length; return `${n} of ${of.length}${of.length ? ` (${Math.round((100 * n) / of.length)}%)` : ''}`; };
const num = (k) => (p) => Number(p.st[k]) || 0;
// (the days are counted since v60; before that nobody has any)
const dated = known.filter((p) => num('days')(p) > 0);

console.log(`players: ${list.length}${since ? ` who played since ${process.argv[at + 1]}, of ${all.length}` : ''}; ${known.length} with saved stats`);
console.log(`runs per player, median            ${median(known.map(num('runs')))}          target 15`);
console.log(`have beaten a boss                 ${share((p) => num('gunships')(p) > 0)}   target at least half`);
console.log(`have unlocked a monster            ${share((p) => p.unlocked.some((id) => id !== 'kaiju'))}   target three quarters`);
console.log(`played on 3 or more days           ${share((p) => num('days')(p) >= 3, dated)} of those with counted days   target a third`);
console.log(`Wild Runs per player, median       ${median(known.map(num('wildRuns')))}`);
console.log(`minutes played, median             ${Math.round(median(dated.map(num('playS'))) / 60)}`);
console.log(`took part in a Colossus            ${share((p) => Number(p.week?.d) > 0 || Number(p.week?.pd) > 0, list)}`);
const today = Math.floor(Date.now() / 864e5);
for (const n of [7, 14]) console.log(`played in the last ${String(n).padEnd(2)} days          ${share((p) => p.last > today - n, all)}`);
