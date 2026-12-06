import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

test('published sources match the verified MuPDF archive and current application code', async () => {
  const manifest = JSON.parse(await readFile('dist/sources/manifest.json', 'utf8'));
  const hash = bytes => createHash('sha256').update(bytes).digest('hex');
  assert.equal(hash(await readFile('dist' + manifest.mupdf.source)), manifest.mupdf.sha256);
  for (const [path, digest] of Object.entries(manifest.sha256)) assert.equal(hash(await readFile(`dist/${path}`)), digest, path);
  const source = 'dist/sources/perfectdf-source.tar.gz';
  const entries = execFileSync('tar', ['-tzf', source], { encoding: 'utf8' }).split('\n');
  assert.ok(entries.includes('package-lock.json'));
  assert.ok(entries.includes('scripts/publish-sources.mjs'));
  assert.ok(!entries.some(path => /(^|\/)(?:\.git|\.env|node_modules|\.cache|venv)(?:\/|$)/.test(path)));
  const bundled = execFileSync('tar', ['-xOf', source, 'perfectdf/web/static/app.js']);
  assert.deepEqual(bundled, await readFile('perfectdf/web/static/app.js'));
});

test('the build ships complete license files and replaces the old viewer', async () => {
  for (const path of ['dist/LICENSE', 'dist/licenses/mupdf-1.28.6/COPYING',
    'dist/licenses/mupdf-1.28.6/thirdparty/freetype/docs/FTL.TXT',
    'dist/static/vendor/pdfjs/LICENSE', 'dist/static/vendor/pdfjs/wasm/LICENSE_OPENJPEG',
    'dist/static/vendor/pdfjs/standard_fonts/LICENSE_FOXIT', 'dist/static/licenses.html']) {
    assert.ok((await stat(path)).size > 100, path);
  }
  const lock = JSON.parse(await readFile('package-lock.json', 'utf8'));
  assert.equal(lock.packages['node_modules/pdfjs-dist'].version, '6.5.438');
  await assert.rejects(stat('dist/static/vendor/pdfjs/pdf.min.js'), { code: 'ENOENT' });
});

test('OCR resources, pinned languages and license notices are self-hosted', async () => {
  const manifest = JSON.parse(await readFile('dist/sources/manifest.json', 'utf8'));
  assert.equal(manifest.ocr.tesseract, '7.0.0');
  for (const path of ['static/vendor/ocr/tesseract.esm.min.js', 'static/vendor/ocr/worker.min.js',
    'static/vendor/ocr/core/tesseract-core-lstm.wasm.js', 'static/vendor/ocr/core/tesseract-core-simd-lstm.wasm.js',
    'static/vendor/ocr/core/tesseract-core-relaxedsimd-lstm.wasm.js', 'static/vendor/ocr/lang/eng.traineddata.gz',
    'static/vendor/ocr/lang/por.traineddata.gz', 'static/vendor/ocr/LICENSE-tesseract.md', 'static/vendor/ocr/LICENSE-core',
    'static/vendor/ocr/lang/LICENSE-traineddata', 'static/vendor/ocr/licenses/zlibjs.txt']) {
    assert.ok((await stat('dist/' + path)).size > 0, path);
  }
  const worker = await readFile('dist/static/ocr-worker.js', 'utf8');
  assert.match(worker, /workerBlobURL: false/); assert.doesNotMatch(worker, /https:\/\//);
});

test('Office runtime stays compressed, versioned and verifiable on static hosting', async () => {
  const manifest = JSON.parse(await readFile('dist/sources/manifest.json', 'utf8'));
  assert.equal(manifest.office.version, 'v0.2.0');
  const wasm = await readFile('dist/static/vendor/office/bin/soffice.wasm.gz');
  assert.equal(createHash('sha256').update(wasm).digest('hex'), manifest.office.assets['soffice.wasm.gz']);
  for (const path of ['dist/static/vendor/office/bin/soffice.data.gz', 'dist/static/vendor/office/bin/soffice.js', 'dist/static/vendor/office/bin/soffice.data.js.metadata', 'dist/licenses/office/COPYING.MPL', 'dist/licenses/office/third-party-license.xml', 'dist/sources/libreoffice-wasm-source.tar.gz']) {
    assert.ok((await stat(path)).size > 0, path);
  }
  const engine = await readFile('dist/static/vendor/office/engine.html', 'utf8');
  assert.match(engine, /e.source !== parent/); assert.match(engine, /MacroSecurityLevel/);
});
