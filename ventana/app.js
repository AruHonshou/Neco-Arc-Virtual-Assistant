import { crearVoz } from './voz.js';
import { crearAvatar } from './avatar.js';
import { crearSonidos } from './sonidos.js';
import { pintarTexto } from './formato.js';
import { crearObra, agentePaso, agenteFin } from './obra.js';
import { crearMandos } from './mandos.js';
import { pintarPasos, icono } from './tarjetas.js';
import { t, ponerIdioma } from './textos.js';

const $ = (id) => document.getElementById(id);
const chat = $('chat');
const mensajes = $('mensajes');
const entrada = $('texto');

const inicio = await window.asistente.inicio();
const local = inicio.sinIA;
const cambioDeModo = inicio.cambioDeModo;
document.body.toggleAttribute('data-local', local);
const pistaEntrada = () => t(local ? 'pideLocal' : agente ? 'pideAgente' : 'pide');
ponerIdioma(inicio.idioma);
let modelo = inicio.modelo;
let agente = inicio.agente;
document.body.dataset.modo = agente ? 'agente' : 'chat';
let primeraVez = inicio.bienvenida; // La primera vez, los ajustes son la bienvenida.
let bajada = { estado: inicio.oido === 'falta' ? 'falta' : 'lista' };
let rutinas = inicio.rutinas;
document.documentElement.dataset.tema = inicio.tema;
document.documentElement.dataset.personaje = inicio.avatar.id;
document.body.dataset.lado = inicio.lado;

const sonidos = crearSonidos({ propios: inicio.sonidosPropios, gestos: [...Object.keys(inicio.avatar.gestos || {}), 'despierta', 'inicio', 'bienvenida', 'adios'], activos: inicio.sonidos, alSonar: (s) => personaje.boca.sonar(s) });

let gestoActual = 'normal';
const personaje = crearAvatar({
  lienzo: $('escena'), avatar: inicio.avatar, bailes: inicio.bailes,
  alClic: () => (chat.hidden ? abrirChat() : ocultarChat()),
  alRetrato: (nombre, foto) => {
    if (nombre === 'feliz') window.asistente.icono(foto);
    if (nombre === gestoActual) ponerCara(nombre);
    for (const img of mensajes.querySelectorAll(`img[data-gesto="${nombre}"][data-quien="${inicio.avatar.id}"]`)) img.src = foto;
  },
});

// La cara de la cabecera es la que tiene ahora mismo.
// Un guiño de verdad dura un instante; sostenido, parece una mueca.
const GUINO = 0.5;
let relojCara = null;
const retratoFijo = (id) => `retratos/${id}.png`; // Mientras no hay fotos del modelo, o si es del otro.
const ponerCara = (nombre) => { $('retrato').src = personaje.retrato(nombre) || retratoFijo(inicio.avatar.id); };
function poner(nombre, segundos = 6) {
  if (nombre === 'guino') segundos = GUINO;
  gestoActual = nombre;
  $('retrato').hidden = false;
  ponerCara(nombre);
  clearTimeout(relojCara);
  if (nombre === 'normal') return;
  personaje.ponerGesto(nombre, segundos);
  relojCara = setTimeout(() => poner('normal'), segundos * 1000);
}

$('retrato').hidden = false;
ponerCara('normal');

// ---------- Mensajes ----------
function agregar(elemento) {
  mensajes.append(elemento);
  while (mensajes.children.length > 80) mensajes.firstChild.remove();
  mensajes.scrollTop = mensajes.scrollHeight;
  return elemento;
}
function crear(etiqueta, clase, texto) {
  const e = document.createElement(etiqueta);
  e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}
// Un mensaje del asistente: su cara y un globo con lo que se le pase.
function globo(gesto, ...contenido) {
  return globoDe(inicio.avatar.id, gesto, ...contenido);
}
// Lo que dijo cada personaje conserva su cara, aunque ahora esté el otro.
function globoDe(quien, gesto, ...contenido) {
  const fila = crear('div', 'suyo');
  const cara = document.createElement('img');
  cara.alt = '';
  cara.dataset.gesto = gesto === 'guino' ? 'normal' : gesto; // En una foto fija no se guiña.
  cara.dataset.quien = quien;
  cara.src = (quien === inicio.avatar.id && personaje.retrato(cara.dataset.gesto)) || retratoFijo(quien);
  const caja = crear('div', 'globo');
  if (contenido.some((c) => /pasos|ideas|formato|pregunta/.test(c.className || ''))) caja.classList.add('ancho');
  caja.append(...contenido);
  fila.append(cara, caja);
  return agregar(fila);
}
const decir = (texto, clase = '', gesto = '') => (clase === 'mio' ? agregar(crear('div', 'mio', texto)) : globo(gesto || (clase ? 'nervios' : 'normal'), crear('div', `habla ${clase}`.trim(), texto)));

