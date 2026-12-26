// Convierte Markdown en elementos de la página, sin usar HTML del texto (así nada de lo
// que escriba la IA o lea de una web puede colarse como código).
const crear = (etiqueta, clase = '', texto) => {
  const e = document.createElement(etiqueta);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
};

const EN_LINEA = /(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)|\*\*([\s\S]+?)\*\*|__([\s\S]+?)__|\*([^\s*][^*]*?)\*|(?<![\p{L}\p{N}])_([^\s_][^_]*?)_(?![\p{L}\p{N}])|~~([\s\S]+?)~~|\[([^\]]+)\]\((?:(https?:\/\/[^\s)]+)|<([^>\n]+)>|([^()\s]+))\)|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/gu;
function enLinea(texto, destino) {
  let desde = 0;
  for (const m of texto.matchAll(EN_LINEA)) {
    if (m.index > desde) destino.append(texto.slice(desde, m.index));
    desde = m.index + m[0].length;
    if (m[2] !== undefined) destino.append(crear('code', '', m[2].trim()));
    else if (m[8] !== undefined && !/^https?:/.test(m[9] || m[10])) {
      // Enlace a un archivo del PC: se lee el nombre, sin la ruta. Para abrirlo está su ficha.
      const archivo = crear('code', '', m[8].replace(/`/g, ''));
      archivo.title = m[10] || m[11];
      destino.append(archivo);
    } else if (m[8] !== undefined || m[12] !== undefined) {
      const a = crear('a');
      const url = m[9] || m[10] || m[12];
      a.href = '#';
      a.title = url;
      if (m[8]) enLinea(m[8], a); else a.textContent = url;
      a.addEventListener('click', (e) => { e.preventDefault(); window.asistente.ajustar('enlace', url); });
      destino.append(a);
    } else {
      const e = crear(m[3] !== undefined || m[4] !== undefined ? 'strong' : m[7] !== undefined ? 's' : 'em');
      enLinea(m[3] ?? m[4] ?? m[5] ?? m[6] ?? m[7], e);
      destino.append(e);
    }
  }
  if (desde < texto.length) destino.append(texto.slice(desde));
  return destino;
}

function bloqueDeCodigo(codigo, lenguaje, copiar) {
  const caja = crear('figure', 'codigo');
  const cabeza = crear('figcaption', '', lenguaje || '');
  const b = crear('button', '', copiar[0]);
  b.type = 'button';
  b.addEventListener('click', async () => {
    await navigator.clipboard.writeText(codigo);
    b.textContent = copiar[1];
    setTimeout(() => { b.textContent = copiar[0]; }, 1500);
  });
  cabeza.append(b);
  const pre = crear('pre');
  pre.append(crear('code', '', codigo));
  caja.append(cabeza, pre);
  return caja;
}

const celdas = (linea) => linea.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
const PUNTO = /^(\s*)(?:[-*+]|(\d+)[.)])\s+(.*)$/;

function lista(lineas, i) {
  const base = lineas[i].match(PUNTO)[1].length;
  const numerada = lineas[i].match(PUNTO)[2];
  const e = crear(numerada ? 'ol' : 'ul');
  if (numerada > 1) e.start = Number(numerada);
  while (i < lineas.length) {
    const m = lineas[i].match(PUNTO);
    if (!m) {
      // Continuación del punto anterior, con sangría.
      if (lineas[i].trim() && /^\s{2,}/.test(lineas[i]) && e.lastChild) { e.lastChild.append(crear('br')); enLinea(lineas[i].trim(), e.lastChild); i++; continue; }
      if (!lineas[i].trim() && lineas[i + 1]?.match(PUNTO)?.[1].length >= base) { i++; continue; }
      break;
    }
    if (m[1].length < base) break;
    if (m[1].length > base && e.lastChild) {
      const [dentro, sigue] = lista(lineas, i);
      e.lastChild.append(dentro);
      i = sigue;
      continue;
    }
    const li = crear('li');
    const casilla = m[3].match(/^\[([ xX])\]\s+(.*)$/);
    if (casilla) { li.className = casilla[1] === ' ' ? 'casilla' : 'casilla hecha'; enLinea(casilla[2], li); } else enLinea(m[3], li);
    e.append(li);
    i++;
  }
  return [e, i];
}

export function pintarTexto(texto, copiar = ['Copiar', 'Copiado']) {
  const raiz = crear('div', 'formato');
  const lineas = texto.replace(/\r\n?/g, '\n').split('\n');
  let i = 0;
  while (i < lineas.length) {
    const l = lineas[i];
    const valla = l.match(/^\s*(```+|~~~+)\s*([\w+#.-]*)/);
    if (valla) {
      const dentro = [];
      i++;
      while (i < lineas.length && !lineas[i].trim().startsWith(valla[1])) dentro.push(lineas[i++]);
      i++;
      raiz.append(bloqueDeCodigo(dentro.join('\n'), valla[2], copiar));
    } else if (!l.trim()) {
      i++;
    } else if (/^#{1,6}\s/.test(l)) {
      const [, almohadillas, titulo] = l.match(/^(#{1,6})\s+(.*?)\s*#*$/);
      raiz.append(enLinea(titulo, crear(almohadillas.length <= 2 ? 'h3' : 'h4')));
      i++;
    } else if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(l)) {
      raiz.append(crear('hr'));
      i++;
    } else if (/\|/.test(l) && /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/.test(lineas[i + 1] || '') && /\|/.test(lineas[i + 1])) {
      const tabla = crear('table');
      const cabeza = crear('tr');
      celdas(l).forEach((c) => cabeza.append(enLinea(c, crear('th'))));
      tabla.append(crear('thead'), crear('tbody'));
      tabla.tHead.append(cabeza);
      i += 2;
      while (i < lineas.length && /\|/.test(lineas[i]) && lineas[i].trim()) {
        const fila = crear('tr');
        celdas(lineas[i++]).forEach((c) => fila.append(enLinea(c, crear('td'))));
        tabla.tBodies[0].append(fila);
      }
      const caja = crear('div', 'tabla');
      caja.append(tabla);
      raiz.append(caja);
    } else if (/^\s*>/.test(l)) {
      const dentro = [];
      while (i < lineas.length && /^\s*>/.test(lineas[i])) dentro.push(lineas[i++].replace(/^\s*>\s?/, ''));
      const cita = crear('blockquote');
      cita.append(...pintarTexto(dentro.join('\n'), copiar).childNodes);
      raiz.append(cita);
    } else if (PUNTO.test(l)) {
      const [e, sigue] = lista(lineas, i);
      raiz.append(e);
      i = sigue;
    } else {
      const p = crear('p');
      const parrafo = [];
      do parrafo.push(lineas[i++].trim()); while (i < lineas.length && lineas[i].trim() && !/^\s*(?:```|~~~|#{1,6}\s|>)/.test(lineas[i]) && !PUNTO.test(lineas[i]));
      parrafo.forEach((x, k) => { if (k) p.append(crear('br')); enLinea(x, p); });
      raiz.append(p);
    }
  }
  return raiz;
}
