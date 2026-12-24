// Scrive in index.html gli indirizzi con versione (?v=hash) di moduli e stile: la cache non può mescolare versioni diverse.
// Da eseguire dopo ogni modifica: npm run stamp. Il test "versioni" fallisce se manca.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url), read = (f) => readFileSync(new URL(f, root));
export function stamped() {
  const files = [...readdirSync(new URL('js/', root)).filter((f) => f.endsWith('.js')).sort().map((f) => `js/${f}`), 'vendor/three.min.js'];
  const v = (f) => `./${f}?v=${createHash('sha256').update(read(f)).digest('hex').slice(0, 10)}`;
  const map = JSON.stringify({ imports: Object.fromEntries(files.map((f) => [`./${f}`, v(f)])) }, null, 1);
  return read('index.html').toString()
    .replace(/<script type="importmap">[\s\S]*?<\/script>/, () => `<script type="importmap">${map}</script>`)
    .replace(/href="[^"]*style\.css[^"]*"/, `href="${v('style.css')}"`)
    .replace(/<link rel="modulepreload"[^>]*>/, `<link rel="modulepreload" href="${v('vendor/three.min.js')}">`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(new URL('index.html', root), stamped());
