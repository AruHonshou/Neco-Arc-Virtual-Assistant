import test from 'node:test';
import assert from 'node:assert/strict';
import { crearVoz } from '../ventana/voz.js';
import { trasLlamada } from '../lib/ordenes.js';
import { crearAsistente } from '../lib/asistente.js';
import { instrucciones, contextoDeVoz, aOrden, FORMATO_AGENTE, FORMATO_LINEAS } from '../lib/instrucciones.js';
import neco from '../avatar/avatar.json' with { type: 'json' };

function simular(t, abrir) {
  const frases = [], estados = [], errores = [];
  let recibir, paradas = 0;
  const flujo = { getTracks: () => [{ stop() { paradas++; } }] };
  const asistente = {
    reiniciarOido() {},
    alOir(f) { recibir = f; },
    async paraMi(frase, despierto) {
      const texto = trasLlamada(frase, neco.llamada) ?? (despierto ? frase : null);
      return texto === null ? null : { texto, completa: false, falta: false };
    },
  };
  // Simula la entrada de audio sin pedir acceso al micrófono del equipo.
  for (const [clave, valor] of Object.entries({
    window: { asistente },
    navigator: { mediaDevices: { getUserMedia: async () => { await abrir?.(); return flujo; } } },
    AudioContext: class { audioWorklet = { addModule: async () => {} }; createMediaStreamSource() { return { connect() {} }; } close() {} },
    AudioWorkletNode: class { port = {}; },
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, clave);
    Object.defineProperty(globalThis, clave, { configurable: true, value: valor });
    t.after(() => { if (original) Object.defineProperty(globalThis, clave, original); else delete globalThis[clave]; });
  }
  const voz = crearVoz({ alFrase: x => frases.push(x), alEstado: e => estados.push(e), alError: e => errores.push(e), alDespertar() {} });
  const oir = async (datos) => {
    recibir({ tipo: 'oido', sesion: 1, frases: [], hablando: false, ...datos });
    await new Promise(resolve => setImmediate(resolve));
  };
  return { voz, frases, estados, errores, oir, paradas: () => paradas };
}

test('una llamada provisional equivocada no envía la conversación a Claude', async t => {
  const { voz, oir, estados, frases } = simular(t);
  await voz.manosLibres(true);
  await oir({ provisional: 'Neco, abre', hablando: true });
  assert.equal(estados.at(-1), 'escuchando');
  await oir({ frases: ['El eco se oye en la habitación.'], final: true });
  assert.deepEqual(frases, []);
  assert.equal(estados.at(-1), 'atento');
  await voz.manosLibres(false);
});

test('entiende el nombre por separado y junta frases bilingües con pausas', async t => {
  const { voz, oir, frases } = simular(t);
  await voz.manosLibres(true);
  await oir({ frases: ['¡Neco!'] });
  await oir({ frases: ['Abre YouTube y'] });
  await oir({ frases: ['search for jazz'], final: true });
  await oir({ frases: ['Nico.'] });
  await oir({ frases: ['Are you ready?'], final: true });
  await oir({ frases: ['Conversación ajena'], final: true });
  assert.deepEqual(frases, ['Abre YouTube y search for jazz', 'Are you ready?']);
  await voz.manosLibres(false);
});

test('el botón de voz acepta una pregunta en inglés sin la llamada', async t => {
  const { voz, oir, frases, paradas } = simular(t);
  await voz.unaVez();
  await oir({ frases: ['Where is the downloads folder?'], final: true });
  assert.deepEqual(frases, ['Where is the downloads folder?']);
  assert.equal(paradas(), 1);
});

test('apagar manos libres mientras se abre el micrófono descarta el audio', async t => {
  const { promise, resolve } = Promise.withResolvers();
  const { voz, oir, frases, paradas } = simular(t, () => promise);
  const abriendo = voz.manosLibres(true);
  await voz.manosLibres(false);
  resolve();
  assert.equal(await abriendo, false);
  await oir({ frases: ['Neco, abre Steam'], final: true });
  assert.equal(paradas(), 1);
  assert.deepEqual(frases, []);
});

test('señala posibles confusiones solo en el contexto adecuado', () => {
  for (const frase of ['abre brepe', 'Open break', 'cierra br']) {
    assert.match(contextoDeVoz(frase, 'es', ['Brave Browser'], []), /Brave/);
  }
  assert.doesNotMatch(contextoDeVoz('take a break', 'en', ['Brave'], []), /Brave/);
  assert.doesNotMatch(contextoDeVoz('abre break', 'es', [], []), /Brave/);
  assert.match(contextoDeVoz('play Tosk on Spotify', 'en', [], []), /Tusk/);
  assert.doesNotMatch(contextoDeVoz('escribe «play Tosk on Spotify»', 'es', [], []), /Tusk/);
  assert.doesNotMatch(contextoDeVoz('abre Tosk', 'es', [], []), /Tusk/);
});

test('Brave puede sonar como Brape, pero «en breve» también puede expresar tiempo', () => {
  for (const frase of ['tengo abierto en Brape un sitio', 'en Brape tengo abierto un sitio', 'tengo abierto en breve', 'pestaña de breve']) {
    assert.match(contextoDeVoz(frase, 'es', [], ['Brave Browser']), /Brave/);
  }
  for (const frase of ['vuelvo en breve', 'abre Spotify en breve', 'en breve abre un navegador', 'haz un resumen breve', 'escribe en Brape']) {
    assert.doesNotMatch(contextoDeVoz(frase, 'es', ['Brave'], []), /Brave/);
  }
});

function asistenteDePrueba(accion, situacion) {
  const anotaciones = [], estados = [];
  const a = crearAsistente({
    ahora: () => new Date(),
    pedir: async tipo => {
      assert.ok(['apps', 'ventanas', 'volumen'].includes(tipo));
      return tipo === 'volumen' ? { valor: 10 } : [];
    },
    registrar: x => anotaciones.push(x),
  }, {
    async pensar(mensajes, apps, estado, enviar) {
      estados.push(estado);
      const orden = aOrden({ accion, objetivo: '' });
      enviar(orden);
      if (situacion === 'error') throw new Error('Sin conexión');
      if (situacion === 'interrumpida') return { interrumpido: true };
      return { ordenes: situacion === 'mixta' ? [orden, { tipo: 'bailar' }] : [orden], respuesta: '' };
    },
  });
  return { a, estados, anotaciones };
}

test('ciérrate sale de Neco y desaparece solo lo oculta, con la orden de Claude', async () => {
  const { a, estados, anotaciones } = asistenteDePrueba('salir_asistente');
  for (const frase of ['Cierrate.', 'Neco, ciérrate por favor', 'cierra Neco Arc', '¿puedes cerrarte?', 'sal del todo', 'quit yourself']) {
    const resultado = await a.responder(frase, true);
    assert.equal(resultado.salir, true, frase);
    assert.equal(resultado.ocultar, undefined);
    assert.match(estados.at(-1), /salir_asistente/);
    assert.equal(anotaciones.at(-1).respuesta, 'voz');
  }
  const oculto = asistenteDePrueba('ocultar_asistente');
  const resultado = await oculto.a.responder('desaparece');
  assert.equal(resultado.ocultar, true);
  assert.equal(resultado.salir, undefined);
  assert.equal(oculto.anotaciones.at(-1).respuesta, 'teclado');
});

test('una acción incorrecta, espontánea o interrumpida nunca cierra Neco', async () => {
  const { a } = asistenteDePrueba('salir_asistente');
  for (const frase of ['no te cierres', 'cómo te cierro', 'desaparece', 'cierra el chat', 'cierra Twitter', 'escribe ciérrate', 'closes itself', 'bye']) {
    assert.equal((await a.responder(frase, true)).salir, undefined, frase);
  }
  for (const caso of ['error', 'interrumpida', 'mixta']) {
    assert.equal((await asistenteDePrueba('salir_asistente', caso).a.responder('ciérrate', true)).salir, undefined);
  }
  assert.equal((await a.espontaneo({ ordenes: [{ tipo: 'salir' }] })).salir, undefined);
  assert.equal((await asistenteDePrueba('ocultar_asistente').a.responder('ciérrate')).ocultar, undefined);
  assert.equal(aOrden({ accion: 'salir_asistente', objetivo: 'Spotify' }), null);
});

test('Claude recibe el original, la conversación y pistas solo para el turno hablado', async () => {
  const turnos = [];
  const a = crearAsistente({
    ahora: () => new Date(),
    pedir: async accion => {
      if (accion === 'apps') return [{ nombre: 'Brave' }];
      if (accion === 'ventanas') return [{ pid: 5, proceso: 'chrome', descripcion: 'Chrome', titulo: 'TÍTULO_PRIVADO' }];
      return { valor: 20 };
    },
  }, { pensar: async (mensajes, apps, estado) => {
    turnos.push({ mensajes, apps, estado });
    return { ordenes: [], respuesta: 'Entendido' };
  } });
  await Promise.all([a.responder('abre break', true), a.responder('abre break')]);
  const [voz, escrito] = turnos;
  assert.equal(voz.mensajes.at(-1).content, 'abre break');
  assert.equal(voz.mensajes.at(-1).porVoz, true);
  assert.match(voz.estado, /Chrome.*entrada por voz.*Brave/);
  assert.doesNotMatch(voz.estado, /TÍTULO_PRIVADO/);
  assert.equal(escrito.mensajes.at(-1).porVoz, undefined);
  assert.equal(escrito.mensajes.at(-2).content, 'Entendido');
  assert.doesNotMatch(escrito.estado, /entrada por voz|Brave/);
  for (const frase of ['Neco, ábreme', 'open the', 'pon una', 'play', 'busca en']) assert.equal(a.falta(frase), true);
  for (const formato of [FORMATO_LINEAS, FORMATO_AGENTE]) {
    const guia = instrucciones([], neco, formato);
    assert.match(guia, /entrada por voz/);
    assert.match(guia, /negaciones/);
    assert.match(guia, /español e inglés/);
  }
});
