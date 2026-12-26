// Comprueba que solo el avatar y el chat capturan el ratón, y que un clic abre el chat.
'use strict';
const { app, BrowserWindow, ipcMain } = require('electron');
require('../main.js');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  let captura = false;
  ipcMain.on('raton', (_e, x) => { captura = x; });
  try {
    const c = BrowserWindow.getAllWindows()[0].webContents;
    const js = (t) => c.executeJavaScript(t);
    for (let i = 0; i < 60 && !(await js('document.body.dataset.listo')); i++) await espera(250);
    await espera(500);
    const ver = async (n, x, y, esperado) => {
      // Evento sintético: no mueve el cursor real del usuario.
      await js(`window.dispatchEvent(new MouseEvent('mousemove',{clientX:${x},clientY:${y}}))`);
      await espera(150);
      console.log(captura === esperado ? 'BIEN' : 'MAL', n, 'captura =', captura);
    };
    await ver('cuerpo', 180, 530, true);
    await ver('esquina transparente', 15, 640, false);
    await ver('zona del chat cerrado', 180, 100, false);
    c.sendInputEvent({ type: 'mouseDown', x: 180, y: 530, button: 'left', clickCount: 1 });
    await espera(80);
    c.sendInputEvent({ type: 'mouseUp', x: 180, y: 530, button: 'left', clickCount: 1 });
    await espera(300);
    console.log((await js(`!document.getElementById('chat').hidden`)) ? 'BIEN' : 'MAL', 'clic abre el chat');
    await ver('zona del chat abierto', 180, 250, true);
  } catch (e) { console.error('FALLO', e); } finally { app.quit(); }
});
