'use strict';
const { app, BrowserWindow, Notification, dialog, Tray, Menu, globalShortcut, ipcMain, nativeImage, powerMonitor, screen, session, shell, utilityProcess } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const windows = require('./lib/windows');
const { crearCerebro } = require('./lib/cerebro');
const { trasLlamada, respuestaSiNo } = require('./lib/ordenes');
const { crearAsistente } = require('./lib/asistente');
const { crearMemoria } = require('./lib/memoria');
const { lanzar } = require('./lib/lanzador');
const { descargarVoz, MEGAS } = require('./lib/descarga');
const { hayClaude, alCerrar, estadoClaude, prepararClaude } = require('./lib/claude');
const { PERSONAJES } = require('./lib/personajes');
const { listarJuegos } = require('./lib/juegos');

let ANCHO = 800;       // El avatar a un lado y el chat al otro; más en modo agente.
const CENTRO = 170;    // Del borde de la ventana al centro del avatar.
let lado = 'izquierda'; // Dónde queda el chat respecto al avatar.
let ALTO = 700; // Se ajusta a la pantalla al arrancar.
const ATAJO = 'Control+Alt+N';
const ATAJO_VOZ = 'Control+Alt+M';
const ATAJOS_PARAR = ['Control+Alt+P', 'Control+Alt+Shift+P', 'Control+Alt+Q']; // Se usa el primero libre.
let atajoParar = '';

// En desarrollo todo queda en esta carpeta; instalado, en la de datos del usuario.
if (process.env.ASISTENTE_DATOS || !app.isPackaged) app.setPath('userData', process.env.ASISTENTE_DATOS || path.join(__dirname, 'datos'));
app.setAppUserModelId('io.github.aruhonshou.necoarc');
const AJUSTES = path.join(app.getPath('userData'), 'posicion.json');
const MODELOS_VOZ = app.isPackaged ? path.join(app.getPath('userData'), 'modelos') : path.join(__dirname, 'modelos');
const memoria = crearMemoria(path.join(app.getPath('userData'), 'memoria.json'));
let sinIA = memoria.ajuste('sinIA') === true;
let cambiandoModo = false;
let tareasActivas = 0;
let ordenesActivas = 0;
const avatar = { ...(PERSONAJES.find((p) => p.id === memoria.ajuste('personaje')) || PERSONAJES[0]) };
const REGISTRO = path.join(app.getPath('userData'), 'registro.log');
// Bailes y sonidos: los que vienen con el programa y los que añada el usuario, que
// instalado van en su carpeta de datos para que no se pierdan al actualizar.
function extras(tipo, extensiones) {
  const carpetas = [path.join(__dirname, 'avatar', tipo), ...(app.isPackaged ? [path.join(app.getPath('userData'), tipo)] : [])];
  return deCarpetas(carpetas, extensiones);
}
function deCarpetas(carpetas, extensiones) {
  return carpetas.flatMap((c) => (fs.existsSync(c) ? fs.readdirSync(c).filter((n) => extensiones.test(n)).map((n) => ({ nombre: n, url: pathToFileURL(path.join(c, n)).href })) : []));
}

// Un personaje sin sonido tampoco usa los audios que se añadan a mano.
function sonidosDelPersonaje() {
  if (avatar.sonidos === false) return [];
  const audio = /\.(?:wav|mp3|ogg)$/i;
  const suyos = deCarpetas([path.join(__dirname, 'avatar', avatar.id, 'sonidos'), ...(app.isPackaged ? [path.join(app.getPath('userData'), avatar.id, 'sonidos')] : [])], audio);
  return suyos.length || avatar.id !== PERSONAJES[0].id ? suyos : extras('sonidos', audio);
}
const datosPersonaje = () => ({ avatar: { ...avatar }, bailes: extras('bailes', /\.(?:glb|fbx)$/i), sonidosPropios: sonidosDelPersonaje() });
function cambiarPersonaje(id) {
  const elegido = PERSONAJES.find((p) => p.id === id);
  const decir = (texto, mas = {}) => ({ habla: texto, texto, pasos: [], ...mas });
  if (!elegido) return null;
  if (elegido.id === avatar.id) return decir(asistente.texto('personajeYa', { x: avatar.nombre }));
  if (asistente.ocupado()) return decir(asistente.texto('personajeOcupado'), { gesto: 'duda' });
  for (const k of Object.keys(avatar)) delete avatar[k];
  Object.assign(avatar, elegido);
  memoria.ajustar('personaje', avatar.id);
  asistente.calentar();
  ponerMenu();
  return decir(asistente.texto('personaje', { x: avatar.nombre }), { personaje: datosPersonaje() });
}

// Todo lo que la IA hace con herramientas queda apuntado, también lo que no pregunta.
function registrar(dato) {
  try {
    fs.mkdirSync(path.dirname(REGISTRO), { recursive: true });
    if (fs.existsSync(REGISTRO) && fs.statSync(REGISTRO).size > 5e6) fs.renameSync(REGISTRO, `${REGISTRO}.anterior`);
    const datos = JSON.stringify(dato.datos ?? '').slice(0, 2000);
    fs.appendFileSync(REGISTRO, `${new Date().toLocaleString('es')} | ${dato.que}${dato.respuesta ? ` (${dato.respuesta})` : ''} | ${dato.herramienta} | ${datos}\n`);
  } catch (e) { console.error('[registro]', e.message); }
}
if (!memoria.ajuste('idioma')) memoria.ajustar('idioma', app.getPreferredSystemLanguages()[0]?.startsWith('es') || app.getPreferredSystemLanguages().some((i) => i.startsWith('es')) ? 'es' : 'en');

