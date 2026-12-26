// Fotografía a cada personaje desde la propia app, para las tarjetas de Ajustes.
// Uso: electron herramientas/retratos.js   (repítelo si cambias un modelo o añades otro)
'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const datos = process.env.ASISTENTE_DATOS = fs.mkdtempSync(path.join(os.tmpdir(), 'retratos-'));
fs.writeFileSync(path.join(datos, 'memoria.json'), JSON.stringify({ ajustes: { idioma: 'es', bienvenida: true, sonidos: false } }));
require('../tests/claude-simulado.prueba')();
const destino = path.join(__dirname, '..', 'ventana', 'retratos');
fs.mkdirSync(destino, { recursive: true });
for (const { id } of require('../lib/personajes').leerPersonajes(path.join(__dirname, '..', 'avatar'))) if (!fs.existsSync(path.join(destino, `${id}.png`))) fs.writeFileSync(path.join(destino, `${id}.png`), '');
app.commandLine.appendSwitch('mute-audio');
require('../main.js');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  try {
    const v = BrowserWindow.getAllWindows()[0].webContents;
    v.on('console-message', (e) => { if (e.level === 'error') console.log('[consola]', e.message); });
    const js = (c) => v.executeJavaScript(c);
    while (!(await js('Boolean(document.body.dataset.listo)').catch(() => false))) await espera(100);
    for (const id of await js("[...document.querySelectorAll('[name=personaje]')].map((x) => x.value)")) {
      await js(`(document.querySelector('[name=personaje][value=${id}]').checked || document.querySelector('[name=personaje][value=${id}]').click(), 0)`);
      await espera(9000); // Que acabe el saludo y vuelva la cara normal.
      const foto = await js("document.getElementById('retrato').src");
      if (!foto.startsWith('data:')) throw new Error(`sin foto de ${id}`);
      fs.writeFileSync(path.join(destino, `${id}.png`), Buffer.from(foto.split(',')[1], 'base64'));
      console.log(id, fs.statSync(path.join(destino, `${id}.png`)).size, 'bytes |', await js("document.getElementById('nombre').textContent"));
    }
  } catch (e) { console.error('FALLO', e.message); } finally { app.quit(); }
});
