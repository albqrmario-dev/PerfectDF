import { mkdir, readdir, copyFile } from 'node:fs/promises';
export async function prepareOCR() {
  const target = 'perfectdf/web/static/vendor/ocr';
  await mkdir(`${target}/core`, { recursive: true });
  await mkdir(`${target}/lang`, { recursive: true });
  await mkdir(`${target}/licenses`, { recursive: true });
  for (const [folder, license] of [['regenerator-runtime', 'LICENSE'], ['bmp-js', 'LICENSE'], ['zlibjs', 'LICENSE'], ['wasm-feature-detect', 'LICENSE'], ['idb-keyval', 'LICENCE'], ['is-url', 'LICENSE-MIT']]) {
    await copyFile(`node_modules/${folder}/${license}`, `${target}/licenses/${folder}.txt`);
  }
  await copyFile('licenses/ocr/LICENSE-traineddata', `${target}/lang/LICENSE-traineddata`);
  for (const name of ['tesseract.esm.min.js', 'worker.min.js', 'worker.min.js.LICENSE.txt', 'tesseract.min.js.LICENSE.txt'])
    await copyFile(`node_modules/tesseract.js/dist/${name}`, `${target}/${name}`);
  await copyFile('node_modules/tesseract.js/LICENSE.md', `${target}/LICENSE-tesseract.md`);
  await copyFile('node_modules/tesseract.js-core/LICENSE', `${target}/LICENSE-core`);
  for (const name of await readdir('node_modules/tesseract.js-core')) {
    if (/\.wasm(?:\.js)?$/.test(name)) await copyFile(`node_modules/tesseract.js-core/${name}`, `${target}/core/${name}`);
  }
  for (const language of ['eng', 'por']) {
    await copyFile(`node_modules/@tesseract.js-data/${language}/4.0.0_best_int/${language}.traineddata.gz`, `${target}/lang/${language}.traineddata.gz`);
  }
}