function bienvenida() {
  mensajes.replaceChildren();
  const caja = crear('div', 'ideas');
  t(local ? 'ideasLocal' : agente ? 'ideasAgente' : 'ideas').forEach((idea, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    const dibujos = local ? ['abrir', 'musica', 'seguir', 'musica'] : agente ? ['buscar', 'nota', 'ventana', 'carpeta'] : ['musica', 'abrir', 'reloj', 'rutina'];
    b.append(icono(dibujos[i]), idea);
    b.addEventListener('click', () => mandar(idea));
    caja.append(b);
  });
  globo('guino', crear('div', 'habla', t(local ? 'holaLocal' : agente ? 'holaAgente' : 'hola')), caja);
}
let empezado = false;

function abrirChat(enfocar = true) {
  const estabaOculto = chat.hidden;
  if (estabaOculto) window.asistente.chatAbierto();
  chat.hidden = false;
  if (!empezado && !mensajes.children.length) bienvenida();
  $('aviso').hidden = true;
  mensajes.scrollTop = mensajes.scrollHeight;
  if (primeraVez && estabaOculto) abrirAjustes(true);
  if (enfocar && $('ajustes').hidden) entrada.focus();
}
function ocultarChat() {
  chat.hidden = true;
  abrirAjustes(false);
}

// Con el chat cerrado, lo que dice se ve un momento sobre el avatar.
let relojAviso = null;
function avisar(texto, segundos = 5) {
  if (!chat.hidden) return;
  clearTimeout(relojAviso);
  $('aviso').textContent = texto.length > 180 ? `${texto.slice(0, 177)}…` : texto;
  $('aviso').hidden = !texto;
  relojAviso = setTimeout(() => { $('aviso').hidden = true; }, segundos * 1000);
}

// ---------- Estado ----------
let enCurso = 0;
let oyendo = 'apagado';
let oyendoVoz = false;
let avance = '';
const llamada = () => inicio.avatar.llamada?.[0] || inicio.avatar.nombre;
function pintarEstado() {
  const estado = oyendo === 'escuchando' ? 'escuchando' : enCurso ? 'pensando' : 'listo';
  $('estado').dataset.estado = estado;
  $('estado-texto').textContent = { escuchando: t(oyendoVoz ? 'escuchando' : 'hablaAhora'), pensando: avance || t('pensando'), listo: oyendo === 'atento' ? t('atento', llamada()) : t(local ? 'listoLocal' : 'listo') }[estado];
  $('parar').hidden = !enCurso;
  $('enviar').hidden = !entrada.value.trim() && !adjuntos.length;
}
// El cuadro crece con el texto; Intro envía y Mayús+Intro salta de línea.
function ajustarCuadro() {
  entrada.style.height = 'auto';
  entrada.style.height = `${Math.min(entrada.scrollHeight, 168)}px`;
  entrada.style.overflowY = entrada.scrollHeight > 168 ? 'auto' : 'hidden';
}
entrada.addEventListener('input', () => { ajustarCuadro(); pintarEstado(); });
entrada.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('formulario').requestSubmit(); }
});

// ---------- Órdenes ----------
let adjuntos = [];
let espera = null;       // El globo que enseña qué está haciendo o lo que va escribiendo.
let permisoActual = null;
function quitarEspera() { espera?.remove(); espera = null; }
// En modo agente, el trabajo se ve paso a paso.
let obra = null;
function enObra() {
  if (!obra) {
    quitarEspera();
    obra = crearObra();
    const fila = globo('orgullo', '');
    fila.lastChild.replaceWith(obra.nodo);
    obra.fila = fila;
  }
  return obra;
}
function acabarObra(cortada) {
  if (!obra) return;
  if (obra.vacia()) obra.fila.remove();
  else {
    obra.terminar(cortada);
    obra.fila.firstChild.style.visibility = 'hidden'; // La cara va con la respuesta.
  }
  obra = null;
}
const alFinal = () => mensajes.scrollHeight - mensajes.scrollTop - mensajes.clientHeight < 120;
function seguir(hacer) {
  const abajo = alFinal();
  hacer();
  if (abajo) mensajes.scrollTop = mensajes.scrollHeight;
}

function mostrarAvance() {
  if (agente && enCurso) { enObra(); return; }
  if (!enCurso || espera?.classList.contains('escribiendo')) return;
  if (!espera) {
    const puntos = crear('span', 'puntos');
    puntos.append(...[1, 2, 3].map(() => document.createElement('i')));
    espera = globo('orgullo', puntos, crear('span', 'texto'));
    espera.classList.add('trabajando');
  }
  espera.querySelector('.texto').textContent = avance || t('pensando');
  mensajes.scrollTop = mensajes.scrollHeight;
}

