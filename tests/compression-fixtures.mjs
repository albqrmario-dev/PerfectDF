import * as mupdf from '../perfectdf/web/static/vendor/mupdf/mupdf.js';
export function compressionFixture({ alpha = false } = {}) {
  const doc = new mupdf.PDFDocument(), pix = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, 1800, 900], alpha), pixels = pix.getPixels(), n = alpha ? 4 : 3;
  let random = 12345;
  for (let y = 0; y < 900; y++) for (let x = 0; x < 1800; x++) {
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    const offset = (y * 1800 + x) * n, noise = random >>> 28;
    pixels[offset] = x < 900 ? 200 + noise : noise; pixels[offset + 1] = noise; pixels[offset + 2] = x < 900 ? noise : 200 + noise;
    if (alpha) pixels[offset + 3] = x < 900 ? 255 : 0;
  }
  const image = new mupdf.Image(pix), ref = doc.addImage(image), font = new mupdf.Font('Helvetica');
  const resources = { XObject: { Photo: ref }, Font: { F1: doc.addSimpleFont(font, 'Latin') } };
  for (let i = 0; i < 2; i++) {
    const page = doc.addPage([0, 0, 600, 400], 0, resources, 'q 0 1 0 rg 0 0 600 400 re f Q q 600 0 0 300 0 100 cm /Photo Do Q BT /F1 18 Tf 20 30 Td (Texto preservado) Tj ET'); doc.insertPage(-1, page); page.destroy();
  }
  const buffer = doc.saveToBuffer({ compress: true });
  try { return buffer.asUint8Array().slice(); } finally { buffer.destroy(); font.destroy(); ref.destroy(); image.destroy(); pix.destroy(); doc.destroy(); }
}
