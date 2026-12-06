// Validate OOXML metadata before booting the large Office runtime. No extraction or execution.
export function validateOfficePackage(bytes, extension) {
  const data = new Uint8Array(bytes), view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const invalid = () => { throw new Error('Arquivo Office inválido, criptografado ou em formato não suportado.'); };
  if (data.length < 22 || view.getUint32(0, true) !== 0x04034b50) invalid();
  let end = -1;
  for (let i = data.length - 22; i >= Math.max(0, data.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50 && i + 22 + view.getUint16(i + 20, true) === data.length) { end = i; break; }
  }
  if (end < 0 || view.getUint16(end + 4, true) || view.getUint16(end + 6, true)) invalid();
  const count = view.getUint16(end + 10, true), offset = view.getUint32(end + 16, true), size = view.getUint32(end + 12, true);
  if (count > 10000 || !count || offset + size > end) invalid();
  const names = new Set(), decoder = new TextDecoder(); let cursor = offset, expanded = 0;
  for (let index = 0; index < count; index++) {
    if (cursor + 46 > offset + size || view.getUint32(cursor, true) !== 0x02014b50) invalid();
    const flags = view.getUint16(cursor + 8, true), method = view.getUint16(cursor + 10, true);
    const nameLength = view.getUint16(cursor + 28, true), extra = view.getUint16(cursor + 30, true), comment = view.getUint16(cursor + 32, true);
    if (flags & 1 || ![0, 8].includes(method) || cursor + 46 + nameLength + extra + comment > offset + size) invalid();
    const name = decoder.decode(data.subarray(cursor + 46, cursor + 46 + nameLength));
    if (name.includes('\0') || name.startsWith('/') || name.split(/[\\/]/).includes('..') || names.has(name)) invalid();
    names.add(name); expanded += view.getUint32(cursor + 24, true);
    if (expanded > 256 * 1024 * 1024) throw new Error('Conteúdo Office descompactado maior que 256 MB. Use um arquivo menor.');
    cursor += 46 + nameLength + extra + comment;
  }
  const required = { docx: 'word/document.xml', xlsx: 'xl/workbook.xml', pptx: 'ppt/presentation.xml' }[extension];
  if (!required || !names.has(required) || !names.has('[Content_Types].xml')) invalid();
  if ([...names].some(name => /vbaProject\.bin$/i.test(name))) throw new Error('Escolha um documento sem macros para esta conversão.');
}