const SALUDO = /^\W*(?:hola|buenas|buenos d[ií]as|hello|hi|hey|good (?:morning|afternoon|evening))\b/i;
// Se puede mandar otra orden sin esperar a que termine la anterior.
async function mandar(texto, archivos = [], porVoz = false) {
  if (!texto.trim() && !archivos.length) return;
  if (primeraVez || (!local && (!inicio.hayClaude || (claude && !claudeListo())))) {
    abrirChat(false);
    if ($('ajustes').hidden) abrirAjustes(true);
    return;
  }
  if (agente && !porVoz && mandos.ejecutar(texto)) return;
  if (!empezado) { empezado = true; mensajes.replaceChildren(); }
  abrirAjustes(false);
  $('confirmar').hidden = true;
  const mio = decir(texto, 'mio');
  if (archivos.length) mio.append(crear('small', '', archivos.map((a) => a.split(/[\\/]/).pop()).join(' · ')));
  personaje.dejarDeBailar();
  // Con una pregunta o un plan esperando, lo que se escribe es la respuesta.
  if (agente && mandos.pendiente()) { window.asistente.contestar({ texto }); mandos.contestadaEscribiendo(''); return; }
  let marcado = false;
  const reloj = setTimeout(() => { marcado = true; enCurso++; pintarEstado(); mostrarAvance(); }, 180);
  try {
    const r = await window.asistente.orden(texto, archivos, porVoz);
    ponerVuelta(mio, r.marca);
    mostrar(r, SALUDO.test(texto) ? 'bienvenida' : '');
  } catch (e) {
    quitarEspera();
    acabarObra(true);
    decir(t('fallo', e.message), 'error');
  } finally {
    clearTimeout(reloj);
    if (marcado) enCurso--;
    if (!enCurso) { avance = ''; quitarEspera(); acabarObra(false); }
    pintarEstado();
  }
}

let dicho = 0; // Cuánto de la respuesta ha dicho ya mientras la escribía.
function mostrar(r, sonido = '') {
  quitarEspera();
  acabarObra(r.interrumpido);
  const escrita = dicho > 0;
  dicho = 0;
  if (r.interrumpido) { personaje.boca.callar(); return; }
  if (r.nueva) mensajes.replaceChildren();
  // Quien contesta es ya el personaje nuevo.
  if (r.personaje) {
    const { personaje: datos, ...resto } = r;
    ponerPersonaje(datos).then((si) => si && mostrar(resto, 'bienvenida')).catch((e) => decir(t('falloModelo', e.message), 'error'));
    return;
  }
  if (r.idioma) traducir(r.idioma);
  if (r.modelo) { modelo = r.modelo; pintarModelos(); mandos.traducir(modelo); }
  if (r.rutinas) { rutinas = r.rutinas; pintarAtajos(); }
  const gesto = r.gesto || (r.error ? 'duda' : r.confirmar ? 'travieso' : 'feliz');
  const partes = [];
  if (r.habla) partes.push(agente ? pintarTexto(r.habla, t('copiar')) : crear('div', 'habla', r.habla));
  if (r.pasos?.length) partes.push(pintarPasos(r.pasos));
  if (r.archivos?.length) partes.push(pintarPasos([{ icono: 'archivo', texto: '', tarjeta: { tipo: 'archivos', titulo: t('archivosHechos'), filas: r.archivos } }]));
  if (r.pregunta) partes.push(crear('div', 'habla', r.pregunta));
  if (partes.length && !primeraVez) globo(gesto, ...partes);
  if (r.confirmar) abrirChat(false);
  else avisar(r.texto || '');
  if (!permisoActual) $('confirmar').hidden = !r.confirmar;
  mensajes.scrollTop = mensajes.scrollHeight;
  if (r.bailar) personaje.bailar('pedido');
  else if (partes.length) {
    personaje.hablar(sonido === 'bienvenida' ? 'saludo' : gesto);
    if (!escrita) personaje.boca.empezar(r.texto || r.habla || '');
    poner(gesto, 5);
    sonidos.sonar(r.salir ? 'adios' : sonido || gesto);
  }
}

window.asistente.alAviso((m) => {
  if (mandos.recibir(m)) {
    if (m.tipo === 'preguntas' || m.tipo === 'plan-propuesto') { abrirChat(false); poner('duda', 30); sonidos.sonar('duda'); }
    return;
  }
  switch (m.tipo) {
    // Un agente terminó y Claude sigue por su cuenta.
    case 'ocupado':
      enCurso += m.si ? 1 : -1;
      if (!enCurso) { avance = ''; quitarEspera(); acabarObra(false); }
      pintarEstado();
      break;
    case 'espontaneo': mostrar(m.r); break;
    case 'agente': seguir(() => enObra().agente(m)); break;
    case 'agente-paso': seguir(() => agentePaso(m)); break;
    case 'agente-fin': agenteFin(m); break;
    case 'parcial':
      if (!espera?.classList.contains('escribiendo')) {
        quitarEspera();
        espera = globo('normal', crear('div', 'habla', ''));
        espera.classList.add('escribiendo');
        dicho = 0;
      }
      personaje.boca.decir(m.texto.slice(dicho));
      dicho = m.texto.length;
      seguir(() => {
        if (agente) espera.querySelector('.habla').replaceChildren(pintarTexto(m.texto, t('copiar')));
        else espera.querySelector('.habla').textContent = m.texto;
      });
      break;
    case 'plan':
      seguir(() => enObra().plan(m.lista));
      break;
    case 'nota':
      quitarEspera(); // Era un comentario de trabajo: pasa a la lista de pasos.
      seguir(() => enObra().nota(m.texto));
      break;
    case 'paso':
      seguir(() => enObra().paso({ ...m, texto: m.texto[document.documentElement.lang] }));
      obra.nodo.querySelector('.obra-pasos').scrollTop = 1e6;
      break;
    case 'paso-fin':
      obra?.pasoFin(m);
      break;
    case 'avance':
      avance = m.texto;
      mostrarAvance();
      avisar(m.texto, 20);
      poner('orgullo', 20);
      pintarEstado();
      break;
    case 'descarga':
      bajada = { estado: m.fase, parte: m.parte };
      pintarDescarga();
      break;
    case 'personaje':
      if (m.r) mostrar(m.r);
      break;
    case 'adios':
      sonidos.sonar('adios');
      poner('guino', 5);
      break;
    case 'lado':
      document.body.dataset.lado = m.lado;
      break;
    case 'ausente':
      if (m.valor && !enCurso) personaje.bailar('ausente');
      else if (personaje.bailando() === 'ausente') {
        personaje.dejarDeBailar();
        personaje.hablar('saludo');
        poner('guino', 3);
        sonidos.sonar('bienvenida');
      }
      break;
    case 'recordatorio':
      if (!empezado) { empezado = true; mensajes.replaceChildren(); }
      globo('emocion', pintarPasos([{ icono: 'reloj', texto: m.texto ? t('recordatorio', m.texto) : t('tiempo') }]));
      abrirChat(false);
      personaje.dejarDeBailar();
      personaje.hablar();
      personaje.boca.empezar(m.texto ? t('recordatorio', m.texto) : t('tiempo'));
      poner('emocion', 10);
      sonidos.sonar('emocion');
      break;
    case 'permiso':
      permisoActual = m.peticion;
      $('permiso').hidden = $('confirmar').hidden = !permisoActual;
      $('todo').hidden = !permisoActual?.conTodo;
      if (!permisoActual) break;
      $('permiso-titulo').textContent = permisoActual.titulo;
      $('permiso-detalle').textContent = permisoActual.detalle;
      $('permiso').scrollTop = 0;
      poner('duda', 60);
      sonidos.sonar('duda');
      abrirChat(false);
      break;
    default:
  }
});