const ultimo = { comandos: null, uso: null };
const punto = { fin: null, corte: null }; // Dónde acaba la conversación con Claude. Ver lib/agente.js. // Por si la ventana se abre después.
const contar = (tipo, datos) => ventana?.webContents.send('aviso', { tipo, ...datos });

const cerebro = crearCerebro(avatar, {
  inicial: memoria.ajuste('modelo'),
  modoAgente: !sinIA && memoria.ajuste('agente') === true,
  esfuerzo: memoria.ajuste('esfuerzo'),
  carpeta: () => carpetaDeTrabajo(),
  // Cada carpeta de trabajo tiene su conversación, como en Claude Code.
  sesion: { leer: () => sesionDe(carpetaDeTrabajo()), poner: (id) => ponerSesion(carpetaDeTrabajo(), id) },
  preguntar: (preguntas) => interactuar({ tipo: 'preguntas', preguntas }),
  aprobarPlan: (texto) => interactuar({ tipo: 'plan-propuesto', texto }),
  punto,
  modo: (plan) => contar('modo', { plan }),
  comandos: (x) => contar('comandos', ultimo.comandos = { ...ultimo.comandos, ...x }),
  uso: (x) => contar('uso', ultimo.uso = x),
  tareas: (lista) => { tareasActivas = lista.length; contar('tareas', { lista }); },
  agente: (x) => contar('agente', x),
  agentePaso: (x) => contar('agente-paso', x),
  agenteFin: (x) => contar('agente-fin', x),
  ocupado: (si) => contar('ocupado', { si }),
  espontaneo: async (plan) => {
    if (sinIA) return;
    const r = preparar(await asistente.espontaneo(plan));
    anotarConversacion(paraGuardar(r));
    contar('espontaneo', { r });
    notificar(r);
  },
  recuerdos: () => memoria.recuerdos(),
  recuerda: (texto) => memoria.recuerda(texto),
  olvida: (texto) => memoria.olvida(texto),
  plan: (lista) => ventana?.webContents.send('aviso', { tipo: 'plan', lista }),
  nota: (texto) => ventana?.webContents.send('aviso', { tipo: 'nota', texto }),
  paso: (p) => ventana?.webContents.send('aviso', { tipo: 'paso', ...p }),
  pasoFin: (p) => ventana?.webContents.send('aviso', { tipo: 'paso-fin', ...p }),
  idioma: () => memoria.ajuste('idioma'),
  parcial: (texto) => ventana?.webContents.send('aviso', { tipo: 'parcial', texto }),
  permiso: (p) => asistente.pedirPermiso(p),
  total: () => memoria.ajuste('permisoTotal') === true,
  avance: (x) => ventana?.webContents.send('aviso', { tipo: 'avance', texto: x[asistente.idioma()] }),
  analizar: (comando) => windows.pedir('analizar', { comando }),
  registrar,
});

let ventana = null;
let bandeja = null;
let arrastre = null;

const rutasOfrecidas = new Set(); // Solo se abre desde la ventana lo que se ha enseñado en ella.
// Electron falla si el usuario ha borrado o movido una de estas carpetas: se usa la habitual.
const CARPETAS = Object.fromEntries(['downloads', 'desktop', 'documents', 'pictures', 'music', 'videos'].map((c) => {
  try { return [c, app.getPath(c)]; } catch { return [c, path.join(os.homedir(), c[0].toUpperCase() + c.slice(1))]; }
}));

const sistema = {
  get nombre() { return avatar.nombre; },
  personaje: cambiarPersonaje,
  juegos: async () => listarJuegos(await windows.pedir('steam').catch(() => '')),
  pid: process.pid,
  pedir: windows.pedir,
  abrirRuta,
  cancelarSpotifyLocal: windows.cancelarSpotifyLocal,
  avisar: (m) => ventana?.webContents.send('aviso', m),
  ahora: () => new Date(),
  esperar: (ms) => new Promise((r) => setTimeout(r, ms)),
  abrirEnlace: (url) => shell.openExternal(url),
  abrirCarpeta: async (nombre) => {
    const error = await shell.openPath(CARPETAS[nombre]);
    if (error) throw new Error(error);
  },
  registrar,
  carpeta: () => carpetaDeTrabajo(),
  lanzar,
};
function crearModo() {
  if (sinIA) return require('./lib/asistente-local').crearAsistenteLocal(sistema, memoria);
  // Abrir el chat puede iniciar la lectura del catálogo antes de cambiar a Sin IA.
  // Al terminar esa lectura solo se inicia Claude si sigue elegido.
  return crearAsistente(sistema, { ...cerebro, calentar: apps => !sinIA && cerebro.calentar(apps) }, memoria);
}
let asistente = crearModo();
function prepararModo() {
  const elegido = asistente;
  elegido.precargar().then(() => {
    if (asistente === elegido) return elegido.calentar();
  });
}
// Descartar selecciones antiguas que ya no figuran entre los modelos de Claude.
if (!sinIA && memoria.ajuste('modelo') !== cerebro.modelo()) memoria.ajustar('modelo', cerebro.modelo());

async function abrirRuta(ruta) {
  const error = await shell.openPath(ruta);
  if (error) throw new Error(error);
}

