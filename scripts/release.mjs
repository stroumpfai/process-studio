// Builds the pilot / release package from dist/ (implementation plan, phases 5 and 6):
//   release/process-studio-<version>/
//     process-studio.html            the tool
//     quick-guide.html, .pdf         the one-page guide, with location and feedback filled in
//     example-invoice-approval.bpmn  a process to start from
//     SHA256SUMS.txt                 to check the copy people use is the one released
// Run with `npm run release` (verifies first). Settings: pilot/pilot.config.json.

import { chromium } from 'playwright-core';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LEVELS } from '../src/automation/levels.js';

const root = new URL('../', import.meta.url);
const path = (p) => fileURLToPath(new URL(p, root));
const { version } = JSON.parse(readFileSync(path('package.json'), 'utf8'));
const out = path(`release/process-studio-${version}/`);

const failures = [];
const warnings = [];

// ---------- settings ----------

const configPath = path('pilot/pilot.config.json');
const config = existsSync(configPath) ? JSON.parse(readFileSync(configPath, 'utf8')) : {};
const setting = (key, fallback) => {
  const v = config[key];
  if (!v || /^TODO/i.test(v)) {
    warnings.push(`pilot/pilot.config.json: "${key}" is not set; the guide says "${fallback}".`);
    return fallback;
  }
  return v;
};
const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const toolLocation = setting('toolLocation', 'the place your pilot contact gave you');
const feedback = setting('feedback', 'your pilot contact');

// ---------- files ----------

if (!existsSync(path('dist/process-studio.html'))) throw new Error('No build: run npm run build first.');
const tool = readFileSync(path('dist/process-studio.html'), 'utf8');
if (!tool.includes(version)) failures.push(`The build is not version ${version}: run npm run build again.`);

let guide = readFileSync(path('pilot/guide.html'), 'utf8')
  .replaceAll('{{VERSION}}', escapeHtml(version))
  .replaceAll('{{TOOL_LOCATION}}', `<strong>${escapeHtml(toolLocation)}</strong>`)
  .replaceAll('{{FEEDBACK}}', `<strong>${escapeHtml(feedback)}</strong>`);
const left = guide.match(/\{\{[A-Z_]+\}\}/g);
if (left) failures.push('Guide placeholders not filled: ' + left.join(', '));
for (const l of LEVELS) {
  if (!guide.includes(l.label)) failures.push(`The guide's level ${l.level} differs from the app: "${l.label}"`);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(out + 'process-studio.html', tool);
writeFileSync(out + 'quick-guide.html', guide);
copyFileSync(path('pilot/example-invoice-approval.bpmn'), out + 'example-invoice-approval.bpmn');

// ---------- guide as PDF, one page ----------

const browser = await chromium.launch({ channel: process.env.PS_BROWSER || 'msedge' });
try {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(out + 'quick-guide.html').href);
  const pdf = await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true });
  writeFileSync(out + 'quick-guide.pdf', pdf);
  const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
  if (pages !== 1) failures.push(`The guide prints on ${pages} pages, not 1: shorten it.`);
} finally {
  await browser.close();
}

// ---------- checksums ----------

const names = ['process-studio.html', 'quick-guide.html', 'quick-guide.pdf', 'example-invoice-approval.bpmn'];
const sums = names.map((n) => `${createHash('sha256').update(readFileSync(out + n)).digest('hex')}  ${n}`).join('\n') + '\n';
writeFileSync(out + 'SHA256SUMS.txt', sums);

for (const w of warnings) console.warn('release: warning: ' + w);
if (failures.length) {
  for (const f of failures) console.error('release: ' + f);
  process.exit(1);
}
console.log(`release: ${out}`);
console.log(sums.trimEnd().split('\n').map((l) => '  ' + l).join('\n'));
