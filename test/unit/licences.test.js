import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { collectLicences, licenceName, licencesText, packageOf } from '../../scripts/licences.mjs';

const nm = fileURLToPath(new URL('../../node_modules/', import.meta.url)).replace(/\\/g, '/');

describe('packageOf', () => {
  it('finds the package of a module path, Windows or not, scoped or not', () => {
    expect(packageOf('C:\\work\\node_modules\\bpmn-js\\lib\\Modeler.js')).toEqual({ name: 'bpmn-js', dir: 'C:/work/node_modules/bpmn-js' });
    expect(packageOf('/w/node_modules/@bpmn-io/diagram-js-ui/dist/index.js?x=1').name).toBe('@bpmn-io/diagram-js-ui');
    expect(packageOf('/w/node_modules/a/node_modules/b/index.js')).toEqual({ name: 'b', dir: '/w/node_modules/a/node_modules/b' });
  });

  it('ignores the app\'s own modules and Vite helpers', () => {
    expect(packageOf('/w/src/main.js')).toBeNull();
    expect(packageOf('\0vite/preload-helper.js')).toBeNull();
    expect(packageOf('/w/node_modules/.vite/deps/x.js')).toBeNull();
  });
});

describe('licenceName', () => {
  it('uses the SPDX field, in its old forms too', () => {
    expect(licenceName('MIT', '')).toBe('MIT');
    expect(licenceName({ type: 'ISC' }, '')).toBe('ISC');
    expect(licenceName([{ type: 'MIT' }, { type: 'Apache-2.0' }], '')).toBe('MIT OR Apache-2.0');
  });

  it('names the bpmn.io license when the field points to the file', () => {
    expect(licenceName('SEE LICENSE IN LICENSE', 'Copyright Camunda ... bpmn.io project watermark')).toBe('bpmn.io License');
    expect(licenceName('SEE LICENSE IN LICENSE', 'Some text')).toBe('See licence text');
  });
});

describe('collectLicences', () => {
  const ids = [
    `${nm}bpmn-js/lib/Modeler.js`,
    `${nm}bpmn-js/lib/util/ModelUtil.js`,
    `${nm}@bpmn-io/diagram-js-ui/dist/index.js`,
    `${nm}path-intersection/intersect.js`,
    '/w/src/main.js'
  ];
  const list = collectLicences(ids);

  it('lists each package once, sorted, with version, licence and text', () => {
    expect(list.map((l) => l.name)).toEqual(['@bpmn-io/diagram-js-ui', 'bpmn-js', 'path-intersection']);
    const bpmnJs = list.find((l) => l.name === 'bpmn-js');
    expect(bpmnJs.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(bpmnJs.licence).toBe('bpmn.io License');
    expect(bpmnJs.text).toContain('Camunda Services GmbH');
  });

  it('adds NOTICE files after the licence', () => {
    const pi = list.find((l) => l.name === 'path-intersection');
    expect(pi.licence).toBe('MIT');
    expect(pi.text.indexOf('Permission is hereby granted')).toBeLessThan(pi.text.indexOf('Snap.svg'));
  });

  it('writes a text file with an index and every licence', () => {
    const text = licencesText(list, 'Process Studio 1.0.0');
    expect(text).toContain('  bpmn-js ');
    expect(text.match(/^=+$/gm).length).toBe(2 * list.length);
    expect(text).toContain('Camunda Services GmbH');
  });
});