// Se guarda el centro del avatar, no la esquina: la ventana puede estar a un lado u otro.
function colocar(centro, abajo) {
  const a = screen.getDisplayNearestPoint({ x: Math.round(centro), y: Math.round(abajo - 100) }).workArea;
  const c = Math.max(a.x + 90, Math.min(a.x + a.width - 90, centro));
  const y = Math.max(a.y + 250, Math.min(a.y + a.height, abajo));
  // El chat se abre hacia el lado donde hay sitio.
  lado = c - a.x > a.width / 2 ? 'izquierda' : 'derecha';
  return { x: Math.round(lado === 'izquierda' ? c + CENTRO - ANCHO : c - CENTRO), y: Math.round(y - ALTO), width: ANCHO, height: ALTO };
}
function posicionInicial() {
  try {
    const { centro, abajo } = JSON.parse(fs.readFileSync(AJUSTES, 'utf8'));
    if (Number.isFinite(centro) && Number.isFinite(abajo)) return colocar(centro, abajo);
  } catch { /* primera vez */ }
  const a = screen.getPrimaryDisplay().workArea;
  return colocar(a.x + a.width - CENTRO - 6, a.y + a.height);
}
function recolocar() {
  const [x, y] = ventana.getPosition();
  const centro = lado === 'izquierda' ? x + ANCHO - CENTRO : x + CENTRO;
  ventana.setBounds(colocar(centro, y + ALTO));
  ventana.webContents.send('aviso', { tipo: 'lado', lado });
  const [nx, ny] = ventana.getPosition();
  fs.mkdirSync(path.dirname(AJUSTES), { recursive: true });
  fs.writeFileSync(AJUSTES, JSON.stringify({ centro: lado === 'izquierda' ? nx + ANCHO - CENTRO : nx + CENTRO, abajo: ny + ALTO }));
}

function mostrarChat() {
  ventana.show();
  ventana.focus();
  ventana.webContents.send('abrir-chat');
}

function escuchar() {
  ventana.showInactive(); // Sin quitarle el foco al programa que estés usando.
  ventana.webContents.send('escuchar');
}

// ---------- Oído: un proceso aparte convierte la voz en texto ----------
let oido = null;
let estadoOido = 'apagado';
function prepararOido() {
  if (oido) return;
  if (!fs.existsSync(path.join(MODELOS_VOZ, 'silero_vad.onnx'))) { estadoOido = 'falta'; return; }
  estadoOido = 'cargando';
  oido = utilityProcess.fork(path.join(__dirname, 'lib', 'oido.js'), [], { serviceName: 'Reconocimiento de voz' });
  oido.on('message', (m) => {
    if (m.tipo === 'listo') estadoOido = 'listo';
    if (m.tipo === 'error') { estadoOido = 'error'; console.error('[oido]', m.mensaje); }
    ventana?.webContents.send('oido', { ...m, estado: estadoOido });
  });
  oido.on('exit', () => { oido = null; estadoOido = 'apagado'; });
  oido.postMessage({ tipo: 'preparar', carpeta: MODELOS_VOZ });
}

function crearVentana() {
  ventana = new BrowserWindow({
    ...posicionInicial(),
    transparent: true, frame: false, resizable: false, maximizable: false, fullscreenable: false,
    hasShadow: false, alwaysOnTop: true, skipTaskbar: true, show: false,
    title: 'Neco Arc Asistente Virtual',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, autoplayPolicy: 'no-user-gesture-required' },
  });
  ventana.setAlwaysOnTop(true, 'floating');
  ventana.setIgnoreMouseEvents(true, { forward: true });
  const permitido = (wc, permiso, detalles) => (permiso === 'clipboard-sanitized-write' && wc === ventana?.webContents) || permiso === 'media' && wc === ventana?.webContents && !(detalles?.mediaTypes || [detalles?.mediaType]).includes('video');
  session.defaultSession.setPermissionRequestHandler((wc, permiso, listo, detalles) => listo(permitido(wc, permiso, detalles)));
  session.defaultSession.setPermissionCheckHandler((wc, permiso, _origen, detalles) => permitido(wc, permiso, detalles));
  ventana.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  ventana.webContents.on('will-navigate', (e) => e.preventDefault());
  ventana.once('ready-to-show', () => ventana.show());
  ventana.on('closed', () => { ventana = null; });
  ventana.loadFile(path.join(__dirname, 'ventana', 'index.html'));
}

// Icono sencillo: un globo de chat.
function icono() {
  const n = 32;
  const b = Buffer.alloc(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const globo = ((x - 15.5) / 14) ** 2 + ((y - 13.5) / 11.5) ** 2 <= 1 || (x >= 7 && x <= 14 && y >= 20 && y - 20 <= 14 - x + 3 && y < 31);
      const punto = [9, 15.5, 22].some((c) => (x - c) ** 2 + (y - 13.5) ** 2 <= 5);
      if (globo) b.set(punto ? [255, 255, 255, 255] : [196, 92, 58, 255], (y * n + x) * 4); // BGRA
    }
  }
  return nativeImage.createFromBitmap(b, { width: n, height: n });
}

// Da tiempo a que suene la despedida.
let salidaPendiente = null;
function salirLuego() {
  if (salidaPendiente) return;
  salidaPendiente = setTimeout(() => app.quit(), avatar.sonidos === false || memoria.ajuste('sonidos') === false ? 900 : 2100);
}

