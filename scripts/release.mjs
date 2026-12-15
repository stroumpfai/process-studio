// Builds the release package from dist/ (implementation plan, phases 5 and 6):
//   release/process-studio-<version>/
//     process-studio.html            the tool
//     quick-guide.html, .pdf         the one-page guide, with location and feedback filled in
//     example-invoice-approval.bpmn  a process to start from
//     third-party-licences.txt       the open-source packages in the tool and their licences
//     SHA256SUMS.txt                 to check the copy people use is the one released
// Run with `npm run release` (verifies first). Settings: release.config.json.
//
// A pre-release version (1.0.0-rc.2) makes a pilot package: the guide shows its pilot box,
// and missing settings are warnings. A release version (1.0.0) shows the help box instead,
// and missing settings stop the release.

import { chromium } from 'playwright-core';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LEVELS } from '../src/automation/levels.js';
import { licencesText } from './licences.mjs';

const root = new URL('../', import.meta.url);
const path = (p) => fileURLToPath(new URL(p, root));
const { version } = JSON.parse(readFileSync(path('package.json'), 'utf8'));
const edition = version.includes('-') ? 'pilot' : 'release';
const out = path(`release/process-studio-${version}/`);

const failures = [];
const warnings = [];

// ---------- settings ----------

const configPath = path('release.config.json');
const config = existsSync(configPath) ? JSON.parse(readFileSync(configPath, 'utf8')) : {};
const setting = (key, fallback) => {
  const v = config[key];
  if (!v || /^TODO/i.test(v)) {
    if (edition === 'release') failures.push(`release.config.json: "${key}" must be set for a release.`);
    else warnings.push(`release.config.json: "${key}" is not set; the guide says "${fallback}".`);
    return fallback;
  }
  return v;
};
const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const toolLocation = setting('toolLocation', 'the place your pilot contact gave you');
const feedback = setting('feedback', 'your pilot contact');

// ---------- guide ----------

/** The guide for one edition: keeps its <!-- pilot --> or <!-- release --> blocks, drops the other's. */
function guideFor(which) {
  const other = which === 'pilot' ? 'release' : 'pilot';
  const html = readFileSync(path('docs/quick-guide.html'), 'utf8')
    .replace(new RegExp(`[ \\t]*<!-- ${other} -->[\\s\\S]*?<!-- /${other} -->\\n?`, 'g'), '')
    .replace(new RegExp(`<!-- /?${which} -->(\\n[ \\t]*)?`, 'g'), '')
    .replaceAll('{{VERSION}}', escapeHtml(version))
    .replaceAll('{{TOOL_LOCATION}}', `<strong>${escapeHtml(toolLocation)}</strong>`)
    .replaceAll('{{FEEDBACK}}', `<strong>${escapeHtml(feedback)}</strong>`);
  const left = html.match(/\{\{[A-Z_]+\}\}|<!-- \/?(pilot|release) -->/g);
  if (left) failures.push(`The ${which} guide still has: ${[...new Set(left)].join(', ')}`);
  for (const l of LEVELS) {
    if (!html.includes(l.label)) failures.push(`The guide's level ${l.level} differs from the app: "${l.label}"`);
  }
  return html;
}

// ---------- files ----------

if (!existsSync(path('dist/process-studio.html'))) throw new Error('No build: run npm run build first.');
const tool = readFileSync(path('dist/process-studio.html'), 'utf8');
if (!tool.includes(version)) failures.push(`The build is not version ${version}: run npm run build again.`);

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(out + 'process-studio.html', tool);
writeFileSync(out + 'quick-guide.html', guideFor(edition));
copyFileSync(path('docs/example-invoice-approval.bpmn'), out + 'example-invoice-approval.bpmn');

const browser = await chromium.launch({ channel: process.env.PS_BROWSER || 'msedge' });
try {
  const page = await browser.newPage();

  // The guide as PDF, one page. The other edition's guide must fit too, so the switch from
  // pilot to release holds no surprise; it is only measured, not written.
  const printed = async (file) => {
    await page.goto(pathToFileURL(file).href);
    const pdf = await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true });
    return { pdf, pages: (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length };
  };
  const { pdf, pages } = await printed(out + 'quick-guide.html');
  writeFileSync(out + 'quick-guide.pdf', pdf);
  if (pages !== 1) failures.push(`The guide prints on ${pages} pages, not 1: shorten it.`);

  const otherEdition = edition === 'pilot' ? 'release' : 'pilot';
  const otherFile = path(`release/.quick-guide-${otherEdition}.html`);
  writeFileSync(otherFile, guideFor(otherEdition));
  const other = await printed(otherFile);
  rmSync(otherFile);
  if (other.pages !== 1) failures.push(`The ${otherEdition} guide prints on ${other.pages} pages, not 1: shorten it.`);

  // The licences, exactly as the built tool lists them in About.
  await page.goto(pathToFileURL(out + 'process-studio.html').href);
  await page.waitForFunction(() => window.__processStudio?.licences);
  const licences = await page.evaluate(() => window.__processStudio.licences);
  if (!licences.some((l) => l.name === 'bpmn-js')) failures.push('The built tool lists no licence for bpmn-js.');
  writeFileSync(out + 'third-party-licences.txt', licencesText(licences, `Process Studio ${version}`));
} finally {
  await browser.close();
}

// ---------- checksums ----------

const names = ['process-studio.html', 'quick-guide.html', 'quick-guide.pdf', 'example-invoice-approval.bpmn', 'third-party-licences.txt'];
const sums = names.map((n) => `${createHash('sha256').update(readFileSync(out + n)).digest('hex')}  ${n}`).join('\n') + '\n';
writeFileSync(out + 'SHA256SUMS.txt', sums);

for (const w of warnings) console.warn('release: warning: ' + w);
if (failures.length) {
  for (const f of failures) console.error('release: ' + f);
  process.exit(1);
}
console.log(`release: ${edition} package ${out}`);
console.log(sums.trimEnd().split('\n').map((l) => '  ' + l).join('\n'));
