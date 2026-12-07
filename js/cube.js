/* ESCHER — geometria do cubo 6 × 15×15
 *
 * Cada casa tem uma posição inteira no espaço 3D: duas coordenadas entre 1 e 15
 * e a terceira fixa em 0 ou 16 (a face). Eixos: x direita, y cima, z para o observador.
 * Cada face tem uma origem o, um vetor de coluna u (esquerda→direita), um vetor de
 * linha v (cima→baixo), vistos de fora do cubo, e a normal n.
 * Andar em linha reta sobre a superfície: ao sair da borda, a casa seguinte está na
 * face cuja normal é a direção do movimento, e a nova direção passa a ser -n.
 */
(function (root) {
  const N = 15;

  const FACES = {
    U: { id: 'U', name: 'Cima',     o: [0, 16, 0],   u: [1, 0, 0],  v: [0, 0, 1],  n: [0, 1, 0] },
    L: { id: 'L', name: 'Esquerda', o: [0, 16, 0],   u: [0, 0, 1],  v: [0, -1, 0], n: [-1, 0, 0] },
    F: { id: 'F', name: 'Frente',   o: [0, 16, 16],  u: [1, 0, 0],  v: [0, -1, 0], n: [0, 0, 1] },
    R: { id: 'R', name: 'Direita',  o: [16, 16, 16], u: [0, 0, -1], v: [0, -1, 0], n: [1, 0, 0] },
    B: { id: 'B', name: 'Trás',     o: [16, 16, 0],  u: [-1, 0, 0], v: [0, -1, 0], n: [0, 0, -1] },
    D: { id: 'D', name: 'Baixo',    o: [0, 0, 16],   u: [1, 0, 0],  v: [0, 0, -1], n: [0, -1, 0] },
  };
  const FACE_ORDER = ['U', 'L', 'F', 'R', 'B', 'D'];

  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const neg = (a) => [0 - a[0], 0 - a[1], 0 - a[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const eq = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

  const key = (f, r, c) => f + r + '.' + c;
  function parse(k) {
    const dotAt = k.indexOf('.');
    return { f: k[0], r: +k.slice(1, dotAt), c: +k.slice(dotAt + 1) };
  }
  function isKey(k) {
    if (typeof k !== 'string' || !FACES[k[0]]) return false;
    const p = parse(k);
    return Number.isInteger(p.r) && Number.isInteger(p.c) && p.r >= 1 && p.r <= N && p.c >= 1 && p.c <= N;
  }

  function pos(k) {
    const { f, r, c } = parse(k);
    const F = FACES[f];
    return [F.o[0] + c * F.u[0] + r * F.v[0], F.o[1] + c * F.u[1] + r * F.v[1], F.o[2] + c * F.u[2] + r * F.v[2]];
  }

  function fromPos(p) {
    let f;
    if (p[2] === 16) f = 'F';
    else if (p[2] === 0) f = 'B';
    else if (p[0] === 16) f = 'R';
    else if (p[0] === 0) f = 'L';
    else if (p[1] === 16) f = 'U';
    else if (p[1] === 0) f = 'D';
    else throw new Error('posição fora da superfície: ' + p);
    const F = FACES[f];
    const d = sub(p, F.o);
    return key(f, dot(d, F.v), dot(d, F.u));
  }

  /** Avança uma casa na direção 3D dir; devolve {key, dir} (a direção muda ao dobrar uma aresta). */
  function step(k, dir) {
    const { f } = parse(k);
    const F = FACES[f];
    const p = pos(k);
    const q = add(p, dir);
    const d = sub(q, F.o);
    const r2 = dot(d, F.v), c2 = dot(d, F.u);
    if (r2 >= 1 && r2 <= N && c2 >= 1 && c2 <= N) return { key: key(f, r2, c2), dir };
    return { key: fromPos(sub(q, F.n)), dir: neg(F.n) };
  }

  /** Relação de uma direção 3D com os eixos da face: 'u', '-u', 'v', '-v' ou null. */
  function axisOf(f, dir) {
    const F = FACES[f];
    if (eq(dir, F.u)) return 'u';
    if (eq(dir, neg(F.u))) return '-u';
    if (eq(dir, F.v)) return 'v';
    if (eq(dir, neg(F.v))) return '-v';
    return null;
  }

  /** Anel completo (4 faces × 15) que passa pela casa k na direção dir. */
  function ring(k, dir) {
    const out = [{ key: k, dir }];
    let cur = { key: k, dir };
    for (let i = 0; i < 4 * N - 1; i++) {
      cur = step(cur.key, cur.dir);
      if (cur.key === k) break;
      out.push(cur);
    }
    return out;
  }

  function special(k) {
    const { r, c } = parse(k);
    if (r === 8 && c === 8) return 'core';
    if ((r === 4 || r === 12) && (c === 4 || c === 12)) return 'anchor';
    return null;
  }

  function allKeys() {
    const out = [];
    for (const f of FACE_ORDER) for (let r = 1; r <= N; r++) for (let c = 1; c <= N; c++) out.push(key(f, r, c));
    return out;
  }

  root.Cube = { N, FACES, FACE_ORDER, key, parse, isKey, pos, fromPos, step, axisOf, ring, special, allKeys, neg, eq };
})(typeof window !== 'undefined' ? window : globalThis);
