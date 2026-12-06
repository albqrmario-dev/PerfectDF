# OCR distribuído pelo PerfectDF

O build copia os pacotes fixados no `package-lock.json` para `static/vendor/ocr`. Nenhum CDN é usado pelo reconhecimento em tempo de execução. Modelos e módulos WASM são carregados sob demanda, sem transmitir documentos.

- Tesseract.js 7.0.0: https://github.com/naptha/tesseract.js/tree/v7.0.0 — Apache-2.0.
- Tesseract.js-core 7.0.0: https://github.com/naptha/tesseract.js-core/tree/v7.0.0 — Apache-2.0; os avisos upstream permanecem nos módulos distribuídos.
- Modelos: `@tesseract.js-data/por@1.0.0` e `@tesseract.js-data/eng@1.0.0`, variante `4.0.0_best_int`, repositório https://github.com/naptha/tessdata. A licença Apache-2.0 dos dados está em `LICENSE-traineddata`; o empacotamento npm declara MIT. Os pacotes e suas integridades estão no lockfile.
- Os bundles preservam os avisos de terceiros em `worker.min.js.LICENSE.txt` e `tesseract.min.js.LICENSE.txt`. As licenças integrais dos módulos auxiliares distribuídos (bmp-js, idb-keyval, is-url, regenerator-runtime, wasm-feature-detect, zlibjs) são copiadas para `static/vendor/ocr/licenses/`.

Os artefatos OCR gerados não entram no arquivo de fontes do PerfectDF; a reconstrução usa `npm ci` e `npm run build`. O manifesto publicado registra as versões e hashes dos modelos e bundles OCR. Os fontes upstream e o lockfile permitem identificar a distribuição usada.
