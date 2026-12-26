// Lo que faltaba para igualar a Claude Code: volver atrás, retomar, parar en segundo plano,
// estado y exportar. Gasta poco (Haiku). Uso: electron tests/paridad.prueba.js <carpeta>
'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const salida = path.join(process.argv[2], 'paridad');
const seguir = process.argv[3] === 'seguir'; // Segunda parte: lo mismo tras cerrar y abrir Neco.
if (!seguir) fs.rmSync(salida, { recursive: true, force: true });
const trabajo = path.join(salida, 'trabajo');
fs.mkdirSync(trabajo, { recursive: true });
const datos = process.env.ASISTENTE_DATOS = path.join(salida, 'datos');
fs.mkdirSync(datos, { recursive: true });
if (!seguir) fs.writeFileSync(path.join(datos, 'memoria.json'), JSON.stringify({ ajustes: { idioma: 'es', tema: 'oscuro', bienvenida: true, agente: true, permisoTotal: true, sonidos: false, esfuerzo: 'low', carpeta: trabajo } }));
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
    const hasta = async (c, tope = 25000) => { const t = Date.now(); while (!(await js(`Boolean(${c})`))) { if (Date.now() - t > tope) throw new Error(`no llegó: ${c.slice(0, 80)}`); await espera(80); } };
    const libre = "document.getElementById('parar').hidden && !document.getElementById('mensajes').lastChild.classList.contains('mio')";
    const enviar = async (x, esperar = true) => { await js(`(document.getElementById('texto').value=${JSON.stringify(x)},document.getElementById('formulario').requestSubmit(),0)`); await espera(400); if (esperar) await hasta(libre); };
    const ultima = async () => (await js("[...document.querySelectorAll('.suyo')].pop()?.innerText || ''")).replace(/\s+/g, ' ').slice(0, 170);
    const archivo = () => (fs.existsSync(path.join(trabajo, 'a.txt')) ? fs.readFileSync(path.join(trabajo, 'a.txt'), 'utf8').trim() : '(no existe)');
    // Pulsa «volver» en el mensaje n (desde 0) y espera a que su texto vuelva al cuadro.
    const volver = async (n, todo = true) => {
      await js(`([...document.querySelectorAll('.mio')][${n}].querySelector('.volver > button').click(),0)`);
      await js(`([...document.querySelectorAll('.mio')][${n}].querySelectorAll('.volver-opciones button')[${todo ? 0 : 1}].click(),0)`);
      await hasta("document.getElementById('texto').value", 12000);
    };
    const cuantos = () => js("document.querySelectorAll('.mio').length");
    await hasta('document.body.dataset.listo');
    await enviar('/model haiku');
    if (seguir) {
      di('al abrir de nuevo:', await cuantos(), 'mensajes, archivo', archivo());
      await enviar('Cambia a.txt para que diga cinco y recuerda la clave PERA. Responde solo: ok');
      di('cambiado:', archivo());
      await volver(await cuantos() - 1);
      di('volver tras reiniciar:', archivo(), '| mensajes:', await cuantos());
      await enviar('/model sonnet'); // Cambiar de modelo justo después no debe recuperar lo borrado.
      await enviar('Contesta en una línea: ¿qué claves te he dicho, y qué archivo te pedí crear?');
      di('  recuerda =>', await ultima(), '(debe: MANGO y a.txt, sin PERA)');
      await volver(0);
      di('volver al principio:', archivo(), '| mensajes:', await cuantos(), '| fallos:', await js("document.querySelectorAll('.habla.error').length"));
      return;
    }
    await enviar('Con Write crea a.txt con la palabra uno. Responde solo: ok');
    di('1:', archivo());
    await enviar('Cambia a.txt para que diga dos, y recuerda la clave LIMA. Responde solo: ok');
    di('2:', archivo());
    await js("([...document.querySelectorAll('.volver > button')].pop().click(),0)");
    await espera(250);
    fs.writeFileSync(path.join(salida, 'volver.png'), (await v.capturePage()).toPNG());
    await js("([...document.querySelectorAll('.volver > button')].pop().click(),0)");
    await volver(1);
    di('volver atrás:', archivo(), '| mensajes:', await js("document.querySelectorAll('.mio').length"), '| en el cuadro:', (await js("document.getElementById('texto').value")).slice(0, 34));
    await enviar('¿Te he dicho alguna clave? Contesta solo sí o no.');
    di('  ¿recuerda la clave? =>', await ultima());
    // Repite sobre la copia, consulta el contexto y cambia de modelo.
    await enviar('/context');
    await enviar('Cambia a.txt para que diga tres y recuerda la clave KIWI. Responde solo: ok');
    di('3:', archivo());
    await enviar('/model sonnet');
    await volver(await js("[...document.querySelectorAll('.mio')].findIndex((x) => x.textContent.includes('KIWI'))"));
    di('segunda vuelta, con otro modelo:', archivo());
    await enviar('Recuerda la clave MANGO. Y dime en una línea qué claves conoces y qué archivo te pedí crear.');
    di('  recuerda =>', await ultima(), '(debe: MANGO y a.txt, sin LIMA ni KIWI)');
    await enviar('/model haiku');
    await enviar('/status');
    di('/status =>', await ultima());
    await enviar('/export');
    di('/export =>', fs.readdirSync(trabajo).filter((f) => f.endsWith('.md')).join());
    await enviar('Nueva conversación');
    await enviar('/resume');
    await espera(300);
    const n = await js("[...document.querySelectorAll('.suyo')].pop().querySelectorAll('.archivos button').length");
    await js("([...document.querySelectorAll('.suyo')].pop().querySelector('.archivos button').click(),0)");
    await espera(900);
    di('/resume:', n, 'conversaciones; al abrir:', await js("document.querySelectorAll('.mio').length"), 'mensajes');
    await enviar('¿Qué archivo te pedí crear? Solo el nombre.');
    di('  retomada =>', await ultima());
    await enviar('Lanza en segundo plano (run_in_background) el comando Start-Sleep 90 y dime solo: en marcha');
    await hasta("document.querySelectorAll('.tarea').length");
    await js("(document.querySelector('.tarea button').click(),0)");
    await hasta("document.getElementById('tareas').hidden", 9000);
    di('tarea en segundo plano parada');
    // Se cierra con otra a medias: la segunda parte comprueba que no estorba al volver.
    await enviar('Lanza en segundo plano (run_in_background) el comando Start-Sleep 80 y dime solo: en marcha');
  } catch (e) { console.error('FALLO', e.message); } finally { app.quit(); }
});
