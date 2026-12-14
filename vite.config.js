import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { readFileSync, renameSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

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

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BPMN_JS_VERSION__: JSON.stringify(bpmnJs.version),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 10))
  },
  plugins: [dropLegacyFontPlugin(), cspPlugin(), viteSingleFile(), renamePlugin()],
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
});
