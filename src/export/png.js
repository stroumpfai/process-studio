// PNG export (design.md §10): modeler.saveSVG() -> image -> canvas at 2x on white.

export const MAX_SIDE = 16384;
export const MAX_AREA = 100e6;
export const TARGET_SCALE = 2;

/** Scale for a diagram of w x h CSS px: 2x, or less to stay inside the browser's canvas limits. */
export function computeScale(w, h) {
  if (!(w > 0) || !(h > 0)) throw new Error('Diagram has no size');
  return Math.min(TARGET_SCALE, MAX_SIDE / w, MAX_SIDE / h, Math.sqrt(MAX_AREA / (w * h)));
}

/** Width and height from the SVG's viewBox (falls back to width/height attributes). */
export function svgSize(svgText) {
  const vb = svgText.match(/viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*"/);
  if (vb) return { w: parseFloat(vb[1]), h: parseFloat(vb[2]) };
  const w = svgText.match(/<svg[^>]*\swidth="([\d.]+)/);
  const h = svgText.match(/<svg[^>]*\sheight="([\d.]+)/);
  if (w && h) return { w: parseFloat(w[1]), h: parseFloat(h[1]) };
  throw new Error('Cannot read the diagram size');
}

/** Renders the modeler's diagram to a PNG blob. Returns { blob, scale, scaledDown, width, height }. */
export async function exportPng(modeler) {
  const { svg } = await modeler.saveSVG();
  const { w, h } = svgSize(svg);
  const scale = computeScale(w, h);
  const width = Math.ceil(w * scale);
  const height = Math.ceil(h * scale);

  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = await loadImage(url);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The browser could not create the PNG'))), 'image/png')
    );
    return { blob, scale, scaledDown: scale < TARGET_SCALE, width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('The diagram could not be drawn as an image'));
    img.src = url;
  });
}
