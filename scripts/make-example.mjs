// Builds pilot/example-invoice-approval.bpmn with the built app, so the file is exactly what
// the tool writes. Run after a build: node scripts/make-example.mjs

import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const app = pathToFileURL(fileURLToPath(new URL('dist/process-studio.html', root))).href;
const out = fileURLToPath(new URL('pilot/example-invoice-approval.bpmn', root));
mkdirSync(fileURLToPath(new URL('pilot/', root)), { recursive: true });

const browser = await chromium.launch({ channel: process.env.PS_BROWSER || 'msedge' });
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 860 } });
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  await page.goto(app);
  await page.waitForSelector('html[data-ready="true"]');
  const xml = await page.evaluate(async () => {
    const { modeler, doc } = window.__processStudio;
    await doc.newProcess('Invoice approval');
    const reg = modeler.get('elementRegistry');
    const modeling = modeler.get('modeling');
    const factory = modeler.get('elementFactory');
    const bpmn = modeler.get('bpmnFactory');
    const automation = modeler.get('automationService');
    const notes = modeler.get('notesService');
    const el = (id) => reg.get(id);

    // Lanes: clerk, AI agent, team lead; a wider pool.
    modeling.updateLabel(el('Lane_Role'), 'Accounts payable clerk');
    modeling.addLane(el('Lane_AI'), 'bottom');
    const lead = reg.filter((e) => e.type === 'bpmn:Lane').sort((a, b) => b.y - a.y)[0];
    modeling.updateLabel(lead, 'Team lead');
    const pool = el('Participant_1');
    modeling.resizeLane(pool, { x: pool.x, y: pool.y, width: 1340, height: pool.height }, false);

    const mid = (lane) => lane.y + lane.height / 2;
    const add = (id, type, name, lane, x, attrs = {}) => {
      const bo = bpmn.create(type, { id, name });
      const shape = factory.createShape({ type, businessObject: bo, ...attrs });
      return modeling.createShape(shape, { x, y: mid(lane) }, lane);
    };
    const clerk = el('Lane_Role');
    const ai = el('Lane_AI');
    modeling.updateLabel(el('StartEvent_1'), 'Invoice received');

    const extract = add('Task_Extract', 'bpmn:ServiceTask', 'Extract invoice data', ai, 400);
    const match = add('Task_Match', 'bpmn:ServiceTask', 'Match with purchase order', ai, 570);
    const gw = add('Gateway_Match', 'bpmn:ExclusiveGateway', 'Matches?', ai, 720);
    const resolve = add('Task_Resolve', 'bpmn:UserTask', 'Resolve discrepancy', clerk, 720);
    const approve = add('Task_Approve', 'bpmn:UserTask', 'Approve payment', lead, 900);
    const book = add('Task_Book', 'bpmn:ServiceTask', 'Book invoice', ai, 1060);
    const end = add('End_Booked', 'bpmn:EndEvent', 'Invoice booked', ai, 1230);

    const flow = (a, b, name) => {
      const c = modeling.connect(a, b);
      if (name) modeling.updateLabel(c, name);
      return c;
    };
    flow(el('StartEvent_1'), extract);
    flow(extract, match);
    flow(match, gw);
    flow(gw, resolve, 'No');
    flow(gw, approve, 'Yes');
    const back = flow(resolve, approve);
    flow(approve, book);
    flow(book, end);

    // Clear routes: the way back from the clerk enters Approve payment from the top.
    const ry = resolve.y + resolve.height / 2;
    const ax = approve.x + approve.width / 2;
    modeling.updateWaypoints(back, [{ x: resolve.x + resolve.width, y: ry }, { x: ax, y: ry }, { x: ax, y: approve.y }]);
    const label = gw.label;
    if (label) modeling.moveShape(label, { x: gw.x + gw.width / 2 - label.width / 2 - label.x, y: gw.y - label.height - 8 - label.y });

    // Levels: annotations by default in a person's lane, none in the AI lane.
    automation.setLevel([extract], 8);
    automation.setLevel([match], 7);
    automation.setLevel([resolve], 3);
    automation.setLevel([approve], 5);
    automation.setLevel([book], 9);

    notes.setNotes(pool, 'Example for the pilot: supplier invoices from receipt to booking.\nOwner: Finance operations. Volume: about 1,200 invoices a month.');
    notes.setNotes(extract, 'Reads PDF and e-invoices: supplier, amounts, VAT, order number.\nInvoices it cannot read go to the clerk.');
    notes.setNotes(resolve, 'The AI proposes the likely causes (price, quantity, missing goods receipt); the clerk decides and contacts the supplier.');
    notes.setNotes(approve, 'The AI prepares the approval with the order and the matching result; the team lead approves or rejects. Above 10,000: four-eyes check.');
    notes.setNotes(gw, 'Matches when supplier, order number and amount agree within 2 %.');

    return (await doc.serialize()).xml;
  });
  await page.screenshot({ path: fileURLToPath(new URL('test-results/example.png', root)) });
  if (problems.length) throw new Error(problems.join('\n'));
  writeFileSync(out, xml.replace(/exporterVersion="[^"]*"/, 'exporterVersion="example"'));
  console.log('Wrote ' + out);
} finally {
  await browser.close();
}
