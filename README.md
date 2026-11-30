# Reino de Valdória

Jogo 3D de construção e exploração medieval para navegador. Desenvolva uma aldeia, monte fortificações e visite os castelos publicados por outros jogadores.

## Executar

Use Node.js 22.12+ ou 20.19+. O jogo precisa de um navegador com WebGL 2. No terminal desta pasta:

```sh
npm install
npm run dev
```

Abra [o jogo](http://localhost:5179), [a página de conta](http://localhost:5179/login.html) ou [o mapa-múndi](http://localhost:5179/mapa.html). A API usa o servidor MongoDB em `mongodb://127.0.0.1:27017`. Use essa URI no MongoDB Compass para inspecionar o banco `reino_valdoria` e a coleção `kingdoms`. Copie `.env.example` para `.env` para alterar portas, host ou conexão. Com MongoDB indisponível, ainda é possível jogar e salvar no IndexedDB. Use `MONGODB_URI=disabled` para forçar o modo local.

No Windows com nvm, se `node --version` informar que nenhuma versão está ativa, selecione uma versão instalada com `nvm use`. Os testes locais usaram Node.js 22.23.3.

```sh
npm run build
npm start
```

A produção serve o build em [http://localhost:4189](http://localhost:4189). Para jogar em rede, os participantes devem acessar a mesma instância. Use o endereço IP da máquina servidora na rede local e permita a porta do jogo no firewall. Para acesso pela internet atrás de um proxy HTTPS, configure `SESSION_SECURE=true`.

## Construir, explorar e visitar

- Com as regras padrão, o **Reino principal** começa com 1.500 moedas e um **Castelo Nível 1**. Em **Configurações → Trocar reino**, **Terreno vazio** inicia sem construções. A **Cidade demonstrativa** tem um salvamento próprio e inclui o Grande Castelo de pedra, fortificações e moinho d’água. O último território selecionado reabre automaticamente.
- Em um reino sem muro, use **Catálogo → Castelos e defesa → Muralha da vila** para instalar o perímetro de nível 1 por 1.200 de ouro nas regras padrão. A muralha acompanha as expansões do território automaticamente. Abra **Fortificações da vila** nas ferramentas da câmera para enquadrar a muralha inteira ou um portão. Selecione um portão para abrir ou fechar. No modo de caminhada, também é possível usar **E** próximo a ele.
- Em **Construir**, selecione uma peça e posicione a prévia. Clique no terreno ou pressione Enter para confirmar. R e Shift+R giram, Esc cancela e as setas ajustam a prévia. Ative **Linha** para vias e muralhas, ou **Repetir** para continuar colocando a mesma peça.
- Clique em uma construção para mover, girar ou excluir. Mover e girar são gratuitos. Ctrl+Z desfaz a última operação, inclusive uma linha inteira ou expansão. Uma exclusão só devolve a peça quando desfeita. O custo de expansão aparece antes da compra e cada lado cresce em faixas de 36 m.
- Na visão aérea, arraste para girar, use o botão direito para deslocar e a roda para aproximar. **Enquadrar castelo**, no lado direito, aproxima a câmera do castelo. **Explorar** alterna para caminhada com WASD ou setas. Arraste para olhar, use J para capturar o mouse e E perto do portão para operá-lo. Em telas de toque, use os botões de caminhada e toque no portão para selecioná-lo.
- Em **Conta do jogador**, crie um usuário e uma senha. Marque **Levar meu reino deste navegador** para transferir o progresso local do Reino principal para a conta. Use **Já tenho um código de acesso** no cadastro para converter um perfil antigo e manter seu reino. Se houver um conflito entre mudanças locais e online, a versão local pode ser guardada em **Cópia de conflito**.
- O Reino principal de uma conta nova aparece no **Mapa-múndi** após o primeiro salvamento no MongoDB. As mudanças sincronizadas atualizam a visita. Use **Ocultar meu reino** ou **Mostrar meu reino** para mudar a visibilidade.
- Casas, castelos e outros alojamentos somam moradores ao reino assim que são construídos. Consulte o número de cada construção no catálogo ou selecione um edifício, inclusive durante uma visita.
- Selecione uma construção para melhorá-la com ouro. Os níveis disponíveis e seus efeitos aparecem em **Detalhes** no catálogo. As regras padrão incluem construções que chegam ao nível 5 ou 10, conforme o tipo. O painel administrativo pode configurar os valores por nível.
- No **Livro de missões**, conclua os objetivos do Reino principal e resgate XP para subir o nível da conta. O MongoDB guarda as missões resgatadas da conta. Como visitante sem conta, o livro tem um progresso próprio neste navegador.
- Busque um jogador ou reino, selecione uma miniatura e abra a visita 3D. O mapa também tem cinco castelos de NPC que podem ser visitados no modo local. Jogadores conectados que estiverem na mesma visita veem os avatares uns dos outros.

## Castelo Nível 1

Para adicionar variantes visuais por nível, exporte os arquivos GLB para `src/assets/` com o identificador do catálogo, como `hut-nivel-2.glb` ou `farm-nivel-3.glb`. Use a mesma origem e escala do modelo atual. O jogo carrega a variante disponível ao abrir ou melhorar a construção.

A fortificação inicial tem paliçada chanfrada, tábuas e palha texturizadas, salão da guarda aberto, torre de vigia com escada, estandartes pintados, trilha de lajes, barricas e fogueira. Os dois lados do portão giram em torno de dobradiças modeladas no SolidCraft. A colisão acompanha a abertura. A fogueira emite fumaça, brasas e luz ao anoitecer. Bandeiras e fogo são animados em tempo real e respeitam a preferência por movimento reduzido.

O [arquivo editável do Blender](models/castelo-nivel-1.blend) tem materiais e texturas empacotados e poses do portão e da bandeira na linha do tempo. As [ferragens editáveis](models/dobradica-palicada.sc) estão em SolidCraft. Os GLBs usados pelo jogo ficam em `src/assets/`. Para regenerar a fortificação no Blender, execute:

```sh
blender --background --factory-startup --python-exit-code 1 --python models/build_stockade.py
```

`npm run models` regenera a capela e a igreja. Consulte [a ficha dos ativos](models/ASSETS.md) para os eixos e origens.

## Verificação

```sh
npm test
npm run build
python -m pip install playwright
python -m playwright install chromium
npm run test:browser
```

Para incluir o multiplayer real nos testes de API e navegador, defina `VALDORIA_TEST_MONGO` com a URI do MongoDB antes de executá-los. Cada execução cria e remove um banco isolado com prefixo `reino_valdoria_test_`. Para usar o Edge instalado no Windows, defina também `VALDORIA_BROWSER_CHANNEL=msedge`.

A verificação cobre posicionamento, rotação, muralhas, jardins, apoios, portões, pontes, vias, economia, persistência, revisões, duas sessões multiplayer e navegação por toque. O renderizador agrupa peças estáticas e reutiliza geometrias. A qualidade **Leve** reduz resolução, remove sombras e limita moradores visuais.

A cidade demonstrativa tem 149 objetos colocados, incluindo 17 edifícios. Na janela de teste de 1280 × 800, o Edge automatizado com o renderizador por software SwiftShader registrou 1,5 FPS e 484 chamadas de desenho na qualidade Padrão. Esse cenário mede a execução por software.

O atlas é compartilhado. A edição acontece individualmente e visitas são de leitura, com presença atualizada a cada poucos segundos. A primeira versão se concentra em construção, decoração e exploração medieval.


## Administração de Valdória

Abra `/admin/r/valdoria` para configurar o ouro inicial, a muralha inicial, os ciclos de arrecadação e as tarifas de expansão. Em **Construções e níveis**, configure os custos, moradores, empregos, receita e produção de cada nível. O nível 1 define o preço da loja. Os níveis seguintes definem o custo da melhoria.

Em **Construções e níveis**, defina os **Pontos de ordem pública** de cada nível. O campo aceita números inteiros positivos ou negativos que podem ser representados com precisão. Cada peça contribui com os pontos do seu nível atual. Valores positivos somam, valores negativos subtraem e zero é neutro. Clique em **Publicar no jogo** para aplicar as regras também às construções já colocadas. O catálogo mostra os efeitos do nível 1 no cartão e permite consultar outros níveis em **Detalhes**. O efeito na produção e na arrecadação de ouro é a diferença entre os pontos positivos e negativos, dividida por 100 mais o menor desses totais, em porcentagem e com uma casa decimal. Totais iguais dão 0%. O indicador pode ultrapassar 1.000% em qualquer direção. A partir de −100%, a produção e a arrecadação ficam zeradas. Em **Reino e economia**, você pode configurar um bônus adicional calculado sobre a arrecadação base para cada 100 pontos positivos de saldo.

Defina `VALDORIA_ADMIN_TOKEN` no ambiente do servidor com pelo menos 24 caracteres, reinicie e use esse token para entrar no painel. As regras publicadas ficam em `game_settings` no MongoDB, no banco configurado em `MONGODB_DATABASE`. A instalação local usa `mongodb://127.0.0.1:27017` por padrão. Para usar um arquivo em uma instalação sem MongoDB, defina `VALDORIA_ECONOMY_FILE` explicitamente. As partidas carregam as regras ao abrir e consultam atualizações enquanto a aba está ativa.
