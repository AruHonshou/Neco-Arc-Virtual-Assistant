'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { puntuar } = require('../lib/ordenes');
const { crearCerebro } = require('../lib/cerebro');
const { aOrden } = require('../lib/instrucciones');
const { explicar } = require('../lib/claude');
const { crearMemoria } = require('../lib/memoria');
const { crearAsistente } = require('../lib/asistente');

const AHORA = new Date(2026, 11, 23, 21, 0);
function montar(planes, memoria = crearMemoria()) {
  const hechos = [], pedidos = [];
  const ia = {
    pensar: async (mensajes) => {
      pedidos.push(mensajes);
      const acciones = planes.shift();
      assert.ok(acciones, 'Respuesta no prevista');
      return { respuesta: '', ordenes: acciones.map(aOrden).filter(Boolean) };
    },
    reiniciar() { hechos.push('reiniciar'); },
  };
  const a = crearAsistente({
    pid: 1, ahora: () => AHORA, esperar: async () => {},
    abrirEnlace: async (u) => hechos.push(u),
    abrirCarpeta: async (c) => hechos.push(c),
    lanzar: async (id) => hechos.push(id),
    pedir: async (accion, d) => {
      if (accion === 'apps') return ['Brave', 'Steam', 'Discord', 'Spotify'].map((nombre) => ({ nombre, id: nombre }));
      if (accion === 'ventanas') return [];
      if (accion === 'volumen' && !d) return { valor: 50 };
      hechos.push([accion, d]);
      return true;
    },
  }, ia, memoria);
  return { a, hechos, pedidos, memoria };
}

test('Claude es obligatorio y una configuración antigua elige Sonnet', () => {
  assert.throws(() => crearAsistente({}, null), /Claude/);
  const c = crearCerebro({}, { inicial: 'ninguna' });
  assert.deepEqual(c.lista().map((m) => m.id), ['sonnet', 'opus', 'haiku']);
  assert.equal(c.modelo(), 'sonnet');
  assert.throws(() => c.cambiar('ninguna'));
  assert.throws(() => c.cambiar('constructor'));
  assert.equal(c.modelo(), 'sonnet');
  c.cambiar('opus');
  assert.equal(c.modelo(), 'opus');
  assert.equal(crearCerebro({}, { inicial: 'haiku' }).modelo(), 'haiku');
  assert.equal(aOrden({ accion: 'cambiar_modelo', objetivo: 'ninguna' }), null);
  assert.match(explicar('429'), /límite/);
  assert.match(explicar('401'), /sesión/);
});

test('el reconocimiento de voz espera la frase antes de enviar nada', async () => {
  const { a, pedidos, hechos } = montar([]);
  assert.equal(a.falta('abre Brave y'), true);
  assert.equal(await a.completa('abre Brave'), false);
  assert.equal(await a.completa('para'), true);
  assert.deepEqual(hechos, []);
  assert.deepEqual(pedidos, []);
});

test('abre el navegador, las aplicaciones y los ajustes propuestos por Claude', async () => {
  const { a, hechos } = montar(['YouTube en Brave', 'Spotify', 'Descargas', 'configuración de pantalla'].map((objetivo) => [{ accion: 'abrir', objetivo }]));
  for (const frase of ['entra a YouTube', 'entra a Spotify', 'abre descargas', 'abre los ajustes de pantalla']) await a.responder(frase);
  assert.deepEqual(hechos, [['web', { navegador: 'brave', url: 'https://www.youtube.com' }], 'Spotify', 'downloads', 'ms-settings:display']);
  assert.deepEqual(aOrden({ accion: 'abrir', objetivo: 'otro en constructor' }), { tipo: 'abrir', nombre: 'otro en constructor' });
});

test('la frase de una rutina guardada se entrega a Claude y no ejecuta nada por sí misma', async () => {
  const { a, pedidos, hechos, memoria } = montar([
    [{ accion: 'guardar_rutina', objetivo: 'modo juego', pasos: 'abre Discord y Steam' }],
    [{ accion: 'abrir', objetivo: 'Steam' }],
    [{ accion: 'olvidar_rutina', objetivo: 'modo juego' }],
  ]);
  await a.responder('cuando diga modo juego abre Discord y Steam');
  assert.equal(memoria.rutinas().length, 1);
  assert.deepEqual(hechos, []);
  await a.responder('modo juego');
  assert.equal(pedidos[1].at(-1).content, 'abre Discord y Steam');
  assert.deepEqual(hechos, ['Steam']);
  await a.responder('olvida la rutina modo juego');
  assert.equal(memoria.rutinas().length, 0);
});

test('los recordatorios y las notas de Claude se guardan sin reinterpretar el texto', async () => {
  const { a, memoria } = montar([
    [{ accion: 'recordar', objetivo: 'hora de llamar a Ana', numero: 10 }],
    [{ accion: 'anotar', objetivo: 'comprar pan y leche' }],
    [{ accion: 'ver_notas' }],
  ]);
  await a.responder('avísame en diez minutos');
  assert.equal(memoria.avisos()[0].texto, 'hora de llamar a Ana');
  assert.equal(memoria.avisos()[0].fecha, AHORA.getTime() + 600000);
  assert.equal(memoria.vencidos(new Date(AHORA.getTime() + 600001)).length, 1);
  assert.equal(memoria.avisos().length, 0);
  await a.responder('anota comprar pan y leche');
  assert.deepEqual(memoria.notas(), ['comprar pan y leche']);
  assert.match((await a.responder('mis notas')).texto, /comprar pan y leche/);
});

test('nueva conversación limpia el historial de trabajo y conserva las notas', async () => {
  const { a, memoria, pedidos, hechos } = montar([[{ accion: 'anotar', objetivo: 'lista' }], [{ accion: 'ver_notas' }]]);
  await a.responder('anota lista');
  const r = await a.nueva();
  assert.equal(r.nueva, true);
  await a.responder('muéstrame mis notas');
  assert.equal(pedidos.length, 2);
  assert.equal(pedidos[1].length, 1);
  assert.deepEqual(hechos, ['reiniciar']);
  assert.deepEqual(memoria.notas(), ['lista']);
});

test('las confirmaciones de las herramientas siguen disponibles', async () => {
  const { a, memoria } = montar([]);
  const decidir = async (grave, respuesta) => {
    const p = a.pedirPermiso({ titulo: 'Prueba', detalle: '', grave });
    assert.ok(a.esperaConfirmacion());
    a.decidir(respuesta);
    return p;
  };
  assert.equal(await decidir(false, 'no'), false);
  assert.equal(await decidir(false, 'si'), true);
  memoria.ajustar('permisoTotal', true);
  assert.equal(await a.pedirPermiso({ grave: false }), true);
  assert.equal(await decidir(true, 'no'), false);
});

test('entiende nombres como suenan', () => {
  for (const [dicho, real] of [['estim', 'Steam'], ['spotifai', 'Spotify'], ['fotoshop', 'Photoshop'], ['breiv', 'Brave']]) assert.ok(puntuar(dicho, real) >= 90, dicho);
  assert.equal(puntuar('casa', 'Steam'), 0);
});

