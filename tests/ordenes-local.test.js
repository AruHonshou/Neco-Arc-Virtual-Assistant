'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { interpretarLocal, llamadaLocal } = require('../lib/ordenes-local');
const abrir = nombre => ({ tipo: 'abrir', nombre });
const cerrar = nombre => ({ tipo: 'cerrar', nombre });
const sp = (accion, datos) => ({ tipo: 'spotify', accion, ...datos });
const voz = texto => interpretarLocal(texto, { porVoz: true });

test('las frases revisadas despiertan a Neco y se ejecutan una sola vez', () => {
  const ruta = require('node:path').join(__dirname, 'frases.txt');
  const lineas = require('node:fs').readFileSync(ruta, 'utf8').trim().split(/\r?\n/);
  for (const linea of lineas) {
    const [accion, frase] = linea.split(' | ');
    const peticion = llamadaLocal(frase, { llamada: ['Neco', 'Neco Arc'] });
    assert.ok(peticion, frase);
    const ordenes = voz(peticion);
    assert.deepEqual(ordenes.map(x => x.accion || x.tipo), [accion], frase);
  }
});

test('dictado recogido en la aplicación con el micrófono de prueba', () => {
  const avatar = { nombre: 'Neco Arc', llamada: ['Neco', 'Neco Arc'] };
  assert.equal(llamadaLocal('Neiko, pausa Spotify', avatar), 'pausa Spotify');
  assert.equal(llamadaLocal('Gneco, pausa Spotify', avatar), 'pausa Spotify');
  assert.equal(llamadaLocal('Ineco, ¿qué canción está sonando?', avatar), '¿qué canción está sonando?');
  assert.equal(llamadaLocal('Neco, abre mis símbolos', { nombre: 'Chaos' }), null);
  assert.equal(llamadaLocal('Echo, pausa Spotify', avatar), null);
  assert.deepEqual(voz('Neko abre la calculadora.'), [abrir('calculadora')]);
  assert.deepEqual(voz('Neko cierra la calculadora.'), [cerrar('calculadora')]);
  assert.deepEqual(voz('Neko pone en pausa la música.'), [sp('pausar')]);
  assert.deepEqual(voz('Neco, pon, den pausa a la música.'), [sp('pausar')]);
  assert.deepEqual(voz('Gneco, que canción está sonando.'), [sp('estado')]);
  assert.deepEqual(voz('Neco, busca la canción tos de Fleetwood Mac.'), [sp('buscar', { consulta: 'Tusk', categoria: 'cancion', artista: 'Fleetwood Mac' })]);
  assert.deepEqual(voz('Neko, ¿qué canción te está sonando?'), [sp('estado')]);
  assert.deepEqual(voz('Neco, pause I S fortify.'), [sp('pausar')]);
});

test('sin IA, petición simple o múltiple y nombres con espacios y cifras', () => {
  assert.deepEqual(voz('¡Oye Neco! ¿Puedes abrir Visual Studio Code y cerrar Blender 4.5, por favor?'), [abrir('Visual Studio Code'), cerrar('Blender 4.5')]);
  assert.deepEqual(interpretarLocal('abre Discord, Steam y Brave'), [abrir('Discord'), abrir('Steam'), abrir('Brave')]);
  assert.deepEqual(interpretarLocal('Cierra todas las ventanas de Brave'), [cerrar('Brave')]);
  assert.deepEqual(interpretarLocal('Please close Paint and launch Notepad.'), [cerrar('Paint'), abrir('Notepad')]);
  assert.deepEqual(voz('Не куарк, abre la calculadora.'), [abrir('calculadora')]);
  assert.deepEqual(interpretarLocal('Chaos, abre Bloc de notas', { nombre: 'Chaos' }), [abrir('Bloc de notas')]);
  assert.deepEqual(interpretarLocal('Neco, ciérrate'), [{ tipo: 'salir' }]);
  assert.deepEqual(interpretarLocal('desaparece'), [{ tipo: 'ocultar' }]);
});

test('una petición ambigua, negada o fuera del alcance no ejecuta acciones', () => {
  for (const frase of ['no cierres Word', 'do not open Paint', 'cómo cierro Spotify', 'cierra todo menos Brave',
    'cierra la pestaña de Discord', 'abre una carpeta', 'abre https://ejemplo.test', 'abre Steam y no cierres Paint',
    'cierra', 'abre', 'pon el volumen a 105', 'busca Roblox en Google', 'play on youtube', 'escribe un mensaje']) {
    assert.deepEqual(interpretarLocal(frase), [], frase);
  }
});

