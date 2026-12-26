// Cambia de personaje en la app de verdad y comprueba nombre, colores, llamada, boca, baile y
// conversación. No gasta plan. Uso: electron tests/personajes.prueba.js <carpeta>
'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const salida = path.join(process.argv[2], 'personajes');
fs.rmSync(salida, { recursive: true, force: true });
fs.mkdirSync(salida, { recursive: true });
const datos = process.env.ASISTENTE_DATOS = path.join(salida, 'datos');
fs.mkdirSync(datos);
fs.writeFileSync(path.join(datos, 'memoria.json'), JSON.stringify({ ajustes: { idioma: 'es', tema: 'oscuro', bienvenida: true, sonidos: true } }));
require('./claude-simulado.prueba')({ respuestas: [
  { respuesta: 'Quince por doce son ciento ochenta.' },
  { respuesta: 'Soy Chaos. ¿En qué te ayudo?' },
  { ordenes: [{ tipo: 'bailar' }] },
] });
app.commandLine.appendSwitch('mute-audio');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
require('./aparte');
require('../main.js');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  try {
    const v = BrowserWindow.getAllWindows()[0].webContents;
    v.on('console-message', (e) => { if (['error', 'warning'].includes(e.level)) console.log('[consola]', e.message.slice(0, 200)); });
    const js = (c) => v.executeJavaScript(c);
    const enviar = (x) => js(`(document.getElementById('texto').value=${JSON.stringify(x)},document.getElementById('formulario').requestSubmit(),0)`);
    const color = () => js("getComputedStyle(document.querySelector('header')).backgroundColor");
    const estado = async (n) => console.log(n.padEnd(20), await js("document.getElementById('nombre').textContent"), '| cabecera', await color(), '| elegido', await js("document.querySelector('[name=personaje]:checked').value"), '| mensajes', await js("document.querySelectorAll('.mio,.suyo').length"), '| dice:', await js("[...document.querySelectorAll('.suyo .habla, .suyo .paso-cuerpo')].pop()?.textContent"));
    // Una tira con el personaje en varios momentos.
    const tira = async (nombre, cuantos, cada) => {
      const b = await js(`(async () => { const e = document.getElementById('escena'), n = ${cuantos}, c = document.createElement('canvas'); c.width = Math.min(n, 9) * 190; c.height = Math.ceil(n / 9) * 246; const x = c.getContext('2d'); x.fillStyle = '#7d7aa0'; x.fillRect(0, 0, c.width, c.height); for (let i = 0; i < n; i++) { x.drawImage(e, i % 9 * 190, (i / 9 | 0) * 246, 190, 246); await new Promise((r) => setTimeout(r, ${cada})); } return c.toDataURL('image/png').split(',')[1]; })()`);
      fs.writeFileSync(path.join(salida, `${nombre}.png`), Buffer.from(b, 'base64'));
    };
    while (!(await js('Boolean(document.body.dataset.listo)').catch(() => false))) await espera(100);
    await espera(2500);
    await estado('al abrir');
    await enviar('cuánto es 15 por 12');
    await espera(1500);
    const t0 = Date.now();
    await js("(document.querySelector('[name=personaje][value=chaos]').click(), 0)");
    while ((await js("document.getElementById('nombre').textContent")) !== 'Chaos') { if (Date.now() - t0 > 8000) throw new Error('no cambió'); await espera(20); }
    console.log('  tarda', Date.now() - t0, 'ms');
    await tira('1-saludo', 18, 130);
    await estado('cambia a chaos');
    for (const x of ['Chaos, abre Steam', 'Neco Arc, abre Steam', 'Casos raros']) console.log('  oye', JSON.stringify(x), '=>', JSON.stringify(await js(`window.asistente.paraMi(${JSON.stringify(x)}, false)`)));
    await enviar('quién eres');
    await espera(300);
    await tira('2-hablando', 27, 60);
    await estado('quién eres');
    await espera(4500);
    await tira('2b-retratos', 27, 45);
    v.send('aviso', { tipo: 'ausente', valor: true });
    await espera(1500);
    await tira('3-ausente', 9, 700);
    v.send('aviso', { tipo: 'ausente', valor: false });
    await espera(3000);
    await enviar('baila');
    await espera(2500);
    await tira('4-baile', 18, 330);
    await js("(document.querySelector('[name=personaje][value=neco]').click(), 0)");
    await espera(3500);
    await tira('5-vuelve-neco', 9, 200);
    await estado('vuelve neco arc');
    console.log('  cada mensaje con su cara:', await js("[...document.querySelectorAll('.suyo > img')].map((x) => x.dataset.quien).join(' ')"));
    await js("(document.querySelector('[name=personaje][value=chaos]').click(), document.querySelector('[name=personaje][value=neco]').click(), document.querySelector('[name=personaje][value=chaos]').click(), 0)");
    await espera(5000);
    await estado('tres clics seguidos');
  } catch (e) { console.error('FALLO', e.message); } finally { app.quit(); }
});
