'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { crearMemoria } = require('../lib/memoria');
const { crearAsistenteLocal } = require('../lib/asistente-local');

// Se entra por las mismas órdenes de Neco que usa el chat. Solo se sustituye Windows.
function prueba() {
  const memoria = crearMemoria();
  const acciones = [], ventanas = [];
  const sistema = {
    nombre: 'Neco Arc', pid: 1, esperar: async () => {},
    abrirRuta: async ruta => acciones.push(ruta),
    lanzar: async id => acciones.push(id),
    pedir: async (que, q) => {
      if (que === 'apps') return [{ nombre: 'Calculadora', id: 'calc' }];
      if (que === 'apps-local') return [];
      if (que === 'ventanas') return ventanas.slice();
      if (que === 'cerrar') {
        acciones.push(q.ventana);
        ventanas.splice(ventanas.findIndex(v => v.id === q.ventana), 1);
        return true;
      }
      if (que === 'spotify-local') {
        acciones.push(q.peticion);
        return { hecho: true, titulo: 'Ejemplo', suena: q.peticion.accion !== 'pausar', valor: q.peticion.valor };
      }
      acciones.push(que);
      throw Error('Orden inesperada');
    },
  };
  return { memoria, acciones, ventanas, sistema, neco: crearAsistenteLocal(sistema, memoria) };
}

test('Neco usa una sola búsqueda para abrir y reproducir y conserva la escritura literal', async () => {
  const { neco, acciones } = prueba();
  await neco.responder('Neco abre Spotify y pon la canción Tosk de Fleetwood Mac', true);
  await neco.responder('Play Tosk by Fleetwood Mac');
  assert.deepEqual(acciones, [
    { accion: 'reproducir', tipo: 'cancion', consulta: 'Tusk', artista: 'Fleetwood Mac' },
    { accion: 'reproducir', tipo: '', consulta: 'Tosk', artista: 'Fleetwood Mac' },
  ]);
});

test('Neco dirige los controles solo a Spotify, en ambos idiomas', async () => {
  const { neco, acciones, memoria } = prueba();
  memoria.ajustar('idioma', 'en');
  for (const [frase, accion, valor] of [
    ['next track', 'siguiente'], ['canción anterior', 'anterior'], ['pausa Spotify', 'pausar'],
    ['resume', 'reproducir'], ['qué está sonando', 'estado'], ['shuffle on', 'aleatorio', true],
    ['desactiva el modo aleatorio', 'aleatorio', false], ['repite esta canción', 'repetir', 'una'],
    ['repeat all', 'repetir', 'todo'], ['repeat off', 'repetir', 'no'], ['mute Spotify', 'silenciar', true],
    ['unmute Spotify', 'silenciar', false], ['pon el volumen al 20%', 'volumen', 20],
  ]) {
    const respuesta = await neco.responder(frase);
    assert.equal(respuesta.error, false, frase);
    assert.deepEqual(acciones.shift(), { accion, tipo: '', ...(valor === undefined ? {} : { valor }) }, frase);
    if (accion === 'volumen') assert.match(respuesta.texto, /Spotify volume at 20%/);
  }
  assert.deepEqual(acciones, []);
});

test('si Spotify no confirma, Neco avisa y no cambia el sonido del PC ni sigue con la siguiente orden', async () => {
  const { neco, acciones, sistema } = prueba();
  sistema.pedir = async que => { acciones.push(que); return { hecho: false, estado: 'sin-confirmar' }; };
  const r = await neco.responder('pausa Spotify y abre la calculadora', true);
  assert.equal(r.error, true);
  assert.match(r.texto, /no pude comprobar/);
  assert.deepEqual(acciones, ['spotify-local']);
});

test('confirmar o rechazar por voz o texto respeta la secuencia y las ventanas elegidas', async () => {
  const { neco, acciones, ventanas } = prueba();
  ventanas.push({ id: 'a', pid: 3, proceso: 'Brave' }, { id: 'b', pid: 4, proceso: 'Brave' });
  const orden = 'cierra Brave y abre la calculadora';
  assert.equal((await neco.responder(orden)).confirmar, true);
  assert.ok(neco.esperaConfirmacion());
  await neco.responder('no', true);
  assert.equal(neco.esperaConfirmacion(), false);
  assert.deepEqual(acciones, []);
  assert.match((await neco.responder(orden, true)).pregunta, /2 ventanas/);
  const r = await neco.responder('sí');
  assert.match(r.texto, /cerrado 2 ventanas/);
  assert.deepEqual(acciones, ['a', 'b', 'calc']);
  await neco.responder('sí');
  assert.equal(acciones.length, 3);
});

test('un apodo sobrevive al reinicio, coincide con la ruta exacta y se puede quitar', async () => {
  const { neco, sistema, memoria, acciones, ventanas } = prueba();
  const ruta = 'D:\\Diseño\\Tools\\Editor.exe';
  for (const x of ['https://example.invalid', 'D:\\setup.exe', 'D:\\archivo.bat', ruta + ' --otra']) {
    assert.equal(neco.agregar(x, 'Dibujo'), null);
  }
  assert.deepEqual(neco.agregar(ruta, 'Dibujo'), ['Dibujo']);
  assert.equal(neco.agregar('D:\\Otra.exe', 'dibujo'), null);
  const nuevo = crearAsistenteLocal(sistema, memoria);
  await nuevo.responder('abre dibujo', true);
  ventanas.push({ id: 'otro', pid: 4, ruta: 'C:\\Otro\\Dibujo.exe', proceso: 'Dibujo' },
    { id: 'editor', pid: 7, ruta, proceso: 'Editor' });
  await nuevo.responder('cierra dibujo');
  assert.deepEqual(acciones, [ruta, 'editor']);
  assert.deepEqual(nuevo.quitar('Dibujo'), []);
  assert.equal(ventanas[0].id, 'otro');
});

test('Parar durante la detección de programas descarta el resto de la petición', async () => {
  const { neco, sistema, acciones } = prueba();
  const pedir = sistema.pedir;
  sistema.pedir = async (que, q) => {
    if (que === 'apps') neco.parar();
    return pedir(que, q);
  };
  const r = await neco.responder('abre calculadora y pausa Spotify');
  assert.equal(r.interrumpido, true);
  assert.deepEqual(acciones, []);
});

test('Neco ignora peticiones ajenas a este modo y se puede cerrar por voz', async () => {
  const { neco, acciones } = prueba();
  for (const frase of ['cierra todas las aplicaciones', 'cierra mis ventanas', 'envía un mensaje', 'mira esto en YouTube']) {
    assert.match((await neco.responder(frase)).texto, /abrir y cerrar aplicaciones/);
  }
  assert.equal((await neco.responder('Neco, ciérrate', true)).salir, true);
  assert.deepEqual(acciones, []);
});
