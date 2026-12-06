import * as mupdf from '../perfectdf/web/static/vendor/mupdf/mupdf.js';

// Deterministic documents: no personal files or downloaded benchmark corpus.
export function nativeDocument(pageCount) {
  const doc = new mupdf.PDFDocument(), font = new mupdf.Font('Helvetica');
  const ref = doc.addSimpleFont(font, 'Latin'); font.destroy();
  let seed = 12345;
  try {
    for (let number = 1; number <= pageCount; number++) {
      const lines = [];
      for (let line = 0; line < 35; line++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const text = `PerfectDF documento de referencia pagina ${number} linha ${line + 1} valor ${seed}`;
        lines.push(`BT /F1 11 Tf 35 ${800 - line * 20} Td (${text}) Tj ET`);
      }
      const page = doc.addPage([0, 0, 595, 842], 0, { Font: { F1: ref } }, lines.join('\n'));
      doc.insertPage(-1, page); page.destroy();
    }
    const buffer = doc.saveToBuffer({ compress: true });
    try { return buffer.asUint8Array().slice(); } finally { buffer.destroy(); }
  } finally { ref.destroy(); doc.destroy(); }
}

export function scannedDocument() {
  const source = mupdf.Document.openDocument(nativeDocument(1), 'application/pdf');
  const doc = new mupdf.PDFDocument(), page = source.loadPage(0);
  const pix = page.toPixmap([1.5, 0, 0, 1.5, 0, 0], mupdf.ColorSpace.DeviceRGB, false);
  const image = new mupdf.Image(pix), ref = doc.addImage(image);
  try {
    const target = doc.addPage([0, 0, 595, 842], 0, { XObject: { Scan: ref } }, 'q 595 0 0 842 0 0 cm /Scan Do Q');
    doc.insertPage(-1, target); target.destroy();
    const buffer = doc.saveToBuffer({ compress: true });
    try { return buffer.asUint8Array().slice(); } finally { buffer.destroy(); }
  } finally { ref.destroy(); image.destroy(); pix.destroy(); page.destroy(); doc.destroy(); source.destroy(); }
}

export function imageHeavyDocument() {
  const doc = new mupdf.PDFDocument();
  let seed = 6789;
  try {
    for (let i = 0; i < 4; i++) {
      const pix = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, 1200, 1800], false);
      const pixels = pix.getPixels();
      for (let offset = 0; offset < pixels.length; offset++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        pixels[offset] = seed >>> 24;
      }
      const image = new mupdf.Image(pix), ref = doc.addImage(image);
      try {
        const page = doc.addPage([0, 0, 595, 842], 0, { XObject: { Photo: ref } }, 'q 595 0 0 842 0 0 cm /Photo Do Q');
        doc.insertPage(-1, page); page.destroy();
      } finally { ref.destroy(); image.destroy(); pix.destroy(); }
    }
    const buffer = doc.saveToBuffer({ compress: true });
    try { return buffer.asUint8Array().slice(); } finally { buffer.destroy(); }
  } finally { doc.destroy(); }
}
