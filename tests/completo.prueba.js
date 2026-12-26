// Prueba lo propio de Claude Code en la ventana: comandos, plan, preguntas y agentes.
// Gasta un poco del plan. Uso: electron tests/completo.prueba.js <carpeta de salida>
'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const salida = path.join(process.argv[2], 'completo');
fs.rmSync(salida, { recursive: true, force: true });
const trabajo = path.join(salida, 'trabajo');
fs.mkdirSync(trabajo, { recursive: true });
fs.writeFileSync(path.join(trabajo, 'apuntes de historia.txt'), 'La imprenta se difundió por Europa en el siglo XV.');
const datos = process.env.ASISTENTE_DATOS = path.join(salida, 'datos');
fs.mkdirSync(datos);
fs.writeFileSync(path.join(datos, 'memoria.json'), JSON.stringify({ ajustes: { idioma: 'es', bienvenida: true, agente: true, permisoTotal: true, sonidos: false, esfuerzo: 'low', carpeta: trabajo } }));
app.commandLine.appendSwitch('mute-audio');
require('./aparte');
require('../main.js');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  const t0 = Date.now();
  const di = (...x) => console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(3)} s`, ...x);
  try {
    const v = BrowserWindow.getAllWindows()[0].webContents;
    v.on('console-message', (e) => { if (e.level === 'error') console.log('[consola]', e.message); });
    const js = (c) => v.executeJavaScript(c);
    const foto = async (n) => { await espera(300); fs.writeFileSync(path.join(salida, n), (await v.capturePage()).toPNG()); };
    const hasta = async (c, tope = 30000) => { const t = Date.now(); while (!(await js(`Boolean(${c})`))) { if (Date.now() - t > tope) { di('TOPE esperando', c.slice(0, 70)); return false; } await espera(100); } return true; };
    const escribir = (x) => js(`(()=>{const e=document.getElementById('texto');e.focus();e.value=${JSON.stringify(x)};e.setSelectionRange(e.value.length,e.value.length);e.dispatchEvent(new Event('input'));return 0})()`);
    const enviar = async (x) => { await js(`(document.getElementById('texto').value=${JSON.stringify(x)},document.getElementById('formulario').requestSubmit(),0)`); await espera(500); };
    const libre = "document.getElementById('parar').hidden && !document.getElementById('mensajes').lastChild.classList.contains('mio')";
    const ultima = async () => (await js("[...document.querySelectorAll('.suyo .formato')].pop()?.innerText || ''")).replace(/\s+/g, ' ').slice(0, 260);
    await hasta("document.body.dataset.listo");
    if (await js('document.body.dataset.modo') !== 'agente') throw new Error('el modo agente no se activó');
    await enviar('/context');
    await hasta(libre);
    di('/context =>', (await ultima()).slice(0, 110));

    await escribir('/');
    await hasta("document.querySelectorAll('#menu button').length > 15", 5000);
    di('menú /:', await js("document.querySelectorAll('#menu button').length"), 'comandos');
    await foto('1-menu.png');
    await escribir('/rev');
    await espera(150);
    di('  /rev =>', await js("[...document.querySelectorAll('#menu b')].slice(0,3).map(x=>x.textContent).join(' ')"));
    await escribir('lee @apu');
    await hasta("document.querySelector('#menu button')", 3000);
    di('  @apu =>', await js("document.querySelector('#menu span')?.textContent"));

    await enviar('/plan crear saludo.txt con la palabra hola. Preséntame el plan ya, sin investigar.');
    if (await hasta("document.querySelector('.plan-propuesto')")) {
      di('plan propuesto; archivo antes de aprobar:', fs.existsSync(path.join(trabajo, 'saludo.txt')));
      await foto('2-plan.png');
      await js("(document.querySelector('.plan-propuesto .principal').click(),0)");
      await hasta(libre);
      di('tras aprobar:', fs.existsSync(path.join(trabajo, 'saludo.txt')), '| modo plan sigue:', await js("document.getElementById('mando-plan').getAttribute('aria-pressed')"));
    }
    await enviar('Pregúntame con opciones mi color favorito (tres opciones) y luego dime cuál elegí en una frase.');
    if (await hasta("document.querySelector('.pregunta .opcion')")) {
      await foto('3-pregunta.png');
      await js("([...document.querySelectorAll('.pregunta .opcion')].slice(-2)[0].click(),0)");
      await hasta(libre);
      di('pregunta =>', await ultima());
    }
    await enviar('Lanza dos agentes a la vez en segundo plano: uno resume en una frase "apuntes de historia.txt" y otro cuenta cuántas letras tiene la palabra murciélago. Cuando acaben los dos, dame los resultados.');
    await hasta("document.querySelectorAll('.agente').length >= 2");
    await foto('4-agentes.png');
    await hasta("document.querySelectorAll('.agente[data-estado]').length >= 2 && document.getElementById('tareas').hidden", 35000);
    await espera(2500);
    await hasta(libre);
    di('agentes:', await js("[...document.querySelectorAll('.agente')].map(x=>x.querySelector('b').textContent+' ['+x.dataset.estado+']').join(' · ')"));
    di('  =>', await ultima());
    di('consumo:', await js("document.getElementById('uso').innerText.replace(/\\s+/g,' ')"));
    await foto('5-final.png');
  } catch (e) { console.error('FALLO', e); } finally { app.quit(); }
});
