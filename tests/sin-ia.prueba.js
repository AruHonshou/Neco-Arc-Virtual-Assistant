// Desde la raíz, npx electron tests/sin-ia.prueba.js [--paquete].
// Usa el chat y los botones de Neco. No toca la instalación ni la música del usuario.
'use strict';
const { app, BrowserWindow, globalShortcut } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const raiz = path.resolve(__dirname, '..', process.argv.includes('--paquete') ? 'instalador/win-unpacked/resources/app' : '.');
const usar = require('node:module').createRequire(path.join(raiz, 'main.js'));
const perfil = process.env.ASISTENTE_DATOS = fs.mkdtempSync(path.join(os.tmpdir(), 'prueba-sin-ia-'));
const ajustes = { sinIA: true, idioma: 'es', bienvenida: true, sonidos: false, agente: true };
fs.writeFileSync(path.join(perfil, 'memoria.json'), JSON.stringify({ ajustes }));
require('./aparte');
app.commandLine.appendSwitch('mute-audio');
globalShortcut.register = () => true;
let llamadas = 0;
function inesperada() { llamadas++; throw Error('Se intentó usar Claude'); }
Object.assign(usar('./lib/claude'), { hayClaude: inesperada, estadoClaude: inesperada, crearClaude: inesperada });
usar('./lib/agente').crearAgente = inesperada;
const acciones = [];
const win = usar('./lib/windows');
win.pedir = async (que, datos) => {
  if (que === 'steam') return '';
  if (que === 'acceso') return;
  if (que === 'apps' || que === 'apps-local' || que === 'ventanas') return [];
  acciones.push([que, datos]);
  return { hecho: true, titulo: 'Prueba', suena: datos.peticion?.accion !== 'pausar' };
};
usar('./lib/juegos').listarJuegos = async () => [];
usar('./main');
const espera = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
  const v = BrowserWindow.getAllWindows()[0].webContents;
  const js = codigo => v.executeJavaScript(codigo);
  const hasta = async codigo => {
    for (let i = 0; i < 180; i++) {
      if (await js(codigo).catch(() => false)) return;
      await espera(90);
    }
    throw Error('Falta una respuesta de la ventana de Neco');
  };
  await hasta('document.body.dataset.listo');
  assert.equal(await js("document.body.hasAttribute('data-local') && document.querySelector('#cuenta-claude').hidden"), true);
  assert.equal(await js("document.querySelectorAll('#atajos button').length"), 4);
  const sugerencia = "document.querySelectorAll('.ideas button')[2]";
  for (const [idioma, ejemplo] of [['en', 'Play music on Spotify'], ['es', 'Pon música en Spotify']]) {
    await js("document.querySelector('input[name=idioma][value=" + idioma + "]').click()");
    await hasta(sugerencia + ".textContent === " + JSON.stringify(ejemplo));
    const ayuda = await js("window.asistente.orden('help', [], false).then(r => r.texto)");
    assert.ok(ayuda.toLowerCase().includes(ejemplo.toLowerCase()));
    assert.doesNotMatch(ayuda + await js("document.querySelector('.ideas').textContent"), /tusk|fleetwood mac/i);
  }
  await js(sugerencia + '.click()');
  await hasta("document.querySelectorAll('#mensajes .suyo:not(.trabajando)').length === 1");
  assert.deepEqual(acciones.shift(), ['spotify-local', { peticion: { accion: 'reproducir', tipo: '' } }]);
  for (let i = 0; i < 4; i++) {
    await js("document.querySelectorAll('#atajos button')[" + i + "].click()");
    await hasta("document.querySelectorAll('#mensajes .suyo:not(.trabajando)').length === " + (i + 2));
  }
  await js("document.querySelector('#texto').value='Abre Spotify y pon la canción Tusk de Fleetwood Mac';document.querySelector('#formulario').requestSubmit()");
  await hasta("document.querySelectorAll('#mensajes .suyo:not(.trabajando)').length === 6");
  assert.deepEqual(acciones.map(([que, q]) => [que, q.peticion.accion]),
    ['anterior', 'pausar', 'reproducir', 'siguiente', 'reproducir'].map(a => ['spotify-local', a]));
  assert.equal(acciones.at(-1)[1].peticion.artista, 'Fleetwood Mac');
  assert.equal(acciones.at(-1)[1].peticion.consulta, 'Tusk');
  assert.equal(await js("window.asistente.paraMi('Neko, pausa Spotify', false).then(r=>r.texto)"), 'pausa Spotify');
  assert.equal(await js("window.asistente.paraMi('pausa Spotify', false)"), null);
  assert.equal(llamadas, 0);
  assert.equal(fs.existsSync(path.join(perfil, 'registro.log')), false);
  console.log('Neco Sin IA listo. Chat, cuatro controles de Spotify y llamada por nombre correctos. Sin llamadas a Claude.');
  app.quit();
}).catch(e => { console.error(e); app.exit(1); });
