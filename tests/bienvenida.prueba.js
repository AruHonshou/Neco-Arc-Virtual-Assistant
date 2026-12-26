// Comprueba la bienvenida con los tres estados simulados de Claude.
// No gasta plan ni abre nada. Uso: electron tests/bienvenida.prueba.js <carpeta> nada|sin-sesion|listo
'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const caso = process.argv[3] || 'listo';
if (!['nada', 'sin-sesion', 'listo'].includes(caso)) throw new Error('Estado de Claude desconocido.');
const salida = path.join(process.argv[2], `bienvenida-${caso}`);
fs.rmSync(salida, { recursive: true, force: true });
fs.mkdirSync(salida, { recursive: true });
process.env.ASISTENTE_DATOS = path.join(salida, 'datos');
require('./claude-simulado.prueba')({ caso });
app.commandLine.appendSwitch('mute-audio');
require('./aparte');
require('../main.js');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  try {
    const v = BrowserWindow.getAllWindows()[0].webContents;
    v.on('console-message', (e) => { if (e.level === 'error') console.log('[consola]', e.message.slice(0, 200)); });
    const js = (c) => v.executeJavaScript(c);
    const foto = async (n) => fs.writeFileSync(path.join(salida, `${n}.png`), (await v.capturePage()).toPNG());
    while (!(await js('Boolean(document.body.dataset.listo)').catch(() => false))) await espera(100);
    await espera(1200);
    const listo = caso === 'listo';
    const empezar = await js("!document.getElementById('empezar').disabled");
    console.log(caso, await js("document.getElementById('claude').innerText.replace(/\\s+/g,' ')"));
    await foto('1-claude');
    if (empezar !== listo) throw new Error('El botón Empezar no corresponde al estado de Claude.');
    await js("(document.getElementById('empezar').click(),0)");
    await espera(1200);
    if (await js("document.getElementById('intro').hidden") !== listo) throw new Error('La bienvenida no respeta el estado de Claude.');
    await foto(listo ? '2-empezado' : '2-esperando');
  } catch (e) { console.error('FALLO', e.message); process.exitCode = 1; } finally { app.quit(); }
});
