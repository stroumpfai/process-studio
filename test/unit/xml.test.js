// The XML layer bpmn-js uses (bpmn-moddle): our template is valid, and other tools' extensions survive.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { BpmnModdle } from 'bpmn-moddle';
import { newProcessXml } from '../../src/templates/newProcess.js';
import automation from '../../src/automation/automation.json';

const fixture = readFileSync(new URL('../fixtures/camunda-modeler.bpmn', import.meta.url), 'utf8');

describe('new-process template', () => {
  it('parses without warnings', async () => {
    const { rootElement, warnings } = await new BpmnModdle().fromXML(newProcessXml('Invoice approval'));
    expect(warnings).toEqual([]);
    const participant = rootElement.rootElements.find((e) => e.$type === 'bpmn:Collaboration').participants[0];
    expect(participant.name).toBe('Invoice approval');
  });

  it('has a role lane and an AI lane', async () => {
    const { rootElement } = await new BpmnModdle().fromXML(newProcessXml());
    const process = rootElement.rootElements.find((e) => e.$type === 'bpmn:Process');
    expect(process.laneSets[0].lanes.map((l) => l.name)).toEqual(['Role', 'AI agent']);
  });

  it('escapes the process name', async () => {
    const { rootElement, warnings } = await new BpmnModdle().fromXML(newProcessXml('R&D <"pilot">'));
    expect(warnings).toEqual([]);
    const participant = rootElement.rootElements.find((e) => e.$type === 'bpmn:Collaboration').participants[0];
    expect(participant.name).toBe('R&D <"pilot">');
  });
});

describe('round trip of a Camunda Modeler file', () => {
  it('keeps camunda: attributes and extension elements', async () => {
    const moddle = new BpmnModdle();
    const { rootElement } = await moddle.fromXML(fixture);
    const { xml } = await moddle.toXML(rootElement, { format: true });

    expect(xml).toContain('camunda:assignee="demo"');
    expect(xml).toContain('camunda:candidateGroups="accounting"');
    expect(xml).toContain('camunda:historyTimeToLive="180"');
    expect(xml).toContain('<camunda:inputParameter name="threshold">5000</camunda:inputParameter>');
    expect(xml).toContain('<camunda:property name="sla" value="2d" />');
    expect(xml).toContain('modeler:executionPlatform="Camunda Platform"');
    expect(xml).toContain('<bpmn:documentation>Check amount, supplier and order number.</bpmn:documentation>');
    expect(xml).toContain('${approved}');
  });
});

describe('automation extension (design.md §5)', () => {
  const withAuto = () => new BpmnModdle({ auto: automation });
  const task = (attrs) => `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:auto="urn:process-studio:automation:1.0" id="D" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="P"><bpmn:task id="T" ${attrs} /><bpmn:exclusiveGateway id="G" /></bpmn:process>
</bpmn:definitions>`;
  const find = (root, id) => root.rootElements[0].flowElements.find((e) => e.id === id);

  it('reads the AI lane of the template', async () => {
    const { rootElement, warnings } = await withAuto().fromXML(newProcessXml());
    expect(warnings).toEqual([]);
    const lanes = rootElement.rootElements.find((e) => e.$type === 'bpmn:Process').laneSets[0].lanes;
    expect(lanes.map((l) => l.get('auto:aiLane'))).toEqual([undefined, true]);
  });

  it('reads and writes auto:level as an integer', async () => {
    const moddle = withAuto();
    const { rootElement } = await moddle.fromXML(task('auto:level="7"'));
    const t = find(rootElement, 'T');
    expect(t.get('auto:level')).toBe(7);
    t.set('auto:level', 3);
    const { xml } = await moddle.toXML(rootElement);
    expect(xml).toContain('auto:level="3"');
  });

  it('omits a cleared level', async () => {
    const moddle = withAuto();
    const { rootElement } = await moddle.fromXML(task('auto:level="7"'));
    find(rootElement, 'T').set('auto:level', undefined);
    const { xml } = await moddle.toXML(rootElement);
    expect(xml).not.toContain('auto:level');
  });

  it('keeps an out-of-range level as it is', async () => {
    const moddle = withAuto();
    const { rootElement } = await moddle.fromXML(task('auto:level="12"'));
    const { xml } = await moddle.toXML(rootElement);
    expect(xml).toContain('auto:level="12"');
  });

  it('keeps the namespace of a newer version on save', async () => {
    const xml2 = task('xmlns:auto2="urn:process-studio:automation:2.0" auto2:level="4"');
    const moddle = withAuto();
    const { rootElement } = await moddle.fromXML(xml2);
    const { xml } = await moddle.toXML(rootElement);
    expect(xml).toContain('urn:process-studio:automation:2.0');
    expect(xml).toContain('auto2:level="4"');
  });
});
