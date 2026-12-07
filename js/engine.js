/* ESCHER — regras, pontuação e estado da partida (sem DOM). */
(function (root) {
  const Cube = root.Cube;
  const RACK = 8;
  const MAX_EXCHANGE = 4;
  const PASS_LIMIT = 4; // turnos seguidos sem jogada (passar/trocar) que terminam a partida

  const DIST = { A: 14, E: 11, I: 10, O: 10, S: 8, U: 7, M: 6, R: 6, T: 5, D: 5, L: 5, C: 4, P: 4, N: 4,
    B: 3, 'Ç': 2, F: 2, G: 2, H: 2, V: 2, J: 2, Q: 1, X: 1, Z: 1 };
  const WEIGHTS = { A: 1, E: 1, I: 1, O: 1, S: 1, U: 1, M: 1, R: 1, T: 1, C: 2, D: 2, L: 2, P: 2,
    N: 3, B: 3, 'Ç': 3, F: 4, G: 4, H: 4, V: 4, J: 5, Q: 6, X: 8, Z: 8 };
  const BONUS = { fold: 4, core: 6, anchor: 3, explore: 5 };

  const clone = (o) => JSON.parse(JSON.stringify(o));

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function letterValue(state, l) {
    return state.config.letters === 'weighted' ? (WEIGHTS[l] || 1) : 1;
  }

  function newGame(config, names) {
    const cfg = Object.assign({ letters: 'simple', validation: 'auto', bag: 1, target: 0, rounds: 0 }, config || {});
    const bag = [];
    for (const [l, n] of Object.entries(DIST)) for (let i = 0; i < n * cfg.bag; i++) bag.push(l);
    shuffle(bag);
    const state = {
      v: 1,
      config: cfg,
      players: names.map((n) => ({ name: n })),
      board: {},
      bag,
      racks: names.map(() => []),
      scores: names.map(() => 0),
      current: 0,
      turn: 1,
      round: 1,
      passes: 0,
      claimed: {},
      explored: {},
      history: [],
      lastMove: null,
      over: false,
      result: null,
    };
    state.racks.forEach((_, p) => draw(state, p));
    return state;
  }

  function draw(state, p) {
    const rack = state.racks[p];
    while (rack.length < RACK && state.bag.length) rack.push(state.bag.pop());
  }

  /** Sequência contígua de casas ocupadas que passa por k ao longo da direção dir. */
  function runAt(occ, k, dir) {
    const back = [];
    let cur = { key: k, dir: Cube.neg(dir) };
    for (let i = 0; i < 60; i++) {
      const s = Cube.step(cur.key, cur.dir);
      if (s.key === k || !occ(s.key)) break;
      back.push({ key: s.key, dir: Cube.neg(s.dir) });
      cur = s;
    }
    const fwd = [];
    cur = { key: k, dir };
    for (let i = 0; i < 60; i++) {
      const s = Cube.step(cur.key, cur.dir);
      if (s.key === k || !occ(s.key)) break;
      fwd.push({ key: s.key, dir: s.dir });
      cur = s;
    }
    return back.reverse().concat([{ key: k, dir }], fwd);
  }

  /** Leituras possíveis de uma sequência: começar a ler para a direita ou para baixo, no máximo 1 dobra. */
  function readings(run) {
    let folds = 0;
    for (let i = 1; i < run.length; i++) if (run[i].key[0] !== run[i - 1].key[0]) folds++;
    if (folds > 1) return { folds, list: [] };
    const list = [];
    const ok = (a) => a === 'u' || a === 'v';
    const s = run[0];
    if (ok(Cube.axisOf(s.key[0], s.dir))) list.push(run.map((x) => x.key));
    const e = run[run.length - 1];
    if (ok(Cube.axisOf(e.key[0], Cube.neg(e.dir)))) list.push(run.map((x) => x.key).reverse());
    return { folds, list };
  }

  function faceAxes(f) {
    const F = Cube.FACES[f];
    return [F.u, F.v];
  }

  function perpendicular(k, dir) {
    const f = k[0];
    const a = Cube.axisOf(f, dir);
    return a === 'u' || a === '-u' ? Cube.FACES[f].v : Cube.FACES[f].u;
  }

  /**
   * Avalia uma jogada (lista de {key, l}) sem alterar o estado.
   * Devolve {ok, error, words:[{text, keys, fold, valid, score}], bonuses:[{label, pts}], total}.
   */
  function evaluate(state, player, placements, dict) {
    const res = { ok: false, error: null, words: [], bonuses: [], total: 0 };
    if (!placements || !placements.length) { res.error = 'Coloca pelo menos uma letra.'; return res; }
    const pmap = {};
    for (const p of placements) {
      if (!Cube.isKey(p.key)) { res.error = 'Casa inválida.'; return res; }
      if (state.board[p.key]) { res.error = 'Essa casa já está ocupada.'; return res; }
      if (pmap[p.key]) { res.error = 'Duas letras na mesma casa.'; return res; }
      pmap[p.key] = p.l;
    }
    // as letras têm de existir no rack
    const rack = state.racks[player].slice();
    for (const p of placements) {
      const i = rack.indexOf(p.l);
      if (i < 0) { res.error = 'A letra ' + p.l + ' não está no teu rack.'; return res; }
      rack.splice(i, 1);
    }

    const occ = (k) => !!(state.board[k] || pmap[k]);
    const letter = (k) => (state.board[k] ? state.board[k].l : pmap[k]);
    const placedKeys = placements.map((p) => p.key);
    const runs = [];

    if (placements.length === 1) {
      const k = placedKeys[0];
      for (const ax of faceAxes(k[0])) {
        const run = runAt(occ, k, ax);
        if (run.length >= 2) runs.push(run);
      }
    } else {
      const k0 = placedKeys[0];
      let main = null;
      for (const ax of faceAxes(k0[0])) {
        const run = runAt(occ, k0, ax);
        const set = new Set(run.map((x) => x.key));
        if (placedKeys.every((k) => set.has(k))) { main = run; break; }
      }
      if (!main) { res.error = 'As letras têm de ficar numa única linha contínua (pode dobrar uma aresta).'; return res; }
      runs.push(main);
      for (const el of main) {
        if (!pmap[el.key]) continue;
        const run = runAt(occ, el.key, perpendicular(el.key, el.dir));
        if (run.length >= 2) runs.push(run);
      }
    }

    if (!runs.length) {
      res.error = Object.keys(state.board).length
        ? 'A letra tem de formar palavra com letras já existentes.'
        : 'A primeira palavra precisa de pelo menos 2 letras.';
      return res;
    }

    const lower = (s) => s.toLowerCase();
    for (const run of runs) {
      const rd = readings(run);
      const raw = run.map((x) => letter(x.key)).join('');
      if (!rd.list.length) {
        res.error = rd.folds > 1
          ? '"' + raw + '" dobra mais do que uma aresta.'
          : '"' + raw + '" não pode ser lida: as palavras começam a ler-se para a direita ou para baixo.';
        return res;
      }
      let chosen = null;
      for (const keys of rd.list) {
        const text = keys.map(letter).join('');
        const valid = !dict || dict.has(lower(text));
        if (!chosen || (valid && !chosen.valid)) chosen = { text, keys, valid };
      }
      chosen.fold = rd.folds === 1;
      chosen.score = chosen.keys.reduce((s, k) => s + letterValue(state, letter(k)), 0) + (chosen.fold ? BONUS.fold : 0);
      res.words.push(chosen);
    }

    if (Object.keys(state.board).length) {
      const touches = res.words.some((w) => w.keys.some((k) => state.board[k]));
      if (!touches) { res.error = 'A jogada tem de ligar a uma letra já existente no cubo.'; return res; }
    }

    // bónus
    for (const k of placedKeys) {
      const sp = Cube.special(k);
      if (sp && !state.claimed[k]) {
        const name = Cube.FACES[k[0]].name;
        res.bonuses.push(sp === 'core'
          ? { label: 'Núcleo central (' + name + ')', pts: BONUS.core }
          : { label: 'Âncora (' + name + ')', pts: BONUS.anchor });
      }
    }
    const newFaces = [...new Set(placedKeys.map((k) => k[0]))].filter((f) => !state.explored[f]);
    for (const f of newFaces) res.bonuses.push({ label: 'Exploração: ' + Cube.FACES[f].name, pts: BONUS.explore });

    res.total = res.words.reduce((s, w) => s + w.score, 0) + res.bonuses.reduce((s, b) => s + b.pts, 0);
    res.ok = true;
    return res;
  }

  function finish(state, reason) {
    state.over = true;
    const best = Math.max(...state.scores);
    const winners = state.scores.map((s, i) => (s === best ? i : -1)).filter((i) => i >= 0);
    state.result = { reason, winners };
  }

  function endTurn(state, mover) {
    const cfg = state.config;
    if (!state.bag.length && !state.racks[mover].length) return finish(state, 'O cesto e o rack de ' + state.players[mover].name + ' ficaram vazios.');
    if (state.passes >= PASS_LIMIT) return finish(state, 'Sem jogadas: ' + PASS_LIMIT + ' turnos seguidos sem palavras.');
    if (cfg.target > 0 && state.scores.some((s) => s >= cfg.target)) return finish(state, 'Limite de ' + cfg.target + ' pontos atingido.');
    state.current = (state.current + 1) % state.players.length;
    state.turn++;
    if (state.current === 0) {
      state.round++;
      if (cfg.rounds > 0 && state.round > cfg.rounds) return finish(state, 'Limite de ' + cfg.rounds + ' rondas atingido.');
    }
  }

  function log(state, entry) {
    entry.turn = state.turn;
    state.history.unshift(entry);
    if (state.history.length > 60) state.history.length = 60;
  }

  /**
   * Aplica uma ação do jogador. action: {kind:'play', placements} | {kind:'exchange', letters} |
   * {kind:'pass'} | {kind:'challenge'}. Devolve {ok, error?, eval?}.
   */
  function act(state, player, action, dict) {
    if (state.over) return { ok: false, error: 'A partida já terminou.' };
    if (player !== state.current) return { ok: false, error: 'Não é a tua vez.' };
    const cfg = state.config;
    const name = state.players[player].name;

    if (action.kind === 'play') {
      const placements = (action.placements || []).map((p) => ({ key: p.key, l: String(p.l).toUpperCase() }));
      const ev = evaluate(state, player, placements, cfg.validation === 'free' ? null : dict);
      if (!ev.ok) return { ok: false, error: ev.error, eval: ev };
      const bad = ev.words.filter((w) => !w.valid);
      if (cfg.validation === 'auto' && bad.length) {
        return { ok: false, error: 'Palavra fora do dicionário: ' + bad.map((w) => w.text).join(', '), eval: ev };
      }
      const snapshot = cfg.validation === 'challenge' ? clone(Object.assign({}, state, { lastMove: null })) : null;
      const rack = state.racks[player];
      for (const p of placements) {
        rack.splice(rack.indexOf(p.l), 1);
        state.board[p.key] = { l: p.l, p: player, t: state.turn };
        if (Cube.special(p.key)) state.claimed[p.key] = true;
        state.explored[p.key[0]] = true;
      }
      state.scores[player] += ev.total;
      draw(state, player);
      state.passes = 0;
      log(state, { p: player, kind: 'play', words: ev.words.map((w) => ({ text: w.text, score: w.score, fold: w.fold })),
        bonuses: ev.bonuses, score: ev.total, keys: placements.map((p) => p.key) });
      state.lastMove = snapshot ? { player, words: ev.words.map((w) => w.text), snapshot } : null;
      endTurn(state, player);
      return { ok: true, eval: ev };
    }

    if (action.kind === 'exchange') {
      const letters = (action.letters || []).map((l) => String(l).toUpperCase());
      if (!letters.length) return { ok: false, error: 'Escolhe as letras a trocar.' };
      if (letters.length > MAX_EXCHANGE) return { ok: false, error: 'Só podes trocar até ' + MAX_EXCHANGE + ' letras.' };
      if (state.bag.length < letters.length) return { ok: false, error: 'Não há letras suficientes no cesto.' };
      const rack = state.racks[player].slice();
      for (const l of letters) {
        const i = rack.indexOf(l);
        if (i < 0) return { ok: false, error: 'A letra ' + l + ' não está no teu rack.' };
        rack.splice(i, 1);
      }
      state.racks[player] = rack;
      draw(state, player);
      state.bag.push(...letters);
      shuffle(state.bag);
      state.passes++;
      state.lastMove = null;
      log(state, { p: player, kind: 'exchange', n: letters.length });
      endTurn(state, player);
      return { ok: true };
    }

    if (action.kind === 'pass') {
      state.passes++;
      state.lastMove = null;
      log(state, { p: player, kind: 'pass' });
      endTurn(state, player);
      return { ok: true };
    }

    if (action.kind === 'challenge') {
      const lm = state.lastMove;
      if (cfg.validation !== 'challenge' || !lm || lm.player === player) return { ok: false, error: 'Não há jogada para contestar.' };
      const bad = lm.words.filter((w) => !dict.has(w.toLowerCase()));
      if (bad.length) {
        const snap = lm.snapshot;
        for (const k of Object.keys(state)) delete state[k];
        Object.assign(state, snap);
        state.current = player;
        state.lastMove = null;
        log(state, { p: player, kind: 'challenge', success: true, words: bad, against: lm.player });
        return { ok: true, msg: 'Contestação aceite: ' + bad.join(', ') + ' não existe. Jogada anulada.' };
      }
      state.lastMove = null;
      log(state, { p: player, kind: 'challenge', success: false, words: lm.words, against: lm.player });
      endTurn(state, player);
      return { ok: true, msg: 'Contestação falhou: todas as palavras são válidas. ' + name + ' perde a vez.' };
    }

    return { ok: false, error: 'Ação desconhecida.' };
  }

  /** Cópia do estado para enviar a um jogador sem revelar o rack do adversário nem a ordem do cesto. */
  function redact(state, viewer) {
    const s = clone(Object.assign({}, state, { lastMove: null }));
    s.racks = s.racks.map((r, i) => (i === viewer ? r : r.map(() => '?')));
    s.bag = s.bag.map(() => '?');
    if (state.lastMove) s.lastMove = { player: state.lastMove.player, words: state.lastMove.words };
    return s;
  }

  function buildDict(str) {
    return new Set(str.split(' '));
  }

  root.Engine = { RACK, MAX_EXCHANGE, DIST, WEIGHTS, BONUS, newGame, evaluate, act, redact, runAt, readings, letterValue, buildDict, clone };
})(typeof window !== 'undefined' ? window : globalThis);