test('una sola orden de Spotify, con la canción, el artista y las correcciones solo de voz', () => {
  assert.deepEqual(voz('Neco, abre Espoti fai y pon la canción Tosk de Fleetwood Mac.'), [sp('reproducir', { consulta: 'Tusk', categoria: 'cancion', artista: 'Fleetwood Mac' })]);
  assert.deepEqual(interpretarLocal('open Spotify and play Tosk'), [sp('reproducir', { consulta: 'Tosk' })]);
  assert.deepEqual(interpretarLocal('pon una canción'), [sp('reproducir')]);
  assert.deepEqual(interpretarLocal('pon mi playlist Rock and Roll en Spotify'), [sp('reproducir', { consulta: 'Rock and Roll', categoria: 'playlist' })]);
  assert.deepEqual(interpretarLocal('pon música de Queen'), [sp('reproducir', { consulta: 'Queen', categoria: 'artista' })]);
  assert.deepEqual(interpretarLocal('play the album Rumours by Fleetwood Mac'), [sp('reproducir', { consulta: 'Rumours', categoria: 'album', artista: 'Fleetwood Mac' })]);
  assert.deepEqual(interpretarLocal('busca Tusk en Spotify'), [sp('buscar', { consulta: 'Tusk' })]);
  assert.deepEqual(interpretarLocal('pon «Cosas de la vida»'), [sp('reproducir', { consulta: 'Cosas de la vida' })]);
});

test('controles del reproductor en español e inglés', () => {
  for (const [frase, accion, datos] of [
    ['pausa Spotify', 'pausar'], ['reanuda la música', 'reproducir'], ['next track', 'siguiente'], ['cambia de canción', 'siguiente'],
    ['pon la anterior', 'anterior'], ['¿qué está sonando?', 'estado'], ["what's playing", 'estado'],
    ['activa el modo aleatorio', 'aleatorio', { valor: true }], ['shuffle off', 'aleatorio', { valor: false }],
    ['repite la canción', 'repetir', { valor: 'una' }], ['repeat all', 'repetir', { valor: 'todo' }],
    ['quita la repetición', 'repetir', { valor: 'no' }], ['silencia Spotify', 'silenciar', { valor: true }],
    ['unmute Spotify', 'silenciar', { valor: false }], ['baja el volumen de Spotify un poco', 'volumen', { cambio: -10 }],
    ['sube la música un quince por ciento', 'volumen', { cambio: 15 }],
    ['pon el volumen al sesenta y cinco por ciento', 'volumen', { valor: 65 }],
    ['set Spotify volume to twenty-five percent', 'volumen', { valor: 25 }],
    ['turn the volume down by 30%', 'volumen', { cambio: -30 }],
  ]) assert.deepEqual(interpretarLocal(frase), [sp(accion, datos)], frase);
});

test('órdenes naturales, nombres literales y frases que incluyen el destino', () => {
  for (const frase of ['Spotify, busca Tusk', 'en Spotify, busca Tusk', 'abre Spotify y busca Tusk']) {
    assert.deepEqual(interpretarLocal(frase), [sp('buscar', { consulta: 'Tusk' })], frase);
  }
  for (const frase of ['pon una canción de Queen', 'reproduce algo de Queen', 'play a song by Queen', 'pon una de Queen']) {
    assert.deepEqual(interpretarLocal(frase), [sp('reproducir', { consulta: 'Queen', categoria: 'artista' })], frase);
  }
  assert.deepEqual(interpretarLocal('abre Spotify y dale play'), [sp('reproducir')]);
  assert.deepEqual(interpretarLocal('Spotify, pausa'), [sp('pausar')]);
  assert.deepEqual(interpretarLocal('abre File Explorer'), [abrir('File Explorer')]);
  assert.deepEqual(interpretarLocal('open "Movies and TV"'), [abrir('Movies and TV')]);
  assert.deepEqual(interpretarLocal('baja un poco el volumen'), [sp('volumen', { cambio: -10 })]);
  assert.deepEqual(interpretarLocal('pon Spotify al 35'), [sp('volumen', { valor: 35 })]);
  assert.deepEqual(interpretarLocal('pon 1999'), [sp('reproducir', { consulta: '1999' })]);
  assert.deepEqual(interpretarLocal('what is playing now?'), [sp('estado')]);
  assert.deepEqual(interpretarLocal('cierra Word o Excel'), []);
  assert.deepEqual(interpretarLocal('abre Steam y un archivo de texto'), []);
});

test('combinaciones de órdenes y puntuación habitual del dictado', () => {
  assert.deepEqual(voz('Ábreme Spotify. Y pon la canción Tosk.'), [sp('reproducir', { consulta: 'Tusk', categoria: 'cancion' })]);
  assert.deepEqual(voz('Cierra las ventanas de Paint y abre la calculadora.'), [cerrar('Paint'), abrir('calculadora')]);
  assert.deepEqual(voz('Open the Spotify app and play Tusk'), [sp('reproducir', { consulta: 'Tusk' })]);
  assert.deepEqual(voz('Busca Tusk en Spotify y reprodúcela.'), [sp('reproducir', { consulta: 'Tusk' })]);
  assert.deepEqual(voz('¿Qué se está escuchando en Spotify?'), [sp('estado')]);
  assert.deepEqual(voz('Reproduce la anterior.'), [sp('anterior')]);
  assert.deepEqual(voz('Neco, abre por favor Bloc de notas.'), [abrir('Bloc de notas')]);
});
