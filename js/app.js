/* ESCHER — interface: lobby, cubo 3D, vista plana da face, rack e multijogador. */
(function () {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const { FACES, FACE_ORDER } = Cube;
  const D = 3;               // casas da face vizinha mostradas em cada borda
  const G = 15 + 2 * D;      // largura da grelha da vista plana
  const SAVE_LOCAL = 'escher.local';
  const SAVE_HOST = 'escher.host';
  const MODE_LABEL = { auto: 'Validação automática', challenge: 'Modo desafio', free: 'Modo livre' };

  const App = {
    dict: null,
    mode: null,          // 'local' | 'host' | 'guest'
    me: 0,
    state: null,
    cfg: null,
    hostName: '',
    pending: [],         // {key, l, i}
    selRack: null,
    cursor: null,        // {key, dir}
    dirPref: 'u',
    activeFace: 'F',
    hover: null,
    exMode: false,
    exSel: new Set(),
    revealed: true,
    hideBetween: true,
    awaiting: false,
    goShownTurn: null,
    lastTurnSeen: null,
    grid: [],            // índice da grelha -> key | null
    gridEls: [],
    gridIndex: {},       // key -> índice da grelha
    cells3d: {},
    rot: null,
    dragged: false,
  };
  window.EscherApp = App;

  /* ------------------------------------------------------------------ util */
  let toastTimer = null;
  function toast(msg, err) {
    const t = $('#toast');
    t.textContent = msg;
    t.className = 'toast' + (err ? ' err' : '');
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), err ? 4200 : 3000);
  }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function normLetter(ch) {
    const up = ch.toUpperCase();
    if (up === 'Ç') return 'Ç';
    const s = up.normalize('NFD').replace(/[̀-ͯ]/g, '');
    return /^[A-Z]$/.test(s) ? s : null;
  }
  const faceColor = (f) => 'var(--f' + f + ')';
  const fmtKey = (k) => { const p = Cube.parse(k); return FACES[p.f].name + ' (' + p.r + ',' + p.c + ')'; };

  /* ------------------------------------------------------------- estado */
  function viewer() { return App.mode === 'local' ? App.state.current : App.me; }
  function myRack() { return App.state ? App.state.racks[viewer()] : []; }
  function myTurn() {
    const s = App.state;
    if (!s || s.over || App.awaiting) return false;
    if (s.current !== viewer()) return false;
    if (App.mode !== 'local' && !Net.connected()) return false;
    return App.mode !== 'local' || App.revealed;
  }
  const pendingAt = (k) => App.pending.find((p) => p.key === k);
  const occupied = (k) => !!(App.state.board[k] || pendingAt(k));

  /* ------------------------------------------------------------- lobby */
  function initLobby() {
    $$('.tab').forEach((b) => b.addEventListener('click', () => {
      $$('.tab').forEach((x) => x.classList.toggle('active', x === b));
      $$('.tabpane').forEach((p) => (p.hidden = p.dataset.pane !== b.dataset.tab));
      $('#cfgBox').hidden = b.dataset.tab === 'join';
      $('#btnStart').textContent = { local: 'Começar partida', host: 'Criar sala', join: 'Entrar' }[b.dataset.tab];
      $('#lobbyStatus').textContent = '';
    }));
    $('#jCode').addEventListener('input', (e) => (e.target.value = e.target.value.toUpperCase()));
    $('#btnStart').addEventListener('click', startFromLobby);
    $('#btnResume').addEventListener('click', resumeSaved);
    $('#btnCancelRoom').addEventListener('click', () => { Net.close(); $('#waiting').hidden = true; App.mode = null; });
    refreshResume();
  }

  function readCfg() {
    return {
      validation: $('#cValidation').value,
      letters: $('#cLetters').value,
      bag: +$('#cBag').value,
      target: Math.max(0, +$('#cTarget').value || 0),
      rounds: Math.max(0, +$('#cRounds').value || 0),
    };
  }

  function loadSaved(k) { try { const s = JSON.parse(localStorage.getItem(k)); return s && s.state && !s.state.over ? s : null; } catch (e) { return null; } }

  function refreshResume() {
    const l = loadSaved(SAVE_LOCAL), h = loadSaved(SAVE_HOST);
    const b = $('#btnResume');
    if (h) { b.hidden = false; b.textContent = 'Retomar sala ' + h.code; b.dataset.which = 'host'; }
    else if (l) { b.hidden = false; b.textContent = 'Continuar partida no mesmo ecrã'; b.dataset.which = 'local'; }
    else b.hidden = true;
  }

  function startFromLobby() {
    if (!App.dict) return toast('O dicionário ainda está a carregar…');
    const tab = $('.tab.active').dataset.tab;
    if (tab === 'local') {
      const n1 = $('#lName1').value.trim() || 'Jogador 1';
      const n2 = $('#lName2').value.trim() || 'Jogador 2';
      App.mode = 'local';
      App.hideBetween = $('#lHide').checked;
      App.state = Engine.newGame(readCfg(), [n1, n2]);
      enterGame();
      if (App.hideBetween) showHandoff();
    } else if (tab === 'host') {
      App.mode = 'host';
      App.me = 0;
      App.cfg = readCfg();
      App.hostName = $('#hName').value.trim() || 'Anfitrião';
      App.state = null;
      setupNet();
      $('#lobbyStatus').textContent = 'A criar sala…';
      Net.host(null, (code) => {
        $('#lobbyStatus').textContent = '';
        $('#roomCode').textContent = code;
        $('#waitingMsg').textContent = 'À espera do segundo jogador…';
        $('#waiting').hidden = false;
      });
    } else {
      const code = $('#jCode').value.trim().toUpperCase();
      if (code.length !== 5) return toast('O código da sala tem 5 caracteres.', true);
      App.mode = 'guest';
      App.me = 1;
      App.state = null;
      App.guestName = $('#jName').value.trim() || 'Convidado';
      setupNet();
      $('#lobbyStatus').textContent = 'A ligar à sala ' + code + '…';
      Net.join(code);
    }
  }

  function resumeSaved() {
    if (!App.dict) return toast('O dicionário ainda está a carregar…');
    const which = $('#btnResume').dataset.which;
    if (which === 'local') {
      const s = loadSaved(SAVE_LOCAL);
      App.mode = 'local';
      App.state = s.state;
      App.hideBetween = s.hideBetween !== false;
      enterGame();
      if (App.hideBetween) showHandoff();
    } else {
      const s = loadSaved(SAVE_HOST);
      App.mode = 'host';
      App.me = 0;
      App.state = s.state;
      App.cfg = s.state.config;
      App.hostName = s.state.players[0].name;
      setupNet();
      Net.host(s.code, () => toast('Sala ' + s.code + ' aberta. O teu amigo pode voltar a entrar com este código.'));
      enterGame();
    }
  }

  function save() {
    if (!App.state) return;
    try {
      if (App.mode === 'local') localStorage.setItem(SAVE_LOCAL, JSON.stringify({ state: App.state, hideBetween: App.hideBetween }));
      if (App.mode === 'host') localStorage.setItem(SAVE_HOST, JSON.stringify({ state: App.state, code: Net.code }));
    } catch (e) { /* armazenamento cheio: ignorar */ }
  }

  function quitToLobby() {
    Net.close();
    App.mode = null;
    App.state = null;
    App.pending = [];
    App.exMode = false;
    $('#game').hidden = true;
    $('#lobby').hidden = false;
    $$('.overlay').forEach((o) => (o.hidden = true));
    $('#lobbyStatus').textContent = '';
    refreshResume();
  }

  /* ---------------------------------------------------------- rede */
  function setupNet() {
    Net.on({
      data: onNetData,
      status: onNetStatus,
      error: (m) => { toast(m, true); $('#lobbyStatus').textContent = m; App.awaiting = false; render(); },
    });
  }

  function broadcast() {
    if (App.mode === 'host' && App.state) Net.send({ t: 'state', state: Engine.redact(App.state, 1) });
  }

  function onNetStatus(s) {
    if (s === 'open') {
      if (App.mode === 'guest') Net.send({ t: 'hello', name: App.guestName });
      if (App.mode === 'host' && App.state) toast('O teu amigo voltou a ligar-se.');
    }
    if (s === 'closed') {
      App.awaiting = false;
      toast(App.mode === 'host' ? 'O teu amigo desligou-se. Pode voltar a entrar com o código ' + Net.code + '.' : 'Ligação perdida. Clica em "Religar" no topo.', true);
    }
    if (App.state) render();
  }

  function onNetData(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (App.mode === 'host') {
      if (msg.t === 'hello') {
        const name = String(msg.name || 'Convidado').slice(0, 16);
        if (!App.state) {
          App.state = Engine.newGame(App.cfg, [App.hostName, name]);
          $('#waiting').hidden = true;
          enterGame();
        } else {
          App.state.players[1].name = name;
          render();
        }
        save();
        broadcast();
      } else if (msg.t === 'act' && App.state) {
        const res = Engine.act(App.state, 1, msg.action || {}, App.dict);
        if (!res.ok) { Net.send({ t: 'err', msg: res.error }); return; }
        if (res.msg) { toast(res.msg); Net.send({ t: 'info', msg: res.msg }); }
        save();
        broadcast();
        render();
      }
    } else if (App.mode === 'guest') {
      if (msg.t === 'state') {
        const first = !App.state;
        const prevTurn = App.state && App.state.turn;
        App.state = msg.state;
        App.awaiting = false;
        if (first) { $('#lobbyStatus').textContent = ''; enterGame(); }
        else {
          if (prevTurn !== App.state.turn) App.pending = [];
          App.pending = App.pending.filter((p) => !App.state.board[p.key]);
          render();
        }
      } else if (msg.t === 'err') { App.awaiting = false; toast(msg.msg, true); render(); }
      else if (msg.t === 'info') toast(msg.msg);
      else if (msg.t === 'full') { toast('Essa sala já tem dois jogadores.', true); $('#lobbyStatus').textContent = 'Sala cheia.'; }
    }
  }

  /* ---------------------------------------------------------- jogo */
  function enterGame() {
    $('#lobby').hidden = true;
    $('#game').hidden = false;
    App.pending = [];
    App.cursor = null;
    App.selRack = null;
    App.exMode = false;
    App.revealed = !(App.mode === 'local' && App.hideBetween);
    App.lastTurnSeen = App.state.turn;
    App.goShownTurn = null;
    const first = Object.keys(App.state.board)[0];
    setActiveFace(first ? first[0] : 'F', true);
    sizeBoard();
    render();
  }

  /** Envia uma ação: localmente aplica no motor; no convidado envia ao anfitrião. */
  function submit(action) {
    if (App.mode === 'guest') {
      if (!Net.connected()) return toast('Sem ligação ao anfitrião.', true);
      App.awaiting = true;
      Net.send({ t: 'act', action });
      render();
      return;
    }
    const player = App.mode === 'local' ? App.state.current : 0;
    const res = Engine.act(App.state, player, action, App.dict);
    if (!res.ok) { toast(res.error, true); return; }
    if (res.msg) { toast(res.msg); if (App.mode === 'host') Net.send({ t: 'info', msg: res.msg }); }
    App.pending = [];
    App.selRack = null;
    App.exMode = false;
    App.exSel.clear();
    save();
    broadcast();
    if (App.mode === 'local' && App.hideBetween && !App.state.over) showHandoff();
    render();
  }

  function showHandoff() {
    App.revealed = false;
    const s = App.state;
    $('#handoffTitle').textContent = 'Vez de ' + s.players[s.current].name;
    const h = s.history[0];
    $('#handoffMsg').textContent = h ? describe(h) : 'Passa o dispositivo e clica para veres as tuas letras.';
    $('#handoff').hidden = false;
  }

  /* ---------------------------------------------------------- ações do jogador */
  function placeTile(key, idx) {
    if (!myTurn() || App.exMode) return;
    if (occupied(key)) return;
    const rack = myRack();
    if (idx == null || idx < 0 || idx >= rack.length) return;
    if (App.pending.some((p) => p.i === idx)) return;
    App.pending.push({ key, l: rack[idx], i: idx });
    App.selRack = null;
  }

  function freeRackIndex(l) {
    const rack = myRack();
    for (let i = 0; i < rack.length; i++) if (rack[i] === l && !App.pending.some((p) => p.i === i)) return i;
    return -1;
  }

  function cursorDirFor(k) {
    const F = FACES[k[0]];
    return App.dirPref === 'u' ? F.u : F.v;
  }

  function typeLetter(l) {
    if (!myTurn()) return;
    if (!App.cursor) return toast('Clica primeiro numa casa para escrever.');
    const i = freeRackIndex(l);
    if (i < 0) return toast('Não tens a letra ' + l + ' disponível.', true);
    let cur = App.cursor;
    for (let n = 0; n < 60 && occupied(cur.key); n++) cur = Cube.step(cur.key, cur.dir);
    if (occupied(cur.key)) return;
    placeTile(cur.key, i);
    App.cursor = Cube.step(cur.key, cur.dir);
    ensureCursorVisible();
    render();
  }

  function backspace() {
    const last = App.pending.pop();
    if (!last) return;
    App.cursor = { key: last.key, dir: App.cursor ? App.cursor.dir : cursorDirFor(last.key) };
    ensureCursorVisible();
    render();
  }

  function recall() {
    App.pending = [];
    App.selRack = null;
    render();
  }

  function toggleDir() {
    if (App.cursor) {
      const a = Cube.axisOf(App.cursor.key[0], App.cursor.dir);
      App.dirPref = a === 'u' || a === '-u' ? 'v' : 'u';
      App.cursor = { key: App.cursor.key, dir: cursorDirFor(App.cursor.key) };
    } else App.dirPref = App.dirPref === 'u' ? 'v' : 'u';
    render();
  }

  function ensureCursorVisible() {
    if (App.cursor && !(App.cursor.key in App.gridIndex)) setActiveFace(App.cursor.key[0], true);
  }

  function cellClick(key, from3d) {
    if (!App.state) return;
    if (from3d && App.dragged) return;
    if (from3d && key[0] !== App.activeFace) setActiveFace(key[0], false);
    if (App.exMode) return;
    const p = pendingAt(key);
    if (p) {
      App.pending = App.pending.filter((x) => x !== p);
      App.cursor = { key, dir: App.cursor ? App.cursor.dir : cursorDirFor(key) };
      render();
      return;
    }
    if (App.selRack !== null && !occupied(key)) {
      const dir = App.cursor ? App.cursor.dir : cursorDirFor(key);
      placeTile(key, App.selRack);
      App.cursor = Cube.step(key, Cube.axisOf(key[0], dir) ? dir : cursorDirFor(key));
      render();
      return;
    }
    if (App.cursor && App.cursor.key === key) toggleDir();
    else { App.cursor = { key, dir: cursorDirFor(key) }; render(); }
  }

  function rackClick(i) {
    if (App.exMode) {
      if (App.exSel.has(i)) App.exSel.delete(i);
      else if (App.exSel.size < Engine.MAX_EXCHANGE) App.exSel.add(i);
      else toast('Só podes trocar até ' + Engine.MAX_EXCHANGE + ' letras.');
      render();
      return;
    }
    if (App.pending.some((p) => p.i === i)) return;
    App.selRack = App.selRack === i ? null : i;
    render();
  }

  function shuffleRack() {
    if (!App.state) return;
    App.pending = [];
    App.selRack = null;
    const r = myRack();
    for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
    render();
  }

  function playPending() {
    if (!myTurn() || !App.pending.length) return;
    submit({ kind: 'play', placements: App.pending.map((p) => ({ key: p.key, l: p.l })) });
  }

  function exchangeClick() {
    if (!myTurn()) return;
    if (!App.exMode) {
      App.pending = [];
      App.exMode = true;
      App.exSel.clear();
      toast('Escolhe até 4 letras do rack e clica outra vez em "Trocar".');
      render();
      return;
    }
    if (!App.exSel.size) { App.exMode = false; render(); return; }
    const r = myRack();
    submit({ kind: 'exchange', letters: [...App.exSel].map((i) => r[i]) });
  }

  function passClick() {
    if (!myTurn()) return;
    if (!confirm('Passar a vez?')) return;
    App.pending = [];
    submit({ kind: 'pass' });
  }

  function challengeClick() {
    if (!myTurn()) return;
    const lm = App.state.lastMove;
    if (!lm) return;
    if (!confirm('Contestar ' + lm.words.join(', ') + '?\nSe todas existirem no dicionário, perdes a vez.')) return;
    App.pending = [];
    submit({ kind: 'challenge' });
  }

  /* ---------------------------------------------------------- cubo 3D */
  const FACE_TF = {
    U: 'rotateX(90deg)', L: 'rotateY(-90deg)', F: '', R: 'rotateY(90deg)', B: 'rotateY(180deg)', D: 'rotateX(-90deg)',
  };
  function faceOrient(f) {
    const m = new DOMMatrix();
    switch (f) {
      case 'R': return m.rotateSelf(0, -90, 0);
      case 'B': return m.rotateSelf(0, 180, 0);
      case 'L': return m.rotateSelf(0, 90, 0);
      case 'U': return m.rotateSelf(-90, 0, 0);
      case 'D': return m.rotateSelf(90, 0, 0);
      default: return m;
    }
  }
  function viewMatrix(f) {
    const tilt = new DOMMatrix().rotateSelf(-18, 0, 0).multiply(new DOMMatrix().rotateSelf(0, -24, 0));
    return tilt.multiply(faceOrient(f));
  }

  function build3d() {
    const cube = $('#cube');
    cube.innerHTML = '';
    for (const f of FACE_ORDER) {
      const el = document.createElement('div');
      el.className = 'f3';
      el.dataset.face = f;
      el.style.setProperty('--fc', faceColor(f));
      el.style.transform = FACE_TF[f] + ' translateZ(calc(var(--c3d) * 7.5))';
      const lab = document.createElement('div');
      lab.className = 'flabel';
      lab.textContent = FACES[f].name.toUpperCase();
      for (let r = 1; r <= 15; r++) for (let c = 1; c <= 15; c++) {
        const k = Cube.key(f, r, c);
        const d = document.createElement('div');
        d.className = 'c';
        d.dataset.key = k;
        App.cells3d[k] = d;
        el.appendChild(d);
      }
      el.appendChild(lab);
      cube.appendChild(el);
    }
    cube.addEventListener('click', (e) => { const k = e.target.dataset && e.target.dataset.key; if (k) cellClick(k, true); });
    cube.addEventListener('mouseover', (e) => { const k = e.target.dataset && e.target.dataset.key; if (k && !App.drag) setHover(k); });
    cube.addEventListener('mouseleave', () => setHover(null));
    wireDrop(cube);

    const view = $('#cubeView');
    view.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      App.drag = { x: e.clientX, y: e.clientY, moved: false };
      App.dragged = false;
    });
    window.addEventListener('pointermove', (e) => {
      const d = App.drag;
      if (!d) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (!d.moved && Math.hypot(dx, dy) < 4) return;
      if (!d.moved) { d.moved = true; App.dragged = true; view.classList.add('dragging'); $('#cube').classList.remove('anim'); }
      d.x = e.clientX; d.y = e.clientY;
      App.rot = new DOMMatrix().rotateSelf(-dy * 0.45, 0, 0).multiply(new DOMMatrix().rotateSelf(0, dx * 0.45, 0)).multiply(App.rot);
      $('#cube').style.transform = App.rot.toString();
    });
    window.addEventListener('pointerup', () => {
      if (!App.drag) return;
      App.drag = null;
      view.classList.remove('dragging');
      setTimeout(() => (App.dragged = false), 0);
    });

    const bar = $('#faceBar');
    bar.innerHTML = '';
    for (const f of FACE_ORDER) {
      const b = document.createElement('button');
      b.dataset.face = f;
      b.style.setProperty('--fc', faceColor(f));
      b.addEventListener('click', () => setActiveFace(f, true));
      bar.appendChild(b);
    }
    App.rot = viewMatrix('F');
    $('#cube').style.transform = App.rot.toString();
  }

  function snapCube(f) {
    const cube = $('#cube');
    cube.classList.add('anim');
    App.rot = viewMatrix(f);
    cube.style.transform = App.rot.toString();
  }

  /* ---------------------------------------------------------- vista plana */
  function buildBoard() {
    const b = $('#board');
    b.innerHTML = '';
    App.gridEls = [];
    for (let i = 0; i < G * G; i++) {
      const d = document.createElement('div');
      d.dataset.i = i;
      b.appendChild(d);
      App.gridEls.push(d);
    }
    App.nlabels = ['t', 'b', 'l', 'r'].map((side) => {
      const l = document.createElement('div');
      l.className = 'nlabel';
      l.dataset.side = side;
      l.addEventListener('click', () => setActiveFace(l.dataset.face, true));
      b.appendChild(l);
      return l;
    });
    b.addEventListener('click', (e) => {
      const i = e.target.dataset && e.target.dataset.i;
      const k = i != null ? App.grid[i] : null;
      if (k) cellClick(k, false);
    });
    b.addEventListener('mouseover', (e) => {
      const i = e.target.dataset && e.target.dataset.i;
      if (i != null) setHover(App.grid[i] || null);
    });
    b.addEventListener('mouseleave', () => setHover(null));
    wireDrop(b);
  }

  function layoutFace(f) {
    const F = FACES[f];
    const grid = new Array(G * G).fill(null);
    for (let r = 1; r <= 15; r++) for (let c = 1; c <= 15; c++) grid[(r - 1 + D) * G + (c - 1 + D)] = Cube.key(f, r, c);
    const strip = (start, dir, put) => {
      let cur = { key: start, dir };
      for (let k = 1; k <= D; k++) { cur = Cube.step(cur.key, cur.dir); put(k, cur.key); }
    };
    for (let c = 1; c <= 15; c++) {
      strip(Cube.key(f, 1, c), Cube.neg(F.v), (k, key) => (grid[(D - k) * G + c - 1 + D] = key));
      strip(Cube.key(f, 15, c), F.v, (k, key) => (grid[(D + 14 + k) * G + c - 1 + D] = key));
    }
    for (let r = 1; r <= 15; r++) {
      strip(Cube.key(f, r, 1), Cube.neg(F.u), (k, key) => (grid[(r - 1 + D) * G + D - k] = key));
      strip(Cube.key(f, r, 15), F.u, (k, key) => (grid[(r - 1 + D) * G + D + 14 + k] = key));
    }
    return grid;
  }

  function setActiveFace(f, snap) {
    App.activeFace = f;
    App.grid = layoutFace(f);
    App.gridIndex = {};
    App.grid.forEach((k, i) => { if (k) App.gridIndex[k] = i; });
    const mid = D + 7;
    const sides = { t: App.grid[(D - 1) * G + mid], b: App.grid[(D + 15) * G + mid], l: App.grid[mid * G + D - 1], r: App.grid[mid * G + D + 15] };
    const arrows = { t: '↑ ', b: '↓ ', l: '← ', r: '→ ' };
    for (const l of App.nlabels || []) {
      const nf = sides[l.dataset.side][0];
      l.dataset.face = nf;
      l.textContent = arrows[l.dataset.side] + FACES[nf].name;
      l.style.setProperty('--fc', faceColor(nf));
    }
    if (snap) snapCube(f);
    if (App.state) render();
  }

  function sizeBoard() {
    const center = document.querySelector('.center');
    const hdr = document.querySelector('header').offsetHeight;
    const ftr = document.querySelector('footer').offsetHeight;
    const h = window.innerHeight - hdr - ftr - 110;
    const w = center.clientWidth - 200;
    const cell = Math.max(16, Math.min(34, Math.floor(Math.min(h, w) / G) - 1));
    document.documentElement.style.setProperty('--cell', cell + 'px');
    const cv = $('#cubeView');
    const c3 = Math.max(10, Math.min(22, Math.floor(Math.min(cv.clientWidth, cv.clientHeight) * 0.6 / 15)));
    document.documentElement.style.setProperty('--c3d', c3 + 'px');
  }

  /* ---------------------------------------------------------- arrastar letras */
  function wireDrop(container) {
    container.addEventListener('dragover', (e) => {
      const k = keyFromEl(e.target);
      if (k && !occupied(k) && myTurn()) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }
    });
    container.addEventListener('drop', (e) => {
      const k = keyFromEl(e.target);
      const i = +e.dataTransfer.getData('text/plain');
      if (!k || Number.isNaN(i)) return;
      e.preventDefault();
      placeTile(k, i);
      App.cursor = { key: k, dir: App.cursor ? App.cursor.dir : cursorDirFor(k) };
      if (container.id === 'cube' && k[0] !== App.activeFace) setActiveFace(k[0], false);
      render();
    });
  }
  function keyFromEl(el) {
    if (!el || !el.dataset) return null;
    if (el.dataset.key) return el.dataset.key;
    if (el.dataset.i != null) return App.grid[el.dataset.i] || null;
    return null;
  }

  /* ---------------------------------------------------------- hover */
  function setHover(k) {
    if (App.hover === k) return;
    App.hover = k;
    if (k) {
      const F = FACES[k[0]];
      App.hoverSet = new Set([...Cube.ring(k, F.u), ...Cube.ring(k, F.v)].map((x) => x.key));
      const sp = Cube.special(k);
      const st = App.state && App.state.board[k];
      $('#hoverInfo').textContent = fmtKey(k) + (sp === 'core' ? ' · Núcleo central' : sp === 'anchor' ? ' · Âncora' : '') +
        (st ? ' · ' + st.l + ' de ' + App.state.players[st.p].name : '');
    } else {
      App.hoverSet = null;
      $('#hoverInfo').textContent = '';
    }
    paintCells();
  }

  /* ---------------------------------------------------------- render */
  let lastEval = null;

  function render() {
    const s = App.state;
    if (!s) return;
    if (s.turn !== App.lastTurnSeen) {
      App.lastTurnSeen = s.turn;
      App.cursor = null;
      App.selRack = null;
      if (App.mode !== 'guest') App.pending = [];
    }
    lastEval = App.pending.length ? Engine.evaluate(s, viewer(), App.pending, s.config.validation === 'free' ? null : App.dict) : null;
    renderHeader();
    paintCells();
    renderRack();
    renderPreview();
    renderHistory();
    renderButtons();
    renderFaceBar();
    if (s.over && App.goShownTurn !== s.turn) { App.goShownTurn = s.turn; showGameOver(); }
  }

  function renderHeader() {
    const s = App.state;
    $('#players').innerHTML = s.players.map((p, i) =>
      '<div class="pcard' + (i === s.current && !s.over ? ' turn' : '') + '"><div><div class="nm">' + esc(p.name) +
      (App.mode !== 'local' && i === App.me ? ' <span class="you">(tu)</span>' : '') + '</div><div class="hint small">' +
      s.racks[i].length + ' letras</div></div><div class="sc">' + s.scores[i] + '</div></div>').join('');
    $('#mBag').textContent = 'Cesto: ' + s.bag.length;
    $('#mRound').textContent = 'Ronda ' + s.round + (s.config.rounds ? '/' + s.config.rounds : '') + (s.config.target ? ' · meta ' + s.config.target : '');
    $('#mMode').textContent = MODE_LABEL[s.config.validation] + (s.config.letters === 'weighted' ? ' · ponderada' : '');
    const net = $('#mNet');
    if (App.mode === 'local') net.innerHTML = '';
    else {
      const on = Net.connected();
      net.innerHTML = 'Sala <b>' + esc(Net.code || '') + '</b> · <span class="' + (on ? 'on' : 'off') + '">' +
        (on ? 'ligado' : App.mode === 'host' ? 'à espera do amigo' : 'desligado') + '</span>' +
        (!on && App.mode === 'guest' ? ' <button class="link" id="btnRejoin">Religar</button>' : '');
      const rj = $('#btnRejoin');
      if (rj) rj.onclick = () => Net.rejoin();
    }
    const ti = $('#turnInfo');
    if (s.over) ti.innerHTML = '<b>Partida terminada</b>';
    else if (App.mode === 'local') ti.innerHTML = 'Vez de <b>' + esc(s.players[s.current].name) + '</b>';
    else if (s.current === App.me) ti.innerHTML = App.awaiting ? 'A enviar…' : '<b>É a tua vez</b>';
    else ti.innerHTML = 'À espera de <b>' + esc(s.players[s.current].name) + '</b>…';
    const F = FACES[App.activeFace];
    $('#faceTitle').innerHTML = '<span class="dot" style="--fc:' + faceColor(F.id) + '"></span>Face ' + F.name;
  }

  function cellClass(k, base) {
    const s = App.state;
    const t = s.board[k];
    const p = pendingAt(k);
    let cls = base;
    const sp = Cube.special(k);
    if (sp) cls += ' ' + sp;
    if (t) cls += ' t' + (t.p === 1 ? ' p1' : '');
    if (p) cls += ' pend';
    if (App.lastKeys && App.lastKeys.has(k)) cls += ' last';
    if (App.hoverSet && App.hoverSet.has(k)) cls += ' hl';
    if (App.cursor && App.cursor.key === k && myTurn()) cls += ' cur';
    if (App.wordKeys && App.wordKeys.has(k)) cls += ' word';
    return { cls, text: t ? t.l : p ? p.l : '' };
  }

  function arrowFor(cur) {
    const a = App.gridIndex[cur.key];
    const nx = Cube.step(cur.key, cur.dir);
    const b = App.gridIndex[nx.key];
    if (a == null || b == null) return '•';
    const dr = Math.floor(b / G) - Math.floor(a / G), dc = (b % G) - (a % G);
    return dc > 0 ? '→' : dc < 0 ? '←' : dr > 0 ? '↓' : '↑';
  }

  function paintCells() {
    const s = App.state;
    if (!s) return;
    const h = s.history[0];
    App.lastKeys = h && h.kind === 'play' ? new Set(h.keys) : null;
    App.wordKeys = lastEval && lastEval.ok ? new Set(lastEval.words.flatMap((w) => w.keys)) : null;
    // vista plana
    for (let i = 0; i < App.gridEls.length; i++) {
      const el = App.gridEls[i];
      const k = App.grid[i];
      if (!k) { el.className = 'b empty-corner'; el.textContent = ''; continue; }
      const zone = k[0] === App.activeFace ? 'main' : 'strip';
      const { cls, text } = cellClass(k, 'b ' + zone);
      el.className = cls;
      el.style.setProperty('--fc', faceColor(k[0]));
      el.textContent = text;
      if (text && s.config.letters === 'weighted') {
        const v = document.createElement('span');
        v.className = 'sub';
        v.textContent = Engine.WEIGHTS[text] || 1;
        el.appendChild(v);
      }
      if (cls.includes(' cur')) el.dataset.arrow = arrowFor(App.cursor);
    }
    // cubo 3D
    for (const k in App.cells3d) {
      const { cls, text } = cellClass(k, 'c');
      const el = App.cells3d[k];
      if (el.className !== cls) el.className = cls;
      if (el.textContent !== text) el.textContent = text;
    }
    $$('.f3').forEach((f) => f.classList.toggle('active', f.dataset.face === App.activeFace));
  }

  function renderRack() {
    const rack = $('#rack');
    const s = App.state;
    const r = myRack();
    const hidden = App.mode === 'local' && !App.revealed;
    const used = new Set(App.pending.map((p) => p.i));
    rack.innerHTML = '';
    r.forEach((l, i) => {
      const t = document.createElement('div');
      t.className = 'tile' + (hidden ? ' hidden' : '') + (used.has(i) ? ' used' : '') + (App.selRack === i ? ' sel' : '') + (App.exSel.has(i) && App.exMode ? ' xsel' : '');
      t.textContent = hidden ? '?' : l;
      if (!hidden) {
        const v = document.createElement('span');
        v.className = 'v';
        v.textContent = Engine.letterValue(s, l);
        t.appendChild(v);
        t.draggable = !used.has(i) && myTurn() && !App.exMode;
        t.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', String(i)); e.dataTransfer.effectAllowed = 'move'; });
        t.addEventListener('click', () => rackClick(i));
      }
      rack.appendChild(t);
    });
  }

  function renderPreview() {
    const box = $('#preview');
    const s = App.state;
    if (s.over) { box.innerHTML = '<div class="hint">Partida terminada.</div>'; return; }
    if (App.exMode) { box.innerHTML = '<div class="hint">Modo de troca: escolhe até 4 letras (' + App.exSel.size + ' escolhidas). O cesto tem ' + s.bag.length + ' letras.</div>'; return; }
    if (!App.pending.length) {
      let html = '<div class="hint">' + (myTurn()
        ? (Object.keys(s.board).length ? 'Coloca letras ligadas às que já estão no cubo.' : 'Primeira jogada: coloca uma palavra em qualquer face.')
        : 'Ainda não é a tua vez.') + '</div>';
      if (s.config.validation === 'challenge' && s.lastMove && s.lastMove.player !== viewer() && myTurn()) {
        html += '<div class="hint" style="margin-top:8px">Última jogada: <b>' + esc(s.lastMove.words.join(', ')) + '</b>. Podes contestá-la antes de jogar.</div>';
      }
      box.innerHTML = html;
      return;
    }
    const ev = lastEval;
    if (!ev.ok) { box.innerHTML = '<div class="err">' + esc(ev.error) + '</div>'; return; }
    const showValid = s.config.validation === 'auto';
    let html = ev.words.map((w) =>
      '<div class="w' + (showValid && !w.valid ? ' bad' : '') + '"><span class="t">' + esc(w.text) + (w.fold ? ' <span class="hint small">↪ dobra +4</span>' : '') +
      '</span><span>' + w.score + '</span></div>').join('');
    html += ev.bonuses.map((b) => '<div class="bonus"><span>' + esc(b.label) + '</span><span>+' + b.pts + '</span></div>').join('');
    html += '<div class="tot"><span>Total estimado</span><span>' + ev.total + '</span></div>';
    if (showValid && ev.words.some((w) => !w.valid)) html += '<div class="err">Há palavras que não estão no dicionário.</div>';
    box.innerHTML = html;
  }

  function describe(h) {
    const s = App.state;
    const who = s.players[h.p] ? s.players[h.p].name : '?';
    if (h.kind === 'play') return who + ' jogou ' + h.words.map((w) => w.text).join(', ') + ' (+' + h.score + ').';
    if (h.kind === 'exchange') return who + ' trocou ' + h.n + ' letra' + (h.n > 1 ? 's' : '') + '.';
    if (h.kind === 'pass') return who + ' passou a vez.';
    if (h.kind === 'challenge') return h.success ? who + ' contestou com razão: ' + h.words.join(', ') + ' não existe. Jogada anulada.' : who + ' contestou ' + h.words.join(', ') + ' sem razão e perdeu a vez.';
    return '';
  }

  function renderHistory() {
    const s = App.state;
    $('#history').innerHTML = s.history.slice(0, 25).map((h) => {
      const who = '<span class="who">' + esc(s.players[h.p].name) + '</span> ';
      if (h.kind === 'play') {
        return '<li><span class="pts">+' + h.score + '</span>' + who + h.words.map((w) =>
          '<span class="ws">' + esc(w.text) + '</span>' + (w.fold ? ' <span class="fold">↪</span>' : '')).join(', ') +
          (h.bonuses && h.bonuses.length ? '<div class="hint small">' + h.bonuses.map((b) => esc(b.label) + ' +' + b.pts).join(' · ') + '</div>' : '') + '</li>';
      }
      return '<li class="hint">' + esc(describe(h)) + '</li>';
    }).join('') || '<li class="hint">Ainda não há jogadas.</li>';
  }

  function renderButtons() {
    const s = App.state;
    const mine = myTurn();
    const pb = $('#btnPlay');
    pb.disabled = !mine || !App.pending.length || App.exMode || (lastEval && !lastEval.ok);
    pb.textContent = lastEval && lastEval.ok ? 'Confirmar (+' + lastEval.total + ')' : 'Confirmar';
    $('#btnRecall').disabled = !App.pending.length && !App.exMode;
    $('#btnRecall').textContent = App.exMode ? 'Cancelar' : 'Recolher';
    $('#btnShuffle').disabled = !s || (App.mode === 'local' && !App.revealed);
    const ex = $('#btnExchange');
    ex.disabled = !mine || s.bag.length === 0;
    ex.textContent = App.exMode ? (App.exSel.size ? 'Trocar ' + App.exSel.size + ' letra' + (App.exSel.size > 1 ? 's' : '') : 'Cancelar troca') : 'Trocar';
    $('#btnPass').disabled = !mine || App.exMode;
    const ch = $('#btnChallenge');
    ch.hidden = !(s.config.validation === 'challenge' && s.lastMove && s.lastMove.player !== viewer() && !s.over);
    ch.disabled = !mine;
    let a = App.dirPref;
    if (App.cursor) { const ax = Cube.axisOf(App.cursor.key[0], App.cursor.dir); a = ax === 'u' || ax === '-u' ? 'u' : 'v'; }
    $('#btnDir').textContent = a === 'u' ? '→ Horizontal' : '↓ Vertical';
  }

  function renderFaceBar() {
    const counts = {};
    for (const k in App.state.board) counts[k[0]] = (counts[k[0]] || 0) + 1;
    $$('#faceBar button').forEach((b) => {
      const f = b.dataset.face;
      b.classList.toggle('active', f === App.activeFace);
      b.innerHTML = esc(FACES[f].name) + ' <span class="cnt">' + (counts[f] || (App.state.explored[f] ? 0 : '·')) + '</span>';
    });
  }

  function showGameOver() {
    const s = App.state;
    const w = s.result.winners;
    $('#goTitle').textContent = w.length > 1 ? 'Empate!' : 'Vitória de ' + s.players[w[0]].name + '!';
    $('#goReason').textContent = s.result.reason;
    $('#goScores').innerHTML = s.players.map((p, i) =>
      '<div class="r' + (w.includes(i) ? ' win' : '') + '"><span>' + esc(p.name) + '</span><span>' + s.scores[i] + '</span></div>').join('');
    $('#gameover').hidden = false;
    if (App.mode === 'local') localStorage.removeItem(SAVE_LOCAL);
    if (App.mode === 'host') localStorage.removeItem(SAVE_HOST);
  }

  /* ---------------------------------------------------------- teclado */
  function onKey(e) {
    if (!App.state || $('#game').hidden) return;
    if (e.target.matches && e.target.matches('input, select, textarea')) return;
    if ($$('.overlay').some((o) => !o.hidden)) {
      if (e.key === 'Escape') $$('.overlay').forEach((o) => { if (o.id === 'rules' || o.id === 'gameover') o.hidden = true; });
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === ' ') { e.preventDefault(); toggleDir(); return; }
    if (e.key === 'Backspace') { e.preventDefault(); backspace(); return; }
    if (e.key === 'Enter') { e.preventDefault(); playPending(); return; }
    if (e.key === 'Escape') { if (App.exMode) { App.exMode = false; render(); } else recall(); return; }
    const moves = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -G, ArrowDown: G };
    if (moves[e.key] && App.cursor) {
      e.preventDefault();
      const i = App.gridIndex[App.cursor.key];
      const k = i != null ? App.grid[i + moves[e.key]] : null;
      if (k && Math.abs(((i + moves[e.key]) % G) - (i % G)) <= 1) { App.cursor = { key: k, dir: cursorDirFor(k) }; render(); }
      return;
    }
    if (e.key.length === 1) {
      const l = normLetter(e.key);
      if (l) { e.preventDefault(); typeLetter(l); }
    }
  }

  /* ---------------------------------------------------------- arranque */
  function init() {
    initLobby();
    build3d();
    buildBoard();
    setActiveFace('F', false);
    $('#btnPlay').addEventListener('click', playPending);
    $('#btnRecall').addEventListener('click', () => { if (App.exMode) { App.exMode = false; App.exSel.clear(); render(); } else recall(); });
    $('#btnShuffle').addEventListener('click', shuffleRack);
    $('#btnDir').addEventListener('click', toggleDir);
    $('#btnExchange').addEventListener('click', exchangeClick);
    $('#btnPass').addEventListener('click', passClick);
    $('#btnChallenge').addEventListener('click', challengeClick);
    $('#btnReveal').addEventListener('click', () => { $('#handoff').hidden = true; App.revealed = true; render(); });
    $('#btnQuit').addEventListener('click', () => { if (confirm('Sair para o menu? A partida fica guardada.')) quitToLobby(); });
    $('#btnNew').addEventListener('click', quitToLobby);
    $('#btnCloseGo').addEventListener('click', () => ($('#gameover').hidden = true));
    ['#btnRules1', '#btnRules2'].forEach((b) => $(b).addEventListener('click', () => ($('#rules').hidden = false)));
    $('#btnCloseRules').addEventListener('click', () => ($('#rules').hidden = true));
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', () => { if (App.state) sizeBoard(); });

    setTimeout(() => {
      if (!window.ESCHER_WORDS) { $('#dictStatus').textContent = 'Erro: dicionário não encontrado (js/words.js).'; return; }
      App.dict = Engine.buildDict(window.ESCHER_WORDS);
      delete window.ESCHER_WORDS;
      $('#dictStatus').textContent = 'Dicionário: ' + App.dict.size.toLocaleString('pt-PT') + ' palavras.';
      if (!Net.available()) $('#dictStatus').textContent += ' Sem PeerJS: o modo online não está disponível (sem internet?).';
    }, 30);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
