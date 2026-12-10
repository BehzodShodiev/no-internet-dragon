// Turns the single-file build into the artifact page: one complete document. Its head repeats the wrapper
// the earlier publishing tool added around the page (charset, viewport, base style), so the game renders as
// before, then the title, the claude:search description, the icon and the game's style; the body holds the
// markup and the script.
import fs from 'node:fs';
const [src, out] = process.argv.slice(2);
const html = fs.readFileSync(src, 'utf8');
const between = (s, a, b, from = 0) => {
  const i = s.indexOf(a, from); if (i < 0) throw new Error('missing ' + a);
  const j = s.indexOf(b, i + a.length); if (j < 0) throw new Error('missing ' + b);
  return { start: i, end: j + b.length, inner: s.slice(i + a.length, j) };
};
const title = between(html, '<title>', '</title>').inner;
const icon = html.match(/<link rel="icon"[^>]*>/)[0];
const style = between(html, '<style', '</style>');
const styleTag = html.slice(style.start, style.end);
const scriptOpen = html.indexOf('<script type="module"');
const scriptEnd = html.indexOf('</script>', scriptOpen) + '</script>'.length;
const scriptTag = html.slice(scriptOpen, scriptEnd).replace(/ crossorigin/, '');
const body = between(html, '<body>', '</body>').inner.trim();
if (body.includes('<script')) throw new Error('unexpected script in body');
const search = html.match(/<meta name="claude:search"[^>]*>/)?.[0];
if (!search) throw new Error('missing <meta name="claude:search"> in index.html');
const base = ':root{color-scheme:light;box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}html{scroll-padding-top:env(safe-area-inset-top,0px)}body{margin:0;padding:0;font:14px -apple-system,BlinkMacSystemFont,sans-serif;background:#fff;color:#000}img{max-width:100%}[hidden]:not([hidden=until-found i]){display:none!important}';
const page = [
  '<!DOCTYPE html>',
  '<html lang="en"><head>',
  '<meta charset="utf-8">',
  '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">',
  `<title>${title}</title>`,
  search,
  '<meta name="theme-color" content="#0b0c0e">',
  icon,
  `<style>${base}</style>`,
  styleTag,
  '</head><body>',
  body,
  scriptTag,
  '</body></html>',
  '',
].join('\n');
fs.writeFileSync(out, page);
console.log(`wrote ${out}: ${(page.length / 1024).toFixed(0)} KB, a complete document titled "${title}"`);
