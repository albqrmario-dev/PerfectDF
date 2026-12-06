# PerfectDF

**Edite, organize e converta PDFs no seu navegador, com processamento local.** O PerfectDF é gratuito e open source, com interface em português, biblioteca Python, linha de comando e API opcional.

[**Abrir o PerfectDF →**](https://perfectdf.vercel.app) · [Verificações no GitHub](https://github.com/albqrmario-dev/PerfectDF/actions/workflows/check.yml) · [Licença AGPL-3.0](LICENSE)

## Usar o site

Não é necessário instalar Python ou Node.js para usar a [versão publicada](https://perfectdf.vercel.app).

1. Abra um PDF e escolha uma ferramenta.
2. Ajuste as opções e clique em **Gerar prévia** quando essa ação estiver disponível.
3. Confira o resultado. Use **Aplicar e continuar** para combinar edições no mesmo documento.
4. Baixe o arquivo. O histórico permite **Desfazer**, **Refazer** e **Restaurar original** durante a sessão.

Os PDFs são processados no dispositivo, sem envio dos documentos ao servidor. O site baixa os motores necessários para cada tarefa. A capacidade de processamento depende da memória do dispositivo; algumas ferramentas têm limites próprios, descritos abaixo.

## O que você pode fazer

| Categoria | Recursos |
| --- | --- |
| Páginas | Girar, extrair, excluir, reordenar, duplicar, inserir, dividir, recortar e redimensionar |
| Texto | Adicionar texto e imagens, substituir texto existente e editar metadados |
| Anotações e assinaturas | Desenhar assinaturas, adicionar marca-d’água, numerar, comentar e destacar |
| Formulários | Criar, preencher, listar e fixar campos |
| Proteção e tamanho | Adicionar/remover senha, comprimir e remover conteúdo definitivamente |
| Juntar PDFs | Combinar arquivos e organizar a ordem antes de gerar o resultado |
| Converter arquivos | PDF, PNG/JPG, TXT, DOCX, arquivos Office, OCR, imagens incorporadas e tabelas CSV/XLSX |
| Comparar e processar em lote | Comparar versões, exportar relatórios e aplicar sequências a vários PDFs |

A assinatura desenhada é uma marca visual, sem certificação digital. O recorte limita a área visível; para eliminar dados sensíveis da cópia exportada, use a ferramenta de remoção definitiva. A conversão Office depende de suporte a WebAssembly JSPI, verificado pela interface antes de iniciar.

## Guia do projeto

- [Usar e executar a interface web](#web)
- [Instalar a biblioteca Python](#instalacao)
- [Exemplos da biblioteca](#biblioteca)
- [Linha de comando](#cli)
- [API Python opcional](#api)
- [Desenvolvimento, testes e desempenho](#desenvolvimento)
- [Licença e fontes](#licenca)

---

<a id="web"></a>

## 🌐 Interface Web — processamento no navegador

A interface usa **MuPDF.js/WebAssembly em Web Workers** para editar PDFs no próprio dispositivo. Os arquivos não são enviados à API nem armazenados no servidor. O PDF.js 6.5.438, com versão fixa no lockfile, é responsável pela visualização. Ao trocar arquivos ou prévias, o visualizador anterior é destruído. Operações em andamento são invalidadas ao trocar de arquivo ou ferramenta. As bibliotecas, fontes e o WASM são servidos pelo próprio site, sem dependência de CDNs em tempo de execução.

<a id="site"></a>

### Executar o site estático

Requisitos: Node.js 22.13 ou superior, `tar` e Python 3 (apenas para o servidor estático de desenvolvimento).

```bash
npm ci
npm run build
npm start
```

Abra http://localhost:8000. O build gera `dist/`, incluindo o motor WASM. Não abra o HTML diretamente via `file://`: os módulos e workers precisam de HTTP/HTTPS.

### Navegação por cartões

A interface usa o azul da logo (`#003FFD`) e oito cartões de ferramentas: **Páginas**, **Texto**, **Anotações e assinaturas**, **Formulários**, **Proteção e tamanho**, **Juntar PDFs**, **Converter arquivos** e **Comparar e processar em lote**. Escolha um cartão e depois a ação desejada nos controles. A navegação lateral foi substituída pelos cartões, que continuam disponíveis de forma compacta com um documento aberto.

No celular, os cartões aparecem em duas colunas. Com um PDF aberto, a ordem é arquivo, cartões, ajustes e prévia do documento. Os temas claro e escuro e os controles de assinatura também funcionam por toque.

### Aparência clara e escura

Na primeira visita, a interface acompanha a preferência de aparência do sistema, inclusive se ela mudar com o site aberto. O botão de aparência no cabeçalho (lua para ativar o tema escuro, sol para voltar ao claro) alterna a aparência e salva a escolha neste navegador; essa escolha passa a ter prioridade sobre o sistema. O mesmo controle está disponível na página de licenças. Se o armazenamento local estiver bloqueado, a alternância continua funcionando durante a visita.

O tema muda apenas a interface. As páginas do PDF, o desenho da assinatura e o conteúdo exportado mantêm as cores originais.

### Recursos e limites

A interface mantém operações de páginas, junção, anotações, texto, metadados, formulários, compressão e proteção AES-256. Não há o limite de upload de 50 MB da API no processamento local. O tamanho viável depende da memória e capacidade do dispositivo; PDFs grandes podem exigir um computador. Cada operação tem um prazo de cinco minutos e seu worker é encerrado ao concluir ou falhar para liberar memória.

- A compressão não rasteriza páginas: o nível médio usa object streams e o alto também otimiza fontes. A opção de reduzir imagens permite qualidade JPEG de 20–95 e limitar o maior lado a 1200, 1600 ou 2400 pixels. Textos, vetores e formulários continuam editáveis. Se não houver redução, conserva o arquivo de entrada.
- Texto adicionado usa as fontes padrão oferecidas na ferramenta (Helvetica, Times e Courier, incluindo variantes em negrito) e caracteres latinos, incluindo português. Numeração e marca d'água usam Helvetica. Caracteres não suportados retornam uma mensagem de erro.
- Na junção, os campos de cada formulário recebem prefixos como `arquivo1_nome`, para que campos de documentos diferentes continuem independentes. Use “Listar Campos” para consultar os nomes finais.
- PDFs que exigem senha podem ser abertos pela ferramenta “Remover Senha”, fornecendo a senha correta, e então editados. A extração simples de texto não faz OCR; para digitalizações, use **Converter arquivos → Reconhecer texto (OCR)**.
- Não há service worker para instalar o site offline. Após os recursos serem carregados, a edição é local; isso não garante recarregar o site sem conexão.

### Adicionar assinatura desenhada

Em **Anotações e assinaturas → Adicionar assinatura**, clique em **Desenhar assinatura** e use mouse, toque ou caneta. **Apagar desenho** limpa a área para refazer; **Cancelar** preserva a assinatura já posicionada. Confirme com **Usar assinatura**.

Arraste a assinatura sobre o documento e use o controle do canto para redimensioná-la. O campo **Página da assinatura** permite transferi-la para outra página. **Remover assinatura** elimina o desenho ainda não aplicado. Também é possível focar a assinatura e usar as setas para mover, Shift para passos maiores, `+`/`-` para redimensionar e Delete para remover.

Use **Gerar prévia**, confira o PDF e clique em **Baixar PDF**. Para ajustar novamente, volte a **Original**. Uma prévia desatualizada da assinatura não pode ser baixada: gere outra após o ajuste. A ferramenta mantém uma assinatura por vez, antes de aplicar; o arquivo original não é sobrescrito.

O desenho é exportado como traços vetoriais nas coordenadas nativas do PDF, com conversão pelo viewport do PDF.js. Zoom, rolagem, rotação e densidade de pixels da tela não são usados como coordenadas do arquivo. O PDF e o desenho permanecem locais; não há dependências novas nem armazenamento da assinatura entre sessões. Trata-se de uma assinatura visual desenhada, **sem certificado digital ou assinatura criptográfica**.

### Editar texto existente

Em **Texto → Editar texto existente**, escolha a página e clique numa linha do PDF (ou escolha a linha pela lista nos ajustes). Digite a substituição em **Novo texto**. Você pode alterar outras linhas e páginas antes de gerar a prévia e baixar uma cópia.

A substituição remove o conteúdo textual selecionado e insere o novo no mesmo lugar; não cobre o original com uma caixa. A posição, a cor e uma família de fonte compatível são usadas na substituição. Fontes personalizadas não têm garantia de aparência idêntica. O texto pode diminuir para caber na largura original; substituições muito longas são recusadas. Não há reorganização de parágrafos ou suporte a quebras de linha nesta ferramenta.

A verificação é por página e conservadora: texto invisível, imagens ocupando a maior parte da página e alguns estilos complexos bloqueiam a edição. Isso evita editar camadas de OCR de digitalizações comuns. PDF não possui um indicador universal de origem/OCR; reconstruções que já tenham virado texto visível nativo podem não ser distinguíveis. Linhas com estilos mistos, caracteres fora do conjunto latino ou texto inclinado podem não ser editáveis. Formulários têm sua própria ferramenta.

### Edição em etapas e organização visual

Depois de gerar e revisar uma prévia, use **Aplicar e continuar** para torná-la o documento de trabalho da próxima ferramenta. **Baixar PDF** exporta a prévia válida ou o documento já aplicado. **Desfazer** e **Refazer** recuperam etapas aplicadas; **Restaurar original** recupera o arquivo aberto no início da sessão. O histórico guarda até dez etapas anteriores e até 100 MB de arquivos anteriores, além do original e do documento atual. Documentos maiores podem não ter uma etapa disponível para desfazer. O histórico é mantido apenas durante a sessão; abrir outro arquivo inicia um novo histórico.

Em **Páginas → Reordenar páginas**, arraste as miniaturas ou use os botões **Mover antes**, **Mover depois**, **Duplicar** e **Remover**. A sequência numérica permanece disponível para digitação. As mudanças ficam na prévia até clicar em **Aplicar e continuar**. **Cancelar operação** interrompe o processamento e descarta a prévia, preservando o documento de trabalho.

### Converter arquivos no navegador

A categoria **Converter arquivos** oferece:

- **PDF para imagens:** exporte todas as páginas ou intervalos como `3, 1-2` para PNG ou JPG, mantendo a ordem indicada. Escolha de 36 a 600 DPI e qualidade JPG de 1 a 100. O download é um ZIP com uma imagem por página, inclusive quando apenas uma página é escolhida.
- **Imagens para PDF:** adicione PNG/JPG, organize a lista pelos botões e escolha A4, Carta ou tamanho da imagem, orientação e margens em pontos. Cada imagem ocupa uma página e mantém suas proporções, sem recorte. O resultado é baixado e aberto para continuar editando em uma nova sessão.
- **PDF para TXT:** exporte texto selecionável em UTF-8, com separadores de página e seleção de intervalos. A ordem de leitura depende da estrutura do documento; páginas digitalizadas sem texto precisam de OCR, disponível em **Converter arquivos → Reconhecer texto (OCR)**.

As conversões usam o documento de trabalho, incluindo alterações confirmadas com **Aplicar e continuar**. Todos os arquivos permanecem no dispositivo. O processamento ocorre em worker, mostra progresso por página/imagem e pode ser cancelado. A exportação de imagens limita cada página a 40 megapixels e o conjunto de imagens a 256 MB antes de montar o ZIP; reduza a resolução ou divida os intervalos se atingir esses limites. Imagens de entrada também devem ter até 40 megapixels. A capacidade efetiva depende da memória do dispositivo.

### Reconhecer texto, extrair imagens e tabelas

Em **Converter arquivos**:

- **Reconhecer texto (OCR):** português, inglês ou ambos, com resolução de 100 a 300 DPI e seleção de páginas. O PDF pesquisável mantém as páginas originais e acrescenta uma camada de texto invisível; confira a prévia e use **Aplicar e continuar** para usar o texto em outras ferramentas. Também é possível baixar TXT. Por padrão, páginas que já contêm texto são preservadas; a opção de reconhecer essas páginas também pode duplicar texto já existente, portanto use-a apenas quando necessário. OCR não garante transcrição perfeita, correção de inclinação ou leitura de manuscritos. O PDF usa caracteres latinos; linhas com outros caracteres geram aviso e podem ser recuperadas na exportação TXT.
- **Extrair imagens incorporadas:** baixa PNGs na resolução nativa em ZIP, por ocorrência nas páginas selecionadas. Não rasteriza a página inteira e não reproduz seu recorte, transformação ou composição visual. Desenhos vetoriais não são exportados. Limites: 40 megapixels por imagem e 256 MB de imagens por lote.
- **Extrair tabelas:** detecta colunas pelo alinhamento de texto horizontal, permite restringir a área e informar divisórias em porcentagem da página. A prévia permite editar células antes de baixar CSV ou XLSX. Cada página gera uma tabela/aba; múltiplos CSVs são entregues em ZIP. A área e as divisórias aplicam-se às páginas selecionadas. Para tabelas digitalizadas, aplique OCR primeiro e revise o resultado: células mescladas, múltiplas tabelas, linhas quebradas e leiautes complexos exigem ajustes. A prévia mostra 50 linhas por vez; os controles navegam pelo restante, e a exportação inclui todas as linhas. Limites: 100 páginas, 1000 linhas por página, 50 colunas e 100 mil células no arquivo exportado. Valores são preservados como texto, inclusive números, datas e zeros à esquerda.

O OCR executa uma página de cada vez, limita a rasterização a 40 megapixels por página e libera os workers ao terminar ou cancelar. Os recursos OCR (aproximadamente 48 MB para todas as variantes e idiomas distribuídos) são separados do carregamento inicial; o navegador baixa apenas os módulos e idiomas necessários à tarefa. Os documentos permanecem locais. Os mesmos limites de tempo por operação e de memória do dispositivo continuam aplicáveis.

### Word e outros arquivos Office

Em **Converter arquivos → PDF para Word (DOCX)**, escolha:

- **Texto editável e imagens:** reconstrói linhas de texto com tamanho de fonte, negrito, itálico e cor, além das imagens incorporadas. **Reconstruir tabelas por bordas e alinhamento** fica ativado por padrão e gera grades com larguras explícitas. Detecta tabelas separadas na mesma página, usa bordas vetoriais quando disponíveis e mantém células vazias, texto em várias linhas e mesclagens retangulares reconhecidas. Nas tabelas sem bordas, usa espaços consistentes entre colunas; fragmentos curtos sem estrutura clara permanecem como texto. A remoção do texto da página considera os caracteres efetivamente incluídos nas células, preservando notas laterais e evitando duplicações. Fontes PDF comuns e seus nomes de subconjunto são normalizados para famílias compatíveis com o Office. A estrutura original de parágrafos, fontes personalizadas, colunas, gráficos vetoriais e leiautes complexos não tem fidelidade garantida; revise o resultado no Word ou LibreOffice. Páginas sem texto precisam de OCR antes dessa modalidade. Nas digitalizações com OCR, o fundo da página é omitido no modo editável para evitar duplicar a imagem e o texto reconhecido.
- **Páginas como imagens:** inclui uma imagem de cada página selecionada, renderizada a 150 DPI, mantendo a aparência geral. O conteúdo dessas páginas não é texto editável no Word. Útil quando o visual é mais importante que a edição. O tamanho físico da página pode ser ajustado para caber nas restrições do Word, e pequenas diferenças de margens e paginação dependem do programa que abrir o DOCX.

Seleção e ordem de páginas usam o campo comum da conversão. Cada página de origem gera uma seção no DOCX. Limites: 100 páginas, 1 milhão de caracteres, imagens de até 40 megapixels e 128 MB de imagens por lote.

Em **Office para PDF**, escolha um **DOCX, XLSX ou PPTX** de até 50 MB. O LibreOffice WebAssembly converte localmente, e o PDF abre no editor para revisão. Use **Baixar PDF convertido** ou escolha outra ferramenta para continuar editando. O documento convertido inicia uma nova sessão de histórico. Arquivos antigos DOC/XLS/PPT, documentos criptografados ou com macros e pacotes com mais de 256 MB declarados após descompactação não são aceitos nesta etapa.

Essa conversão exige **Chrome/Edge atualizado com WebAssembly JSPI**. Navegadores incompatíveis recebem uma explicação e mantêm as demais ferramentas disponíveis. O motor usa aproximadamente 1 GB de memória em execução; prefira um computador. A primeira conversão baixa aproximadamente **80 MB** de recursos do próprio site, sob demanda. O cache HTTP pode reaproveitar os downloads, mas não há garantia de instalação offline. O processamento tem limite de cinco minutos e pode ser cancelado; cancelar remove o iframe e seus contextos, preservando o PDF que já estava aberto.

A conversão usa as fontes disponíveis no motor, o leiaute e as configurações de impressão do arquivo de origem. Planilhas podem ocupar várias páginas; fórmulas são recalculadas pelo LibreOffice e podem diferir do Excel. Apresentações são exportadas como páginas estáticas. Revise fontes, quebras, tabelas, fórmulas, imagens e gráficos antes de usar o resultado. Nenhum arquivo é enviado a um serviço externo.

O build baixa a release Office v0.2.0 com hashes SHA-256 fixados em `licenses/office/runtime.json`. Arquivos grandes permanecem em gzip e são descompactados no navegador, permitindo servir o site estaticamente sem cabeçalhos especiais. Os binários ficam em `static/vendor/office/`, são gerados no build e não entram no Git nem no arquivo de fontes do PerfectDF. O primeiro build também precisa de rede para esses downloads; execuções posteriores reutilizam `.cache/perfectdf/office-v0.2.0/`. Fontes, licenças, commits e instruções de reconstrução estão em **Licenças e fontes → Conversão Office**.

A detecção de tabelas para DOCX tem limites de 200 mil caracteres por página, 4 mil segmentos vetoriais, 50 colunas, 1000 linhas e 10 mil posições na grade por tabela. Quando a grade é ambígua ou excede esses limites, o texto é mantido no fluxo editável. Cores de fundo, bordas decorativas, tabelas aninhadas, cabeçalhos verticais, mesclagens irregulares e fontes indisponíveis podem exigir ajustes no editor de documentos. A exportação CSV/XLSX mantém seu fluxo próprio de revisão e divisórias manuais.

### Remover conteúdo definitivamente

Em **Proteção e tamanho → Remover conteúdo definitivamente**, desenhe uma área sobre a página ou ajuste posição/tamanho em porcentagem, clique em **Adicionar área à remoção** e repita nas páginas necessárias. Também é possível buscar até 50 termos, um por linha, em todas as páginas ou em um intervalo. A busca usa o texto do PDF; digitalizações sem OCR exigem marcação de área. Ela pode localizar variações de maiúsculas/minúsculas, portanto confira a prévia.

O resultado é uma **nova cópia reconstruída a 200 DPI**: o motor aplica as remoções de texto, pixels e desenhos nas áreas escolhidas e renderiza as páginas já alteradas. O arquivo final contém somente essas imagens e uma camada pesquisável reconstruída a partir do texto restante. Não copia os objetos originais das páginas, metadados, anexos, comentários, links ou campos interativos. Valores visíveis de formulários são fixados antes da remoção. A remoção de desenhos que tocam uma área pode atingir o objeto inteiro. Texto com caracteres fora do alfabeto latino continua visível como imagem, mas pode não entrar na camada de busca; um aviso aparece nesses casos.

Essa abordagem perde a edição de texto/vetores e a interatividade do PDF, e pode aumentar o arquivo. Confira visualmente as áreas, procure novamente os termos sensíveis e baixe ou use **Aplicar e continuar**. O original e o histórico continuam locais na sessão, permitindo desfazer a operação; eles não são incluídos no arquivo exportado. Limites: 100 páginas no documento, 500 áreas manuais, 5000 áreas encontradas por busca, 40 megapixels por página e 200 MB de imagens reconstruídas.

### Criar campos de formulário

Em **Formulários → Criar campos**, escolha texto, caixa de seleção ou lista suspensa. Informe um nome único, a página e a posição por desenho ou pelos controles de porcentagem; para listas, informe as opções, uma por linha. Use **Adicionar campo ao formulário** para preparar vários campos e depois gere a prévia. As coordenadas acompanham o PDF mesmo com zoom ou rotação da visualização.

Depois de **Aplicar e continuar**, abra **Preencher formulário** para inserir valores. Os campos novos começam vazios, preservam os campos existentes e podem ser achatados pela ferramenta habitual. A opção de obrigatório grava a propriedade no PDF; a validação de envio depende do leitor de PDF usado. Limites: até 100 campos por operação, nomes únicos de até 100 letras/números/espaços/hífens/sublinhados e até 100 opções distintas por lista.

### Comparar versões de PDF

Em **Comparar e processar em lote → Comparar PDFs**, o documento de trabalho é a versão anterior e o arquivo escolhido é a versão nova. O resultado lista páginas iguais, alteradas, adicionadas e removidas; permite ver as duas versões, um mapa visual de diferenças em vermelho e linhas de texto adicionadas/removidas. **Baixar relatório HTML** gera um arquivo independente, com as imagens e diferenças incluídas e sem dependências externas.

A correspondência usa o **número da página**, sem alinhamento automático de capítulos: inserir uma página pode deslocar as comparações seguintes. A aparência é comparada em prévias com lado maior de até 900 pixels e tolerância de 16/255 por canal; detalhes menores que essa resolução/tolerância podem não aparecer no mapa. Por isso o percentual visual é uma medida da prévia, não de equivalência documental ou validação de assinatura. Metadados, anexos e validade criptográfica não são comparados. Limites: 100 páginas por documento, 2 milhões de caracteres no conjunto e 64 MB de imagens de prévia. O original não é alterado.

### Processar PDFs em lote e reutilizar sequências

Em **Comparar e processar em lote → Processar em lote**, adicione PDFs e monte uma sequência de até dez etapas: girar páginas, comprimir, adicionar marca-d’água, numerar e fixar formulários. As etapas podem ser removidas ou movidas na lista. **Salvar sequência** baixa um JSON de configuração; **Carregar sequência JSON** restaura os ajustes. Esses arquivos não contêm PDFs nem senhas, e não há armazenamento automático dos documentos.

O navegador processa um arquivo por vez e libera seu worker ao terminar. Um erro de arquivo não interrompe os seguintes. O relatório mostra cada resultado e os tamanhos antes/depois; **Baixar resultados e relatório em ZIP** entrega os PDFs concluídos com prefixos numéricos para evitar colisões de nomes, além de `relatorio.json`. A numeração de páginas reinicia em cada PDF. A compressão usa os mesmos níveis estruturais da ferramenta individual.

**Cancelar operação** para a fila e preserva os resultados concluídos. O ZIP parcial registra os arquivos cancelados ou não processados. Alterar os arquivos ou a sequência limpa os resultados anteriores para que o download corresponda à configuração atual. Limites: 20 PDFs, até 100 MB por arquivo, 200 MB de entrada total e 200 MB de resultados por ZIP. Todo o processamento e os downloads são locais.

### Seleção múltipla e inserção no organizador

Em **Páginas → Reordenar páginas**, marque as caixas das miniaturas, ou use **Selecionar todas**. As ações de seleção movem o grupo antes/depois, giram 90°, duplicam, excluem ou mantêm somente as páginas escolhidas. A exclusão fica desabilitada quando deixaria o documento sem páginas. Arrastar uma miniatura selecionada move o grupo selecionado, mantendo sua ordem relativa; os botões oferecem alternativa por teclado e toque.

**Inserir depois da posição** define onde entram páginas novas: 0 é o início e o total de páginas é o fim. Insira uma página em branco A4, Carta ou com o tamanho da página vizinha. Para páginas de outro PDF, informe opcionalmente um intervalo como `3, 1-2` e escolha o arquivo; a ordem indicada é mantida. PDFs protegidos devem ser desbloqueados antes da inserção. A inserção preserva páginas nativas e suas anotações, sem rasterizar o documento.

Cada miniatura mostra um número para usar na sequência digitada e sua posição atual. Páginas novas recebem números adicionais, e páginas duplicadas repetem o número da origem. Alterações na seleção, sem executar uma ação, não mudam o PDF nem invalidam uma prévia pronta. Todas as alterações de conteúdo ficam na prévia até **Aplicar e continuar**, e podem ser desfeitas pelo histórico da sessão.

Ao combinar PDFs, os campos de formulário recebem prefixos `arquivo1_`, `arquivo2_` etc., como na junção. Ao duplicar uma página, seus campos ganham nomes independentes com sufixos `_copia2`, `_copia3` etc. Girar ou preencher uma cópia não modifica a página original. Referências a campos das páginas descartadas são removidas do formulário. Limites: 1000 páginas no resultado, 20 PDFs adicionais e 200 MB de arquivos de origem no processamento. Use a ferramenta específica de remoção definitiva quando precisar eliminar conteúdo sensível de uma cópia reconstruída.

### Posicionar textos e imagens na página

Em **Texto → Adicionar texto**, digite até 2000 caracteres, incluindo quebras de linha. Escolha fonte, tamanho entre 8 e 96 pontos e cor. A caixa aparece no documento: arraste para mover e use o canto para redimensionar. A largura controla a quebra automática de linhas; a altura é calculada pelo motor, com até 100 linhas. A prévia flutuante é desenhada pelo mesmo motor e com as mesmas medidas da exportação. No PDF final, o texto continua selecionável e pesquisável.

Em **Texto → Adicionar imagem**, escolha PNG ou JPG. Arraste e redimensione sobre a página, mantenha a proporção ou desmarque essa opção para ajustar largura e altura separadamente. PNG preserva a transparência. O navegador normaliza a orientação e as cores em um PNG local antes de inserir, para que a imagem no PDF corresponda à prévia. Limites: 50 MB no arquivo escolhido, 40 megapixels e 100 MB no PNG normalizado; reduza as dimensões caso ultrapasse esses limites. Os bytes e dimensões são verificados em worker antes da decodificação no navegador.

As duas ferramentas têm página, posição e dimensões em porcentagem, além de alinhamento à esquerda, centro, direita, topo e base. Esses controles usam a orientação da página no PDF; girar apenas a visualização não muda os valores exportados. Zoom, rolagem e densidade de pixels da tela não são usados como coordenadas do arquivo. É possível transferir o elemento para outra página; a proporção da imagem é recalculada para o novo tamanho de papel.

Com o elemento focado, as setas movem na direção da tela, Shift amplia o passo, `+`/`-` redimensiona e Delete/Backspace remove. Arraste e redimensionamento também aceitam toque. Ao alterar o conteúdo, a posição ou o tamanho, a prévia anterior fica desatualizada e seu download é bloqueado até gerar outra.

Cada ferramenta prepara um elemento por vez. Gere a prévia, confira e use **Aplicar e continuar** antes de inserir o próximo texto ou imagem, ou antes de trocar para a outra ferramenta para compor vários elementos no mesmo PDF. O histórico permite desfazer a aplicação. Elementos novos são inseridos sobre o conteúdo existente; a edição do texto original continua na ferramenta própria. Imagens e prévias temporárias são liberadas ao remover o elemento ou trocar o documento. Nenhum arquivo é enviado ao servidor.


### Compressão de imagens com conferência de qualidade

Em **Proteção e tamanho → Comprimir PDF**, marque **Também reduzir imagens** para habilitar a recompressão com perda de qualidade. A qualidade padrão é 75 e a resolução é mantida por padrão. O limite opcional só reduz imagens maiores e conserva a proporção; uma imagem compartilhada entre páginas é processada uma vez. Cada substituição precisa reduzir o tamanho do stream, e o PDF final nunca substitui o arquivo de entrada por um maior.

São elegíveis imagens opacas RGB/cinza de 8 bits, incluindo perfis ICC RGB convertidos para RGB pelo MuPDF. Máscaras, transparências, CMYK, cores indexadas/especiais, decodificações personalizadas e imagens acima de 40 megapixels são preservadas. A operação aceita até 120 megapixels de imagens elegíveis e 100 mil objetos; ao exceder o limite, informa o erro sem modificar o documento. A compressão estrutural continua disponível para esses arquivos.

Clique em **Gerar prévia**, alterne **Original/Prévia** e use o zoom para conferir detalhes. O indicador informa tamanhos antes/depois e a redução percentual, ou avisa quando o arquivo foi mantido sem redução. Alterar qualidade, resolução ou outras opções bloqueia o download e a aplicação até gerar outra prévia. **Aplicar e continuar**, desfazer e refazer usam o histórico existente. Tudo é processado localmente, sem upload. No processamento em lote, os níveis de compressão estrutural permanecem disponíveis.

### Divisão avançada, recorte e tamanho de página

Em **Páginas → Dividir PDF**, escolha grupos de tamanho fixo, um arquivo por página ou intervalos personalizados. Por exemplo, `3,1; 2` cria uma parte com as páginas 3 e 1 nessa ordem e outra com a página 2. Cada grupo pode ser revisado pelo seletor **Parte para revisar**. **Gerar prévia**, **Baixar PDF** e **Aplicar e continuar** usam somente essa parte; **Baixar todas as partes em ZIP** gera todos os PDFs, com nomes `parte_001.pdf` etc., e `indice.json` com a correspondência das páginas originais. Formulários das partes continuam preenchíveis, e campos de páginas descartadas são removidos da árvore de formulário. Não repita uma página dentro do mesmo grupo; grupos diferentes podem reutilizar páginas. Limites: 100 MB na entrada, 1000 páginas no documento de origem, 200 partes, 2000 páginas de saída e 256 MB no conjunto de PDFs. Alterar as configurações cancela uma geração de ZIP em andamento.

Em **Páginas → Recortar páginas**, desenhe a área com mouse/toque ou ajuste esquerda, topo, largura e altura em porcentagem. A página de referência serve para desenhar; o campo **Páginas** define onde aplicar o recorte proporcional, incluindo páginas de tamanhos diferentes. Vazio seleciona todas. O recorte respeita a orientação original, os recortes anteriores, o zoom e a rotação de visualização. Deve manter pelo menos 18 pontos em cada dimensão. **O recorte apenas limita a área visível: o conteúdo externo permanece no arquivo.** Para apagar dados, use a ferramenta de remoção definitiva de conteúdo.

Em **Páginas → Redimensionar páginas**, escolha A4, A3, Carta, Ofício/Legal ou medidas personalizadas em milímetros, orientação e margem mínima. A orientação paisagem troca as medidas base de largura/altura, inclusive no modo personalizado. O conteúdo visível é escalado proporcionalmente e centralizado, com bordas extras se a proporção do papel for diferente. Medidas personalizadas: 12,7–5080 mm; a margem precisa deixar ao menos 18 pontos de área útil em cada dimensão. O campo **Páginas** limita a alteração; vazio seleciona todas.

O redimensionamento mantém texto selecionável, vetores, imagens, anotações, links e campos de formulário. Ajusta coordenadas de destinos internos explícitos e nomeados e conserva a rotação intrínseca das páginas; áreas de conteúdo e aparências de anotações ocultadas por recortes anteriores continuam limitadas à região visível. Campos inteiramente fora dessa região ficam ocultos. O PDF não é rasterizado. Gere e confira a prévia antes de baixar ou aplicar; alterações nas opções invalidam a prévia. Aplicar, desfazer, refazer e restaurar original seguem o histórico da sessão. Todo o processamento é local.

---

<a id="instalacao"></a>

## Instalar a biblioteca Python

Recomenda-se o uso de um ambiente virtual (`venv`):

```bash
# Clone o repositório
git clone https://github.com/albqrmario-dev/PerfectDF.git perfectdf
cd perfectdf

# Crie e ative o ambiente virtual
python3 -m venv venv
source venv/bin/activate  # No Linux/macOS
# ou: venv\Scripts\activate  # No Windows

# Instale a biblioteca e o comando perfectdf a partir deste repositório
python -m pip install .
perfectdf --help
```

Python 3.10 ou superior. A instalação básica inclui apenas o PyMuPDF. Para trabalhar no código, executar a API e rodar os testes, use `python -m pip install -c constraints-python.txt -e '.[dev]'`. Para instalar somente a API opcional, use `python -m pip install -c constraints-python.txt '.[web]'`.

`constraints-python.txt` registra as versões Python do ambiente validado, incluindo dependências transitivas. Os arquivos `requirements.txt` e `requirements-dev.txt` continuam disponíveis para o fluxo anterior; aplique o mesmo arquivo de constraints ao utilizá-los. Atualizações de dependências devem passar pelos testes e pela verificação de instalação do pacote.

---

<a id="biblioteca"></a>

## 💡 Exemplos de Uso

Todas as funções principais podem ser importadas diretamente do pacote `perfectdf`:

```python
from perfectdf import (
    juntar_pdfs,
    extrair_paginas,
    girar_paginas,
    excluir_paginas,
    reordenar_paginas,
    ler_metadados,
    editar_metadados,
    extrair_texto,
    adicionar_texto,
    adicionar_marca_dagua,
    numerar_paginas,
    adicionar_nota,
    destacar_texto,
    comprimir_pdf,
    proteger_pdf,
    remover_senha,
    pdf_para_imagens,
    imagens_para_pdf,
    adicionar_imagem,
    listar_campos,
    preencher_formulario,
    achatar_formulario,
)
```

### 1. Manipulação de Páginas

#### Juntar PDFs
Une múltiplos arquivos PDF em um único documento resultante.
```python
juntar_pdfs(["capa.pdf", "capitulo1.pdf", "anexos.pdf"], saida="documento_completo.pdf")
```

#### Extrair Páginas
Extrai páginas específicas (base 1) para um novo arquivo na ordem indicada.
```python
extrair_paginas("documento.pdf", paginas=[1, 3, 5], saida="paginas_selecionadas.pdf")
```

#### Girar Páginas
Aplica rotação (múltiplos de 90 graus: 90, 180, 270, -90) em páginas específicas.
```python
girar_paginas("documento.pdf", paginas=[2], graus=90, saida="documento_girado.pdf")
```

#### Excluir Páginas
Remove páginas específicas (base 1) e salva o PDF resultante.
```python
excluir_paginas("documento.pdf", paginas=[2, 4], saida="documento_sem_paginas.pdf")
```

#### Reordenar Páginas
Reorganiza a sequência de páginas aceitando listas de inteiros ou strings formatadas (ex: `"3, 1-2"`).
```python
reordenar_paginas("documento.pdf", ordem="3, 1-2", saida="documento_reordenado.pdf")
```

---

### 2. Metadados e Texto

#### Ler Metadados
Obtém o dicionário de metadados do documento.
```python
metadados = ler_metadados("documento.pdf")
print(metadados.get("title"), metadados.get("author"))
```

#### Editar Metadados
Modifica campos padrão (`title`, `author`, `subject`, `keywords`).
```python
novos = {
    "title": "Relatório Anual 2026",
    "author": "Equipe PerfectDF",
    "subject": "Financeiro",
    "keywords": "relatório, pdf, 2026",
}
editar_metadados("documento.pdf", novos=novos, saida="documento_atualizado.pdf")
```

#### Extrair Texto
Extrai o texto legível de páginas específicas ou de todo o PDF.
```python
# Todas as páginas
texto = extrair_texto("documento.pdf")

# Páginas selecionadas (string ou lista)
texto_parcial = extrair_texto("documento.pdf", paginas="1-3, 5")
print(texto)
```

#### Adicionar Texto
Insere texto com fonte, tamanho, cor e posição visual configuráveis.
```python
adicionar_texto(
    pdf="documento.pdf",
    pagina=1,
    texto="Aprovado pela Diretoria",
    posicao=(50, 100),
    fonte="helv",
    tamanho=14,
    cor="azul",  # ou tupla RGB: (0.0, 0.5, 1.0)
    saida="documento_aprovado.pdf",  # Opcional: se omitido, modifica o próprio arquivo
)
```

---

### 3. Anotações e Marcações

#### Adicionar Marca d'Água
Insere uma marca d'água diagonal, centralizada e translúcida.
```python
adicionar_marca_dagua(
    caminho="documento.pdf",
    saida="documento_confidencial.pdf",
    texto="CONFIDENCIAL",
    opacidade=0.25,
    angulo=45,
    tamanho_fonte=48,
)
```

#### Numerar Páginas
Adiciona rodapé ou cabeçalho de numeração configurável.
```python
numerar_paginas(
    caminho="documento.pdf",
    saida="documento_numerado.pdf",
    formato="Página {n} de {total}",
    posicao="rodape-centro",  # ou: 'rodape-direita', 'topo-centro', etc.
    inicio=1,
)
```

#### Adicionar Nota (Post-it)
Adiciona uma anotação pop-up em coordenadas visuais específicas.
```python
adicionar_nota(
    caminho="documento.pdf",
    saida="documento_com_nota.pdf",
    pagina=1,
    texto="Revisar estes números antes do envio.",
    posicao=(50, 100),
)
```

#### Destacar Texto
Localiza termos e aplica anotações de realce (`destaque`, `sublinhado` ou `riscado`).
```python
resultado = destacar_texto(
    caminho="documento.pdf",
    saida="documento_destacado.pdf",
    termo="importante",
    tipo="destaque",
    cor="amarelo",
    ignorar_maiusculas=True,
)
print(f"Total de ocorrências destacadas: {resultado['total_ocorrencias']}")
```

---

### 4. Formulários PDF (AcroForm)

#### Listar Campos de Formulário
Retorna todos os campos do formulário com seus tipos, valores e páginas.
```python
campos = listar_campos("formulario.pdf")
for campo in campos:
    print(
        f"Nome: {campo['nome']} | Tipo: {campo['tipo']} | Valor: {campo['valor']} | Pág: {campo['pagina']}"
    )
```

#### Preencher Formulário
Preenche campos de texto, checkboxes e outros widgets pelo nome.
```python
valores = {
    "nome_completo": "João Silva",
    "email": "joao@exemplo.com",
    "aceito_termos": True,
}
preencher_formulario(
    "formulario.pdf", valores=valores, saida="formulario_preenchido.pdf"
)
```

#### Achatar Formulário (Flatten)
Converte os campos editáveis em conteúdo fixo permanente (não editável).
```python
achatar_formulario("formulario_preenchido.pdf", saida="formulario_final.pdf")
```

---

### 5. Segurança e Otimização

#### Proteger com Senha
Criptografa o PDF com AES-256 definindo senha de usuário e opcionalmente de proprietário.
```python
proteger_pdf(
    caminho="documento.pdf",
    saida="documento_protegido.pdf",
    senha_usuario="senha123",
    senha_dono="admin456",
)
```

#### Remover Senha
Descriptografa um documento PDF protegido.
```python
remover_senha(
    caminho="documento_protegido.pdf", senha="senha123", saida="documento_aberto.pdf"
)
```

#### Comprimir PDF
Reduz o tamanho do arquivo utilizando diferentes níveis (`baixo`, `medio`, `alto`).
```python
estatisticas = comprimir_pdf(
    "documento.pdf", saida="documento_comprimido.pdf", nivel="medio"
)
print(f"Economia de espaço: {estatisticas['economia_percentual']}%")
```

---

### 6. Conversão PDF ↔ Imagens

#### PDF para Imagens
Renderiza páginas do PDF como arquivos de imagem (PNG ou JPG).
```python
imagens = pdf_para_imagens(
    caminho="documento.pdf", pasta_saida="imagens_extraidas", dpi=150, formato="png"
)
print("Imagens geradas:", imagens)
```

#### Imagens para PDF
Cria um PDF a partir de uma sequência ordenada de imagens.
```python
imagens_para_pdf(
    imagens=["pagina_001.png", "pagina_002.png"], saida="documento_compilado.pdf"
)
```

#### Adicionar Imagem a uma Página
Insere uma imagem em uma posição específica, com controle de tamanho ou escala proporcional.
```python
adicionar_imagem(
    pdf="documento.pdf",
    pagina=1,
    imagem="logo.png",
    posicao=(50, 50),
    tamanho=(
        150,
        80,
    ),  # Ou apenas 150 para largura proporcional, ou None para tamanho original
    saida="documento_com_logo.pdf",  # Opcional: se omitido, modifica o próprio arquivo
)
```

---

<a id="cli"></a>

## 🖥️ Uso via Linha de Comando (CLI)

Após instalar o pacote, use `perfectdf --help`. Os exemplos com `python -m perfectdf` abaixo oferecem os mesmos comandos.

O **PerfectDF** disponibiliza uma interface CLI completa executável via módulo Python:

```bash
python -m perfectdf --help
```

### Comandos da CLI

- **Juntar PDFs:**
  ```bash
  python -m perfectdf juntar doc1.pdf doc2.pdf -o unificado.pdf
  ```

- **Extrair Páginas:**
  ```bash
  python -m perfectdf extrair documento.pdf -p "1,3,5" -o extraido.pdf
  ```

- **Girar Páginas:**
  ```bash
  python -m perfectdf girar documento.pdf -p "1-3" -g 90 -o girado.pdf
  ```

- **Excluir Páginas:**
  ```bash
  python -m perfectdf excluir documento.pdf -p "2,4" -o sem_paginas.pdf
  ```

- **Reordenar Páginas:**
  ```bash
  python -m perfectdf reordenar documento.pdf --ordem "3, 1-2" -o reordenado.pdf
  ```

- **Metadados (Ler ou Editar):**
  ```bash
  # Visualizar metadados
  python -m perfectdf metadados documento.pdf

  # Editar metadados
  python -m perfectdf metadados documento.pdf --titulo "Novo Titulo" --autor "Equipe" -o atualizado.pdf
  ```

- **Extrair Texto:**
  ```bash
  # Imprimir no terminal
  python -m perfectdf texto documento.pdf -p "1-3"

  # Salvar em arquivo
  python -m perfectdf texto documento.pdf -o conteudo.txt
  ```

- **Adicionar Texto:**
  ```bash
  python -m perfectdf adicionar-texto documento.pdf -p 1 -t "Aprovado" --posicao "100,200" --cor "azul" -o aprovado.pdf
  ```

- **Adicionar Imagem:**
  ```bash
  python -m perfectdf adicionar-imagem documento.pdf -p 1 -i logo.png --posicao "50,50" --tamanho "150,80" -o saida.pdf
  ```

- **Marca d'Água:**
  ```bash
  python -m perfectdf marca-dagua documento.pdf "CONFIDENCIAL" -o protegido.pdf --opacidade 0.2
  ```

- **Adicionar Nota:**
  ```bash
  python -m perfectdf adicionar-nota documento.pdf -p 1 -t "Revisar este trecho" --posicao "50,100" -o documento_com_nota.pdf
  ```

- **Numerar Páginas:**
  ```bash
  python -m perfectdf numerar documento.pdf -o numerado.pdf --posicao rodape-direita --formato "Pág. {n}/{total}"
  ```

- **Listar Campos de Formulário:**
  ```bash
  python -m perfectdf listar-campos formulario.pdf
  ```

- **Preencher Formulário:**
  ```bash
  python -m perfectdf preencher formulario.pdf --campo "nome=João Silva" --campo "cidade=São Paulo" -o preenchido.pdf
  ```

- **Achatar Formulário:**
  ```bash
  python -m perfectdf achatar formulario.pdf -o fixo.pdf
  ```

- **Comprimir PDF:**
  ```bash
  python -m perfectdf comprimir documento.pdf -o comprimido.pdf --nivel alto
  ```

- **Proteger e Remover Senha:**
  ```bash
  # Proteger
  python -m perfectdf proteger documento.pdf -s "senha123" -o protegido.pdf

  # Remover senha
  python -m perfectdf remover-senha protegido.pdf -s "senha123" -o desbloqueado.pdf
  ```

- **Conversão PDF ↔ Imagens:**
  ```bash
  # PDF para Imagens
  python -m perfectdf pdf-para-imagens documento.pdf -o pasta_imagens/ --dpi 200 --formato png

  # Imagens para PDF
  python -m perfectdf imagens-para-pdf img1.png img2.png -o saida.pdf
  ```

---

<a id="api"></a>

### API Python opcional

Instale o extra `web` e execute:

```bash
python -m pip install -c constraints-python.txt '.[web]'
uvicorn perfectdf.web.app:app --reload
```

Abra `http://127.0.0.1:8000/docs` para explorar a API. Sem os motores estáticos gerados, a raiz redireciona para essa documentação. Para servir também a interface a partir do checkout, execute antes `npm ci && npm run build`. O wheel Python inclui biblioteca, CLI, API e arquivos leves da interface; os motores WASM são preparados pelo build do site.

Os clientes da API Python continuam usando as rotas existentes, com limite de 50 MB por upload. A interface usa exclusivamente o motor local. A API retorna `400` para seleções de páginas malformadas e aceita nomes Unicode nos downloads.

---

<a id="desenvolvimento"></a>

## 🧪 Como Rodar os Testes

Para executar a suíte de testes com o [pytest](https://pytest.org/):

```bash
# Ative o ambiente virtual
source venv/bin/activate

# Instale as dependências de desenvolvimento
python -m pip install -c constraints-python.txt -e '.[dev]'

# Prepare os arquivos estáticos usados pelos testes da API
npm ci
npm run build

# Execute todos os testes
pytest

# Ou com saída detalhada
pytest -v

# Construa e instale o wheel em outro ambiente, fora do repositório
npm run test:package
```

O CI também executa `test:package`: constrói o wheel, instala as dependências em um ambiente vazio e verifica importação, CLI, edição de PDF, licença e API sem depender do diretório do projeto.

### Organização do frontend

`app.js` integra as ferramentas e o documento atual. O estado de cada responsabilidade fica em módulos próprios:

| Módulo | Responsabilidade |
| --- | --- |
| `editing-history.js` | Aplicar edições, desfazer/refazer, restaurar e limitar o histórico |
| `operation-controller.js` | Identidade das operações, cancelamento e descarte de resultados antigos |
| `document-viewer.js` | PDF.js, renderização, navegação, zoom, rotação e liberação de workers |
| `form-editor.js` | Leitura e preenchimento de campos, vinculados ao PDF de origem |
| `text-editor.js` | Seleção de texto existente, substituições e marcações na página |
| `local-pdf.js` | Comunicação com os workers locais e prazos das operações |

Os motores de páginas, conteúdo, extração, OCR e conversão continuam separados por função. Ao alterar coordenadas ou o ciclo de vida do documento, execute os testes de navegador de assinatura, texto, recorte, cancelamento e carregamentos atrasados.

### Medir desempenho

Execute `npm run benchmark` para gerar PDFs determinísticos de três páginas, 250 páginas, quatro páginas de imagens (aproximadamente 25 MB) e uma digitalização. Ele mede abertura com renderização concluída, rotação, compressão, conversão PNG e OCR. Os tempos do motor incluem a inicialização e a liberação do worker; a abertura mede também o visualizador. Cada caso tem uma execução de aquecimento e três amostras; `PERFECTDF_BENCH_REPETITIONS` aceita de 1 a 20 repetições.

O resultado fica em `.cache/perfectdf/benchmark.json`, com ambiente, tamanhos dos arquivos, amostras e medianas. Copie esse arquivo antes de outra rodada e compare com `node scripts/compare-benchmarks.mjs antes.json depois.json`. Compare no mesmo computador e com as mesmas versões. Os tempos não são usados como limites rígidos no CI.

`mainThreadHeapBytes` mede somente o heap JavaScript da página após a operação; não inclui memória WASM, workers, canvas ou o consumo total do navegador. Os testes verificam separadamente a liberação dos workers ao concluir e remover o documento. Esses documentos de referência não representam todos os PDFs possíveis, especialmente documentos com conteúdo vetorial complexo, centenas de imagens ou arquivos danificados.

---

### Verificar o motor e a interface

```bash
npm test
npx playwright install chromium firefox webkit
npm run test:browser
```

Os testes do motor verificam PDFs gerados (páginas, texto, anotações, formulários, compressão e senhas), incluindo leitura de um documento maior que 50 MB. Os testes de navegador usam um servidor puramente estático e verificam prévia/download e ausência de uploads ou chamadas à API.

---

### Validar antes de publicar

```bash
npm ci
python3 -m pip install -c constraints-python.txt -e '.[dev]'
npx playwright install chromium firefox webkit
npm run check
```

`npm run check` gera `dist/`, testa o motor de PDF e os arquivos de licenças/fontes, executa a suíte Python e os testes de navegador. Ative o ambiente virtual Python antes de executar esse comando. Em uma distribuição Linux suportada pelo Playwright, instale as dependências com `npx playwright install --with-deps chromium firefox webkit`.

O workflow `.github/workflows/check.yml` executa essas verificações em pushes e pull requests, usando Node.js 22, Python 3.12 e os três motores de navegador. O build vem antes dos testes Python porque eles também verificam os arquivos estáticos, licenças e fontes gerados. Para executar somente a suíte Python após o build, use `npm run test:python`.

A suíte completa existente roda em Chromium. Os projetos Firefox e WebKit verificam abertura, prévia, download, histórico, preenchimento de formulários, teclado em tela pequena e mensagens de compatibilidade Office. Chromium e WebKit também executam auditorias axe das regras WCAG A/AA em claro e escuro, incluindo documento aberto, formulários e resultados de texto. Isso cobre verificações automáticas; não substitui testes manuais com leitores de tela ou em aparelhos reais. Para selecionar um motor, use `npx playwright test --project=firefox`. Em falhas, traces e capturas ficam em `test-results/` e são guardados pelo CI.

Cada auditoria axe usa uma página isolada e ocorre depois das interações do cenário. O projeto Firefox mantém os testes funcionais, mas não executa axe: o driver atual encerrou páginas nativamente durante as auditorias, mesmo isoladas, e há uma [regressão conhecida envolvendo Firefox e axe](https://github.com/microsoft/playwright/issues/44135). Reavalie essa restrição ao atualizar o Playwright. As regras permanecem habilitadas em Chromium e WebKit. WebKit no Linux valida esse motor; testes em Safari e aparelhos Apple reais continuam sendo uma etapa manual.

A publicação deve incluir os arquivos de interface, imagens, fontes, scripts de build, `package.json`, `package-lock.json`, `vercel.json`, testes e licenças. `dist/`, `node_modules/` e `.cache/` são gerados localmente e não precisam ser enviados ao Git. A Vercel reconstrói `dist/` a partir do repositório.

### Publicar na Vercel

A versão pública está em **https://perfectdf.vercel.app**. Para confirmar uma atualização do site, verifique na Vercel se o deploy está em **Production**, com estado **Ready**, vinculado ao commit desejado e ao domínio principal. Um commit enviado ao GitHub pode gerar somente uma prévia, conforme a configuração do projeto.

Importe este repositório na Vercel. O `vercel.json` já define:

- Framework: Other (sem framework).
- Build: `npm run build`.
- Diretório de saída: `dist`.

O build inclui a página de licenças, um arquivo dos fontes desta publicação e os fontes completos do MuPDF. Na primeira execução, baixa aproximadamente 69 MB do arquivo oficial do MuPDF e verifica seu SHA-256; as próximas execuções locais usam `.cache/perfectdf/`. Esses fontes são downloads separados e não são carregados ao abrir o editor. O build precisa de acesso à rede caso o cache ainda não exista.

Não configure uma função Python para o site. A Vercel entrega apenas arquivos estáticos; uploads e downloads de PDFs são operações locais do navegador. A biblioteca Python, a CLI e a API continuam disponíveis para quem quiser executá-las localmente.

<a id="licenca"></a>

## 📄 Licença

Este projeto é distribuído sob os termos da licença **GNU Affero General Public License v3.0 (AGPL-3.0)** em conformidade com as dependências do [PyMuPDF](https://pymupdf.readthedocs.io/). Consulte [LICENSE](LICENSE), [THIRD_PARTY.md](THIRD_PARTY.md) e [as instruções de fontes e reconstrução](licenses/README.md) para mais detalhes. A página “Licenças e fontes” do site oferece as licenças e os fontes da versão publicada.
