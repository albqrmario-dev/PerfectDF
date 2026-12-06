import * as mupdf from './vendor/mupdf/mupdf.js';

// Replace image streams in place so shared resources, page geometry, text and
// annotations keep their original references. Complex image semantics are kept.
export function compressImages(doc, fields, progress) {
  if (fields.imagens !== 'true') return;
  const quality = Number(fields.qualidade ?? 75), limit = Number(fields.resolucao ?? 0);
  if (!Number.isInteger(quality) || quality < 20 || quality > 95) throw new Error('Use qualidade de imagem entre 20 e 95.');
  if (![0, 1200, 1600, 2400].includes(limit)) throw new Error('Limite de resolução inválido.');
  const count = doc.countObjects(), masks = new Set();
  if (count > 100000) throw new Error('Este PDF possui objetos demais para recomprimir imagens. Use a otimização estrutural.');
  for (let i = 1; i < count; i++) {
    const ref = doc.newIndirect(i);
    try {
      for (const key of ['SMask', 'Mask']) { const mask = ref.get(key); try { if (mask.isIndirect()) masks.add(mask.asIndirect()); } finally { mask.destroy(); } }
    } finally { ref.destroy(); }
  }
  let decoded = 0, changed = 0;
  for (let i = 1; i < count; i++) {
    const ref = doc.newIndirect(i); let image, pix, rgb, smaller, raw;
    try {
      if (!ref.isStream() || ref.get('Subtype').asName() !== 'Image' || masks.has(i)) continue;
      // Do not alter transparency, masks, nonstandard decoding, indexed/CMYK
      // images or alternate renderings: their appearance can depend on resources.
      const space = ref.get('ColorSpace'), color = space.asName();
      const iccRGB = space.isArray() && space.get(0).asName() === 'ICCBased' && space.get(1, 'N').asNumber() === 3;
      if (!(['DeviceRGB', 'DeviceGray'].includes(color) || iccRGB) || ref.get('BitsPerComponent').asNumber() !== 8 ||
          ref.get('ImageMask').asBoolean() || ['SMask', 'Mask', 'Decode', 'Alternates', 'OPI', 'SMaskInData'].some(key => !ref.get(key).isNull())) continue;
      const w = ref.get('Width').asNumber(), h = ref.get('Height').asNumber();
      if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || w * h > 40000000) continue;
      if ((decoded += w * h) > 120000000) throw new Error('As imagens excedem 120 megapixels por operação. Use a otimização estrutural ou divida o documento.');
      image = doc.loadImage(ref); pix = image.toPixmap();
      if (pix.getAlpha()) continue;
      if (iccRGB) rgb = pix.convertToColorSpace(mupdf.ColorSpace.DeviceRGB, false);
      const source = rgb || pix;
      const scale = limit ? Math.min(1, limit / Math.max(w, h)) : 1;
      if (scale < 1) smaller = source.warp([[0, 0], [w, 0], [0, h], [w, h]], Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)));
      const output = smaller || source, jpeg = output.asJPEG(quality).slice();
      raw = ref.readRawStream();
      // A smaller image alone must save bytes; the final PDF also has a size guard.
      if (jpeg.length >= raw.asUint8Array().length) continue;
      if (iccRGB) ref.put('ColorSpace', 'DeviceRGB');
      ref.put('Filter', 'DCTDecode'); ref.delete('DecodeParms');
      ref.put('Width', output.getWidth()); ref.put('Height', output.getHeight());
      ref.writeRawStream(jpeg); changed++;
    } finally { raw?.destroy(); smaller?.destroy(); rgb?.destroy(); pix?.destroy(); image?.destroy(); ref.destroy(); }
    progress?.({ stage: 'Comprimindo imagens', completed: i, total: count - 1 });
  }
  progress?.({ stage: `${changed} imagem(ns) reduzida(s)`, completed: count - 1, total: count - 1 });
}
