require('../js/cube.js'); require('../js/engine.js');
const fs=require('fs'); const assert=require('assert');
const src=fs.readFileSync(__dirname+'/../js/words.js','utf8'); const dict=Engine.buildDict(src.slice(src.indexOf('"')+1, src.lastIndexOf('"')));
const {step,key,ring,allKeys,FACES}=Cube;
// cada casa: andar em qualquer direção e voltar para trás regressa à casa original; anéis têm 60 casas
let n=0;
for(const k of allKeys()){ const f=k[0]; for(const d of [FACES[f].u,FACES[f].v,Cube.neg(FACES[f].u),Cube.neg(FACES[f].v)]){
  const s=step(k,d); const b=step(s.key,Cube.neg(s.dir)); assert.strictEqual(b.key,k, k+' '+d);
  assert.strictEqual(ring(k,d).length,60); n++; }}
console.log('passos verificados:', n);
// todas as 1350 casas distintas em 3D
assert.strictEqual(new Set(allKeys().map(k=>Cube.pos(k).join())).size,1350);
// Frente col15 → Direita col1
assert.deepStrictEqual(step('F8.15',[1,0,0]),{key:'R8.1',dir:[0,0,-1]});
assert.strictEqual(step('F15.3',[0,-1,0]).key,'D1.3');
assert.strictEqual(step('U15.3',[0,0,1]).key,'F1.3');
assert.strictEqual(step('U3.15',[1,0,0]).key,'R1.13');
// jogo
const g=Engine.newGame({},['Ana','Rui']);
g.racks[0]=['C','A','S','A','R','E','M','O']; g.racks[1]=['A','S','O','L','P','E','R','T'];
let r=Engine.act(g,0,{kind:'play',placements:[['F8.14','C'],['F8.15','A'],['R8.1','S'],['R8.2','A']].map(([key,l])=>({key,l}))},dict);
assert(r.ok, r.error); console.log('jogada 1', r.eval.words, r.eval.bonuses, r.eval.total);
assert.strictEqual(r.eval.total, 4+4+5+5);
// jogada 2: "ASA" vertical a partir do A em R8.2 -> R9.2 S, R10.2 A? começa no A existente
r=Engine.act(g,1,{kind:'play',placements:[{key:'R9.2',l:'S'},{key:'R10.2',l:'O'}]},dict);
console.log('jogada 2', r.ok, r.error, r.eval&&r.eval.words.map(w=>w.text));
// jogada inválida: sem ligação
g.racks[0]=['P','A','Z','A','R','E','M','O'];
r=Engine.act(g,0,{kind:'play',placements:[{key:'U2.2',l:'P'},{key:'U2.3',l:'A'},{key:'U2.4',l:'Z'}]},dict);
assert(!r.ok); console.log('sem ligação:', r.error);
// palavra a subir não pode ser lida
r=Engine.act(g,0,{kind:'play',placements:[{key:'F7.14',l:'A'}]},dict);
console.log('cruzada:', r.ok, r.error, r.eval&&r.eval.words.map(w=>w.text));
