// Llamada por voz, confirmaciones y coincidencias de nombres para las acciones de Claude.
'use strict';
const { ALIAS } = require('./catalogo');

// Minúsculas y sin acentos, conservando la longitud para poder recortar el texto original.
function normalizar(texto) {
  return [...texto.normalize('NFC')]
    .map((c) => (c.length === 1 ? (c === '’' ? "'" : c.normalize('NFD')[0].toLowerCase()[0]) : c))
    .join('');
}

const RELLENO = /^(?:oye|hey|ey|okay|ok|neco(?:[ -]arc)?|(?:chaos|caos)(?=,)|por favor|porfa(?:vor)?|please|(?:me )?(?:puedes|podrias)|(?:can|could|would|will) you|quiero que|necesito que|i want you to|i need you to|i want to|i'd like to|quiero|ahora|now|me)[\s,]+/;
// «Abre Steam, Neco Arc» lleva su nombre de sobra; «cambia a Neco Arc», no.
const FINAL = /[\s,]+(?:por favor|porfa(?:vor)?|please|gracias|thanks|thank you|for me|ahora mismo|right now)$|,\s*(?:chaos|caos)$|(?<!\b(?:a|al|con|to|usa|use|elige|activa|personaje|character|venga|want))[\s,]+neco(?:[ -]arc)?$/;
function limpiar(texto) {
  let t = texto.normalize('NFC').trim().replace(/^[¿¡\s]+|[?!.\s]+$/g, '').replace(/\s+/g, ' ');
  for (;;) {
    const n = normalizar(t);
    const a = n.match(RELLENO);
    const b = n.match(FINAL);
    if (a) t = t.slice(a[0].length);
    else if (b) t = t.slice(0, -b[0].length);
    else return t;
  }
}

// Quita la llamada inicial («Neco, …»). Devuelve null si no le hablan a él.
// El reconocedor escribe el nombre como le suena: «Neko ark», «en eco arc», «Necoar»…
const comoSuena = (p) => p.replace(/[^a-z]/g, '').replace(/ck|qu|k|g|ch/g, 'c').replace(/y/g, 'i').replace(/w/g, 'u').replace(/h/g, '').replace(/(.)\1+/g, '$1');
// «exacta»: para nombres que se parecen a palabras corrientes, como Chaos («casos», «chao»).
function trasLlamada(texto, nombres, exacta = false) {
  const limpio = texto.normalize('NFC');
  const n = normalizar(limpio);
  const inicio = n.match(/^[^\p{L}]*(?:(?:oye|oiga|hey|ey|hola|ok|okay|hi|hello|en|el|a|eh)[\s,.]+)*/u)[0].length;
  const variantes = [].concat(nombres).map(normalizar);
  const resto = (fin) => limpio.slice(fin).replace(/^[\s,.:;!?…—–-]+/, '').trim();
  // En inglés el micrófono a veces escribe «Nico». «Are», «ask» y «art» ya son parte de la frase.
  if (!exacta && variantes.includes('neco')) {
    const corto = /^(?:ne[ -]?(?:ck|c|k|qu)[ -]?o|ni[ck]o|неко|нэко)(?=$|[\s,.:;!?…—–-])/u.exec(n.slice(inicio));
    if (corto) {
      const fin = inicio + corto[0].length;
      const arc = variantes.includes('neco arc') && /^[\s-]+(?:arc|ark|arck|arco|арк)(?=$|[\s,.:;!?…—–-])/u.exec(n.slice(fin));
      return resto(fin + (arc ? arc[0].length : 0));
    }
  }
  if (!exacta && variantes.includes('neco arc')) {
    const llamada = /^(?:не|і)\s*куарк(?=$|[\s,.:;!?])/u.exec(n.slice(inicio));
    if (llamada) return resto(inicio + llamada[0].length);
  }
  const palabras = [...n.slice(inicio).matchAll(/[\p{L}'-]+/gu)].slice(0, 3);
  let mejor = null;
  for (const nombre of variantes) {
    if (!exacta && nombre === 'neco') continue;
    const quiero = comoSuena(nombre);
    const margen = exacta ? 0 : quiero.length >= 6 ? 2 : quiero.length >= 4 ? 1 : 0;
    const partes = nombre.split(/\s+/);
    for (let k = 1; k <= Math.min(palabras.length, exacta ? partes.length : 3); k++) {
      const dicho = comoSuena(palabras.slice(0, k).map((m) => m[0]).join(''));
      // Lo parte por donde no es («Ne coar», «Neck O Arc»): vale si junto suena casi igual.
      const junto = distancia(dicho, quiero) <= 1;
      if (k > partes.length && !junto) continue;
      // «Neco, abre» suena parecido a «Neco Arc»: la última palabra también debe parecerse.
      if (k > 1 && !junto && distancia(comoSuena(palabras[k - 1][0]), comoSuena(partes[k - 1])) > 1) continue;
      // La primera letra se come a menudo o se confunde (n/m), pero no vale cualquier otra.
      const empieza = dicho[0] === quiero[0] || dicho[0] === quiero[1] || (/[nm]/.test(dicho[0]) && /[nm]/.test(quiero[0])) || (junto && !exacta && quiero.length >= 7 && dicho.slice(-4) === quiero.slice(-4)); // «Decoark»
      const d = distancia(dicho, quiero);
      if (!empieza || d > margen || Math.abs(dicho.length - quiero.length) > margen) continue;
      const puntos = quiero.length * 2 - d * 3;
      const fin = inicio + palabras[k - 1].index + palabras[k - 1][0].length;
      if (!mejor || puntos > mejor.puntos) mejor = { puntos, fin };
    }
  }
  return mejor ? resto(mejor.fin) : null;
}

const esParar = (texto) => /^(?:para(?:te|lo)?|detente|deten|alto|stop|cancela(?:lo)?|cancel|basta|dejalo|enough)(?: ya| todo| it)?$/.test(normalizar(limpiar(texto)));
const esSiATodo = (texto) => /^(?:(?:si|yes),? )?(?:a todo|to all)$/.test(normalizar(limpiar(texto)));

// Solo autoriza una acción de Claude sobre el propio asistente si la petición es explícita.
function permisoDeVentana(texto, nombre = '') {
  // «Destiny, ciérrate» se dirige al personaje. «Cierra Destiny» puede ser un juego.
  const peticion = nombre ? trasLlamada(texto, [nombre], true) ?? texto : texto;
  const n = normalizar(peticion).replace(/[¿¡,!.?;:…]+/g, ' ').trim().replace(/\s+/g, ' ')
    .replace(/^(?:(?:oye|hey|neco(?: arc)?|chaos|por favor|porfa|please|puedes|podrias|can you|could you) )+/, '')
    .replace(/(?: (?:por favor|porfa|please|ahora|now|gracias|thanks))+$/, '');
  if (/^(?:cierra|cerrar|close|quit|exit) (?:a )?(?:neco(?: arc)?|chaos|el asistente|the assistant)(?: por completo)?$/.test(n)) return 'salir';
  if (/^(?:hide|oculta) (?:a )?(?:neco(?: arc)?|chaos|the assistant|el asistente)$/.test(n)) return 'ocultar';
  const directo = n.replace(/ (?:neco(?: arc)?|chaos)$/, '');
  if (/^(?:cierrate|cerrate|cerrarte|quiero que te cierres(?: tu)?|sal del asistente|sal de neco|sal del todo|salte|quit yourself|close yourself)(?: del todo| por completo| completamente| completely)?$/.test(directo)) return 'salir';
  if (/^(?:desaparece|escondete|ocultate|hide yourself)$/.test(directo)) return 'ocultar';
  return null;
}

function respuestaSiNo(texto) {
  const n = normalizar(limpiar(texto));
  if (/^(?:si|sip|claro|vale|ok|dale|hazlo|confirmo|adelante|yes|yeah|yep|sure|do it|go ahead)$/.test(n)) return true;
  if (/^(?:no|nop|cancela|cancelar|dejalo|mejor no|nope|cancel|don't)$/.test(n)) return false;
  return null;
}

function distancia(a, b) {
  let fila = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const nueva = [i];
    for (let j = 1; j <= b.length; j++) {
      nueva[j] = Math.min(fila[j] + 1, nueva[j - 1] + 1, fila[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    fila = nueva;
  }
  return fila[b.length];
}

// Cómo suena una palabra dicha en español: «estim» y «Steam» coinciden.
function sonido(p) {
  return p.replace(/[^a-z0-9]/g, '').replace(/^es(?=[tpkcmnlq])/, 's').replace(/chr/g, 'kr').replace(/ph/g, 'f')
    .replace(/ea|ee/g, 'i').replace(/oo/g, 'u').replace(/qu|q|c(?![eih])/g, 'k').replace(/c(?=[ei])|z/g, 's').replace(/ll/g, 'i')
    .replace(/(?:ai|ay|ey|y)$/, 'i').replace(/y/g, 'i').replace(/v/g, 'b').replace(/w/g, 'u').replace(/h/g, '').replace(/(.)\1+/g, '$1')
    .replace(/(?<=..[^aeiou])e$/, '');
}

// 100 exacto, 90 suena igual, 80 empieza igual, 60 contiene las palabras, 40 parece una errata.
function puntuar(buscado, candidato) {
  const c = normalizar(candidato).replace(/[™®©:]/g, '').replace(/\s+/g, ' ').trim();
  const b = normalizar(buscado).trim();
  if (!b || !c) return 0;
  const nombres = [b, ...(Object.hasOwn(ALIAS, b) ? ALIAS[b] : [])];
  if (nombres.includes(c)) return 100;
  const sb = sonido(b);
  if (sb.length >= 4 && sb === sonido(c)) return 90;
  const palabras = c.split(/[^\p{L}\p{N}+#]+/u);
  for (const nombre of nombres) {
    if (nombre.length >= 3 && c.startsWith(nombre + ' ')) return 80;
    if (nombre.length >= 3 && nombre.split(' ').every((p) => palabras.includes(p))) return 60;
  }
  // Siglas: «mbtl» es MELTY BLOOD TYPE LUMINA.
  if (/^[a-z0-9]{3,6}$/.test(b) && palabras.length >= 3 && b === palabras.filter(Boolean).map((p) => (/^\d+$/.test(p) ? p : p[0])).join('')) return 75;
  const margen = b.length >= 6 ? 2 : b.length >= 4 ? 1 : 0;
  return margen && distancia(b, c) <= margen ? 40 : 0;
}

function mejorCoincidencia(buscado, lista, nombreDe = (x) => x) {
  let mejor = null;
  for (const elemento of lista) {
    const nombre = nombreDe(elemento);
    const puntos = puntuar(buscado, nombre);
    if (!puntos) continue;
    if (!mejor || puntos > mejor.puntos || (puntos === mejor.puntos && nombre.length < mejor.nombre.length)) {
      mejor = { elemento, nombre, puntos };
    }
  }
  return mejor;
}

module.exports = { trasLlamada, esParar, esSiATodo, respuestaSiNo, permisoDeVentana, normalizar, limpiar, puntuar, mejorCoincidencia };
