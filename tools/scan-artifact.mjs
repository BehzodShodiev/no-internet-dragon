// Checks an artifact page before publishing: nothing the claude.ai sandbox would block (external URLs,
// network APIs, service workers), one complete document with its claude:search description, and the gzip
// size within budget.
//   node tools/scan-artifact.mjs <page.html> [--gzip-kb 400]
// Exit 1 if any check fails.
import fs from 'node:fs';
import zlib from 'node:zlib';

const file = process.argv[2];
const budget = Number(process.argv[process.argv.indexOf('--gzip-kb') + 1]) || 400;
if (!file) { console.log('usage: node tools/scan-artifact.mjs <page.html> [--gzip-kb 400]'); process.exit(1); }
const s = fs.readFileSync(file, 'utf8');
const si = s.indexOf('<script type="module"');
// the document's own tags, before the game script (whose code may mention tag names in strings)
const head = s.slice(0, si);
const tag = (re) => (head.match(re) || []).length;
const doc = /^<!DOCTYPE html>\s*<html[\s>]/i.test(s) && tag(/<!doctype/gi) === 1 && tag(/<html[\s>]/gi) === 1 && tag(/<head>/gi) === 1 && tag(/<body>/gi) === 1 && /<\/body>\s*<\/html>\s*$/i.test(s);
// the game's own address may stand in it once, as text to copy (src/game/Share.js); it is never loaded
const OWN = 'https://claude.ai/artifact/38LU4dJei24uvhwcSq25td';
const own = s.split(OWN).length - 1;
const hosts = {};
for (const m of s.replace(OWN, '').matchAll(/https?:\/\/([a-z0-9.-]+)/gi)) hosts[m[1]] = (hosts[m[1]] || 0) + 1;
const allowedHosts = ['www.w3.org']; // XML namespaces, never fetched
const external = Object.keys(hosts).filter((h) => !allowedHosts.includes(h));
const count = (re) => (s.match(re) || []).length;
const apis = { fetch: count(/\bfetch\(/g), xhr: count(/XMLHttpRequest/g), ws: count(/new WebSocket/g), swRegister: count(/serviceWorker\.register/g), importScripts: count(/importScripts/g), srcHttp: count(/src=["']https?:/g), cssUrlHttp: count(/url\(["']?https?:/g) };
const gz = zlib.gzipSync(Buffer.from(s)).length;
const checks = [
  ['one complete document', doc, doc ? 'doctype, html, head, body' : 'missing or repeated document tags'],
  ['claude:search description', /<meta name="claude:search" content="[^"]{40,600}"/.test(head), 'in the head'],
  ['no external hosts', external.length === 0, external.join(', ') || `none${own ? ", but the game's own link as text" : ''}`],
  ['no network APIs', Object.values(apis).every((v) => v === 0), JSON.stringify(apis)],
  [`gzip within ${budget} KB`, gz <= budget * 1024, `${(gz / 1024).toFixed(1)} KB gzip, ${(s.length / 1024).toFixed(0)} KB raw`],
];
let fail = 0;
for (const [name, ok, detail] of checks) {
  if (!ok) fail++;
  console.log(`${ok ? 'pass' : 'FAIL'}  ${name} · ${detail}`);
}
process.exit(fail ? 1 : 0);