function crearBandeja() {
  bandeja = new Tray(icono());
  bandeja.setToolTip('Neco Arc Asistente Virtual');
  ponerMenu();
  bandeja.on('click', mostrarChat);
}
function ponerMenu() {
  bandeja?.setContextMenu(Menu.buildFromTemplate([
    { label: 'Escribirle (Ctrl+Alt+N)', click: mostrarChat },
    { label: 'Hablarle (Ctrl+Alt+M)', click: escuchar },
    { label: 'Personaje', submenu: PERSONAJES.map((p) => ({ label: p.nombre, type: 'radio', checked: p.id === avatar.id, click: () => { contar('personaje', { r: cambiarPersonaje(p.id) }); ponerMenu(); } })) },
    { label: 'Mostrar u ocultar', click: () => (ventana.isVisible() ? ventana.hide() : ventana.show()) },
    { label: 'Volver a la esquina', click: () => { fs.rmSync(AJUSTES, { force: true }); ventana.setBounds(posicionInicial()); recolocar(); } },
    { label: `Parar lo que esté haciendo${atajoParar ? ` (${atajoParar})` : ''}`, click: () => asistente.parar() },
    { label: 'Ver el registro de acciones', click: () => { if (!fs.existsSync(REGISTRO)) fs.writeFileSync(REGISTRO, ''); shell.openPath(REGISTRO); } },
    { type: 'separator' },
    { label: 'Salir', click: () => { ventana?.webContents.send('aviso', { tipo: 'adios' }); salirLuego(); } },
  ]));
}

function soltar() {
  if (!arrastre) return;
  clearInterval(arrastre);
  arrastre = null;
  if (ventana) recolocar();
}

