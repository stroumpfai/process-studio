// The XML layer bpmn-js uses (bpmn-moddle): our template is valid, and other tools' extensions survive.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { BpmnModdle } from 'bpmn-moddle';
import { newProcessXml } from '../../src/templates/newProcess.js';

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
