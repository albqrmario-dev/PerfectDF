# Motor Office local

O PerfectDF usa o motor LibreOffice WebAssembly do projeto `eze-paz/libreoffice-wasm`, versão **v0.2.0**, commit **f01a1827a39d4d9edede31a3512b9c9151ca31b9**. Os hashes SHA-256 dos quatro artefatos da release estão em `runtime.json`. O build verifica os downloads e o cache antes de distribuir qualquer binário.

- Wrapper e patches WASM, sob MIT: https://github.com/eze-paz/libreoffice-wasm/tree/f01a1827a39d4d9edede31a3512b9c9151ca31b9 . Fontes completos desse commit são disponibilizados em `/sources/libreoffice-wasm-source.tar.gz`.
- LibreOffice core usado pelo build upstream: https://github.com/LibreOffice/core/tree/7528c0d406012e10c6ce34c3f24bf277302ec695 . Fontes podem ser obtidos desse commit ou pelo Git oficial `https://git.libreoffice.org/core`, conforme a receita upstream incluída no arquivo de fontes. Esse repositório inclui as receitas e hashes das dependências externas.
- LibreOffice é distribuído sob MPL-2.0, com componentes sob outras licenças. `COPYING.MPL`, `COPYING.LGPL`, `COPYING` e `third-party-license.xml` preservam os textos e avisos upstream do commit usado, incluindo bibliotecas e fontes. O último arquivo contém o catálogo completo de avisos upstream, incluindo componentes opcionais.
- As fontes de `engine.html`, `coop.js` e o README upstream estão também em `upstream/`. `LICENSE-wrapper` preserva a licença MIT do wrapper.

Modificações PerfectDF: `scripts/prepare-office.mjs` injeta um adaptador de arquivos gzip, restringe as mensagens ao mesmo domínio/janela pai e cria um perfil temporário com macros desativadas. `office-fetch.js` impede conexões externas do motor e descompacta recursos gzip no navegador. O código dos binários WASM não é modificado pelo PerfectDF. Os hashes e a proveniência são publicados em `/sources/manifest.json`.

Para reconstruir os binários upstream, use a receita do README e os scripts `build/` no arquivo de fontes do wrapper, com LibreOffice no commit acima e Emscripten **4.0.10**. Para reconstruir apenas a distribuição PerfectDF, execute `npm ci` e `npm run build`; o build baixa os artefatos fixados na release e os verifica.

Os arquivos Office de usuários nunca fazem parte dos fontes ou do build. A primeira conversão no navegador baixa aproximadamente 80 MB; os recursos são servidos pelo próprio site, apenas quando a conversão é iniciada. Cancelar remove o iframe e seus contextos de execução. Nenhum serviço de conversão ou API externa é usado.
