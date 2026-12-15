// Checks the build is one self-contained HTML file (gate G1, design.md §4).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { CSP } from '../vite.config.js';

const DIST = new URL('../dist/', import.meta.url);
const NAME = 'process-studio.html';

const failures = [];
const fail = (msg) => failures.push(msg);

const files = readdirSync(DIST);
if (files.length !== 1 || files[0] !== NAME) fail(`dist/ should hold only ${NAME}, found: ${files.join(', ')}`);

const html = readFileSync(new URL(NAME, DIST), 'utf8');
const size = statSync(new URL(NAME, DIST)).size;

// Nothing loaded from elsewhere.
const external = [
  [/<script[^>]+\bsrc=/i, 'a <script src>'],
  [/<link[^>]+rel=["']?(stylesheet|preload|modulepreload|icon)/i, 'a <link> to a resource'],
  [/<(img|iframe|embed|object|source|audio|video)[^>]+\bsrc=["']?(https?:)?\/\//i, 'an element loading from a URL'],
  [/@import\s+(url\()?["']?(https?:)?\/\//i, 'a CSS @import from a URL'],
  [/url\(\s*["']?(https?:)?\/\//i, 'a CSS url() from a URL']
];
for (const [re, what] of external) {
  const m = html.match(re);
  if (m) fail(`Found ${what}: ${html.slice(m.index, m.index + 120)}`);
}

// CSP present and exactly the one in vite.config.js.
const csp = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
if (!csp) fail('No Content-Security-Policy meta tag');
else if (csp[1] !== CSP) fail(`CSP differs from vite.config.js: ${csp[1]}`);
else if (html.indexOf(csp[0]) > html.search(/<script/i)) fail('The CSP meta tag must come before the first script');

// The bpmn.io watermark must stay (bpmn.io license).
if (!html.includes('bjs-powered-by')) fail('The bpmn.io watermark code is missing');

// The licence list for the About dialog (design.md §4) is filled in.
if (html.includes('__PS_LICENCES__')) fail('The licence list placeholder was not replaced');
if (!html.includes('\\"name\\":\\"bpmn-js\\"') || !html.includes('bpmn.io License')) fail('The licence list misses bpmn-js and its licence');

// Leftovers from the dev setup.
if (html.includes('/src/main.js')) fail('The build still references /src/main.js');
if (html.includes('<!-- CSP -->')) fail('The CSP placeholder was not replaced');

const mb = (size / 1024 / 1024).toFixed(2);
if (size > 1.5 * 1024 * 1024) fail(`File is ${mb} MB, above the 1.5 MB budget (implementation-plan.md, G1)`);

if (failures.length) {
  console.error(`check-build: ${failures.length} problem(s) in dist/${NAME}`);
  for (const f of failures) console.error('  - ' + f);
  process.exit(1);
}
console.log(`check-build: dist/${NAME} OK (${mb} MB, single file, CSP set, no external resources, licences listed)`);
