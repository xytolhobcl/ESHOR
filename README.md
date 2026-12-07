# ESCHER — 6 Faces 15×15

Jogo de palavras em português sobre um cubo 3D, para dois jogadores no browser.

## Jogar
- **Mesmo ecrã:** abre `index.html` (duplo clique) e escolhe "Mesmo ecrã".
- **Online:** os dois jogadores precisam do jogo (a pasta inteira, ou o jogo alojado num site estático como GitHub Pages) e de internet.
  Um escolhe "Criar sala online" e recebe um código de 5 letras; o outro escolhe "Entrar numa sala" e escreve o código.
  A ligação é direta entre browsers (WebRTC via PeerJS). O anfitrião guarda o estado e pode retomar a sala depois de recarregar a página.

## Ficheiros
- `js/cube.js` — geometria do cubo e travessia das arestas
- `js/engine.js` — regras, validação, pontuação, fim de partida
- `js/net.js` — ligação P2P
- `js/app.js` — interface (cubo 3D em CSS, vista plana da face com faixas das faces vizinhas, rack, teclado)
- `js/words.js` — dicionário (372 500 palavras, derivado de [jfoclpf/words-pt](https://github.com/jfoclpf/words-pt), GPL-3.0, com base no Projecto Natura da Universidade do Minho). Acentos removidos; Ç é uma letra própria.
- `test/engine.test.js` — testes de geometria e regras: `node test/engine.test.js`

## Decisões de regras (não definidas na especificação)
- Ao dobrar uma aresta, a palavra continua em linha reta sobre a superfície; na face seguinte pode ir em qualquer sentido. A palavra tem de **começar** a ler-se para a direita ou para baixo.
- +4 por cada palavra formada que dobra uma aresta. Núcleo e âncoras dão bónus a quem lá coloca uma letra primeiro.
- Fim de partida: cesto e um rack vazios, 4 turnos seguidos sem palavras (passar/trocar), ou limite de pontos/rondas.
- Modo desafio: contestação certa anula a jogada; contestação errada faz perder a vez.
- Cesto sem jokers: 117 letras (×2 ou ×3 configurável), distribuição do Scrabble português.
