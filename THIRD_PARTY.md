# Licenças e código-fonte

PerfectDF é distribuído sob GNU AGPL versão 3 ou posterior. A licença completa está em `LICENSE`. O programa é fornecido sem garantia, nos termos dessa licença; sua redistribuição e modificação são permitidas conforme as condições ali descritas.

| Componente | Versão | Titular / licença | Código e avisos |
| --- | --- | --- | --- |
| MuPDF.js / MuPDF WASM | 1.28.6 | Artifex Software, Inc.; AGPL-3.0-or-later e avisos das bibliotecas incorporadas | `licenses/mupdf-1.28.6/`, arquivo completo de fontes e `licenses/sources.json` |
| PDF.js | 6.5.438 | Mozilla Foundation e contribuidores; Apache-2.0 | pacote npm `pdfjs-dist`, seus diretórios de recursos e `licenses/sources.json` |
| Tesseract.js / Tesseract.js-core | 7.0.0 | Contribuidores Tesseract.js e Tesseract; Apache-2.0 | Pacotes npm fixados no lockfile; licenças em `/static/vendor/ocr/` |
| Modelos OCR inglês / português | @tesseract.js-data 1.0.0 | Modelos upstream Apache-2.0; empacotamento npm MIT | `licenses/ocr/`, pacotes npm e `/static/vendor/ocr/lang/` |
| LibreOffice WASM | wrapper v0.2.0, commits fixados | LibreOffice: MPL-2.0 e avisos de componentes; wrapper: MIT | `licenses/office/`, fontes completos do wrapper e commits de reconstrução |
| Source Sans 3 | WOFF2 distribuído no repositório | Adobe; SIL OFL-1.1 | `perfectdf/web/static/vendor/fonts/OFL-source-sans-3.txt` |
| IBM Plex Mono | WOFF2 distribuído no repositório | IBM; SIL OFL-1.1 | `perfectdf/web/static/vendor/fonts/OFL-ibm-plex-mono.txt` |

Os avisos de copyright dos arquivos upstream são preservados. Recursos auxiliares de PDF.js mantêm suas próprias licenças junto aos arquivos, incluindo fontes padrão e módulos WASM.

O site oferece uma página “Licenças e fontes”, com a cópia integral da licença do projeto, os avisos de terceiros, um arquivo do código exato do PerfectDF e o arquivo completo de fontes do MuPDF usado. Os dados dos arquivos PDF dos usuários não fazem parte dessa distribuição.

Consulte `licenses/README.md` para proveniência e reconstrução. O manifesto gerado em `/sources/manifest.json` identifica as versões e os hashes dos principais arquivos servidos.
