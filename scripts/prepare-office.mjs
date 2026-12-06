import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';

export async function prepareOffice() {
  const manifest = JSON.parse(await readFile('licenses/office/runtime.json', 'utf8'));
  const cache = `.cache/perfectdf/office-${manifest.version}`, target = 'perfectdf/web/static/vendor/office';
  await mkdir(cache, { recursive: true }); await mkdir(`${target}/bin`, { recursive: true });
  for (const [name, hash] of Object.entries(manifest.assets)) {
    const path = `${cache}/${name}`;
    let bytes;
    try { bytes = await readFile(path); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (!bytes) {
      const response = await fetch(`${manifest.repository}/releases/download/${manifest.version}/${name}`, { signal: AbortSignal.timeout(180000) });
      if (!response.ok) throw new Error(`Download Office falhou: ${name} HTTP ${response.status}`);
      bytes = Buffer.from(await response.arrayBuffer());
    }
    if (createHash('sha256').update(bytes).digest('hex') !== hash) throw new Error(`Checksum Office inválido: ${name}. Remova o arquivo do cache e refaça o build.`);
    await writeFile(path, bytes);
    if (name === 'soffice.js.gz' || name === 'soffice.data.js.metadata.gz') await writeFile(`${target}/bin/${name.slice(0, -3)}`, gunzipSync(bytes));
    else await copyFile(path, `${target}/bin/${name}`);
  }
  const sourcePath = `${cache}/libreoffice-wasm-source.tar.gz`;
  let source;
  try { source = await readFile(sourcePath); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (!source) {
    const response = await fetch(manifest.source.url, { signal: AbortSignal.timeout(180000) });
    if (!response.ok) throw new Error('Download das fontes Office falhou.');
    source = Buffer.from(await response.arrayBuffer());
  }
  if (createHash('sha256').update(source).digest('hex') !== manifest.source.sha256) throw new Error('Checksum das fontes Office inválido.');
  await writeFile(sourcePath, source);
  await copyFile('licenses/office/upstream/coop.js', `${target}/coop.js`);
  let engine = await readFile('licenses/office/upstream/engine.html', 'utf8');
  engine = engine.replace('<script src="coop.js">', '<!-- Modified for PerfectDF: same-origin messages, compressed assets and isolated profile. -->\n<script src="/static/office-fetch.js"></script>\n<script src="coop.js">')
    .replace("parent.postMessage(msg, '*'", 'parent.postMessage(msg, location.origin')
    .replace("if (!d || d.type !== 'lo-run' || job)", "if (e.source !== parent || e.origin !== location.origin || !d || d.type !== 'lo-run' || job)")
    .replace("FS.mkdirTree('/tmp/in');", `FS.mkdirTree('/tmp/profile/user');\n        FS.writeFile('/tmp/profile/user/registrymodifications.xcu', '<?xml version="1.0"?><oor:items xmlns:oor="http://openoffice.org/2001/registry"><item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop></item></oor:items>');\n        FS.mkdirTree('/tmp/in');`);
  await writeFile(`${target}/engine.html`, engine);
  await copyFile('licenses/office/LICENSE-wrapper', `${target}/LICENSE-wrapper`);
}
