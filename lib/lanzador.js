// Abre un programa y, si hace falta, espera a que su ventana esté lista y delante.
'use strict';
const { spawn } = require('node:child_process');
const { puntuar } = require('./ordenes');

// El identificador sale siempre de la lista de Windows, no de lo que escribe el usuario.
const lanzar = (id) => new Promise((resolve, reject) => {
  const p = spawn('explorer.exe', [`shell:AppsFolder\\${id}`], { detached: true, stdio: 'ignore' });
  p.once('error', reject);
  p.once('spawn', () => { p.unref(); resolve(); });
});

// Ventanas en las que se puede actuar: ni la del propio asistente ni el escritorio.
const esAjena = (v, propio) => v.pid !== propio && v.titulo !== 'Neco Arc Asistente Virtual' && v.titulo !== 'Program Manager';

async function abrirApp(app, windows, propio, abrir = lanzar, esperar = (ms) => new Promise((r) => setTimeout(r, ms))) {
  const leer = async () => (await windows.pedir('ventanas')).filter((v) => esAjena(v, propio));
  const antes = new Set((await leer()).map((v) => v.id));
  await abrir(app.id);
  const suya = (v) => [v.proceso, v.descripcion, v.proceso === 'ApplicationFrameHost' ? v.titulo : ''].some((x) => puntuar(app.nombre, x || '') >= 60);
  for (let i = 0; i < 80; i++) {
    await esperar(125);
    const ahora = await leer();
    // Una ventana nueva, o la suya de siempre si ya estaba abierta y ha venido al frente.
    const v = ahora.find((x) => suya(x) && !antes.has(x.id)) || (i > 5 && ahora[0] && suya(ahora[0]) ? ahora[0] : null) || (i > 24 ? ahora.find((x) => !antes.has(x.id)) || ahora.find(suya) : null);
    if (v) {
      await windows.pedir('enfocar', { ventana: v.id });
      await esperar(200);
      return v;
    }
  }
  return null;
}

module.exports = { lanzar, abrirApp, esAjena };
