import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { readFileSync, renameSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { collectLicences } from './scripts/licences.mjs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const bpmnJs = JSON.parse(readFileSync(new URL('./node_modules/bpmn-js/package.json', import.meta.url), 'utf8'));

// Blocks every network fetch. 'unsafe-inline' is unavoidable for a single file (design.md §4).
// Only injected into the build: the dev server needs network access for hot reload.
export const CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  'img-src data: blob:',
  'font-src data:',
  "connect-src 'none'",
  "base-uri 'none'",
  "form-action 'none'"
].join('; ');

const OUT_DIR = 'dist';
const OUT_NAME = 'process-studio.html';

function cspPlugin() {
  return {
    name: 'process-studio-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        '<!-- CSP -->',
        `<meta http-equiv="Content-Security-Policy" content="${CSP}">`
      );
    }
  };
}

// bpmn-embedded.css starts with an EOT/SVG @font-face for IE and old Safari. Chromium uses the
// second, embedded WOFF/TTF one; the first would add an SVG file next to the HTML.
function dropLegacyFontPlugin() {
  return {
    name: 'process-studio-drop-legacy-font',
    enforce: 'pre',
    transform(code, id) {
      if (!id.replace(/\\/g, '/').includes('bpmn-font/css/bpmn-embedded.css')) return null;
      const out = code.replace(/@font-face\s*\{[^}]*\.eot\?[^}]*\}/, '');
      if (out === code) this.error('bpmn-embedded.css changed: legacy @font-face not found');
      return { code: out, map: null };
    }
  };
}

// The About dialog lists the bundled packages with their licences (design.md §4). The list is
// only known once the build has read every module, so the code holds a placeholder that is
// replaced here, after minification.
const LICENCES_TOKEN = '__PS_LICENCES__';

function licencesPlugin() {
  return {
    name: 'process-studio-licences',
    apply: 'build',
    generateBundle(_, bundle) {
      const list = collectLicences([...this.getModuleIds()]);
      if (!list.some((l) => l.name === 'bpmn-js')) this.error('Licences: bpmn-js not found among the bundled modules');
      const literal = JSON.stringify(JSON.stringify(list));
      const token = new RegExp(`(["'\`])${LICENCES_TOKEN}\\1`, 'g');
      let found = 0;
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue;
        chunk.code = chunk.code.replace(token, () => {
          found += 1;
          return literal;
        });
      }
      if (found !== 1) this.error(`Licences: expected the placeholder once in the bundle, found it ${found} times`);
    }
  };
}

function renamePlugin() {
  return {
    name: 'process-studio-rename',
    apply: 'build',
    closeBundle() {
      const from = resolve(OUT_DIR, 'index.html');
      if (existsSync(from)) renameSync(from, resolve(OUT_DIR, OUT_NAME));
    }
  };
}

export default defineConfig(({ command }) => ({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BPMN_JS_VERSION__: JSON.stringify(bpmnJs.version),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 10)),
    // A JSON string; the dev server has no list.
    __LICENCES__: JSON.stringify(command === 'build' ? LICENCES_TOKEN : '[]')
  },
  plugins: [dropLegacyFontPlugin(), cspPlugin(), licencesPlugin(), viteSingleFile(), renamePlugin()],
  build: {
    outDir: OUT_DIR,
    emptyOutDir: true,
    target: 'es2022',
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
    chunkSizeWarningLimit: 2000
  },
  test: {
    include: ['test/unit/**/*.test.js'],
    environment: 'node'
  }
}));
