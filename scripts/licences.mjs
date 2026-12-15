// The third-party packages bundled into the build, with their licences (design.md §4).
// Used by the build (vite.config.js), which puts the list into the About dialog, and by the
// unit tests. Only Node built-ins here: vite.config.js imports this file.

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const NOTICE_FILE = /^(licen[cs]e|copying|notice)([.-].*)?$/i;

/** The package a module id belongs to, or null for the app's own modules. */
export function packageOf(id) {
  const path = String(id).replace(/\\/g, '/').replace(/^\0/, '').split('?')[0];
  const marker = '/node_modules/';
  const i = path.lastIndexOf(marker);
  if (i < 0) return null;
  const parts = path.slice(i + marker.length).split('/');
  const name = parts[0].startsWith('@') ? `${parts[0]}/${parts[1]}` : parts[0];
  if (!name || name === '.vite') return null;
  return { name, dir: path.slice(0, i + marker.length) + name };
}

/** The licence name to show: the SPDX id, or what the text says when the field points to it. */
export function licenceName(field, text) {
  const list = Array.isArray(field) ? field : [field];
  const names = list.filter(Boolean).map((l) => (typeof l === 'string' ? l : l.type)).filter(Boolean);
  const name = names.join(' OR ');
  if (!name || /^SEE LICEN[CS]E/i.test(name)) {
    if (/bpmn\.io/i.test(text)) return 'bpmn.io License';
    return 'See licence text';
  }
  return name;
}

/** Reads one package's name, version, licence and licence text from its folder. */
export function readPackage(dir) {
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const files = readdirSync(dir).filter((f) => NOTICE_FILE.test(f)).sort((a, b) => {
    // LICENSE first, then NOTICE and others.
    const rank = (f) => (/^licen/i.test(f) ? 0 : 1);
    return rank(a) - rank(b) || a.localeCompare(b);
  });
  const text = files
    .map((f) => readFileSync(join(dir, f), 'utf8').replace(/\r\n/g, '\n').trim())
    .join('\n\n');
  return {
    name: pkg.name,
    version: pkg.version,
    licence: licenceName(pkg.license ?? pkg.licenses, text),
    text
  };
}

/**
 * The packages of the given module ids, sorted by name, each with its licence.
 * Throws if a package has neither a licence field nor a licence file.
 */
export function collectLicences(moduleIds) {
  const byDir = new Map();
  for (const id of moduleIds) {
    const p = packageOf(id);
    if (p && !byDir.has(p.dir) && existsSync(join(p.dir, 'package.json'))) byDir.set(p.dir, p);
  }
  const seen = new Set();
  const list = [];
  for (const { dir } of byDir.values()) {
    const entry = readPackage(dir);
    const key = `${entry.name}@${entry.version}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (!entry.text && entry.licence === 'See licence text') {
      throw new Error(`${key} has no licence field and no licence file`);
    }
    list.push(entry);
  }
  return list.sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
}

/** The list as a plain-text file, for the release package. */
export function licencesText(list, product) {
  const line = '='.repeat(72);
  const head = `${product} includes the following open-source packages.\n`;
  const index = list.map((l) => `  ${l.name} ${l.version} (${l.licence})`).join('\n');
  const texts = list
    .map((l) => `${line}\n${l.name} ${l.version}: ${l.licence}\n${line}\n\n${l.text || `Licensed under ${l.licence}.`}\n`)
    .join('\n');
  return `${head}\n${index}\n\n${texts}`;
}
