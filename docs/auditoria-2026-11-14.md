# Auditoria de preparação para publicação — 14/11/2026

**Resultado: corrigir as pendências abaixo antes do lançamento público.**

Escopo: código disponível na pasta de trabalho, biblioteca/API Python, motor local MuPDF/WASM, interface, distribuição de dependências, build estático e configuração da Vercel. Esta revisão não é uma garantia de ausência de falhas. Não foram feitos commits, push, alterações em serviços externos ou deploy. As correções não foram aplicadas; somente este relatório foi acrescentado.

## Verificações concluídas

- 198 testes Python, 17 testes do motor JavaScript e 8 testes no Chromium passaram: **223 testes**.
- Testes de navegador cobrem desktop e viewport de celular, prévia/download, ausência de upload/chamadas à API, seleção de ferramentas, formulários e edição de texto com bloqueio de OCR comum.
- `npm audit`: zero avisos nas dependências registradas no lockfile. Isso **não inclui o PDF.js copiado manualmente para vendor**.
- Consulta OSV para as versões instaladas de dez pacotes Python ligados ao runtime: PyMuPDF, FastAPI, Starlette, python-multipart, Uvicorn, Pydantic, pydantic-core, AnyIO, h11 e HTTPX: nenhum aviso retornado. Os limites abertos em requirements.txt podem instalar versões diferentes no futuro.
- Instalação isolada com `npm ci --ignore-scripts`, seguida de `npm run build`: sucesso. HTML e WASM presentes no resultado. A pasta gerada tem aproximadamente 14 MB na pasta de trabalho.
- `git diff --check`: sem erros.
- Busca básica por padrões de tokens/chaves privadas nos arquivos do projeto revisados: nenhum achado. Não substitui uma análise de todo o histórico Git.
- Não foram realizados testes em Firefox, Safari/WebKit ou no ambiente efetivo da Vercel.

## Pendências para corrigir antes da publicação

### AUD-01 — Alta: resultado atrasado pode ficar associado à ferramenta/documento errado

Local: `perfectdf/web/static/app.js`, função `handlePdfDownloadResponse`, linhas 996–1030, e os handlers das operações sem prévia.

O resultado é interpretado a partir de `activeTabId` no momento em que a resposta termina. Não há vínculo suficiente com a operação e o documento que iniciaram o processamento.

**Reprodução confirmada no navegador:** abrir um PDF de 3 páginas, iniciar a junção de duas cópias e trocar para Páginas enquanto o resultado ainda está pendente. Ao concluir, o visualizador mostra 6 páginas, enquanto nome/metadados continuam descrevendo o arquivo original de 3 páginas e a ferramenta ativa é Girar páginas. O teste segurou a resposta local da junção até a troca de ferramenta, sem alterar os bytes do resultado.

Impacto: o documento exibido pode divergir do documento usado na operação seguinte. Também é necessário proteger os carregamentos concorrentes de documentos e resultados após remover/trocar arquivos.

Correção sugerida: identificar cada operação e o arquivo de origem, invalidar resultados obsoletos e cancelar ou descartar carregamentos antigos. Usar a operação capturada no início, sem depender da aba ativa ao concluir. Adicionar testes de regressão com respostas atrasadas.

### AUD-02 — Alta para distribuição: licenças e fontes correspondentes incompletos no pacote publicado

Local: `scripts/build.mjs:4`, `scripts/build.mjs:11` e `perfectdf/web/static/vendor/`.

O build inclui a AGPL do projeto e as licenças OFL das fontes. Os avisos de copyright presentes nos scripts são preservados. Entretanto, falta uma cópia completa da Apache-2.0 que acompanha o PDF.js e falta organizar as referências/entrega dos fontes correspondentes à versão do MuPDF/WASM distribuída, com os avisos aplicáveis às dependências incorporadas.

A AGPL não impede publicar o projeto gratuitamente. O ponto pendente é completar a distribuição e disponibilizar a versão exata do código publicado, inclusive os fontes correspondentes das partes compiladas. O push do próprio PerfectDF será feito somente após a autorização do usuário e antes do deploy.

Correção sugerida: incluir licenças e avisos das dependências no artefato estático, acrescentar um manifesto de versões/fontes/build do motor e conferir os links de fonte/licença da interface.

