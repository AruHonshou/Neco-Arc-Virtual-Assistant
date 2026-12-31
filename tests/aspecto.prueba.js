// Fotografía cada pantalla con datos de ejemplo, en claro y oscuro. No usa la IA ni gasta plan.
// Uso: electron tests/aspecto.prueba.js <carpeta de salida> [oscuro|claro] [neco|chaos|bubbles|destiny|evolution]
'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const tema = process.argv[3] || 'oscuro';
const quien = process.argv[4] || 'neco'; // Personaje.
const salida = path.join(process.argv[2], `aspecto-${tema}${quien === 'neco' ? '' : `-${quien}`}`);
fs.rmSync(salida, { recursive: true, force: true });
const trabajo = path.join(salida, 'Mi portafolio');
fs.mkdirSync(trabajo, { recursive: true });
const datos = process.env.ASISTENTE_DATOS = path.join(salida, 'datos');
fs.mkdirSync(path.join(datos, 'conversaciones'), { recursive: true });
const id = 'aspecto-0000-0000';
fs.writeFileSync(path.join(datos, 'memoria.json'), JSON.stringify({ ajustes: { idioma: 'es', tema, bienvenida: true, agente: true, permisoTotal: true, sonidos: false, carpeta: trabajo, sesiones: { [trabajo]: id } }, rutinas: { 'modo juego': { nombre: 'modo juego', pasos: 'abre Steam' } } }));
fs.writeFileSync(path.join(datos, 'conversaciones', `${id}.json`), JSON.stringify({ id, carpeta: trabajo, titulo: 'x', fecha: 1, mensajes: [
  { quien: 'yo', texto: 'Hazme una página para enseñar mis modelos 3D' },
  { gesto: 'feliz', texto: 'La página ya funciona. Tiene **portada**, galería y una ficha por modelo, en [index.html](<C:\\Mi carpeta\\index.html>) y [`estilos.css`](estilos.css).\n\n| Sección | Qué enseña |\n|---|---|\n| Portada | Tu nombre y un modelo girando |\n| Galería | 12 modelos con filtro |\n\nPara verla, abre `index.html` o ejecuta:\n\n```bash\nnpx serve .\n```\n\n- Las imágenes pesan menos de 200 KB\n- Falta tu [enlace de contacto](https://example.com)', archivos: [{ ruta: path.join(trabajo, 'index.html'), nombre: 'index.html', carpeta: trabajo }] },
] }));
app.commandLine.appendSwitch('mute-audio');
require('./aparte');
require('./claude-simulado.prueba')();
require('../main.js');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  try {
    const v = BrowserWindow.getAllWindows()[0].webContents;
    v.on('console-message', (e) => { if (e.level === 'error') console.log('[consola]', e.message); });
    const js = (c) => v.executeJavaScript(c);
    const foto = async (n) => { await espera(420); fs.writeFileSync(path.join(salida, `${n}.png`), (await v.capturePage()).toPNG()); };
    const aviso = (tipo, d) => v.send('aviso', { tipo, ...d });
    const pulsar = (x) => js(`(document.querySelector(${JSON.stringify(x)})?.click(),0)`);
    while (!(await js('document.body.dataset.listo||""'))) await espera(100);
    await espera(1800);
    if (quien !== 'neco') { await pulsar(`[name="personaje"][value="${quien}"]`); await espera(7500); await js("(document.querySelector('#mensajes').lastChild.remove(),0)"); }
    aviso('uso', { horas: { parte: 0.58, vuelve: Date.now() / 1000 + 5000 }, semana: { parte: 0.07, vuelve: Date.now() / 1000 + 400000 } });
    aviso('comandos', { comandos: [['code-review', 'Revisar los cambios'], ['compact', 'Resumir la conversación'], ['context', 'Ver cuánto contexto queda'], ['init', 'Crear CLAUDE.md']].map(([name, description]) => ({ name, description })) });
    await foto('1-conversacion');
    console.log(tema, '| enlaces a archivos:', await js("[...document.querySelectorAll('.formato p:first-child code')].map((x) => x.textContent).join(', ')"), '| web:', await js("[...document.querySelectorAll('.formato a')].map((x) => x.title).join()"));
    await pulsar('#mando-cerebro');
    await foto('2-selector');
    await pulsar('#mando-cerebro');
    await js("(()=>{const e=document.getElementById('texto');e.focus();e.value='/';e.setSelectionRange(1,1);e.dispatchEvent(new Event('input'));return 0})()");
    await foto('3-comandos');
    await js("(()=>{const e=document.getElementById('texto');e.value='';e.dispatchEvent(new Event('input'));return 0})()");
    aviso('ocupado', { si: true });
    aviso('plan', { lista: [{ paso: 'Revisar los modelos que ya tienes', estado: 'hecho' }, { paso: 'Montar la galería', estado: 'ahora' }, { paso: 'Comprobar que carga rápido', estado: 'pendiente' }] });
    aviso('agente', { id: 'a1', nombre: 'Optimizar imágenes', clase: 'general-purpose', encargo: 'Reduce el peso de las imágenes' });
    aviso('agente', { id: 'a2', nombre: 'Escribir las fichas', clase: 'general-purpose', encargo: 'Una ficha por modelo' });
    aviso('agente-paso', { id: 'a1', texto: { es: 'Leyendo 12 archivos', en: 'Reading' } });
    aviso('paso', { id: 'p1', herramienta: 'Read', texto: { es: 'Leyendo index.html', en: 'Reading' }, detalle: 'index.html' });
    aviso('paso', { id: 'p2', herramienta: 'Edit', texto: { es: 'Guardando galeria.css', en: 'Saving' }, detalle: 'galeria.css' });
    aviso('tareas', { lista: [{ id: 't1', nombre: 'Optimizar imágenes' }, { id: 't2', nombre: 'Escribir las fichas' }] });
    await js("(document.getElementById('mensajes').scrollTop=1e6,0)");
    await foto('4-trabajando');
    aviso('agente-fin', { id: 'a1', mal: false, resultado: 'Listo' });
    aviso('tareas', { lista: [] });
    aviso('ocupado', { si: false });
    aviso('modo', { plan: true });
    aviso('preguntas', { preguntas: [{ question: '¿Qué estilo prefieres para la galería?', header: 'Estilo', options: [{ label: 'Rejilla', description: 'Todos los modelos a la vez' }, { label: 'Carrusel', description: 'Uno grande y se pasa de lado' }] }] });
    await foto('5-pregunta');
    aviso('modo', { plan: false });
    await pulsar('#ajustes-boton');
    await foto('6-ajustes');
    await pulsar('#ajustes-boton');
    await pulsar('#modo');
    await espera(500);
    await foto('7-chat');
    // El selector cambia de verdad el modelo y el esfuerzo.
    await pulsar('#modo');
    await espera(600);
    await pulsar('#mando-cerebro');
    await pulsar('[name="modelo-agente"][value="opus"]');
    await espera(400);
    await pulsar('[name="esfuerzo"][value="high"]');
    await espera(300);
    const guardado = JSON.parse(fs.readFileSync(path.join(datos, 'memoria.json'))).ajustes;
    console.log(tema, '| selector:', await js("document.getElementById('mando-cerebro').innerText.replace(/\\s+/g, ' ')"), '| motor:', await js('window.asistente.inicio().then(x => x.modelo + " " + x.esfuerzo)'), '| guardado:', guardado.esfuerzo, '| se cierra con Escape:', await js("(document.querySelector('#selector input:checked').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})), document.getElementById('selector').hidden && !document.getElementById('chat').hidden)"));
  } catch (e) { console.error('FALLO', e); } finally { app.quit(); }
});
