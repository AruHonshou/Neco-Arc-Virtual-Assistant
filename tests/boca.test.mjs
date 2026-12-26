import test from 'node:test';
import assert from 'node:assert/strict';
import { crearBoca, silabas } from '../ventana/boca.js';

// Avanza la boca fotograma a fotograma, a 30 por segundo.
const pasar = (boca, desde, ms) => {
  const r = [];
  for (let t = desde; t < desde + ms; t += 33) r.push(boca.mover(t, 33));
  return r;
};

test('saca las vocales del texto, con sus pausas', () => {
  assert.deepEqual(silabas('¡Hola, Aru!'), ['oh', 'aa', '', 'aa', 'ou', '']);
  assert.deepEqual(silabas('pingüino médico'), ['ih', 'ou', 'ih', 'oh', 'ee', 'ih', 'oh']);
  assert.deepEqual(silabas('10'), ['ou', 'oh', 'ee', 'oh'], 'los números también se dicen');
});
test('sin nada que decir, la boca está quieta', () => {
  assert.ok(pasar(crearBoca(), 1000, 500).every((x) => x === null));
});
test('con texto abre y cierra, y al acabar se queda cerrada', () => {
  const boca = crearBoca();
  boca.empezar('Hola, ¿cómo estás?');
  const r = pasar(boca, 1000, 3000);
  assert.ok(r.some((x) => x?.abierta > 0.7), 'se abre');
  assert.ok(new Set(r.filter(Boolean).map((x) => x.forma)).size >= 3, 'cambia de forma');
  assert.equal(r.at(-1), null);
});
test('con sonido sigue el volumen, no el texto', () => {
  const boca = crearBoca();
  let volumen = 0.1;
  boca.sonar({ segundos: 1, nivel: () => volumen }, 1000);
  const suena = pasar(boca, 1000, 300).map((x) => x.abierta);
  assert.ok(Math.max(...suena) > 0.7 && Math.min(...suena.slice(3)) < 0.5, 'abre y cierra mientras suena');
  volumen = 0;
  assert.ok(pasar(boca, 1300, 300).at(-1).abierta < 0.05);
  volumen = 0.1;
  assert.equal(pasar(boca, 2100, 400).at(-1), null, 'al terminar el sonido se calla');
});
test('un texto muy largo no la deja hablando sin parar', () => {
  const boca = crearBoca();
  boca.empezar('palabra '.repeat(500));
  assert.equal(pasar(boca, 1000, 6000).at(-1), null);
});
test('callar corta en seco', () => {
  const boca = crearBoca();
  boca.empezar('una frase bastante larga para probar');
  pasar(boca, 1000, 300);
  boca.callar();
  assert.equal(pasar(boca, 1300, 400).at(-1), null);
});
