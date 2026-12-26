// Resultados con los que se puede hacer algo: volumen, canción, archivos, temporizador…
import { t } from './textos.js';

const crear = (etiqueta, clase = '', texto = '') => {
  const e = document.createElement(etiqueta);
  if (clase) e.className = clase;
  if (texto) e.textContent = texto;
  return e;
};
export function icono(nombre) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('class', 'icono');
  s.setAttribute('aria-hidden', 'true');
  const u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  u.setAttribute('href', `#i-${nombre}`);
  s.append(u);
  return s;
}
function boton(nombre, etiqueta, hacer) {
  const b = crear('button', 'redondo');
  b.type = 'button';
  b.title = etiqueta;
  b.setAttribute('aria-label', etiqueta);
  b.append(icono(nombre));
  b.addEventListener('click', hacer);
  return b;
}
const ajustar = (que, valor) => window.asistente.ajustar(que, valor);

const TARJETAS = {
  volumen({ valor }) {
    const caja = crear('div', 'volumen');
    const barra = crear('input');
    barra.type = 'range';
    barra.min = 0;
    barra.max = 100;
    barra.value = valor;
    barra.setAttribute('aria-label', t('volumen'));
    const numero = crear('output', '', `${valor} %`);
    let reloj = null;
    barra.addEventListener('input', () => {
      numero.textContent = `${barra.value} %`;
      clearTimeout(reloj);
      reloj = setTimeout(() => ajustar('volumen', Number(barra.value)), 60);
    });
    caja.append(barra, numero);
    return caja;
  },
  musica({ titulo, artista }) {
    const caja = crear('div', 'cancion');
    const datos = crear('div');
    datos.append(crear('b', '', titulo), crear('small', '', artista));
    let sonando = true;
    caja.append(datos, boton('atras', t('anterior'), () => ajustar('medio', 'anterior')),
      boton('pausa', t('pausa'), () => { ajustar('medio', sonando ? 'pausar' : 'reproducir'); sonando = !sonando; }),
      boton('adelante', t('siguiente'), () => ajustar('medio', 'siguiente')));
    return caja;
  },
  archivos({ titulo, filas }) {
    const caja = crear('div');
    caja.append(titulo);
    const lista = crear('div', 'archivos');
    for (const f of filas) {
      const b = crear('button');
      b.type = 'button';
      b.title = f.ruta;
      b.append(crear('b', '', f.nombre));
      if (f.carpeta) b.append(crear('small', '', `\u200e${f.carpeta}`));
      b.addEventListener('click', () => ajustar('ruta', f.ruta));
      lista.append(b);
    }
    caja.append(lista);
    return caja;
  },
  temporizador({ id, fin, texto }, textoPaso) {
    const caja = crear('div');
    if (texto) caja.append(textoPaso);
    const fila = crear('div', 'cuenta');
    const cuenta = crear('time');
    const cancelar = crear('button', '', t('cancelar'));
    cancelar.type = 'button';
    const pintar = () => {
      const s = Math.max(0, Math.round((fin - Date.now()) / 1000));
      const partes = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0'));
      cuenta.textContent = (s >= 3600 ? partes : partes.slice(1)).join(':');
      if (s && caja.isConnected !== false) return;
      clearInterval(reloj);
      cancelar.remove();
    };
    const reloj = setInterval(pintar, 1000);
    queueMicrotask(pintar);
    cancelar.addEventListener('click', () => {
      ajustar('aviso', id);
      clearInterval(reloj);
      cuenta.textContent = '—';
      cancelar.remove();
    });
    fila.append(cuenta, cancelar);
    caja.append(fila);
    return caja;
  },
};

export function pintarPasos(pasos) {
  const lista = crear('div', 'pasos');
  for (const p of pasos) {
    const fila = crear('div', `paso${p.error ? ' error' : ''}`);
    const cuerpo = crear('div', 'paso-cuerpo');
    const tarjeta = p.tarjeta && TARJETAS[p.tarjeta.tipo];
    if (tarjeta) cuerpo.append(tarjeta(p.tarjeta, p.texto));
    else cuerpo.textContent = p.texto;
    fila.append(icono(p.error ? 'error' : p.icono || 'hecho'), cuerpo);
    lista.append(fila);
  }
  return lista;
}