const contestar = (que, clave) => () => (permisoActual ? window.asistente.decidir(que) : mandar(t(clave)));
$('si').addEventListener('click', contestar('si', 'si'));
$('no').addEventListener('click', contestar('no', 'no'));
$('todo').addEventListener('click', contestar('todo', 'si'));
$('parar').addEventListener('click', () => window.asistente.parar());
$('formulario').addEventListener('submit', (e) => {
  e.preventDefault();
  const texto = entrada.value;
  const archivos = adjuntos;
  entrada.value = '';
  adjuntos = [];
  pintarAdjuntos();
  ajustarCuadro();
  mandos.cerrarMenu();
  mandar(texto, archivos);
});

// ---------- Archivos adjuntos ----------
function pintarAdjuntos() {
  $('adjuntos').hidden = !adjuntos.length;
  $('adjuntos').replaceChildren(...adjuntos.map((ruta) => {
    const nombre = ruta.split(/[\\/]/).pop();
    const b = document.createElement('button');
    b.type = 'button';
    b.title = t('quitar', nombre);
    b.append(crear('span', '', nombre), icono('cerrar'));
    b.addEventListener('click', () => { adjuntos = adjuntos.filter((x) => x !== ruta); pintarAdjuntos(); });
    return b;
  }));
  pintarEstado();
}
const adjuntar = (rutas) => { adjuntos = [...new Set([...adjuntos, ...rutas.filter(Boolean)])].slice(0, 20); pintarAdjuntos(); entrada.focus(); };
$('adjuntar').addEventListener('click', async () => adjuntar(await window.asistente.elegirArchivos()));
let encima = 0;
chat.addEventListener('dragenter', (e) => { e.preventDefault(); if (!local) { encima++; chat.classList.add('soltar'); } });
chat.addEventListener('dragleave', () => { if (--encima <= 0) { encima = 0; chat.classList.remove('soltar'); } });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  if (local) return;
  encima = 0;
  chat.classList.remove('soltar');
  adjuntar([...e.dataTransfer.files].map((f) => window.asistente.rutaDe(f)));
});
entrada.addEventListener('paste', async (e) => {
  if (local) return;
  const imagen = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'));
  if (!imagen) return;
  e.preventDefault();
  adjuntar([window.asistente.rutaDe(imagen) || await window.asistente.guardarImagen(new Uint8Array(await imagen.arrayBuffer()))]);
});

