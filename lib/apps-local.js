// Apertura y cierre en el modo local. Los destinos proceden del catálogo de Windows y juegos.
// El texto del usuario solo sirve para elegir una entrada, nunca como ruta, URL o argumento.
'use strict';
const path = require('node:path').win32;
const { normalizar, puntuar } = require('./ordenes');
const { ALIAS } = require('./catalogo');
const { juegoDe } = require('./juegos');
const { esAjena } = require('./lanzador');

const clave = (texto) => normalizar(texto || '').replace(/\.exe$/i, '').replace(/[™®©]/g, '')
  .replace(/[^\p{L}\p{N}+#]+/gu, ' ').trim().replace(/(?: \d{2} ?bit| x(?:86|64))$/, '');
const alias = new Map();
for (const [base, variantes] of Object.entries(ALIAS)) {
  const nombre = alias.get(base) || base;
  for (const variante of [base, ...variantes]) if (!alias.has(variante)) alias.set(variante, nombre);
}
for (const [base, variantes] of Object.entries({
  brave: ['brepe', 'break', 'br', 'breip', 'breiv', 'breib', 'breive', 'breif', 'brei', 'brey'],
  discord: ['discort', 'discor', 'diskord', 'dis cord', 'discord app'],
  spotify: ['spotify music', 'espoti', 'espotifai', 'spotifai', 'spotifay', 'espoti fai', 'espotify', 'spot ify', 'spoti fai'],
  steam: ['estim', 'stim', 'esteam', 'steam client bootstrapper', 'steamwebhelper'],
  'bloc de notas': ['block de notas', 'blog de notas', 'bloc', 'notas', 'notepad', 'windows notepad'],
  calculadora: ['calc', 'calculator', 'calculatorapp', 'windows calculator', 'calculadora de windows'],
  'explorador de archivos': ['explorador', 'explorer', 'file explorer', 'windows explorer', 'explorador de windows'],
  'visual studio code': ['vscode', 'code', 'vs code'],
  'epic games launcher': ['epic', 'epic games', 'epicgameslauncher'],
  'administrador de tareas': ['taskmgr', 'task manager'],
  'panel de control': ['control panel', 'control'],
  'simbolo del sistema': ['cmd', 'command prompt'],
  'configuracion': ['systemsettings', 'settings', 'ajustes', 'configuracion de windows'],
  recortes: ['snippingtool', 'snipping tool', 'herramienta de recortes', 'herramienta recortes'],
  obs: ['obs studio', 'obs64', 'obs studio 64bit'],
  blender: ['blender launcher', 'blender foundation'],
  whatsapp: ['whats app', 'wasap', 'guatsapp', 'whatsapp desktop'],
  chrome: ['google chrome', 'chrome', 'crome', 'google crom', 'crom'],
  edge: ['msedge', 'microsoft edge'], firefox: ['mozilla firefox'],
  'paint': ['mspaint', 'microsoft paint'],
  'word': ['winword', 'microsoft word'],
  'powerpoint': ['powerpnt', 'power point', 'microsoft powerpoint'],
  'excel': ['microsoft excel'],
})) for (const forma of [base, ...variantes]) alias.set(clave(forma), base);

function canon(texto) {
  const n = clave(texto);
  return alias.get(n) || n;
}
// Evita confundir una variante de una aplicación con su desinstalador o su actualizador.
const excluir = /(?:^|[^a-z])(?:unins(?:tall(?:er)?|\d*)|desinstala\w*|instala(?:r|dor)|setup|install(?:er)?|update(?:r)?|actualiza\w*|repair|remove|cleanup|shutdown|logoff|taskkill|diskpart|format|msiexec|rundll32|mshta|wscript|cscript|regsvr32)(?:[^a-z]|$)/i;
const enlaceValido = /^(?:spotify:|steam:\/\/rungameid\/\d+|com\.epicgames\.launcher:\/\/apps\/[\w.%-]+\?action=launch&silent=true)$/i;

function admitida(a) {
  if (!a.nombre || excluir.test(a.nombre)) return false;
  if (a.enlace) return enlaceValido.test(a.enlace);
  if (a.ruta) return /^[a-z]:\\[^"<>|:*?]+\.exe$/i.test(a.ruta) && !excluir.test(path.basename(a.ruta));
  return typeof a.id === 'string' && a.id.length > 0 && !/["\r\n]/.test(a.id);
}

function comparar(buscado, candidato) {
  if (!candidato) return 0;
  if (buscado === candidato) return 100;
  if (buscado.replace(/ /g, '') === candidato.replace(/ /g, '')) return 99;
  // Los números de las versiones suelen figurar en los accesos de Blender, Python, etc.
  if (candidato.startsWith(buscado + ' ') && /^\d+ \d+(?: \d+)*(?: lts)?$/.test(candidato.slice(buscado.length + 1))) return 95;
  return puntuar(buscado, candidato);
}

function candidatos(busqueda, lista) {
  let mejor = 0;
  const finalistas = new Map();
  for (const app of lista) {
    const puntos = Math.max(...app.nombres.map(n => comparar(busqueda, n)));
    if (!puntos || puntos < mejor) continue;
    if (puntos > mejor) { mejor = puntos; finalistas.clear(); }
    if (!finalistas.has(app.clave)) finalistas.set(app.clave, app);
  }
  const opciones = [...finalistas.values()];
  if (opciones.length > 1) return { estado: 'ambiguo', opciones: opciones.slice(0, 5).map(x => x.nombre) };
  return { elegido: opciones[0], puntos: mejor };
}

// Solo se aceptan ejecutables locales que el usuario haya elegido en el selector de Windows.
function entradaManual(ruta, apodo) {
  if (typeof ruta !== 'string' || typeof apodo !== 'string') return null;
  const nombre = apodo.trim().replace(/\s+/g, ' ') || path.basename(ruta, path.extname(ruta));
  const id = canon(nombre);
  if (!id || nombre.length > 80 || /[\\/:;"|<>*?\r\n]/.test(nombre) || !admitida({ nombre, ruta })) return null;
  return { nombre, ruta, clave: id, nombres: [id] };
}

function crearAppsLocales(sistema, propias = () => []) {
  let lista = null, juegos = [], pendiente = null, actualizada = 0;
  const esperar = sistema.esperar || ((ms) => new Promise(r => setTimeout(r, ms)));
  function incorporar(apps) {
    for (const a of apps) {
      if (!admitida(a)) continue;
      const id = canon(a.nombre);
      if (!id || lista.has(id)) continue;
      lista.set(id, { ...a, clave: id, nombres: [id] });
    }
  }
  const instalada = (buscado) => lista.has(buscado)
    ? { elegido: lista.get(buscado), puntos: 100 } : candidatos(buscado, lista.values());
  async function actualizar() {
    const [inicio, instalados, extras] = await Promise.all([
      sistema.pedir('apps').catch(() => []),
      sistema.juegos?.().catch(() => []) || [],
      sistema.pedir('apps-local', { modo: 'catalogo' }).catch(() => []),
    ]);
    juegos = instalados.filter(admitida);
    // Si el mismo programa aparece en varias fuentes, se prefiere el lanzador oficial.
    lista = new Map();
    incorporar([...juegos, ...inicio, ...extras]);
    actualizada = Date.now();
  }
  const precargar = (renovar = false) => {
    if (pendiente) return pendiente;
    if (lista && !renovar && Date.now() - actualizada < 60000) return Promise.resolve();
    pendiente = actualizar().finally(() => { pendiente = null; });
    return pendiente;
  };

  const abiertas = async (buscado) => {
    const explorador = buscado === 'explorador de archivos';
    const ventanas = explorador ? await sistema.pedir('apps-local', { modo: 'explorador' }) : await sistema.pedir('ventanas');
    return ventanas.filter(v => esAjena(v, sistema.pid) && v.id && v.pid && v.proceso &&
      !/^(?:textinputhost|shellexperiencehost|startmenuexperiencehost|searchhost|lockapp|dwm|winlogon|csrss|system)$/i.test(v.proceso)
      && (explorador || v.proceso.toLowerCase() !== 'explorer'));
  };
  function agrupar(ventanas, manuales) {
    const grupos = new Map();
    const rutas = new Map();
    for (const a of lista.values()) if (a.ruta) rutas.set(a.ruta.toLowerCase(), a.nombre);
    for (const a of manuales) rutas.set(a.ruta.toLowerCase(), a.nombre);
    for (const v of ventanas) {
      const tienda = v.proceso === 'ApplicationFrameHost';
      const carpeta = v.proceso.toLowerCase() === 'explorer';
      const juego = juegoDe(v.ruta, juegos)?.nombre;
      const acceso = v.ruta && rutas.get(v.ruta.toLowerCase());
      // No se usan los títulos del navegador, documentos ni pestañas como nombre de programa.
      const nombre = tienda ? v.titulo : carpeta ? 'Explorador de archivos' : juego || v.descripcion || acceso || v.proceso;
      const id = tienda ? canon(nombre) : (v.ruta || v.proceso).toLowerCase();
      const nombres = (tienda ? [nombre] : [nombre, v.proceso, v.descripcion, acceso]).filter(Boolean).map(canon);
      if (!grupos.has(id)) grupos.set(id, { nombre, clave: id, nombres, ventanas: [] });
      grupos.get(id).ventanas.push(v);
    }
    return [...grupos.values()];
  }
  const mismas = (a, b) => a.id === b.id && a.pid === b.pid && a.proceso === b.proceso && a.ruta === b.ruta
    && (a.proceso !== 'ApplicationFrameHost' || a.titulo === b.titulo);

  async function iniciar(a) {
    if (a.enlace) await sistema.abrirEnlace(a.enlace);
    else if (a.ruta) await sistema.abrirRuta(a.ruta);
    else await sistema.lanzar(a.id);
    return { estado: 'abriendo', nombre: a.nombre };
  }
  async function cerrarGrupo(grupo, buscado, vigente) {
    // No reutilizar una selección antigua si la ventana ya pertenece a otro proceso.
    const actuales = await abiertas(buscado);
    const objetivo = grupo.ventanas.filter(v => actuales.some(x => mismas(v, x)));
    const nombre = grupo.nombre;
    if (!objetivo.length) return { estado: 'noAbierta', nombre };
    for (const v of objetivo) {
      if (!vigente()) return { estado: 'cancelada' };
      await sistema.pedir('cerrar', { ventana: v.id, pid: v.pid });
    }
    for (let intento = 0; intento < 9; intento++) {
      await esperar(intento < 2 ? 80 : 160);
      const nuevas = await abiertas(buscado);
      if (!objetivo.some(v => nuevas.some(x => mismas(v, x)))) return { estado: 'cerrada', nombre, cantidad: objetivo.length };
    }
    // La aplicación puede estar preguntando si se quieren guardar cambios.
    return { estado: 'pendiente', nombre };
  }

  async function resolver(nombre, abrir, vigente = () => true) {
    if (typeof nombre !== 'string' || !nombre.trim() || nombre.length > 128 || /[\\/:;"|<>*?\r\n]|(?:^|\s)--?\w/.test(nombre)) {
      return { estado: 'noEncontrada', nombre };
    }
    const buscado = canon(nombre);
    if (!buscado) return { estado: 'noEncontrada', nombre };
    const habiaLista = lista && Date.now() - actualizada < 60000;
    await precargar();
    const manuales = propias();
    const manual = manuales.find(a => a.clave === buscado);
    const grupos = agrupar(await abiertas(buscado), manuales);
    if (!vigente()) return { estado: 'cancelada' };
    const activa = candidatos(buscado, manual ? grupos.filter(g => g.clave === manual.ruta.toLowerCase()) : grupos);
    if (!abrir) {
      if (activa.estado) return { ...activa, nombre };
      const grupo = activa.elegido;
      if (!grupo) return { estado: 'noAbierta', nombre };
      const confirmar = () => cerrarGrupo(grupo, buscado, vigente);
      if (grupo.ventanas.length > 1 || activa.puntos < 95) {
        return { estado: 'confirmar', cantidad: grupo.ventanas.length, nombre: grupo.nombre, confirmar };
      }
      return confirmar();
    }
    if (activa.elegido && activa.puntos >= 99) {
      const v = activa.elegido.ventanas[0];
      if (await sistema.pedir('enfocar', { ventana: v.id })) return { estado: 'abierta', nombre: activa.elegido.nombre };
    }
    if (manual) return iniciar(manual);
    if (habiaLista && !lista.has(buscado)) {
      // Puede haberse instalado hace unos segundos, incluso con un nombre parecido al de otra.
      await precargar(true);
    }
    let encontrada = instalada(buscado);
    if (!encontrada.estado && (!encontrada.elegido || encontrada.puntos < 95)) {
      incorporar(await sistema.pedir('apps-local', { modo: 'instaladas' }).catch(() => []));
      encontrada = instalada(buscado);
    }
    if (!vigente()) return { estado: 'cancelada' };
    if (encontrada.estado) return { ...encontrada, nombre };
    const a = encontrada.elegido;
    if (!a) return { estado: 'noEncontrada', nombre };
    if (encontrada.puntos < 95 || a.portatil || a.verificar) {
      return { estado: 'confirmar', cantidad: 0, nombre: a.nombre, confirmar: () => iniciar(a) };
    }
    return iniciar(a);
  }

  return { precargar, abrir: (nombre, vigente) => resolver(nombre, true, vigente), cerrar: (nombre, vigente) => resolver(nombre, false, vigente) };
}

module.exports = { crearAppsLocales, entradaManual };
