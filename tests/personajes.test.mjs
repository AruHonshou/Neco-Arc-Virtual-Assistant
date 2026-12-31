import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PERSONAJES } from '../lib/personajes.js';
import { trasLlamada, permisoDeVentana } from '../lib/ordenes.js';
import { instrucciones, aOrden, FORMATO_LINEAS, FORMATO_AGENTE } from '../lib/instrucciones.js';
import { crearSonidos } from '../ventana/sonidos.js';
import paquete from '../package.json' with { type: 'json' };

test('hay cinco personajes con retrato y modelo propio en el instalador', () => {
  assert.deepEqual(PERSONAJES.map(p => p.id), ['neco', 'chaos', 'bubbles', 'destiny', 'evolution']);
  assert.equal(new Set(PERSONAJES.map(p => p.modelo)).size, 5);
  assert.deepEqual(PERSONAJES.filter(p => p.sonidos === false).map(p => p.id), ['bubbles', 'destiny', 'evolution']);
  for (const p of PERSONAJES) {
    assert.ok(paquete.build.files.includes(p.modelo.slice(3)), p.modelo);
    const retrato = fs.readFileSync(new URL(`../ventana/retratos/${p.id}.png`, import.meta.url));
    assert.equal(retrato.toString('ascii', 1, 4), 'PNG');
    const archivo = fs.readFileSync(new URL(p.modelo, import.meta.url));
    assert.equal(archivo.toString('ascii', 0, 4), 'glTF');
    assert.equal(archivo.readUInt32LE(8), archivo.length);
    const modelo = JSON.parse(archivo.toString('utf8', 20, 20 + archivo.readUInt32LE(12)));
    const clips = modelo.animations.map(clip => clip.name);
    const { reposo, hablar, bailes } = p.animaciones;
    for (const animacion of [reposo, hablar, ...bailes.filter(b => typeof b === 'string')]) {
      assert.ok(clips.includes(animacion), p.nombre + ' ' + animacion);
    }
    const caras = modelo.meshes.flatMap(m => m.extras?.targetNames || []);
    for (const gesto of Object.values(p.gestos)) {
      assert.ok(caras.includes(gesto) && caras.includes(gesto.replace('gesture', 'talk')), p.nombre + ' ' + gesto);
    }
  }
});

test('se puede elegir a cada personaje desde ambos chats y llamarlo por su nombre', () => {
  for (const p of PERSONAJES) {
    assert.deepEqual(aOrden({ accion: 'cambiar_personaje', objetivo: p.id }), { tipo: 'personaje', id: p.id });
    for (const formato of [FORMATO_LINEAS, FORMATO_AGENTE]) {
      assert.ok(instrucciones([], PERSONAJES[0], formato).includes(JSON.stringify(p.id)));
    }
    for (const orden of ['abre Steam', 'open Spotify']) {
      assert.equal(trasLlamada(p.nombre + ', ' + orden, p.llamada, p.llamadaExacta), orden);
    }
    assert.equal(permisoDeVentana(p.nombre + ', ciérrate', p.nombre), 'salir');
    assert.equal(permisoDeVentana(p.nombre + ', no te cierres', p.nombre), null);
    assert.equal(permisoDeVentana(p.nombre + ', hide yourself', p.nombre), 'ocultar');
  }
  assert.equal(permisoDeVentana('Cierra Destiny', 'Destiny'), null);
  assert.equal(permisoDeVentana('Cierra Destiny 2', 'Destiny'), null);
  assert.equal(aOrden({ accion: 'cambiar_personaje', objetivo: '../otro' }), null);
});

test('cambiar de personaje detiene el audio y descarta los sonidos pendientes', async (t) => {
  let inicios = 0, paradas = 0;
  const audio = { nombre: 'general.wav', url: 'data:audio/wav;base64,AA==' };
  const nodo = { connect() { return this; }, gain: {}, start() { inicios++; }, stop() { paradas++; } };
  globalThis.AudioContext = class {
    async decodeAudioData() { return { getChannelData: () => [1], duration: 1 }; }
    createBufferSource() { return nodo; }
    createGain() { return nodo; }
    createAnalyser() { return nodo; }
  };
  t.after(() => { delete globalThis.AudioContext; });
  const sonidos = crearSonidos({ propios: [audio] });
  const pendiente = sonidos.sonar('inicio');
  sonidos.usar([]);
  assert.equal(await pendiente, null);
  assert.equal(inicios, 0);
  sonidos.usar([audio]);
  assert.equal(await sonidos.sonar('feliz'), audio.url);
  sonidos.usar([]);
  assert.equal(paradas, 1);
  for (const gesto of ['inicio', 'bienvenida', 'despierta', 'feliz', 'adios']) {
    assert.equal(await sonidos.sonar(gesto), null);
  }
  assert.equal(inicios, 1);
  sonidos.usar([audio]);
  const despedida = sonidos.sonar('adios');
  sonidos.activar(false);
  sonidos.activar(true);
  assert.equal(await despedida, null);
  assert.equal(inicios, 1);
});
