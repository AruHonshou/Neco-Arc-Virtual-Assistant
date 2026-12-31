// Únicamente aplicaciones y Spotify. Ningún texto del usuario se ejecuta como un comando.
'use strict';
const { crearTextos } = require('./textos');
const { respuestaSiNo, esParar } = require('./ordenes');
const { interpretarLocal } = require('./ordenes-local');
const { crearAppsLocales, entradaManual } = require('./apps-local');

function crearAsistenteLocal(sistema, memoria) {
  const propias = () => (memoria.ajuste('appsLocales') || []).map(x => entradaManual(x.ruta, x.nombre)).filter(Boolean);
  const apps = crearAppsLocales(sistema, propias);
  function guardarApps(lista) {
    pendiente = null;
    memoria.ajustar('appsLocales', lista.map(({ nombre, ruta }) => ({ nombre, ruta })));
    return lista.map(x => x.nombre);
  }
  function agregar(ruta, apodo) {
    const app = entradaManual(ruta, apodo);
    const lista = propias();
    if (!app || lista.some(a => a.clave === app.clave || a.ruta.toLowerCase() === app.ruta.toLowerCase())) return null;
    return guardarApps([...lista, app]);
  }
  const idioma = () => memoria.ajuste('idioma') === 'en' ? 'en' : 'es';
  const t = crearTextos(idioma);
  const decir = (es, en) => idioma() === 'en' ? en : es;
  const respuesta = (habla, extra = {}) => ({ texto: habla, habla, pasos: [], ...extra });
  const ayuda = () => decir(
    'Puedo abrir y cerrar aplicaciones y controlar Spotify. Prueba con «abre la calculadora» o «pon música en Spotify».',
    'I can open and close apps and control Spotify. Try “open Calculator” or “play music on Spotify”.');
  const fallo = (texto) => ({ texto, error: true });
  let pendiente = null;
  let cola = Promise.resolve();
  let sesion = 0;
  let enCurso = 0;

  function resumirApp(r, orden) {
    const x = r.nombre || orden.nombre;
    const icono = orden.tipo;
    switch (r.estado) {
      case 'abriendo': return { icono, texto: t('abriendo', { x }) };
      case 'abierta': return { icono, texto: decir(`Traje ${x} al frente.`, `Brought ${x} to the front.`) };
      case 'cerrada': return { icono, texto: r.cantidad > 1 ? t('cerradas', { n: r.cantidad }) : decir(`Cerré la ventana de ${x}.`, `Closed the ${x} window.`) };
      case 'noAbierta': return fallo(t('sinVentana', { x }));
      case 'noEncontrada': return fallo(t('noEncuentro', { x }) + decir(' Puedes añadirlo en Ajustes → Mis aplicaciones.', ' You can add it in Settings → My apps.'));
      case 'pendiente': return fallo(t('sigueAbierta'));
      case 'ambiguo': {
        const lista = r.opciones.slice(0, 5).join(', ');
        return fallo(decir(`Hay varias coincidencias. Dime el nombre completo: ${lista}.`, `Please use the full name: ${lista}.`));
      }
      case 'confirmar': {
        const pregunta = orden.tipo === 'abrir' ? decir(`¿Quieres abrir ${x}?`, `Open ${x}?`)
          : r.cantidad > 1 ? decir(`¿Cierro las ${r.cantidad} ventanas de ${x}?`, `Close all ${r.cantidad} windows of ${x}?`)
          : decir(`¿Quieres cerrar ${x}?`, `Close ${x}?`);
        return { pregunta, confirmar: r.confirmar };
      }
      default: return fallo(decir(`No pude completar la operación con ${x}.`, `I couldn't complete the action for ${x}.`));
    }
  }

  async function spotify(orden) {
    const { tipo, categoria, ...campos } = orden;
    const peticion = { ...campos, tipo: categoria || '' };
    const r = await sistema.pedir('spotify-local', { peticion });
    if (!r?.hecho) {
      switch (r?.estado) {
        case 'falta': return fallo(decir('No encuentro Spotify instalado.', 'I can’t find the Spotify app.'));
        case 'sin-ventana': return fallo(decir('No veo la ventana de Spotify. Abre Spotify e inténtalo de nuevo.', 'Open Spotify and try again.'));
        case 'sin-sesion': return fallo(orden.accion === 'volumen'
          ? decir('Reproduce algo en Spotify en este equipo para poder ajustar su volumen.', 'Play something in Spotify on this PC to adjust its volume.')
          : decir('Spotify no tiene un reproductor activo en este equipo.', 'Spotify has no active player on this PC.'));
        case 'sin-foco': return fallo(decir('Spotify perdió el foco. Detuve la orden para no escribir en otra aplicación.', 'Spotify lost focus. I stopped to avoid typing in another app.'));
        case 'sin-resultados': return fallo(decir(`No encontré «${orden.consulta}» en Spotify. Prueba con el título y el artista.`, `I couldn't find “${orden.consulta}” in Spotify. Try the title and artist.`));
        case 'sin-confirmar': return fallo(decir('Envié la orden a Spotify, pero no pude comprobar el resultado.', 'I sent the command to Spotify but couldn’t verify the result.'));
        default: return fallo(decir('Spotify no aceptó esa orden. Comprueba que tienes sesión iniciada y el reproductor disponible.', 'Spotify couldn’t do that. Check that you’re signed in and the player is available.'));
      }
    }
    const pista = r.titulo ? [r.titulo, r.artista].filter(Boolean).join(' · ') : '';
    const musica = (texto) => ({ texto, icono: 'musica' });
    switch (orden.accion) {
      case 'buscar': return musica(decir(`Busqué «${orden.consulta}» en Spotify.`, `I searched Spotify for “${orden.consulta}”.`));
      case 'volumen': return { icono: 'volumen', texto: decir(`Volumen de Spotify al ${r.valor} %.`, `Spotify volume at ${r.valor}%.`) };
      case 'silenciar': return musica((r.silencio ?? r.valor ?? orden.valor) ? decir('Spotify en silencio.', 'Spotify muted.') : decir('Sonido de Spotify activado.', 'Spotify unmuted.'));
      case 'aleatorio': return musica((r.valor ?? orden.valor) ? decir('Aleatorio activado.', 'Shuffle on.') : decir('Aleatorio desactivado.', 'Shuffle off.'));
      case 'repetir': return musica(({ una: decir('Se repetirá esta canción.', 'Repeating this track.'), todo: decir('Se repetirá la lista.', 'Repeating the queue.'), no: decir('Repetición desactivada.', 'Repeat off.') })[r.valor ?? orden.valor] || decir('Repetición cambiada.', 'Repeat changed.'));
      default: {
        const estado = orden.accion === 'pausar' || r.suena === false ? t('pausar') : t('reproducir');
        return musica(pista ? `${estado} ${pista}` : orden.accion === 'estado' ? estado : t(orden.accion));
      }
    }
  }

  const esperaConfirmacion = () => Boolean(pendiente && Date.now() < pendiente.hasta);
  const cancelada = () => respuesta('', { interrumpido: true });
  async function atender(texto, porVoz, turno) {
    if (turno !== sesion) return cancelada();
    const anterior = esperaConfirmacion() ? pendiente : null;
    pendiente = null;
    const si = respuestaSiNo(texto);
    if (anterior && (si === false || esParar(texto))) return respuesta(t('dejado'));
    const confirmar = anterior && si === true ? anterior : null;
    const ordenes = confirmar ? confirmar.ordenes : interpretarLocal(texto, { porVoz, nombre: sistema.nombre });
    if (!ordenes.length || ordenes.length > 12) return respuesta(ayuda(), { gesto: 'duda' });
    if (ordenes.length === 1) {
      const { tipo } = ordenes[0];
      if (tipo === 'salir' || tipo === 'ocultar') return respuesta(t(tipo), { [tipo]: true });
      if (tipo === 'ayuda') return respuesta(ayuda());
    }
    const pasos = [];
    for (const [i, orden] of ordenes.entries()) {
      if (turno !== sesion) return cancelada();
      let paso;
      try {
        if (orden.tipo === 'spotify') paso = await spotify(orden);
        else if (orden.tipo === 'abrir' || orden.tipo === 'cerrar') {
          const r = await (i === 0 && confirmar ? confirmar.hacer() : apps[orden.tipo](orden.nombre, () => turno === sesion));
          paso = resumirApp(r, orden);
        } else paso = fallo(ayuda());
      } catch (e) {
        paso = fallo(t('error', { x: e.message }));
      }
      if (turno !== sesion) return cancelada();
      if (paso.confirmar) {
        pendiente = { hacer: paso.confirmar, hasta: Date.now() + 60000, ordenes: ordenes.slice(i) };
        return respuesta('', { texto: paso.pregunta, pregunta: paso.pregunta, confirmar: true, gesto: 'duda', pasos });
      }
      pasos.push(paso);
      if (paso.error) break;
    }
    const error = pasos.some((p) => p.error);
    return respuesta('', { texto: pasos.map((p) => p.texto).join('\n'), pasos, error, gesto: error ? 'duda' : 'feliz' });
  }

  function parar() {
    sesion++;
    pendiente = null;
    sistema.cancelarSpotifyLocal?.();
  }
  function responder(texto, porVoz = false) {
    if (enCurso && esParar(texto)) { parar(); return Promise.resolve(respuesta(t('dejado'))); }
    const turno = sesion;
    enCurso++;
    const r = cola.then(() => atender(texto, porVoz, turno)).finally(() => { enCurso--; });
    cola = r.catch(() => {});
    return r;
  }
  return {
    responder, parar, esperaConfirmacion, idioma, texto: t, ocupado: () => enCurso > 0,
    agregar, propias: () => propias().map(a => a.nombre),
    quitar: nombre => guardarApps(propias().filter(a => a.nombre !== nombre)),
    precargar: async () => { try { await apps.precargar(); } catch { /* Se reintenta al abrir una aplicación. */ } },
    calentar() {},
    completa: (texto) => esParar(texto),
    falta: (texto) => /(?:^|\s)(?:y|e|en|de|la|el|abre|abrir|cierra|cerrar|pon|reproduce|busca|and|open|close|by|play|the|search for)[.,:…]*$/i.test(texto.trim()),
  };
}

module.exports = { crearAsistenteLocal };