// ---------- Modo agente ----------
// Si no ha elegido otra, una propia dentro de Documentos.
function carpetaDeTrabajo() {
  const elegida = memoria.ajuste('carpeta');
  if (elegida && fs.existsSync(elegida)) return elegida;
  const propia = path.join(CARPETAS.documents, PERSONAJES[0].nombre); // La misma con cualquier personaje.
  try { fs.mkdirSync(propia, { recursive: true }); return propia; } catch { return CARPETAS.documents; }
}
// Las conversaciones se guardan una por archivo, con el mismo id que la sesión de Claude Code.
const CONVERSACIONES = path.join(app.getPath('userData'), 'conversaciones');
const sesiones = () => memoria.ajuste('sesiones') || {};
function sesionDe(carpeta) { return sesiones()[carpeta] || null; }
function ponerSesion(carpeta, id) {
  memoria.ajustar('sesiones', { ...sesiones(), [carpeta]: id });
  if (id) guardarConversacion();
}
const archivoDe = (id) => path.join(CONVERSACIONES, `${id}.json`);
const idValido = (id) => typeof id === 'string' && /^[\w-]{8,64}$/.test(id);
function leerConversacion(id) {
  try { return idValido(id) ? JSON.parse(fs.readFileSync(archivoDe(id), 'utf8')) : null; } catch { return null; }
}
// La primera versión del modo agente guardaba una sola conversación, en la carpeta personal.
{
  const vieja = path.join(app.getPath('userData'), 'conversacion.json');
  const id = memoria.ajuste('sesion');
  if (!sinIA && idValido(id) && fs.existsSync(vieja)) {
    try {
      const mensajes = JSON.parse(fs.readFileSync(vieja, 'utf8'));
      fs.mkdirSync(CONVERSACIONES, { recursive: true });
      if (mensajes.length) fs.writeFileSync(archivoDe(id), JSON.stringify({ id, carpeta: os.homedir(), titulo: (mensajes.find((x) => x.quien === 'yo')?.texto || '').slice(0, 90), fecha: fs.statSync(vieja).mtimeMs, mensajes }));
      fs.renameSync(vieja, `${vieja}.anterior`);
    } catch (e) { console.error('[conversacion]', e.message); }
    memoria.ajustar('sesion', null);
  }
}
let conversacion = [];
function ponerConversacion(mensajes) {
  conversacion = mensajes || [];
  punto.fin = conversacion.findLast((x) => x.fin)?.fin || null;
  punto.corte = null;
}
if (!sinIA) ponerConversacion(leerConversacion(sesionDe(carpetaDeTrabajo()))?.mensajes);
function guardarConversacion() {
  const id = sesionDe(carpetaDeTrabajo());
  if (!idValido(id) || !conversacion.length) return;
  fs.mkdirSync(CONVERSACIONES, { recursive: true });
  const titulo = (conversacion.find((x) => x.quien === 'yo')?.texto || '').replace(/\s+/g, ' ').slice(0, 90);
  fs.writeFileSync(archivoDe(id), JSON.stringify({ id, carpeta: carpetaDeTrabajo(), titulo, fecha: Date.now(), mensajes: conversacion }));
}
function anotarConversacion(...entradas) {
  conversacion = [...conversacion, ...entradas].slice(-200);
  guardarConversacion();
}
function verConversacion() {
  for (const x of conversacion) for (const f of x.archivos || []) rutasOfrecidas.add(f.ruta);
  return cerebro.esAgente() ? conversacion : [];
}
const paraGuardar = (r) => ({ texto: r.habla || '', pasos: (r.pasos || []).map((p) => p.texto), gesto: r.gesto, archivos: r.archivos, fin: punto.fin, personaje: avatar.id });
function preparar(r) {
  for (const p of r.pasos || []) if (p.tarjeta?.tipo === 'archivos') p.tarjeta.filas.forEach((f) => rutasOfrecidas.add(f.ruta));
  r.archivos = (r.archivos || []).filter((a) => fs.existsSync(a)).map((ruta) => ({ ruta, nombre: path.basename(ruta), carpeta: path.dirname(ruta) }));
  r.archivos.forEach((f) => rutasOfrecidas.add(f.ruta));
  return r;
}
function notificar(r) {
  if (ventana?.isFocused() || !Notification.isSupported()) return;
  new Notification({ title: avatar.nombre, silent: avatar.sonidos === false, body: (r.habla || r.texto || '').replace(/[*#`]/g, '').slice(0, 160) }).show();
}
function cambiarCarpeta(carpeta) {
  memoria.ajustar('carpeta', carpeta);
  cerebro.reiniciar();
  ponerConversacion(leerConversacion(sesionDe(carpeta))?.mensajes);
  asistente.calentar();
  return { carpeta, mensajes: verConversacion() };
}
ipcMain.handle('conversaciones', () => {
  if (sinIA) return [];
  const actual = sesionDe(carpetaDeTrabajo());
  if (!fs.existsSync(CONVERSACIONES)) return [];
  return fs.readdirSync(CONVERSACIONES).filter((n) => n.endsWith('.json')).map((n) => leerConversacion(n.slice(0, -5))).filter((c) => c && c.id !== actual)
    .sort((a, b) => b.fecha - a.fecha).slice(0, 40).map(({ id, titulo, fecha, carpeta }) => ({ id, titulo, fecha, carpeta }));
});
ipcMain.handle('abrir-conversacion', (_e, id) => {
  if (sinIA) return null;
  const c = leerConversacion(id);
  if (!c || !fs.existsSync(c.carpeta)) return null;
  memoria.ajustar('sesiones', { ...sesiones(), [c.carpeta]: c.id });
  return cambiarCarpeta(c.carpeta);
});

// Volver atrás: la conversación queda como antes de ese mensaje, que vuelve al cuadro para
// corregirlo. La versión anterior sigue guardada y se puede retomar con /resume.
ipcMain.handle('volver', async (_e, id, archivos) => {
  if (sinIA) return null;
  const i = conversacion.findIndex((x) => x.marca?.id === id);
  if (i < 0) return null;
  const { marca, texto } = conversacion[i];
  try {
    const deshecho = await asistente.volver(marca, archivos === true);
    conversacion = conversacion.slice(0, i);
    return { texto, deshecho, mensajes: verConversacion() };
  } catch (e) {
    return { error: e.message };
  }
});
ipcMain.handle('memoria-proyecto', () => {
  if (sinIA) return null;
  const ruta = path.join(carpetaDeTrabajo(), 'CLAUDE.md');
  if (!fs.existsSync(ruta)) fs.writeFileSync(ruta, asistente.texto('claudeMd'));
  spawn('notepad.exe', [ruta], { detached: true, stdio: 'ignore' }).unref();
  return ruta;
});
ipcMain.handle('exportar', () => {
  if (sinIA || !conversacion.length) return null;
  const ruta = path.join(carpetaDeTrabajo(), `Conversación ${new Date().toLocaleString('sv').replace(/:/g, '.')}.md`);
  const quien = (x) => (x.quien === 'yo' ? asistente.texto('tu') : (PERSONAJES.find((p) => p.id === x.personaje) || PERSONAJES[0]).nombre);
  fs.writeFileSync(ruta, conversacion.map((x) => `## ${quien(x)}\n\n${[x.texto, ...(x.pasos || []).map((p) => `- ${p}`), ...(x.archivos || []).map((a) => `- ${a.ruta}`)].filter(Boolean).join('\n')}`).join('\n\n'));
  rutasOfrecidas.add(ruta);
  return { ruta, nombre: path.basename(ruta), carpeta: path.dirname(ruta) };
});
ipcMain.handle('estado', () => ({ version: ultimo.comandos?.version, conectores: ultimo.comandos?.conectores || [], habilidades: (ultimo.comandos?.comandos || []).length, modelo: cerebro.nombre(), esfuerzo: cerebro.esfuerzo(), carpeta: carpetaDeTrabajo(), sesion: sesionDe(carpetaDeTrabajo()) }));

// ---------- Preguntas de Claude ----------
let interaccion = null;
function interactuar(datos) {
  interaccion?.resolver(null);
  return new Promise((resolve) => {
    interaccion = { ...datos, resolver: (x) => { interaccion = null; resolve(x); } };
    contar(datos.tipo, datos);
    notificar({ habla: datos.preguntas?.[0]?.question || asistente.texto('planListo') });
  });
}
ipcMain.on('contestar', (_e, datos) => {
  if (!interaccion) return;
  const texto = typeof datos?.texto === 'string' ? datos.texto : null;
  if (interaccion.tipo === 'plan-propuesto') {
    const si = texto === null ? datos?.si === true : respuestaSiNo(texto) === true;
    interaccion.resolver({ si, comentario: si || texto === null || respuestaSiNo(texto) === false ? '' : texto });
  } else interaccion.resolver(texto === null ? datos : { [interaccion.preguntas[0].question]: texto });
});
ipcMain.on('planear', (_e, si) => cerebro.planear(si === true));
ipcMain.on('esforzar', (_e, nivel) => { if (cerebro.esforzar(nivel)) { memoria.ajustar('esfuerzo', nivel); asistente.calentar(); } });
ipcMain.on('parar-tarea', (_e, id) => cerebro.pararTarea(String(id)));
// Para el menú de «@»: archivos de la carpeta de trabajo, los más cercanos primero.
ipcMain.handle('buscar-archivos', async (_e, texto) => {
  if (sinIA) return [];
  const raiz = carpetaDeTrabajo();
  const b = String(texto).toLowerCase().replace(/\\/g, '/');
  const salida = [];
  const limite = Date.now() + 400;
  let nivel = [''];
  for (let fondo = 0; nivel.length && fondo < 6 && salida.length < 30 && Date.now() < limite; fondo++) {
    const siguiente = [];
    for (const d of nivel) {
      for (const e of await fs.promises.readdir(path.join(raiz, d), { withFileTypes: true }).catch(() => [])) {
        if (/^(?:\.|node_modules$)/.test(e.name)) continue;
        const ruta = d ? `${d}/${e.name}` : e.name;
        if (e.isDirectory()) siguiente.push(ruta);
        else if (ruta.toLowerCase().includes(b)) salida.push(ruta);
      }
    }
    nivel = siguiente;
  }
  return salida.slice(0, 30);
});

// La ventana crece para trabajar con comodidad y vuelve a encoger, sin mover al avatar.
function medir() {
  const a = screen.getPrimaryDisplay().workArea;
  ANCHO = cerebro.esAgente() ? Math.min(1180, a.width) : 800;
  ALTO = Math.min(cerebro.esAgente() ? 860 : 700, a.height);
}
ipcMain.handle('agente', (_e, si) => {
  if (sinIA) return { agente: false, conversacion: [] };
  const [x, y] = ventana.getPosition();
  const centro = lado === 'izquierda' ? x + ANCHO - CENTRO : x + CENTRO;
  const abajo = y + ALTO;
  memoria.ajustar('agente', cerebro.ponerAgente(si === true));
  medir();
  ventana.setBounds(colocar(centro, abajo));
  ventana.webContents.send('aviso', { tipo: 'lado', lado });
  asistente.calentar();
  return { agente: cerebro.esAgente(), modelo: cerebro.modelo(), conversacion: verConversacion() };
});
ipcMain.handle('elegir-carpeta', async () => {
  if (sinIA) return null;
  const r = await dialog.showOpenDialog(ventana, { properties: ['openDirectory', 'createDirectory'], defaultPath: carpetaDeTrabajo() });
  if (r.canceled) return null;
  return cambiarCarpeta(r.filePaths[0]);
});
ipcMain.handle('elegir-archivos', async () => {
  if (sinIA) return [];
  const r = await dialog.showOpenDialog(ventana, { properties: ['openFile', 'multiSelections'], defaultPath: carpetaDeTrabajo() });
  return r.canceled ? [] : r.filePaths;
});
ipcMain.handle('guardar-imagen', (_e, bytes) => {
  if (sinIA) return null;
  const imagen = nativeImage.createFromBuffer(Buffer.from(bytes));
  if (imagen.isEmpty()) return null;
  const ruta = path.join(app.getPath('userData'), 'adjuntos', `imagen-${Date.now()}.png`);
  fs.mkdirSync(path.dirname(ruta), { recursive: true });
  fs.writeFileSync(ruta, imagen.toPNG());
  return ruta;
});

ipcMain.handle('nueva', async () => {
  if (sinIA) return { nueva: true, pasos: [] };
  const r = await asistente.nueva();
  // La conversación anterior se puede recuperar con /resume.
  ponerSesion(carpetaDeTrabajo(), null);
  ponerConversacion([]);
  return r;
});

ipcMain.handle('orden', async (_e, texto, archivos, porVoz) => {
  if (salidaPendiente || cambiandoModo) return { interrumpido: true, texto: '', habla: '', pasos: [] };
  ordenesActivas++;
  try {
    if (!sinIA) return await ordenClaude(texto, archivos, porVoz);
    const r = await asistente.responder(String(texto).slice(0, 2000), porVoz === true);
    if (r.salir) salirLuego();
    else if (r.ocultar) ventana?.hide();
    return r;
  } finally {
    ordenesActivas--;
  }
});
async function ordenClaude(texto, archivos, porVoz) {
  const adjuntos = (Array.isArray(archivos) ? archivos : []).filter((a) => typeof a === 'string' && fs.existsSync(a)).slice(0, 20);
  const dicho = String(texto).slice(0, 40000);
  const inicio = Date.now();
  const r = await asistente.responder(adjuntos.length ? `${dicho || 'Mira estos archivos.'}\n<adjuntos>\n${adjuntos.join('\n')}\n</adjuntos>` : dicho, porVoz === true);
  preparar(r);
  if (cerebro.esAgente() && dicho) {
    anotarConversacion({ quien: 'yo', texto: dicho, marca: r.marca, fin: punto.fin }, ...(r.interrumpido ? [] : [paraGuardar(r)]));
    if (!r.interrumpido && Date.now() - inicio > 20000) notificar(r);
  }
  r.rutinas = memoria.rutinas().map((x) => x.nombre);
  if (r.modelo) memoria.ajustar('modelo', r.modelo);
  if (r.salir) salirLuego();
  else if (r.ocultar) ventana?.hide();
  return r;
}
// No se cambia de modo a mitad de una orden, una descarga o una tarea de fondo.
ipcMain.handle('sin-ia', (_e, local) => {
  if (typeof local !== 'boolean' || cambiandoModo || tareasActivas || ordenesActivas || asistente.ocupado() || asistente.esperaConfirmacion() || interaccion || bajada || salidaPendiente) return false;
  if (sinIA === local) return true;
  const [x, y] = ventana.getPosition();
  const centro = lado === 'izquierda' ? x + ANCHO - CENTRO : x + CENTRO;
  const abajo = y + ALTO;
  if (sinIA) asistente.parar();
  sinIA = local;
  cerebro.ponerAgente(!sinIA && memoria.ajuste('agente') === true);
  memoria.ajustar('sinIA', sinIA);
  asistente = crearModo();
  if (!sinIA) ponerConversacion(leerConversacion(sesionDe(carpetaDeTrabajo()))?.mensajes);
  medir();
  ventana.setBounds(colocar(centro, abajo));
  prepararModo();
  cambiandoModo = true;
  // La navegación desde la página está bloqueada. Solo la propia aplicación puede recargarla.
  setImmediate(() => ventana?.webContents.reload());
  return true;
});
// Preferencias que se cambian desde la ventana.
ipcMain.handle('apps-propias', async (_e, accion, nombre) => {
  if (!sinIA || cambiandoModo || asistente.ocupado() || asistente.esperaConfirmacion()) return null;
  if (accion === 'quitar') return asistente.quitar(nombre);
  if (accion !== 'agregar' || typeof nombre !== 'string') return null;
  const actual = asistente;
  const r = await dialog.showOpenDialog(ventana, { properties: ['openFile'], filters: [{ name: 'Windows', extensions: ['exe'] }] });
  if (asistente !== actual || actual.ocupado() || actual.esperaConfirmacion()) return null;
  if (r.canceled) return false;
  const ruta = r.filePaths[0];
  if (!ruta || !fs.statSync(ruta, { throwIfNoEntry: false })?.isFile()) return null;
  return actual.agregar(ruta, nombre);
});
const arranque = () => ({ path: process.execPath, args: app.isPackaged ? [] : [`"${__dirname}"`] });
ipcMain.on('preferencia', (_e, que, valor) => {
  if (que === 'tema') memoria.ajustar('tema', valor === 'oscuro' ? 'oscuro' : 'claro');
  if (que === 'bienvenida') memoria.ajustar('bienvenida', true);
  if (que === 'sonidos') memoria.ajustar('sonidos', valor === true);
  if (que === 'manosLibres') memoria.ajustar('manosLibres', valor === true);
  if (que === 'permisoTotal') { memoria.ajustar('permisoTotal', valor === true); asistente.calentar(); }
  if (que === 'arranque') app.setLoginItemSettings({ openAtLogin: valor === true, ...arranque() });
});
// La cara del avatar sirve de icono en la bandeja y en el acceso directo.
ipcMain.on('icono', (_e, foto) => {
  const imagen = nativeImage.createFromDataURL(String(foto));
  if (imagen.isEmpty()) return;
  bandeja?.setImage(imagen.resize({ width: 32, height: 32, quality: 'best' }));
  if (avatar.id !== PERSONAJES[0].id) return; // El acceso directo lleva siempre la cara del principal.
  const png = imagen.resize({ width: 256, height: 256, quality: 'best' }).toPNG();
  const cabeza = Buffer.alloc(22); // Un .ico con un único PNG de 256.
  cabeza.writeUInt16LE(1, 2);
  cabeza.writeUInt16LE(1, 4);
  cabeza.writeUInt16LE(1, 10);
  cabeza.writeUInt16LE(32, 12);
  cabeza.writeUInt32LE(png.length, 14);
  cabeza.writeUInt32LE(22, 18);
  fs.writeFileSync(path.join(app.getPath('userData'), 'icono.ico'), Buffer.concat([cabeza, png]));
});
let bajada = null; // Permite cancelar la descarga en curso.
ipcMain.handle('descargar-voz', async () => {
  if (bajada) return { error: 'ya en curso' };
  bajada = new AbortController();
  try {
    await descargarVoz(MODELOS_VOZ, { signal: bajada.signal, avance: (a) => ventana?.webContents.send('aviso', { tipo: 'descarga', ...a }) });
    prepararOido();
    return {};
  } catch (e) {
    return bajada.signal.aborted ? { cancelada: true } : { error: e.message };
  } finally {
    bajada = null;
  }
});
ipcMain.on('cancelar-voz', () => bajada?.abort());
ipcMain.on('chat-abierto', () => asistente.calentar());
ipcMain.on('decidir', (_e, que) => { if (!sinIA) asistente.decidir(que); });
ipcMain.on('parar', () => asistente.parar());
ipcMain.on('salir', () => app.quit());
ipcMain.handle('inicio', () => {
  const cambioDeModo = cambiandoModo;
  cambiandoModo = false;
  const disponible = !sinIA && hayClaude();
  return {
    cambioDeModo, sinIA, hayClaude: disponible, megas: MEGAS, bienvenida: memoria.ajuste('bienvenida') !== true || (!sinIA && !disponible),
    appsPropias: sinIA ? asistente.propias() : [],
    ...datosPersonaje(), personajes: PERSONAJES.map(({ id, nombre, llamada, sonidos }) => ({ id, nombre, llamar: llamada?.[0] || nombre, sonidos })),
    idioma: asistente.idioma(), lado, rutinas: sinIA ? [] : memoria.rutinas().map((r) => r.nombre), tema: memoria.ajuste('tema') || 'claro',
    sonidos: memoria.ajuste('sonidos') !== false,
    manosLibres: memoria.ajuste('manosLibres') === true, permisoTotal: memoria.ajuste('permisoTotal') === true, arranque: app.getLoginItemSettings(arranque()).openAtLogin,
    abrir: !process.argv.includes('--discreto'), modelos: cerebro.lista(), modelo: cerebro.modelo(), oido: estadoOido,
    atajoParar, agente: cerebro.esAgente(), conversacion: sinIA ? [] : verConversacion(), carpeta: sinIA ? '' : carpetaDeTrabajo(), planeando: cerebro.planeando(), esfuerzo: cerebro.esfuerzo(), uso: sinIA ? null : ultimo.uso,
  };
});
ipcMain.handle('claude', (_e, que) => !sinIA && (que === 'estado' ? estadoClaude() : prepararClaude(que === 'instalar' ? 'instalar' : 'entrar')));
ipcMain.handle('personaje', (_e, id) => cambiarPersonaje(String(id)));
ipcMain.handle('modelo', (_e, id) => {
  if (sinIA) return null;
  cerebro.cambiar(String(id));
  memoria.ajustar('modelo', cerebro.modelo());
  asistente.calentar();
  return { modelo: id, habla: asistente.texto('modelo', { x: cerebro.nombre() }), pasos: [], texto: ' ' };
});
ipcMain.handle('idioma', (_e, id) => {
  memoria.ajustar('idioma', id === 'en' ? 'en' : 'es');
  asistente.calentar();
  return { idioma: asistente.idioma(), habla: asistente.texto('idioma'), pasos: [], texto: ' ' };
});
// Controles de las tarjetas de resultados.
ipcMain.on('ajustar', (_e, que, valor) => {
  if (sinIA) return;
  const hacer = {
    volumen: () => windows.pedir('volumen', { valor: Math.max(0, Math.min(100, Math.round(Number(valor) || 0))), silencio: false }),
    medio: () => ['pausar', 'reproducir', 'siguiente', 'anterior'].includes(valor) && windows.pedir('medio', { medio: valor }),
    ruta: () => rutasOfrecidas.has(valor) && abrirRuta(valor),
    aviso: () => memoria.cancelar(Number(valor)),
    enlace: () => /^https?:\/\//i.test(String(valor)) && shell.openExternal(String(valor)),
  }[que];
  Promise.resolve(hacer?.()).catch((e) => console.error('[ajustar]', e.message));
});
ipcMain.on('audio', (_e, { sesion, audio }) => oido?.postMessage({ tipo: 'audio', sesion, audio }));
ipcMain.on('oido-acabar', (_e, sesion) => oido?.postMessage({ tipo: 'acabar', sesion }));
ipcMain.on('oido-reiniciar', () => {
  prepararOido();
  oido?.postMessage({ tipo: 'reiniciar' });
});
// Manos libres: solo hace caso si lo llaman por su nombre, si ya está escuchando o si
// le responden a una pregunta. Devuelve la orden sin el nombre, o null si no es para él.
ipcMain.handle('para-mi', async (_e, texto, despierto) => {
  const dicho = String(texto).slice(0, 2000);
  const llamado = sinIA ? require('./lib/ordenes-local').llamadaLocal(dicho, avatar)
    : trasLlamada(dicho, avatar.llamada || [avatar.nombre], avatar.llamadaExacta);
  if (llamado !== null && ventana && !ventana.isVisible()) ventana.showInactive(); // Estaba escondido.
  const orden = llamado ?? (despierto || (asistente.esperaConfirmacion() && respuestaSiNo(dicho) !== null) ? dicho : null);
  return orden === null ? null : { texto: orden, completa: Boolean(orden) && (respuestaSiNo(orden) !== null || await asistente.completa(orden)), falta: Boolean(orden) && asistente.falta(orden) };
});
ipcMain.on('raton', (_e, atrapar) => {
  if (ventana) ventana.setIgnoreMouseEvents(!atrapar, { forward: true });
});
ipcMain.on('arrastrar', () => {
  soltar();
  const c = screen.getCursorScreenPoint();
  const [x, y] = ventana.getPosition();
  arrastre = setInterval(() => {
    if (!ventana) return soltar();
    const p = screen.getCursorScreenPoint();
    // Con tamaño fijo: en Windows, mover solo la posición deforma la ventana si hay escalado.
    ventana.setBounds({ x: x + p.x - c.x, y: y + p.y - c.y, width: ANCHO, height: ALTO });
  }, 16);
});
ipcMain.on('soltar', soltar);

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => ventana && mostrarChat());
  app.whenReady().then(() => {
    atajoParar = (ATAJOS_PARAR.find((a) => globalShortcut.register(a, () => asistente.parar())) || '').replace('Control', 'Ctrl').replace('Shift', 'Mayús');
    medir();
    crearVentana();
    crearBandeja();
    if (!globalShortcut.register(ATAJO, mostrarChat)) console.warn(`El atajo ${ATAJO} ya lo usa otro programa.`);
    if (!globalShortcut.register(ATAJO_VOZ, escuchar)) console.warn(`El atajo ${ATAJO_VOZ} ya lo usa otro programa.`);
    prepararOido();
    // Si llevas un rato sin tocar el PC, el avatar se entretiene solo.
    setInterval(() => {
      for (const a of memoria.vencidos(new Date())) {
        ventana?.showInactive();
        ventana?.webContents.send('aviso', { tipo: 'recordatorio', texto: a.texto });
        if (Notification.isSupported()) new Notification({ title: avatar.nombre, silent: avatar.sonidos === false, body: a.texto || asistente.texto('tiempoCumplido') }).show();
      }
    }, 1000);
    let ausente = false;
    setInterval(() => {
      const ahora = powerMonitor.getSystemIdleTime() >= (avatar.ausenteSegundos || 120);
      if (ahora !== ausente) ventana?.webContents.send('aviso', { tipo: 'ausente', valor: ausente = ahora });
    }, 2000);
    windows.pedir('acceso', { programa: process.execPath, carpeta: app.isPackaged ? '' : __dirname }).catch(() => {}); // Ctrl+Alt+N lo abre aunque esté cerrado.
    prepararModo();
  });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => {
    if (sinIA) asistente.parar();
    bajada?.abort();
    globalShortcut.unregisterAll();
    windows.terminar();
    alCerrar();
    cerebro.terminar();
    oido?.kill();
  });
}