// ---------- Modo agente ----------
let carpeta = inicio.carpeta;
function pintarModo() {
  document.body.dataset.modo = agente ? 'agente' : 'chat';
  $('modo').hidden = $('adjuntar').hidden = local;
  $('modo').setAttribute('aria-pressed', String(agente));
  $('modo').title = t(!inicio.hayClaude ? 'modoFalta' : agente ? 'modoSalir' : 'modo');
  $('modo').setAttribute('aria-label', $('modo').title);
  $('barra').hidden = !agente;
  $('atajos').hidden = agente;
  $('mandos').hidden = !agente;
  $('carpeta').lastElementChild.textContent = carpeta?.split(/[\\/]/).filter(Boolean).pop() || t('sinCarpeta');
  $('carpeta').title = `${t('sinCarpeta')}\n${carpeta || ''}`;
  $('nueva').lastElementChild.textContent = t('nueva');
  $('nueva').title = t('nueva');
  $('adjuntar').title = t('adjuntar');
  $('adjuntar').setAttribute('aria-label', t('adjuntar'));
  chat.dataset.soltar = t('soltar');
  entrada.placeholder = pistaEntrada();
}
$('modo').addEventListener('click', async () => {
  if (primeraVez || !inicio.hayClaude || (claude && !claudeListo())) { abrirAjustes(true); return; }
  const r = await window.asistente.ponerAgente(!agente);
  agente = r.agente;
  modelo = r.modelo;
  mandos.traducir(modelo);
  pintarModo();
  pintarModelos();
  cargarConversacion(r.conversacion);
  entrada.focus();
});
$('carpeta').addEventListener('click', async () => {
  const r = await window.asistente.elegirCarpeta();
  if (!r) return;
  carpeta = r.carpeta;
  pintarModo();
  cargarConversacion(r.mensajes);
});
async function empezarOtra() {
  try {
    const r = await window.asistente.nueva();
    mostrar(r);
    if (r.nueva && !mensajes.children.length) cargarConversacion([]);
    entrada.focus();
  } catch (e) { decir(t('fallo', e.message), 'error'); }
}
$('nueva').addEventListener('click', empezarOtra);
const mandos = crearMandos({
  inicio, entrada, mandar, decir, globo,
  alNueva: empezarOtra,
  abrirAjustes: (si) => abrirAjustes(si),
  alCambiarModelo: async (id) => mostrar(await window.asistente.modelo(id)),
  // «/rewind» ofrece volver al último mensaje; para otro, está el botón de cada uno.
  alVolver: () => { const b = [...mensajes.querySelectorAll('.volver > button')].pop(); b?.scrollIntoView({ block: 'center' }); b?.click(); return Boolean(b); },
  alAbrir: (r) => { if (!r) return; carpeta = r.carpeta; pintarModo(); cargarConversacion(r.mensajes); },
});

// Cada mensaje tuyo permite volver a ese punto, con o sin los cambios de archivos.
function ponerVuelta(mensaje, marca) {
  if (!agente || !marca) return;
  const caja = crear('span', 'volver');
  const abrir = document.createElement('button');
  abrir.type = 'button';
  abrir.title = t('volver');
  abrir.setAttribute('aria-label', t('volver'));
  abrir.setAttribute('aria-expanded', 'false');
  abrir.append(icono('volver'));
  const opciones = crear('span', 'volver-opciones');
  opciones.hidden = true;
  for (const [clave, archivos] of [['volverTodo', true], ['volverCharla', false]]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = t(clave);
    b.addEventListener('click', async () => {
      const r = await window.asistente.volver(marca.id, archivos);
      if (!r) return;
      if (r.error) { decir(r.error, 'error'); return; }
      cargarConversacion(r.mensajes);
      entrada.value = r.texto;
      ajustarCuadro();
      pintarEstado();
      entrada.focus();
      if (!r.deshecho) decir(t('volverSinArchivos'), 'error');
    });
    opciones.append(b);
  }
  const enseñar = (si) => {
    opciones.hidden = !si;
    abrir.setAttribute('aria-expanded', String(si));
    if (si) opciones.scrollIntoView({ block: 'nearest' });
  };
  abrir.addEventListener('click', () => enseñar(opciones.hidden));
  // Se cierra al salir de él o con Escape, que aquí no debe ocultar el chat.
  mensaje.addEventListener('focusout', (e) => { if (!mensaje.contains(e.relatedTarget)) enseñar(false); });
  mensaje.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || opciones.hidden) return;
    e.stopPropagation();
    enseñar(false);
    abrir.focus();
  });
  caja.append(abrir);
  mensaje.prepend(caja);
  mensaje.append(opciones);
}

// Lo hablado otros días vuelve a verse al abrir.
function cargarConversacion(lista = []) {
  mensajes.replaceChildren();
  empezado = lista.length > 0;
  if (!empezado) { bienvenida(); return; }
  for (const m of lista) {
    if (m.quien === 'yo') ponerVuelta(decir(m.texto, 'mio'), m.marca);
    else globoDe(m.personaje || inicio.personajes[0].id, m.gesto || 'normal', ...[m.texto && pintarTexto(m.texto, t('copiar')), m.pasos?.length && pintarPasos(m.pasos.map((texto) => ({ texto }))), m.archivos?.length && pintarPasos([{ icono: 'archivo', texto: '', tarjeta: { tipo: 'archivos', titulo: t('archivosHechos'), filas: m.archivos } }])].filter(Boolean));
  }
  mensajes.scrollTop = mensajes.scrollHeight;
}

