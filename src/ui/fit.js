// Shows the whole diagram, clear of the palette on the left (bpmn-js's own 'fit-viewport'
// puts wide diagrams under it). Never zooms in beyond 100 %.

export const PALETTE_SPACE = 130;
const MARGIN = 30;

/** The viewbox that fits `inner` (diagram bounds) into an `outer` canvas of width × height px. */
export function fitViewbox(inner, outer) {
  const availW = Math.max(outer.width - PALETTE_SPACE - MARGIN, 50);
  const availH = Math.max(outer.height - 2 * MARGIN, 50);
  const scale = Math.min(1, availW / Math.max(inner.width, 1), availH / Math.max(inner.height, 1));
  const left = PALETTE_SPACE + (availW - inner.width * scale) / 2;
  const top = MARGIN + (availH - inner.height * scale) / 2;
  return {
    x: inner.x - left / scale,
    y: inner.y - top / scale,
    width: outer.width / scale,
    height: outer.height / scale
  };
}

export function fitDiagram(canvas) {
  const { inner, outer } = canvas.viewbox();
  if (!inner || !(inner.width > 0) || !(outer.width > 0)) return;
  canvas.viewbox(fitViewbox(inner, outer));
}