Referências: [AGPL, distribuição e código-fonte correspondente](https://www.gnu.org/licenses/agpl-3.0.html), [licenciamento do MuPDF.js](https://mupdfjs.readthedocs.io/en/latest/faq/index.html), [licença do PDF.js usado](https://raw.githubusercontent.com/mozilla/pdf.js/v3.11.174/LICENSE).

### AUD-03 — Média: workers do visualizador se acumulam

Local: `perfectdf/web/static/app.js:720` e `resetFile`.

Cada carregamento chama `pdfjsLib.getDocument` e substitui a referência ao documento atual, sem destruir o documento/loading task anterior.

**Reprodução confirmada:** depois de abrir um PDF e gerar quatro prévias, os workers ativos do PDF.js foram 2, 3, 4 e 5, respectivamente. Os workers do motor local são encerrados; o acúmulo é do visualizador.

Impacto: uso crescente de memória em sessões longas, especialmente com PDFs grandes. A afirmação do README sobre liberar o worker de processamento continua correta, mas não cobre os recursos do visualizador.

Correção sugerida: cancelar renderizações anteriores e destruir documentos/loading tasks do PDF.js ao substituir/remover arquivos. Verificar a estabilização do número de workers após sucessivas prévias.

### AUD-04 — Média: atualizar e gerenciar a versão do PDF.js

Local: `perfectdf/web/static/vendor/pdfjs/pdf.min.js`, `pdf.worker.min.js` e `perfectdf/web/static/app.js:723`.

A versão distribuída é **3.11.174**, afetada pelo aviso CVE-2024-4367. A chamada atual a `getDocument` já usa **`isEvalSupported: false`**, mitigação indicada pela Mozilla; por isso esta auditoria não afirma que o caminho vulnerável esteja ativo no site.

Ainda assim, a biblioteca antiga não está registrada no lockfile e fica fora do `npm audit`. Para o lançamento, recomenda-se substituir por uma versão mantida e compatível, manter a proteção e copiar os assets/licenças de forma reproduzível no build. A atualização pode exigir adaptar a importação para módulos.

Referência: [aviso oficial da Mozilla](https://github.com/mozilla/pdf.js/security/advisories/GHSA-wgrm-67xf-hhpq).

## Outros ajustes encontrados

### AUD-05 — Média, experiência de uso: download de prévia desatualizada permanece habilitado

Local: `perfectdf/web/static/app.js:152` e handler de `btn-baixar-previa`.

Após gerar uma prévia e alterar um campo, a interface avisa que ela está desatualizada, mas ainda permite baixar o resultado anterior. Confirmado com o campo de páginas: estado “Mostrando prévia desatualizada” e botão Baixar PDF habilitado.

Não há perda silenciosa do original, e há um aviso visível. Ainda assim, recomenda-se bloquear o download até regenerar ou nomear explicitamente a ação como download da versão anterior.

### AUD-06 — Média, API Python opcional: entradas inválidas podem retornar 500

Local: `perfectdf/web/app.py:193` e `perfectdf/web/app.py:207`; o padrão aparece em outras rotas.

Reproduzido via TestClient:

- `/api/paginas/girar`, páginas `abc`: resposta 500, pois `parsear_paginas` fica fora do tratamento de `ValueError`.
- Mesma rota, PDF válido chamado `relatório-📄.pdf`: resposta 500 ao montar `Content-Disposition`, por codificação do cabeçalho.

Esses problemas não atingem o site estático publicado na Vercel: o frontend não usa a API Python. São pendências reais do código open source que continua disponível para uso local.

Correção sugerida: centralizar tratamento dos erros de domínio/validação como 400/422 e gerar `Content-Disposition` com nome seguro e/ou `filename*` codificado corretamente.

## Hospedagem e decisão

A configuração atual entrega arquivos estáticos; os PDFs são processados no navegador. O plano Hobby da Vercel é compatível com o uso pessoal e não comercial descrito, sujeito às cotas do serviço. Isso não elimina os limites de memória do dispositivo ou os limites de transferência dos assets do site.

Referência: [condições do Hobby](https://vercel.com/docs/plans/hobby).

Recomendação: resolver AUD-01 a AUD-04 antes do lançamento e aproveitar para fechar AUD-05/AUD-06. Depois executar os testes de regressão, revisar o conjunto exato de arquivos a publicar e aguardar a autorização explícita para GitHub e Vercel. Nenhum desses envios foi realizado nesta auditoria.

## Atualização após correções autorizadas

AUD-01, AUD-02, AUD-03 e AUD-04 foram tratados na pasta de trabalho:

- Resultados agora pertencem a uma operação e arquivo específicos. Trocar de ferramenta/arquivo invalida a operação; o worker local aceita cancelamento. Leituras atrasadas de arquivos e carregamentos concorrentes do visualizador são descartados. A ferramenta que inicia a operação é capturada antes do processamento.
- O documento/loading task anterior do PDF.js é destruído antes da substituição, com cancelamento da renderização. O teste de quatro prévias confirma um único worker ativo; remover o arquivo encerra esse worker.
- PDF.js foi atualizado para **6.5.438**, com versão exata no lockfile. Os módulos, fontes, mapas, WASM e licenças são obtidos do pacote no build. `isEvalSupported: false` continua configurado. Os scripts 3.11.174 foram removidos.
- A página “Licenças e fontes” oferece a licença integral, avisos de terceiros, um arquivo do código exato do PerfectDF publicado e o tarball oficial completo dos fontes do MuPDF, incluindo dependências. O tarball é verificado por SHA-256; a instalação/build sem cache foi validada em uma pasta isolada. O arquivo de aproximadamente 69 MB não é carregado ao usar o editor, somente se o visitante solicitar os fontes.
- O botão redundante “Abrir PDF” do cabeçalho foi removido; o seletor da área de documentos continua disponível.

Foram acrescentados testes de regressão de concorrência, cancelamento, liberação de workers, integridade dos fontes distribuídos e acesso aos links de licenças. A preparação continua local: nenhum commit, push ou deploy foi realizado. AUD-05 e AUD-06 permanecem como observações adicionais fora dos quatro pontos solicitados nesta rodada.

Verificação desta rodada: **233 testes passaram** (199 Python, 17 motor, 2 distribuição/build e 15 Chromium). `npm audit` não retornou avisos nas dependências registradas. O build isolado sem cache também passou. A oferta dos fontes do próprio PerfectDF é gerada a partir do conteúdo do build, incluindo as alterações ainda locais; não depende de um commit que ainda não tenha sido enviado.