// ---------- Voz ----------
const voz = crearVoz({
  alFrase: (texto) => mandar(texto, [], true),
  alDespertar: () => sonidos.sonar('despierta'),
  alEstado: (estado, hablando, dicho) => {
    const cambia = estado !== oyendo;
    oyendo = estado;
    oyendoVoz = hablando;
    const escuchando = estado === 'escuchando';
    $('hablar').classList.toggle('activo', escuchando);
    $('hablar').setAttribute('aria-pressed', String(escuchando));
    // Lo que se va entendiendo se ve mientras hablas.
    entrada.placeholder = escuchando ? dicho || t(hablando ? 'escuchando' : 'hablaAhora') : pistaEntrada();
    pintarEstado();
    if (escuchando) {
      if (cambia) poner('emocion', 20);
      avisar(dicho || t(hablando ? 'escuchando' : 'hablaAhora'), 20);
    } else if (cambia) $('aviso').hidden = true;
  },
  alError: (clave, dato) => {
    $('manos-libres').checked = false;
    abrirChat(false);
    decir(t(clave, dato), 'error');
  },
});
$('hablar').addEventListener('click', () => voz.unaVez());
async function ponerManosLibres(si, guardar = true) {
  $('manos-libres').checked = await voz.manosLibres(si);
  if (guardar) window.asistente.preferencia('manosLibres', $('manos-libres').checked);
  pintarEstado();
}
$('manos-libres').addEventListener('change', (e) => ponerManosLibres(e.target.checked));
window.asistente.alEscuchar(() => voz.unaVez());
if (inicio.oido === 'falta') $('hablar').disabled = $('manos-libres').disabled = true;
else if (inicio.manosLibres) ponerManosLibres(true, false);

// El reconocedor ocupa mucho para ir en el instalador: se descarga aquí, una vez.
function pintarDescarga() {
  const enMarcha = bajada.estado === 'bajando' || bajada.estado === 'preparando';
  $('voz').hidden = bajada.estado === 'lista' && !bajada.reciente;
  $('t-voz').textContent = t('voz');
  $('voz-detalle').textContent = {
    falta: t(local ? 'vozLocal' : 'vozFalta', inicio.megas), bajando: t('vozBajando', Math.round((bajada.parte || 0) * 100)), preparando: t('vozPreparando'), lista: t('vozLista'), error: t('vozError', bajada.error),
  }[bajada.estado];
  $('voz-bajar').textContent = t(enMarcha ? 'vozCancelar' : 'vozBajar');
  $('voz-bajar').hidden = bajada.estado === 'lista' || bajada.estado === 'preparando';
  $('voz-avance').hidden = !enMarcha;
  if (bajada.estado === 'preparando') $('voz-avance').removeAttribute('value');
  else $('voz-avance').value = bajada.parte || 0;
}
$('voz-bajar').addEventListener('click', async () => {
  if (bajada.estado === 'bajando') { window.asistente.cancelarVoz(); return; }
  bajada = { estado: 'bajando', parte: 0 };
  pintarDescarga();
  const r = await window.asistente.descargarVoz();
  bajada = r.cancelada ? { estado: 'falta' } : r.error ? { estado: 'error', error: r.error } : { estado: 'lista', reciente: true };
  if (bajada.estado === 'lista') {
    inicio.oido = 'listo';
    $('hablar').disabled = $('manos-libres').disabled = false;
    $('hablar').title = t('hablar');
    $('hablar').setAttribute('aria-label', t('hablar'));
  }
  pintarDescarga();
});

// ---------- Personaje ----------
// Cambia el modelo, los colores, los sonidos y el nombre, sin tocar la conversación.
async function ponerPersonaje(datos) {
  const escena = $('escena');
  sonidos.usar([]);
  personaje.boca.callar();
  const puesto = await personaje.cargar(datos.avatar, datos.bailes, async () => {
    escena.classList.add('cambiando');
    await new Promise((r) => setTimeout(r, 170));
  });
  if (!puesto) return false;
  inicio.avatar = datos.avatar;
  document.documentElement.dataset.personaje = datos.avatar.id;
  sonidos.usar(datos.sonidosPropios);
  poner('normal');
  traducir(document.documentElement.lang);
  escena.classList.remove('cambiando');
  return true;
}
function pintarPersonajes() {
  $('personajes').replaceChildren(...inicio.personajes.map(({ id, nombre, llamar, sonidos }) => {
    const fila = crear('label', 'personaje');
    fila.dataset.personaje = id;
    fila.classList.toggle('silencioso', sonidos === false);
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'personaje';
    radio.value = id;
    radio.checked = id === inicio.avatar.id;
    radio.addEventListener('change', async () => {
      const r = await window.asistente.personaje(id);
      if (!r?.personaje) pintarPersonajes(); // Está ocupado: sigue el de antes.
      if (r) mostrar(r);
    });
    const foto = document.createElement('img');
    foto.alt = '';
    foto.src = retratoFijo(id);
    const texto = crear('span', '');
    texto.append(crear('b', '', nombre), crear('small', '', sonidos === false ? t('sinSonido') : t('llamalo', llamar || nombre)));
    fila.append(radio, foto, texto, icono('hecho'));
    return fila;
  }));
}

