// Comprueba en la app de verdad que mueve la boca: con sonido, al mismo tiempo que suena; sin
// sonido, con el texto. No gasta plan. Uso: electron tests/boca.prueba.js <carpeta>
'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const salida = path.join(process.argv[2], 'boca-app');
fs.rmSync(salida, { recursive: true, force: true });
fs.mkdirSync(salida, { recursive: true });
process.env.ASISTENTE_DATOS = path.join(salida, 'datos');
fs.mkdirSync(process.env.ASISTENTE_DATOS);
fs.writeFileSync(path.join(process.env.ASISTENTE_DATOS, 'memoria.json'), JSON.stringify({ ajustes: { idioma: 'es', tema: 'oscuro', bienvenida: true, sonidos: true } }));
require('./claude-simulado.prueba')({ respuestas: Array(2).fill({ respuesta: 'Quince por doce son ciento ochenta.' }) });
app.commandLine.appendSwitch('mute-audio');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
require('./aparte');
require('../main.js');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  try {
    const v = BrowserWindow.getAllWindows()[0].webContents;
    v.on('console-message', (e) => { if (e.level === 'error') console.log('[consola]', e.message); });
    const js = (c) => v.executeJavaScript(c);
    while (!(await js('Boolean(document.body.dataset.listo)').catch(() => false))) await espera(100);
    await espera(5000); // Que acaben el saludo y los retratos.
    // Mide la lengua (rosa oscuro, solo se ve con la boca abierta) y el volumen a la vez.
    await js(`(() => {
      const leer = AnalyserNode.prototype.getFloatTimeDomainData;
      window.volumen = 0;
      AnalyserNode.prototype.getFloatTimeDomainData = function (m) { leer.call(this, m); window.volumen = Math.sqrt(m.reduce((s, x) => s + x * x, 0) / m.length); };
      const e = document.getElementById('escena');
      window.medir = async (ms) => {
        const c = document.createElement('canvas'); c.width = 170; c.height = 220;
        const x = c.getContext('2d', { willReadFrequently: true }), r = [], fotos = [], t0 = performance.now();
        while (performance.now() - t0 < ms) {
          x.clearRect(0, 0, 170, 220); x.drawImage(e, 0, 0, 170, 220);
          const d = x.getImageData(30, 60, 110, 90).data; let n = 0;
          for (let i = 0; i < d.length; i += 4) if (d[i] > 120 && d[i] < 225 && d[i + 1] < 115 && d[i + 2] > 45 && d[i + 2] < 140 && d[i] - d[i + 1] > 70 && d[i + 2] - d[i + 1] > 5) n++;
          r.push([Math.round(performance.now() - t0), n, +window.volumen.toFixed(3)]);
          if (r.length % 3 === 0 && fotos.length < 24) { const f = document.createElement('canvas'); f.width = 200; f.height = 170; f.getContext('2d').drawImage(e, e.width * .2, e.height * .3, e.width * .6, e.width * .51, 0, 0, 200, 170); fotos.push(f); }
          window.volumen *= .6;
          await new Promise((k) => setTimeout(k, 33));
        }
        const h = document.createElement('canvas'); h.width = 8 * 200; h.height = 3 * 170; const y = h.getContext('2d'); y.fillStyle = '#5168cf'; y.fillRect(0, 0, 1600, 510); fotos.forEach((f, i) => y.drawImage(f, i % 8 * 200, (i / 8 | 0) * 170));
        return { r, hoja: h.toDataURL('image/png').split(',')[1] };
      };
      return 0;
    })()`);
    const enviar = (x) => js(`(document.getElementById('texto').value=${JSON.stringify(x)},document.getElementById('formulario').requestSubmit(),0)`);
    const cambios = (r) => { const tope = Math.max(...r.map((x) => x[1])); let n = 0; let abierta = false; for (const x of r) { const a = x[1] > tope * 0.45; if (a !== abierta) { n += 1; abierta = a; } } return n; };
    for (const [caso, sonidos] of [['con sonido', true], ['sin sonido', false]]) {
      await js(`(document.getElementById('sonidos').checked !== ${sonidos} && document.getElementById('sonidos').click(), 0)`);
      await espera(2500);
      await enviar('cuánto es 15 por 12');
      const { r, hoja } = await js('window.medir(3600)');
      fs.writeFileSync(path.join(salida, `${caso}.png`), Buffer.from(hoja, 'base64'));
      const suena = r.filter((x) => x[2] > 0.02).map((x) => x[0]);
      console.log(`${caso}: la boca cambia ${cambios(r)} veces | lengua visible entre ${Math.min(...r.map((x) => x[1]))} y ${Math.max(...r.map((x) => x[1]))} | sonido ${suena.length ? `de ${suena[0]} a ${suena.at(-1)} ms` : 'ninguno'}`);
      console.log('  ', r.filter((_, i) => i % 2 === 0).map((x) => `${x[1]}/${Math.round(x[2] * 1000)}`).join(' '));
    }
  } catch (e) { console.error('FALLO', e.message); } finally { app.quit(); }
});
