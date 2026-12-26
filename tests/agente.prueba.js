// Prueba el modo agente con Claude de verdad, en una carpeta temporal. Gasta un poco del plan.
// Uso: electron tests/agente.prueba.js <carpeta de salida>
'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const salida = path.join(process.argv[2], 'agente');
fs.rmSync(salida, { recursive: true, force: true });
const trabajo = path.join(salida, 'trabajo');
fs.mkdirSync(trabajo, { recursive: true });
fs.writeFileSync(path.join(trabajo, 'ventas.csv'), `mes,producto,importe\n${['enero', 'febrero', 'marzo'].flatMap((m, i) => ['camisetas', 'tazas', 'pegatinas'].map((p, j) => `${m},${p},${[[120, 80, 30], [200, 95, 45], [150, 60, 90]][i][j]}`)).join('\n')}\n`);
const datos = process.env.ASISTENTE_DATOS = path.join(salida, 'datos');
fs.mkdirSync(datos);
fs.writeFileSync(path.join(datos, 'memoria.json'), JSON.stringify({ ajustes: { idioma: 'es', bienvenida: true, agente: true, permisoTotal: true, sonidos: false, carpeta: trabajo } }));
app.commandLine.appendSwitch('mute-audio');
require('./aparte');
require('../main.js');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  const t0 = Date.now();
  const s = () => `${((Date.now() - t0) / 1000).toFixed(0).padStart(3)} s`;
  try {
    const v = BrowserWindow.getAllWindows()[0].webContents;
    v.on('console-message', (e) => { if (e.level === 'error') console.log('[consola]', e.message); });
    const js = (c) => v.executeJavaScript(c);
    const foto = async (n) => fs.writeFileSync(path.join(salida, n), (await v.capturePage()).toPNG());
    while (!(await js('document.body.dataset.listo || ""'))) await espera(100);
    await espera(1200);
    await foto('0-inicio.png');
    const enviar = (texto) => js(`(document.getElementById('texto').value=${JSON.stringify(texto)},document.getElementById('formulario').requestSubmit(),0)`);
    const acabar = async (tope = 45000) => { const t = Date.now(); await espera(400); while (!(await js("document.getElementById('parar').hidden && !document.getElementById('mensajes').lastChild.classList.contains('mio')"))) { if (Date.now() - t > tope) { console.log(s(), 'TOPE'); break; } await espera(120); } };
    const ultima = async () => (await js("[...document.querySelectorAll('.formato')].pop()?.innerText || document.getElementById('mensajes').lastChild.innerText")).replace(/\s+/g, ' ').slice(0, 330);

    await enviar('Con ventas.csv, hazme un informe.md con el total por mes en una tabla y una conclusión. Luego enséñame aquí la tabla y dime cuál fue el mejor mes.');
    for (let i = 0; i < 60 && !(await js("document.querySelectorAll('.paso-obra').length >= 2")); i++) await espera(150);
    await foto('1-trabajando.png');
    await acabar();
    console.log(s(), 'informe:', fs.existsSync(path.join(trabajo, 'informe.md')), '| tabla en el chat:', await js("document.querySelectorAll('.formato table tr').length"), 'filas | obra:', await js("document.querySelector('.obra-texto')?.textContent"), '| plan:', await js("document.querySelectorAll('.plan li').length"), '| archivos:', await js("[...document.querySelectorAll('.archivos b')].map(x=>x.textContent).join()"));
    console.log('     ', await ultima());
    await foto('2-informe.png');

    await enviar('Crea en la carpeta de trabajo rojo.txt, después ejecuta Start-Sleep 20 en PowerShell, y al final crea verde.txt');
    for (let i = 0; i < 120 && !fs.existsSync(path.join(trabajo, 'rojo.txt')); i++) await espera(100);
    await espera(1500);
    await enviar('mejor no esperes, y en vez de verde.txt que sea azul.txt');
    await espera(1500);
    await acabar();
    console.log(s(), 'corregido a mitad:', fs.readdirSync(trabajo).filter((f) => /txt$/.test(f)).join(', '), '=>', await ultima());

    await js(`window.asistente.orden('¿Qué se ve en esta imagen? Una frase.', [${JSON.stringify(path.join(salida, '2-informe.png'))}]).then(r => { window.__r = r.habla; }).then(() => 0)`);
    console.log(s(), 'imagen =>', (await js('window.__r')).slice(0, 220));

    // Como si se cerrara y se abriera otro día: proceso nuevo, misma conversación.
    await enviar('Recuerda para siempre que prefiero los informes cortos');
    await acabar();
    require('electron').ipcMain.emit('preferencia', null, 'nada');
    await js("document.getElementById('modo').click()");
    await espera(700);
    await foto('3-chat-pequeno.png');
    await js("document.getElementById('modo').click()");
    await espera(700);
    await enviar('Sin mirar archivos: ¿cuál fue el mejor mes y qué sabes de mis gustos?');
    await acabar();
    console.log(s(), 'tras reabrir =>', await ultima(), '| guardado:', JSON.stringify(JSON.parse(fs.readFileSync(path.join(datos, 'memoria.json'))).recuerdos));
    await foto('4-final.png');
  } catch (e) { console.error('FALLO', e); } finally { app.quit(); }
});