// ---------- Ajustes ----------
function pintarApps() {
  if (!local) return;
  $('mis-apps').hidden = false;
  $('t-mis-apps').textContent = t('misApps');
  $('t-app-detalle').textContent = t('appDetalle');
  $('apodo-app').placeholder = t('nombreApp');
  $('apodo-app').setAttribute('aria-label', t('nombreApp'));
  $('buscar-app').textContent = t('elegirApp');
  $('aviso-app').textContent = t('avisoApp');
  $('lista-apps').hidden = !inicio.appsPropias.length;
  $('lista-apps').replaceChildren(...inicio.appsPropias.map(nombre => {
    const fila = crear('div', '');
    const quitar = crear('button', 'secundario', t('quitarApp'));
    quitar.type = 'button';
    quitar.setAttribute('aria-label', t('quitarApp') + ' ' + nombre);
    quitar.addEventListener('click', () => cambiarApps('quitar', nombre));
    fila.append(crear('span', '', nombre), quitar);
    return fila;
  }));
}
async function cambiarApps(accion, nombre) {
  $('mis-apps').disabled = true;
  const lista = await window.asistente.appsPropias(accion, nombre).catch(() => null);
  $('mis-apps').disabled = false;
  $('aviso-app').hidden = lista !== null;
  if (!Array.isArray(lista)) return;
  inicio.appsPropias = lista;
  $('apodo-app').value = '';
  pintarApps();
}
$('otra-app').addEventListener('submit', e => {
  e.preventDefault();
  if (local) cambiarApps('agregar', $('apodo-app').value);
});
const motorActivo = local ? 'local' : 'claude';
for (const radio of document.querySelectorAll('[name=motor]')) {
  radio.checked = radio.value === motorActivo;
  radio.addEventListener('change', async () => {
    $('motor').disabled = true;
    if (!await window.asistente.sinIA(radio.value === 'local').catch(() => false)) {
      $('motor').disabled = false;
      document.querySelector(`[name=motor][value=${motorActivo}]`).checked = true;
      $('motor-detalle').textContent = t('cambioOcupado');
      return;
    }
  });
}
// La cuenta se gestiona en Claude Code. El chat y el modo agente usan la misma sesión.
let claude = null;
let relojClaude = null;
let revisionClaude = 0;
const claudeListo = () => Boolean(claude?.instalado && claude.sesion);
async function mirarClaude() {
  clearTimeout(relojClaude);
  const revision = ++revisionClaude;
  const estado = await window.asistente.claude('estado').catch(() => ({ error: true }));
  if (revision !== revisionClaude) return;
  claude = estado;
  if (!estado.error) inicio.hayClaude = estado.instalado;
  pintarModo();
  pintarModelos();
  if (!claudeListo() && !estado.error && !$('ajustes').hidden && !chat.hidden) relojClaude = setTimeout(mirarClaude, 3000);
}
function pasoClaude([titulo, detalle, accion], que) {
  const fila = crear('div', 'paso-claude');
  const texto = crear('span', '');
  texto.append(crear('b', '', titulo), crear('small', '', detalle));
  fila.append(texto);
  if (!accion) return fila;
  const b = crear('button', 'principal', accion);
  b.type = 'button';
  b.addEventListener('click', async () => {
    b.disabled = true;
    if (!que) { await mirarClaude(); return; }
    clearTimeout(relojClaude);
    const revision = ++revisionClaude;
    texto.lastElementChild.textContent = t('claudeEspera');
    const abierto = await window.asistente.claude(que).catch(() => false);
    if (revision !== revisionClaude) return;
    if (!abierto) { claude = { error: true }; pintarModelos(); return; }
    relojClaude = setTimeout(mirarClaude, 4000);
  });
  fila.append(b);
  return fila;
}
function estadoCuenta() {
  if (!claude) return pasoClaude([t('claudeMira'), t('claudePrivado')]);
  if (claude.error) return pasoClaude(t('claudeError'));
  if (!claude.instalado) return pasoClaude(t('claudeFalta'), 'instalar');
  if (!claude.sesion) return pasoClaude(t('claudeEntra'), 'entrar');
  const plan = claude.plan ? claude.plan[0].toUpperCase() + claude.plan.slice(1) : '';
  return pasoClaude([plan ? t('claudeListo', plan) : t('claudeConectado'), t('claudePrivado')]);
}
function pintarModelos() {
  $('cuenta-claude').hidden = $('permiso-total').closest('label').hidden = local;
  if (local) { $('empezar').disabled = false; return; }
  $('claude').replaceChildren(estadoCuenta());
  $('empezar').disabled = !claudeListo();
  $('modelos').hidden = !claudeListo();
  if (!claudeListo()) {
    $('modelos').replaceChildren();
    return;
  }
  $('modelos').replaceChildren(...inicio.modelos.map(({ id }) => {
    const [nombre, detalle] = t('modelos')[id];
    const fila = document.createElement('label');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'modelo';
    radio.value = id;
    radio.checked = id === modelo;
    radio.addEventListener('change', async () => { mostrar(await window.asistente.modelo(id)); });
    const texto = document.createElement('span');
    texto.append(nombre, crear('small', '', detalle));
    fila.append(radio, texto);
    return fila;
  }));
}

