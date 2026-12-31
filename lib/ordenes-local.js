// Solo acciones del catálogo y de Spotify. Se conserva el texto original de
// los nombres y se compara sobre una copia sin acentos de la misma longitud.
'use strict';
const { normalizar, limpiar, trasLlamada, permisoDeVentana } = require('./ordenes');

const SPOTIFY = /\b(?:e[ -]?)?s[ -]?pot[ -]?[iy]?[ -]?f(?:y|i|ai|ay)\b/gi;
const ABRIR = /^(?:abre(?:me|s)?|abrir(?:me)?|abras|abri|enciende|inicia(?:me|r|s)?|arranca(?:r)?|lanza(?:me|r)?|ejecuta(?:r)?|open|launch|run|start) /;
const CERRAR = /^(?:cierra(?:me|s)?|cerrar(?:me)?|cierres|quita(?:me|r)?|sal de|close|exit|quit|shut down) /;
const MUSICA = /^(?:pon(?:me|ga|es|er)?|pongas|que suene|reproduce(?:me)?|reproducir|toca(?:me)?|escucha(?:r)?|play|listen to|busca(?:me|r)?|search(?: for)?|find)\b/;
const CONTROL = /^(?:dale play|dale a play|pausa|pausar|para|deten|continua|reanuda|sigue|siguiente|anterior|otra|cambia|cambies|pasa|vuelve|sube|baja|volumen|activa|desactiva|silencia|repite|que (?:suena|cancion|musica)|pause|stop|resume|next|previous|skip|turn|set|shuffle|repeat|mute|unmute|volume)\b/;
const SEPARADOR = /(?: *[,;.!?] *| )(?:(?:y|and) )?(?:despues|luego|entonces|then)[, ]+| *[,;!?] *(?:(?:y|and) )?|\. (?:(?:y|and) )?| (?:y|and) /g;
const sinComillas = (s) => s.trim().replace(/^(?:"(.+)"|«(.+)»|“(.+)”)$/, '$1$2$3');
const mascara = (s) => normalizar(s).replace(/"[^"]*"|«[^»]*»|“[^”]*”/g, m => '_'.repeat(m.length));
const spotify = (accion, datos) => ({ tipo: 'spotify', accion, ...datos });

