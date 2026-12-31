// Claude interpreta cada petición. Aquí se validan y ejecutan sus acciones en Windows.
'use strict';
const { esParar, esSiATodo, respuestaSiNo, permisoDeVentana, normalizar, limpiar, puntuar, mejorCoincidencia } = require('./ordenes');
const { NAVEGADORES, SITIOS, BUSCADORES, CARPETAS } = require('./catalogo');
const { crearTextos } = require('./textos');
const { crearMemoria } = require('./memoria');
const { juegoDe } = require('./juegos');
const { contextoDeVoz } = require('./instrucciones');
// Se lanzan a la vez; el resto va en orden, uno tras otro.
const A_LA_VEZ = new Set(['abrir', 'spotify', 'buscar']);
const MAX_HISTORIAL = 16;
const DOMINIO = /^(?:https?:\/\/)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/\S*)?$/;

function crearAsistente(sistema, ia, memoria = crearMemoria()) {
  if (!ia || typeof ia.pensar !== 'function') throw new Error('Se necesita Claude Code para usar el asistente.');
  const idioma = () => (memoria.ajuste('idioma') === 'en' ? 'en' : 'es');
  const t = crearTextos(idioma);
  let apps = null;
  let juegos = [];
  let navegadorReciente = null; // { id, hasta }: tras «abre Brave», «entra a YouTube» va a Brave.
  const preguntas = []; // Confirmaciones que esperan un sí o un no, en orden.
  const historial = [];
  let contador = 0;
  const permisos = [];  // Peticiones de la IA que esperan la decisión del usuario.
  let siATodo = false;  // Solo vale para la tarea en curso.
  let trabajando = false;
  let corrigiendo = false; // El siguiente mensaje ha interrumpido al anterior.

  // Con permiso total nada se pregunta: se hace, y se dice qué se ha hecho.
  const total = () => memoria.ajuste('permisoTotal') === true;
  const di = (texto, extra = {}) => ({ texto, ...extra });
  const mal = (texto) => di(texto, { error: true });
  const preguntar = (texto, hacer, resumen) => ({ texto, confirmar: true, hacer, resumen });
  const reloj = (f) => f.toLocaleTimeString(idioma(), { hour: 'numeric', minute: '2-digit' });

  async function listaApps(renovar) {
    if (!apps || renovar) {
      const [deWindows, deJuegos] = await Promise.all([sistema.pedir('apps'), sistema.juegos?.().catch(() => []) || []]);
      juegos = deJuegos;
      const suyos = new Set(juegos.map((j) => normalizar(j.nombre).replace(/[^a-z0-9]/g, '')));
      apps = [...juegos, ...deWindows.filter((a) => a.nombre && !/uninstall|desinstalar/i.test(a.nombre) && !suyos.has(normalizar(a.nombre).replace(/[^a-z0-9]/g, '')))];
    }
    return apps;
  }

  // La IA quiere hacer algo delicado: se muestra y se espera. Sin respuesta en 5 minutos, es no.
  function pedirPermiso({ titulo, detalle, conTodo, grave }) {
    if ((conTodo && siATodo) || (total() && !grave)) return Promise.resolve(true);
    return new Promise((resolve) => {
      const p = { titulo, detalle, conTodo };
      p.cerrar = (si) => {
        clearTimeout(p.reloj);
        const i = permisos.indexOf(p);
        if (i < 0) return;
        permisos.splice(i, 1);
        resolve(si);
        sistema.avisar?.({ tipo: 'permiso', peticion: verPermiso() });
      };
      p.reloj = setTimeout(() => p.cerrar(false), 300000);
      permisos.push(p);
      if (permisos.length === 1) sistema.avisar?.({ tipo: 'permiso', peticion: verPermiso() });
    });
  }
  function verPermiso() {
    const p = permisos[0];
    return p ? { titulo: p.titulo, detalle: p.detalle, conTodo: p.conTodo } : null;
  }
  function decidir(que) {
    const p = permisos[0];
    if (!p) return;
    if (que === 'todo' && p.conTodo) {
      siATodo = true;
      permisos.filter((x) => x.conTodo).forEach((x) => x.cerrar(true));
    } else {
      p.cerrar(que === 'si' || que === 'todo');
    }
  }
  function parar() {
    [...permisos].forEach((p) => p.cerrar(false));
    ia?.parar?.();
  }

  function recordar(role, content) {
    if (content) historial.push({ role, content, n: ++contador });
    if (historial.length > MAX_HISTORIAL) historial.splice(0, historial.length - MAX_HISTORIAL);
  }

  // Reúne los resultados. «habla» es lo que dice; «pasos», lo que ha hecho de verdad.
  // Las preguntas se hacen de una en una.
  function juntar(resultados, habla = '', gesto = undefined) {
    const pasos = [];
    const r = {};
    for (const x of resultados) {
      if (x.confirmar) { preguntas.push(x); continue; }
      if (x.texto) pasos.push({ texto: x.texto, error: x.error, icono: x.icono, tarjeta: x.tarjeta });
      for (const k of ['error', 'modelo', 'bailar', 'idioma', 'personaje']) if (x[k]) r[k] = x[k];
    }
    if (preguntas.length) {
      r.confirmar = true;
      r.pregunta = preguntas[0].texto;
    }
    if (gesto) r.gesto = gesto;
    const texto = [habla, ...pasos.map((p) => p.texto), r.pregunta].filter(Boolean).join('\n');
    return { texto, habla, pasos, ...r };
  }

  // ---------- Programas y webs ----------
  const reciente = () => (navegadorReciente && navegadorReciente.hasta > sistema.ahora().getTime() ? navegadorReciente.id : null);

  async function abrirWeb(url, navegador = reciente()) {
    if (navegador && await sistema.pedir('web', { navegador, url })) return navegador;
    await sistema.abrirEnlace(url);
    return null;
  }

  async function abrirApp(app) {
    if (app.enlace) await sistema.abrirEnlace(app.enlace);
    else await sistema.lanzar(app.id);
    const id = NAVEGADORES[normalizar(app.nombre)];
    if (id) navegadorReciente = { id, hasta: sistema.ahora().getTime() + 600000 };
    return di(t('abriendo', { x: app.nombre }));
  }

  // «escrito» es el mensaje del usuario: una dirección web solo se abre si aparece en él.
  async function abrir({ nombre, navegador }, escrito) {
    const n = normalizar(nombre);
    const web = async (url) => {
      const en = await abrirWeb(url, navegador);
      return di(en ? t('abriendoEn', { x: nombre, nav: { msedge: 'Edge' }[en] || en[0].toUpperCase() + en.slice(1) }) : t('abriendo', { x: nombre }));
    };
    if (/^(?:navegador|internet|browser)$/.test(n)) return web(SITIOS.google);
    if (!navegador) {
      if (Object.hasOwn(CARPETAS, n)) {
        await sistema.abrirCarpeta(CARPETAS[n]);
        return di(t('abriendoCarpeta', { x: nombre }), { icono: 'carpeta' });
      }
      let r = mejorCoincidencia(nombre, await listaApps(), (a) => a.nombre);
      // Puede ser un programa instalado después de arrancar.
      if (!r && !Object.hasOwn(SITIOS, n)) r = mejorCoincidencia(nombre, await listaApps(true), (a) => a.nombre);
      if (r && (r.puntos === 100 || (r.puntos >= 60 && !Object.hasOwn(SITIOS, n)))) return abrirApp(r.elemento);
      if (!Object.hasOwn(SITIOS, n) && !(DOMINIO.test(n) && normalizar(escrito).includes(n))) {
        if (r) return preguntar(t('quisoDecir', { x: nombre, y: r.nombre }), () => abrirApp(r.elemento), t('pregunteAbrir', { y: r.nombre }));
        return mal(t('noEncuentro', { x: nombre }));
      }
    }
    if (Object.hasOwn(SITIOS, n)) return web(SITIOS[n]);
    if (DOMINIO.test(n) && normalizar(escrito).includes(n)) return web(/^https?:/.test(n) ? nombre : `https://${nombre}`);
    return buscar({ consulta: nombre, sitio: 'google', navegador });
  }

  async function buscar({ consulta, sitio = 'google', navegador }) {
    const url = BUSCADORES[sitio].replace('{idioma}', idioma()).replace('{q}', encodeURIComponent(consulta));
    await abrirWeb(url, navegador);
    const nombre = { imagenes: 'Google', images: 'Google', internet: 'Google', 'la web': 'Google', 'the web': 'Google', youtube: 'YouTube' }[sitio]
      || sitio.replace(/(^| )[a-z]/g, (c) => c.toUpperCase());
    return di(t('buscando', { x: consulta, y: nombre }));
  }

  // ---------- Ventanas ----------
  // El título solo cuenta en las apps de la Tienda: si no, «cierra Discord»
  // podría cerrar el navegador por tener una pestaña con ese nombre.
  const nombresDe = (v) => (v.proceso === 'ApplicationFrameHost' ? [v.titulo] : [v.proceso, v.descripcion, juegoDe(v.ruta, juegos)?.nombre || '']);
  const nombreDe = (v) => (v.proceso === 'ApplicationFrameHost' ? v.titulo : juegoDe(v.ruta, juegos)?.nombre || v.descripcion || v.titulo);

  // Llegan de delante hacia atrás: la primera es la que el usuario estaba usando.
  async function ventanasAbiertas() {
    return (await sistema.pedir('ventanas')).filter((v) => v.pid !== sistema.pid && v.proceso !== 'TextInputHost' && v.proceso !== 'explorer');
  }

  // Nombres de programas abiertos, sin títulos salvo que coincidan con una app instalada.
  async function programasAbiertos() {
    const instaladas = new Set((await listaApps()).map((a) => a.nombre));
    const nombres = (await ventanasAbiertas()).map((v) =>
      (v.proceso === 'ApplicationFrameHost' ? (instaladas.has(v.titulo) ? v.titulo : '') : v.descripcion || v.proceso));
    return [...new Set(nombres.filter(Boolean))];
  }

  const comparar = (ventanas, buscado) => ventanas.map((v) => ({ v, puntos: Math.max(...nombresDe(v).map((x) => puntuar(buscado, x || ''))) }));

  async function cerrarVentanas(grupo) {
    for (const v of grupo) await sistema.pedir('cerrar', { ventana: v.id, pid: v.pid });
    let quedan = grupo;
    for (let i = 0; i < 8 && quedan.length; i++) {
      await sistema.esperar(150);
      const ids = new Set((await sistema.pedir('ventanas')).map((v) => v.id));
      quedan = grupo.filter((v) => ids.has(v.id));
    }
    if (quedan.length) return mal(t('sigueAbierta'));
    return di(grupo.length === 1 ? t('cerrado', { x: nombreDe(grupo[0]) }) : t('cerradas', { n: grupo.length }));
  }
  function preguntarCierre(grupo, nombre) {
    const lineas = grupo.slice(0, 4).map((v) => `• ${v.titulo}`);
    if (grupo.length > 4) lineas.push(t('yMas', { n: grupo.length - 4 }));
    return preguntar([grupo.length === 1 ? t('cerrarUna') : t('cerrarVarias', { n: grupo.length }), ...lineas].join('\n'), () => cerrarVentanas(grupo), t('pregunteCerrar', { x: nombre }));
  }

  async function cerrar(nombre, escrito) {
    const ventanas = await ventanasAbiertas();
    let con = comparar(ventanas, nombre);
    if (!con.some((x) => x.puntos)) {
      // La IA puede escribir mal el nombre: se busca el programa en la frase del usuario.
      const palabras = normalizar(escrito).split(/[^\p{L}\p{N}]+/u).filter((p) => p.length >= 4);
      // Al buscar el nombre de otra aplicación, mencionar un navegador no autoriza cerrarlo.
      con = palabras.filter(p => !Object.hasOwn(NAVEGADORES, p)).map((p) => comparar(ventanas, p)).find((c) => c.some((x) => x.puntos === 100)) || con;
    }
    const mejor = Math.max(0, ...con.map((x) => x.puntos));
    if (!mejor) return mal(t('sinVentana', { x: nombre }));
    // Todas las ventanas del mismo programa que la mejor coincidencia.
    const primera = con.find((x) => x.puntos === mejor).v;
    const grupo = con.filter((x) => x.puntos === mejor && x.v.proceso === primera.proceso).map((x) => x.v);
    // Cerrar así equivale a pulsar la X: si hay algo sin guardar, el programa avisa.
    // Solo se pregunta si hay varias ventanas o el nombre no estaba claro.
    return grupo.length === 1 && mejor >= 80 ? cerrarVentanas(grupo) : preguntarCierre(grupo, nombre);
  }

  // ---------- Sonido y música ----------
  const decirVolumen = (v) => di(t(v.silencio ? 'silenciado' : 'volumen', { v: v.valor }), { tarjeta: { tipo: 'volumen', valor: v.valor, silencio: v.silencio } });

  async function musica(consulta) {
    const r = await sistema.pedir('spotify', { consulta });
    if (r.estado === 'falta') {
      await buscar({ consulta, sitio: 'youtube' });
      return di(t('sinSpotify', { x: consulta }));
    }
    if (r.estado === 'suena' && r.cambio) {
      return di(t(r.artista ? 'suena' : 'suenaSolo', { x: r.titulo, y: r.artista }), { tarjeta: { tipo: 'musica', titulo: r.titulo, artista: r.artista } });
    }
    // Pidió la que ya estaba sonando.
    if (r.estado === 'suena' && normalizar(consulta).includes(normalizar(r.titulo).replace(/ [-(].*$/, ''))) return di(t(r.artista ? 'suena' : 'suenaSolo', { x: r.titulo, y: r.artista }), { tarjeta: { tipo: 'musica', titulo: r.titulo, artista: r.artista } });
    if (r.estado === 'suena') return mal(t('sigueSonando', { x: r.titulo, y: consulta }));
    return mal(t('spotifyNo', { x: consulta }));
  }

  // ---------- Memoria ----------
  function crearAviso({ texto, minutos }) {
    const fecha = new Date(sistema.ahora().getTime() + minutos * 60000);
    const a = memoria.avisar(fecha, texto);
    const tarjeta = { tipo: 'temporizador', id: a.id, fin: a.fecha, texto };
    return di(t('recordare', { x: texto || t('tiempoCumplido'), cuando: decirCuando(fecha) }), { tarjeta });
  }
  function decirCuando(f) {
    const hoy = f.toDateString() === sistema.ahora().toDateString();
    return hoy ? t('aLas', { x: reloj(f) }).trim() : f.toLocaleString(idioma(), { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
  }
  function verAvisos() {
    const lista = memoria.avisos();
    if (!lista.length) return di(t('sinAvisos'));
    return di([t('avisos'), ...lista.map((a) => `• ${decirCuando(new Date(a.fecha))}: ${a.texto || t('tiempoCumplido')}`)].join('\n'));
  }
  function verNotas() {
    const lista = memoria.notas();
    return di(lista.length ? [t('notas'), ...lista.map((n, i) => `${i + 1}. ${n}`)].join('\n') : t('sinNotas'));
  }
  const claveRutina = (x) => normalizar(limpiar(x)).replace(/[^\p{L}\p{N} ]/gu, '').trim();
  function rutinaDe(texto) {
    const n = claveRutina(texto);
    return memoria.rutina(n) || memoria.rutina(n.replace(/^(?:activa|pon|ejecuta|inicia|activate|run|start|turn on) (?:el |la |the )?(?:rutina |routine )?/, ''));
  }

  async function ejecutar(o, escrito) {
    switch (o.tipo) {
      case 'bailar': return di('', { bailar: true });
      case 'idioma':
        memoria.ajustar('idioma', o.id);
        return di(t('idioma'), { idioma: o.id });
      case 'personaje': {
        const r = sistema.personaje?.(o.id);
        return r ? di(r.texto, { personaje: r.personaje, gesto: r.gesto }) : mal(t('noEntiendo', { x: 'modo juego' }));
      }
      case 'modelo':
        if (!ia?.cambiar) return mal(t('modeloNo'));
        ia.cambiar(o.id);
        return di(t('modelo', { x: ia.nombre() }), { modelo: o.id });

      case 'ver-volumen': return decirVolumen(await sistema.pedir('volumen'));
      case 'volumen': return decirVolumen(await sistema.pedir('volumen', { valor: o.valor, silencio: false }));
      case 'silencio': return decirVolumen(await sistema.pedir('volumen', { silencio: o.valor }));
      case 'cambiar-volumen': {
        const actual = await sistema.pedir('volumen');
        const valor = Math.max(0, Math.min(100, actual.valor + o.valor));
        return decirVolumen(await sistema.pedir('volumen', o.valor > 0 ? { valor, silencio: false } : { valor }));
      }
      case 'medio': {
        const r = await sistema.pedir('medio', { medio: o.accion });
        if (!r.hay) return mal(t('sinReproductor'));
        return r.hecho ? di(t(o.accion)) : mal(t('medioNo'));
      }
      case 'spotify': return musica(o.consulta);

      case 'abrir': return abrir(o, escrito);
      case 'cerrar': return cerrar(o.nombre, escrito);
      case 'buscar': return buscar(o);
      case 'ajustes': await sistema.abrirEnlace(`ms-settings:${o.pagina}`); return di(t('abriendoAjustes'));
      case 'recordar': return crearAviso(o);
      case 'recordatorios': return verAvisos();
      case 'nota': memoria.anotar(o.texto); return di(t('nota'));
      case 'notas': return verNotas();
      case 'rutina': {
        const clave = claveRutina(o.nombre);
        if (!clave) return mal(t('noEntiendoIA'));
        memoria.aprender(clave, o.nombre, o.pasos);
        return di(t('rutina', { x: o.nombre, y: o.pasos }));
      }
      case 'rutinas': {
        const lista = memoria.rutinas();
        return di(lista.length ? [t('rutinas'), ...lista.map((r) => `• «${r.nombre}»: ${r.pasos}`)].join('\n') : t('sinRutinas'));
      }
      case 'olvidar': return memoria.olvidar(claveRutina(o.nombre)) ? di(t('olvidada', { x: o.nombre })) : mal(t('olvidadaNo', { x: o.nombre }));
      default: return mal(t('noEntiendo', { x: limpiar(escrito).slice(0, 60) }));
    }
  }

  const ICONOS = {
    abrir: 'abrir', cerrar: 'cerrar', buscar: 'buscar', spotify: 'musica', medio: 'musica',
    volumen: 'volumen', 'cambiar-volumen': 'volumen', 'ver-volumen': 'volumen', silencio: 'volumen',
    recordar: 'reloj', recordatorios: 'reloj', nota: 'nota', notas: 'nota', rutina: 'rutina', rutinas: 'rutina', olvidar: 'rutina',
  };

  async function intentar(hacer) {
    try {
      const r = await hacer();
      return r?.confirmar && total() ? await intentar(r.hacer) : r;
    } catch (e) {
      return mal(t('error', { x: e.message }));
    }
  }

  function crearEjecutor(texto) {
    const resultados = [];
    let cola = Promise.resolve();
    let esperar = false;
    function agregar(o) {
      const hacer = async () => {
        const r = await intentar(() => ejecutar(o, texto));
        return { ...r, icono: r.icono || ICONOS[o.tipo] };
      };
      if (A_LA_VEZ.has(o.tipo)) resultados.push(hacer());
      else resultados.push(cola = cola.then(hacer));
    }
    return {
      recibir(o) {
        // Estos cambios reinician Claude. Solo se aplican si la respuesta termina bien.
        if (['modelo', 'personaje', 'salir', 'ocultar'].includes(o.tipo)) esperar = true;
        if (!esperar) agregar(o);
      },
      terminar(ordenes = []) {
        ordenes.slice(resultados.length).forEach(agregar);
        return Promise.all(resultados);
      },
    };
  }

  async function atender(texto, porVoz) {
    // Un atajo guardado aporta el texto de la petición. Claude decide las acciones.
    const rutina = rutinaDe(texto);
    if (rutina) texto = rutina.pasos;
    const control = !rutina && permisoDeVentana(texto, sistema.nombre);
    const ejecutor = crearEjecutor(texto);
    let plan;
    try {
      const nombres = (await listaApps()).map((a) => a.nombre.trim());
      const [v, abiertos] = await Promise.all([sistema.pedir('volumen').catch(() => null), programasAbiertos().catch(() => [])]);
      const mensaje = { role: 'user', content: texto, n: contador + 1 };
      const estado = [`programas abiertos: ${abiertos.join(', ') || 'ninguno'}`];
      if (v) estado.push(`volumen actual ${v.valor}`);
      estado.push(`ahora es ${sistema.ahora().toLocaleString('es', { dateStyle: 'full', timeStyle: 'short' })}`);
      if (sistema.carpeta) estado.push(`carpeta de trabajo: ${sistema.carpeta()}`);
      if (porVoz && !rutina) {
        mensaje.porVoz = true;
        estado.push(contextoDeVoz(texto, idioma(), nombres, abiertos));
      }
      if (control) estado.push(`control propio autorizado: usa solo la acción ${control}_asistente con objetivo vacío, sin herramientas`);
      // Las órdenes se ejecutan según van llegando, sin esperar a la respuesta completa.
      trabajando = true;
      const corrige = corrigiendo;
      corrigiendo = false;
      siATodo = false;
      try {
        plan = await ia.pensar([...historial, mensaje], nombres, estado.join('; '), control ? () => {} : ejecutor.recibir, corrige);
      } finally {
        trabajando = false;
        siATodo = false;
        [...permisos].forEach((p) => p.cerrar(false));
      }
    } catch (e) {
      const hechas = await ejecutor.terminar();
      return juntar([...hechas, mal(e.message)]);
    }
    if (plan.interrumpido) return { texto: '', habla: '', pasos: [], interrumpido: true, marca: plan.marca };
    // Nunca salir por una respuesta parcial, tarea de fondo, rutina o petición referida a otra app.
    if (control) {
      const [orden] = plan.ordenes;
      if (plan.ordenes.length !== 1 || orden.tipo !== control) return juntar([mal(t('controlNo'))]);
      return { ...juntar([], plan.respuesta || t(control), plan.gesto), [control]: true, marca: plan.marca };
    }
    const r = juntar(await ejecutor.terminar(plan.ordenes), plan.respuesta, plan.gesto);
    if (plan.archivos?.length) r.archivos = plan.archivos;
    if (!r.texto && !r.bailar) return juntar([mal(t('noEntiendoIA'))]);
    if (plan.marca) r.marca = plan.marca;
    return r;
  }

  async function contestar(texto, porVoz) {
    if (preguntas.length) {
      const si = respuestaSiNo(texto);
      if (si !== null) {
        const actual = preguntas.shift();
        return juntar([si ? await intentar(actual.hacer) : di(t('dejado'))]);
      }
      preguntas.length = 0; // Otra cosa: se descartan las preguntas y se atiende lo nuevo.
    }
    return atender(texto, porVoz);
  }

  // Se puede pedir algo nuevo sin esperar: los mensajes se atienden en orden.
  let turno = Promise.resolve();
  function responder(texto, porVoz = false) {
    if (trabajando) {
      if (esParar(texto)) { parar(); return Promise.resolve(di('')); }
      const si = permisos.length ? (esSiATodo(texto) ? 'todo' : { true: 'si', false: 'no' }[respuestaSiNo(texto)]) : null;
      if (si) { decidir(si); return Promise.resolve(di('')); }
      // Como en una conversación: lo nuevo se tiene en cuenta ya, sin esperar a que acabe.
      if (ia?.esAgente?.()) {
        corrigiendo = true;
        [...permisos].forEach((p) => p.cerrar(false));
        ia.parar('corregir');
      }
    }
    const r = turno.then(() => responderUno(texto, porVoz));
    turno = r.catch(() => {});
    return r;
  }

  async function responderUno(texto, porVoz) {
    const inicio = Date.now();
    const r = await contestar(texto, porVoz).catch((e) => juntar([mal(t('error', { x: e.message }))]));
    sistema.registrar?.({ que: 'pide', respuesta: porVoz ? 'voz' : 'teclado', herramienta: `${((Date.now() - inicio) / 1000).toFixed(1)} s${r.error ? ', con error' : ''}`, datos: texto });
    recordar('user', texto);
    // Los títulos de las ventanas no llegan a la IA: pueden contener texto de cualquier web.
    if (!r.interrumpido) recordar('assistant', preguntas.length ? r.texto.replace(preguntas[0].texto, preguntas[0].resumen) : r.texto);
    return r;
  }

  // Lo que Claude dice por su cuenta, por ejemplo cuando termina un agente.
  async function espontaneo(plan) {
    const ejecutor = crearEjecutor('');
    const r = juntar(await ejecutor.terminar(plan.ordenes), plan.respuesta, plan.gesto);
    if (plan.archivos?.length) r.archivos = plan.archivos;
    return r;
  }

  async function calentar() {
    try { await ia.calentar((await listaApps()).map((a) => a.nombre.trim())); }
    catch { /* Si no está preparado, se avisa al pedir una respuesta. */ }
  }

  return {
    responder, espontaneo, pedirPermiso, decidir, parar, calentar, idioma, texto: t,
    ocupado: () => trabajando,

    // Vuelve a un punto anterior de la conversación del agente.
    volver: async (marca, archivos) => {
      historial.length = 0;
      return ia.volver(marca, archivos, (await listaApps()).map((a) => a.nombre.trim()));
    },
    nueva() {
      const siguiente = turno.then(() => {
        historial.length = 0;
        preguntas.length = 0;
        ia.reiniciar?.();
        return { ...juntar([], t('nueva')), nueva: true };
      });
      turno = siguiente.catch(() => {});
      return siguiente;
    },
    // Solo las confirmaciones y la interrupción deben adelantarse al final del dictado.
    completa: (texto) => esParar(texto) || Boolean(rutinaDe(texto)),
    falta: (texto) => /(?:^|\s)(?:y|e|en|de|para|que|el|la|las|los|con|del|una?|abre|abreme|busca|pon|escribe|and|the|to|in|for|with|on|a|an|open|search|play|type)[.,:…]*$/.test(normalizar(texto.trim())),
    esperaConfirmacion: () => preguntas.length > 0 || permisos.length > 0,
    precargar: () => listaApps().catch(() => {}),
  };
}

module.exports = { crearAsistente };