function traducir(id) {
  ponerIdioma(id);
  const nombre = inicio.avatar.nombre;
  $('nombre').textContent = nombre;
  pintarModo();
  entrada.setAttribute('aria-label', local ? t('pideLocal') : t('pide'));
  $('t-motor').textContent = t('motor');
  $('t-local').textContent = t('local');
  $('t-con-claude').textContent = t('conClaude');
  $('motor-detalle').textContent = t(local ? 'detalleLocal' : 'detalleClaude');
  pintarApps();
  for (const [e, clave] of [['si', 'si'], ['no', 'no'], ['todo', 'todo'], ['t-personaje', 'personaje'], ['t-cuenta-claude', 'cuentaClaude'], ['t-idioma', 'idioma'], ['t-manos', 'manos'], ['t-tema', 'tema'], ['t-claro', 'claro'], ['t-oscuro', 'oscuro'],
    ['t-total', 'total'], ['t-total-detalle', 'totalDetalle'], ['t-sonidos', 'sonidos'], ['t-arranque', 'arranque'], ['t-arranque-detalle', 'arranqueDetalle']]) $(e).textContent = t(clave);
  const sinSonidos = inicio.avatar.sonidos === false;
  $('sonidos').disabled = sinSonidos;
  $('sonidos').checked = !sinSonidos && inicio.sonidos;
  $('t-sonidos-detalle').textContent = sinSonidos ? t('sinSonidosDetalle', nombre) : t('sonidosDetalle');
  $('t-manos-detalle').textContent = t(local ? 'manosLocal' : 'manosDetalle', llamada());
  $('t-intro').textContent = t('intro', nombre);
  $('t-intro-detalle').textContent = t(local ? 'holaLocal' : 'introDetalle');
  $('empezar').textContent = t('empezar');
  pintarDescarga();
  for (const [e, texto] of [['enviar', t('enviar')], ['hablar', inicio.oido === 'falta' ? t('faltaVoz') : t('hablar')], ['cerrar-chat', t('cerrar')], ['salir', t('salir')], ['ajustes-boton', t('ajustes')], ['parar', `${t('parar')}${inicio.atajoParar ? ` (${inicio.atajoParar})` : ''}`]]) {
    $(e).title = texto;
    $(e).setAttribute('aria-label', texto);
  }
  $('escena').setAttribute('aria-label', t('escena'));
  document.querySelector(`[name="idioma"][value="${id}"]`).checked = true;
  mandos.traducir(modelo);
  pintarPersonajes();
  pintarModelos();
  pintarAtajos();
  pintarEstado();
  if (!empezado && mensajes.children.length) bienvenida();
}
for (const r of document.querySelectorAll('[name="idioma"]')) r.addEventListener('change', async () => mostrar(await window.asistente.idioma(r.value)));

// Primero lo que le has enseñado tú; después, lo de siempre.
function pintarAtajos() {
  const atajos = local ? t('atajosLocal') : [...rutinas.map((n) => ['rutina', n, n]), ...t('atajos')];
  $('atajos').replaceChildren(...atajos.map(([dibujo, nombre, orden]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.append(icono(dibujo), nombre);
    b.addEventListener('click', () => mandar(orden));
    return b;
  }));
}

document.querySelector(`[name="tema"][value="${inicio.tema}"]`).checked = true;
for (const radio of document.querySelectorAll('[name="tema"]')) {
  radio.addEventListener('change', () => {
    document.documentElement.dataset.tema = radio.value;
    window.asistente.preferencia('tema', radio.value);
  });
}
$('permiso-total').checked = inicio.permisoTotal;
$('permiso-total').addEventListener('change', (e) => window.asistente.preferencia('permisoTotal', e.target.checked));
$('sonidos').addEventListener('change', (e) => {
  inicio.sonidos = e.target.checked;
  sonidos.activar(e.target.checked);
  window.asistente.preferencia('sonidos', e.target.checked);
  sonidos.sonar('feliz');
});
$('arranque').checked = inicio.arranque;
$('arranque').addEventListener('change', (e) => window.asistente.preferencia('arranque', e.target.checked));

$('empezar').addEventListener('click', () => {
  if (!primeraVez || (!local && !claudeListo())) return;
  primeraVez = false;
  window.asistente.preferencia('bienvenida', true);
  abrirAjustes(false);
  sonidos.sonar('bienvenida');
  if (!empezado) bienvenida();
  entrada.focus();
});

function abrirAjustes(si) {
  if (primeraVez) si = true;
  $('intro').hidden = $('empezar').hidden = !primeraVez;
  $('ajustes').classList.toggle('primera', primeraVez);
  $('ajustes').hidden = !si;
  $('ajustes-boton').setAttribute('aria-expanded', String(si));
  if (si && !chat.hidden && !local) mirarClaude();
  else { clearTimeout(relojClaude); revisionClaude++; }
}
$('ajustes-boton').addEventListener('click', () => abrirAjustes($('ajustes').hidden));
$('cerrar-chat').addEventListener('click', ocultarChat);
$('salir').addEventListener('click', () => window.asistente.salir());
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if ($('ajustes').hidden || primeraVez) ocultarChat();
  else { abrirAjustes(false); $('ajustes-boton').focus(); }
});
window.asistente.alAbrirChat(() => abrirChat());

traducir(inicio.idioma);
if (agente && inicio.conversacion.length) cargarConversacion(inicio.conversacion);
if (inicio.abrir || primeraVez || cambioDeModo) abrirChat(false);
if (cambioDeModo) abrirAjustes(true);
personaje.cargar().then((puesto) => puesto && !cambioDeModo && sonidos.sonar('inicio')).catch((e) => {
  console.error(e);
  abrirChat();
  decir(t('falloModelo', e.message), 'error');
});