function dividir(texto, siempre) {
  // «Pon Rock and Roll» conserva la conjunción; «abre Steam y cierra Word» no.
  const n = mascara(texto);
  const partes = [];
  let inicio = 0;
  for (const m of n.matchAll(SEPARADOR)) {
    const fin = m.index + m[0].length;
    const resto = n.slice(fin);
    if (!siempre && !ABRIR.test(resto) && !CERRAR.test(resto) && !MUSICA.test(resto) && !CONTROL.test(resto)
      && !/^(?:no|never|don't|do not|cierrate|desaparece|por favor|please)\b/.test(resto)) continue;
    partes.push(texto.slice(inicio, m.index).trim());
    inicio = fin;
  }
  partes.push(texto.slice(inicio).trim());
  return partes;
}

function aplicaciones(tipo, texto) {
  const ordenes = [];
  for (const parte of dividir(texto, true)) {
    const nombre = sinComillas(parte.replace(/^(?:por favor|please) /i, '')
      .replace(/^(?:(?:todas las |las? )?ventanas? de |(?:all )?(?:the )?windows of |(?:la |el |the )?(?:app|aplicaci[oó]n|programa|juego|game) (?:de |llamad[oa] |called )?|all (?=.+ windows$))/i, '')
      .replace(/^(?:el|la|los|las|mi|the) /i, '').replace(/ (?:windows|por completo|completely)$/i, ''));
    const n = normalizar(nombre);
    // No convertir una petición sobre una pestaña o un archivo en cerrar su programa.
    if (!nombre || nombre.length > 140 || /[\\/:*?<>|\x60]/.test(nombre)
      || /\b(?:pestanas?|tabs?|carpetas?|folders?|paginas?|website|excepto|menos|except|salvo|sin cerrar|pero|but)\b/.test(n)
      || /^(?:no|never|don't|do not|nunca|ningun[ao]?|ni|tod[ao]s?|all|everything|nada|estas?|esas?|it|esto|that|que|mis (?:apps|aplicaciones|programas|ventanas|juegos|archivos)|www|(?:un )?archivos?|(?:a )?files?(?! explorer\b))\b/.test(n)
      || /(?:^| )(?:o|or|sin|without|y|and) /.test(mascara(parte))
      || /^(?:app|aplicacion|programa|juego|ventana|window|game|pc|ordenador|computadora|equipo|sistema|windows|y|and|o|or|el|la|the)$/.test(n)) return [];
    ordenes.push({ tipo, nombre: /^(?:spotify(?: app| music)?|espoti)$/.test(n) ? 'Spotify' : nombre });
  }
  return ordenes;
}

const UNIDADES = ['cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve',
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'];
const DECENAS = ['veinte treinta cuarenta cincuenta sesenta setenta ochenta noventa', 'twenty thirty forty fifty sixty seventy eighty ninety'];
function porcentaje(s) {
  if (/^\d{1,3}$/.test(s)) return Number(s);
  if (/^(?:cien|ciento|(?:one )?hundred|maximo|max|full)$/.test(s)) return 100;
  if (/^(?:mitad|half)$/.test(s)) return 50;
  if (/^(?:minimo|min)$/.test(s)) return 0;
  for (let i = 0; i < 2; i++) {
    const unidades = UNIDADES[i].split(' ');
    const simple = unidades.indexOf(s);
    if (simple >= 0) return simple;
    const [d, u, extra] = s.replace(/^veinti/, 'veinte ').split(/ y |[ -]/);
    const decena = DECENAS[i].split(' ').indexOf(d);
    const unidad = u ? unidades.indexOf(u) : 0;
    if (!extra && decena >= 0 && unidad >= 0 && unidad <= 9) return (decena + 2) * 10 + unidad;
  }
  return NaN;
}

function volumen(n, enSpotify) {
  if (/^(?:(?:a )?(?:que|cuanto) (?:es |tiene )?(?:el )?|what(?:'s| is) (?:the )?)?(?:volumen|volume)(?: actual| tiene| esta| now)?$/.test(n)) return spotify('volumen');
  const verbo = /^(sube(?:le|me)?|subir|aumenta|mas fuerte|mas alto|raise|increase|turn up|baja(?:le|me)?|bajar|reduce|disminuye|mas bajo|lower|decrease|turn down|pon(?:me)?|deja|ajusta|set|volumen|volume)\b/.exec(n);
  if (!verbo) return null;
  const relativo = !/^(?:pon|deja|ajusta|set|volum)/.test(verbo[1]);
  const signo = /^(?:baja|reduce|disminuye|mas bajo|lower|decrease|turn down)/.test(verbo[1]) ? -1 : 1;
  const resto = n.slice(verbo[0].length).replace(/\b(?:(?:el|la|the) )?(?:volumen|volume|musica|music|sonido|sound)\b/, '').replace(/\s+/g, ' ').trim();
  if (relativo && /^(?:un poco|a bit|a little)?$/.test(resto)) return spotify('volumen', { cambio: signo * 10 });
  const absoluto = /^(?:a|al|hasta|to)\b/.test(resto);
  // «Pon 1999» es un título. «Pon Spotify al 40» sí es una orden de volumen.
  if (!relativo && !/volum|%|por ?ciento|percent/.test(n) && !(enSpotify && absoluto)) return null;
  const numero = resto.replace(/^(?:hasta |by |en )?(?:al |a |to )?(?:un |el |la )?/, '').replace(/ *(?:%|por ?ciento|percent)$/, '');
  const cantidad = porcentaje(numero);
  if (!Number.isFinite(cantidad) || cantidad > 100) return null;
  return spotify('volumen', relativo && !absoluto ? { cambio: signo * cantidad } : { valor: cantidad });
}

function estado(n) {
  const s = n.replace(/ (?:ahora|right now|now)$/, '');
  return /^(?:que (?:esta )?sonando|que (?:se )?(?:esta (?:reproduciendo|escuchando)|suena)|estado|now playing)$/.test(s)
    || /^que (?:tema|cancion|musica) (?:es(?: est[ae])?|suena|esta (?:sonando|tocando)|se esta reproduciendo|estoy escuchando)$/.test(s)
    || /^(?:como se llama (?:esta|la) cancion(?: que (?:suena|esta sonando))?|quien canta(?: (?:esto|esta cancion))?)$/.test(s)
    || /^what(?:'s| is) (?:(?:currently )?playing|this song)$|^what (?:track|song) is (?:this|playing)$/.test(s);
}

function controles(frase) {
  const n = frase.replace(/\b(?:(?:de|en|del|a|on|in|of|from) )?spotify\b/g, '')
    .replace(/\s+/g, ' ').trim().replace(/^(?:turn )?(?:the )?volume (up|down)\b/, 'turn $1');
  if (estado(n)) return spotify('estado');
  const corta = n.replace(/^(?:pon(?:me)?|reproduce|reproducir|pasa(?:me)? a|cambia a|salta a|ve a|vuelve a|go to|play|skip to|go back to) (?:la |el |the )?/, '').replace(/^(?:la|el|the) /, '');
  if (/^(?:siguiente|otra|next|skip|adelanta)(?: (?:cancion|tema|pista|song|track))?$/.test(corta)
    || /^(?:cambia(?:me|r|s)?|cambies) (?:de |la |el )?(?:cancion|tema|pista)$/.test(corta)
    || /^(?:(?:cancion|tema|pista) siguiente|salta(?:te)? (?:esta |la )?cancion|skip this (?:song|track))$/.test(corta)) return spotify('siguiente');
  if (/^(?:anterior|previa|previous|last|atras)(?: (?:cancion|tema|pista|song|track))?$|^(?:cancion|tema|pista) (?:anterior|previa)$/.test(corta)) return spotify('anterior');

  const pausa = /^(?:(?:pon )?(?:en )?pausa(?:r|la|lo|me)?|deten(?:la|lo)?|para|stop|pause)(?: (?:la |el |the )?(?:musica|cancion|reproduccion|tema|music|track|song|it))?$/;
  if (pausa.test(n) || /^pon (?:la )?(?:musica|cancion) en pausa$/.test(n)) return spotify('pausar');
  if (/^(?:reproduce|reproducir|continua|reanuda(?:r)?|sigue|dale (?:a )?play|play|resume|continue|unpause|toca|pon(?:me)?)(?: (?:con )?(?:la |el |una? |the |some |a |algo de )?(?:musica|cancion|tema|reproduccion|music|song|it))?$/.test(n)) return spotify('reproducir');
  if (/^(?:silencia(?:r)?|mute|quita (?:el )?sonido|turn off sound)(?: (?:la |the )?(?:musica|music))?$/.test(n)) return spotify('silenciar', { valor: true });
  if (/^(?:desilencia|unmute|quita (?:el )?silencio|(?:reactiva|activa|pon) (?:el )?sonido|turn on sound)$/.test(n)) return spotify('silenciar', { valor: false });

  const modo = n.replace(/^(?:activa|desactiva|apaga|quita|pon|reproduce|reproducir|enable|disable|turn (?:on|off)) (?:el |la |the )?/, '').replace(/ (?:on|off)$/, '');
  const activo = !/^(?:desactiva|apaga|quita|disable|turn off)\b| off$/.test(n);
  if (/^(?:modo |reproduccion (?:en )?|en (?:modo )?)?aleatori[oa]$|^shuffle(?: mode)?$/.test(modo)) return spotify('aleatorio', { valor: activo });
  if (/^(?:esta )?(?:cancion|tema) en (?:repeticion|bucle)$/.test(modo)) return spotify('repetir', { valor: 'una' });
  if (/^(?:repite|repetir|repeticion|repeat)(?: (?:la |el |esta |this |the )?(?:una|uno|one|cancion|tema|pista|song|track|todo|todas|all|lista|playlist|todas las canciones))?$/.test(modo)) {
    const una = /^repite$|\b(?:una|uno|one|cancion|tema|pista|song|track)$/.test(modo);
    return spotify('repetir', { valor: !activo ? 'no' : una ? 'una' : 'todo' });
  }
  return volumen(n, frase.includes('spotify'));
}

function consulta(texto, porVoz, enSpotify) {
  const verbo = MUSICA.exec(normalizar(texto));
  if (!verbo) return null;
  const buscar = /^(?:busca|search|find)/.test(verbo[0]);
  const escuchar = / (?:y (?:ponl[ao]|reprod[uú]cel[ao])|and play it)$/i;
  const accion = buscar && !escuchar.test(texto) ? 'buscar' : 'reproducir';
  const destino = /\bspotify\b/i.test(texto);
  let q = texto.slice(verbo[0].length).trim();
  if (buscar) q = q.replace(escuchar, '');
  q = q
    .replace(/^(?:(?:en|on|in|from) )?spotify[ ,]+/i, '')
    .replace(/ (?:en|on|in|from) spotify$/i, '').trim();
  // Evita tratar una orden de volumen inválida o una búsqueda web como canción.
  if (/^(?:(?:el|the) )?(?:volumen|volume|modo|repeticion|aleatorio|sonido)\b|\b(?:youtube|yutub|google|navegador|browser)\b|^(?:en|on|in) \S+|https?:|[<>]/.test(normalizar(q))) return null;
  const clase = /^(?:(?:la|el|mi|un|una|the|a|an|my) )?(cancion|tema|pista|song|track|album|disco|playlist|play list|lista(?: de reproduccion)?|artista|artist|musica de|algo de|canciones de|music by|songs by|something by)\b(?: (?:llamad[oa]|que se llama|titulad[oa]|called|named))?\s*/.exec(normalizar(q));
  const datos = {};
  if (clase) {
    datos.categoria = /^(album|disco)/.test(clase[1]) ? 'album' : /^(play|lista)/.test(clase[1]) ? 'playlist' : /^(artista?|musica|algo|canciones|music|songs|something)/.test(clase[1]) ? 'artista' : 'cancion';
    q = q.slice(clase[0].length);
  }
  if (accion === 'buscar' && !destino && !enSpotify && !clase) return null;
  if ((datos.categoria === 'cancion' || !clase) && /^(?:(?:una|uno) )?(?:de|by) /i.test(q)) {
    datos.categoria = 'artista';
    q = q.replace(/^(?:(?:una|uno) )?(?:de|by) /i, '');
  }
  if (datos.categoria !== 'playlist' && datos.categoria !== 'artista') {
    const de = / (?:de|by) (?:la banda |el grupo |el artista |la artista )?/.exec(mascara(q));
    if (de) {
      datos.artista = sinComillas(q.slice(de.index + de[0].length));
      q = q.slice(0, de.index).replace(/,$/, '');
    }
  }
  q = sinComillas(q);
  if (!q || q.length > 200 || !/[\p{L}\p{N}]/u.test(q)) return null;
  if (porVoz) {
    q = q.replace(/^tosk\b/i, 'Tusk');
    if (/^tos$/i.test(q) && /^fleetwood mac$/i.test(datos.artista || '')) q = 'Tusk';
  }
  return spotify(accion, { consulta: q, ...datos });
}

function llamadaLocal(texto, avatar) {
  const nombres = avatar.llamada || [avatar.nombre];
  const dicho = nombres.includes('Neco') ? texto.replace(/^(?:(?:oye|hey)[, ]+)?(?:[giy] ?ne[ck]o|nei[ck]o)\b/i, 'Neco') : texto;
  return trasLlamada(dicho, nombres, avatar.llamadaExacta);
}

function interpretarLocal(texto, { porVoz = false, nombre = 'Neco Arc' } = {}) {
  if (typeof texto !== 'string' || texto.length > 1000) return [];
  const frase = texto.normalize('NFC').replace(/\s+/g, ' ').trim();
  const control = permisoDeVentana(frase, nombre);
  if (control) return [{ tipo: control }];
  const neco = nombre === 'Neco Arc' || nombre === 'Neco';
  const llamada = llamadaLocal(frase, { llamada: neco ? ['Neco', 'Neco Arc'] : [nombre], llamadaExacta: !neco || !porVoz });
  // Errores del dictado dentro de una orden. Respeta lo que se escribió literalmente.
  const pedido = porVoz ? (llamada ?? frase)
    .replace(/^pone?,? (?:d?en )?pausa(?: a)?(?= |[.?!]|$)/i, 'pausa')
    .replace(/^pone (?=la canci[oó]n\b)/i, 'pon ')
    .replace(/^(¿?qu[eé] (?:canci[oó]n|tema|m[uú]sica)) te est[aá] sonando/i, '$1 está sonando')
    .replace(/^(pause|resume|open|close) i s fortify\b/i, '$1 Spotify') : llamada ?? frase;
  const limpio = limpiar(pedido).replace(SPOTIFY, 'Spotify')
    .replace(/^((?:abre(?:me)?|open|launch) Spotify) (?=pon(?:me)? |play |reproduce |busca )/i, '$1 y ');
  if (/^(?:ayuda|help|que puedes hacer|what can you do|comandos|commands)$/.test(normalizar(limpio))) return [{ tipo: 'ayuda' }];
  const ordenes = [];
  const destino = /^(?:(?:en|on) )?spotify[, ]+/i;
  const enSpotify = destino.test(limpio);
  const peticion = limpio.replace(destino, '').replace(/^(?:al |a |to )(?=\d)/i, pre => enSpotify ? 'volumen ' + pre : pre);
  for (const parte of dividir(peticion, false)) {
    const t = limpiar(parte);
    const n = normalizar(t);
    const control = controles(n);
    if (control) ordenes.push(control);
    else {
      const abrir = ABRIR.exec(n);
      const app = abrir || CERRAR.exec(n);
      if (app) {
        const grupo = aplicaciones(abrir ? 'abrir' : 'cerrar', t.slice(app[0].length));
        if (!grupo.length) return [];
        ordenes.push(...grupo);
      } else {
        const anterior = ordenes.at(-1);
        const musica = consulta(t, porVoz, enSpotify || (anterior?.tipo === 'abrir' && anterior.nombre === 'Spotify'));
        if (!musica) return [];
        ordenes.push(musica);
      }
    }
    if (ordenes.length > 10) return [];
  }
  // La propia búsqueda abre Spotify si está cerrado.
  return ordenes.filter((o, i) => !(o.tipo === 'abrir' && o.nombre === 'Spotify'
    && ordenes[i + 1]?.tipo === 'spotify' && ['buscar', 'reproducir'].includes(ordenes[i + 1].accion)));
}

module.exports = { interpretarLocal, llamadaLocal };
