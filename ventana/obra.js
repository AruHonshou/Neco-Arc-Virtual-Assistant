// El trabajo del agente, a la vista: su lista de tareas y cada paso que da. Al acabar se
// pliega en una línea («Trabajé 42 s · 8 pasos») que se puede volver a abrir.
import { icono } from './tarjetas.js';
import { pintarTexto } from './formato.js';
import { t } from './textos.js';

const DIBUJOS = { PowerShell: 'teclado', WebSearch: 'buscar', WebFetch: 'abrir', Read: 'archivo', Write: 'archivo', Edit: 'archivo', Glob: 'carpeta', Grep: 'buscar' };
const crear = (etiqueta, clase = '', texto) => {
  const e = document.createElement(etiqueta);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
};
const reloj = (ms) => { const s = Math.round(ms / 1000); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`; };

// Los agentes siguen aunque la respuesta ya haya llegado: sus fichas se buscan por su id.
const agentes = new Map();
export function agentePaso({ id, texto, dicho }) {
  const a = agentes.get(id);
  if (!a) return;
  if (texto) {
    const x = texto[document.documentElement.lang] || texto.es;
    a.estado.textContent = x;
    a.pasos.append(crear('li', '', x));
  }
  if (dicho) a.respuesta.replaceChildren(pintarTexto(dicho, t('copiar')));
}
export function agenteFin({ id, mal, resultado }) {
  const a = agentes.get(id);
  if (!a || a.acabado) return;
  a.acabado = true;
  clearInterval(a.tic);
  a.caja.dataset.estado = mal ? 'mal' : 'hecho';
  a.caja.querySelector('use').setAttribute('href', mal ? '#i-error' : '#i-hecho');
  a.estado.textContent = t(mal ? 'agenteMal' : 'agenteHecho');
  if (resultado) a.respuesta.replaceChildren(pintarTexto(resultado, t('copiar')));
}

export function crearObra() {
  const inicio = Date.now();
  const caja = crear('details', 'obra');
  caja.open = true;
  const titulo = crear('summary');
  const puntos = crear('span', 'puntos');
  puntos.append(...[1, 2, 3].map(() => crear('i')));
  const texto = crear('span', 'obra-texto', t('pensando'));
  const tiempo = crear('time', '', '0 s');
  titulo.append(puntos, texto, tiempo);
  const plan = crear('ol', 'plan');
  const pasos = crear('div', 'obra-pasos');
  const equipo = crear('div', 'agentes');
  caja.append(titulo, plan, equipo, pasos);
  const abiertos = new Map();
  let cuantos = 0;
  const tic = setInterval(() => { tiempo.textContent = reloj(Date.now() - inicio); }, 1000);

  return {
    nodo: caja,
    vacia: () => !cuantos && !equipo.children.length && !plan.children.length && !pasos.children.length,
    decir: (x) => { texto.textContent = x; },
    plan(lista) {
      plan.replaceChildren(...lista.map((x) => {
        const li = crear('li', x.estado);
        const marca = crear('span', 'marca');
        if (x.estado === 'hecho') marca.append(icono('hecho'));
        li.append(marca, crear('span', '', x.paso));
        return li;
      }));
    },
    agente({ id, nombre, clase, encargo }) {
      const ficha = crear('details', 'agente');
      const cabeza = crear('summary');
      const tiempo = crear('time', '', '0 s');
      const estado = crear('small', '', t('agenteEmpieza'));
      cabeza.append(icono('agente'), crear('b', '', nombre), tiempo, estado);
      cabeza.title = clase;
      const dentro = crear('div', 'agente-dentro');
      const lista = crear('ul');
      const respuesta = crear('div');
      if (encargo) dentro.append(crear('p', 'nota', encargo.length > 600 ? `${encargo.slice(0, 600)}…` : encargo));
      dentro.append(lista, respuesta);
      ficha.append(cabeza, dentro);
      equipo.append(ficha);
      const desde = Date.now();
      agentes.set(id, { caja: ficha, estado, pasos: lista, respuesta, tic: setInterval(() => { tiempo.textContent = reloj(Date.now() - desde); }, 1000) });
      texto.textContent = nombre;
    },
    nota(x) { pasos.append(crear('p', 'nota', x)); },
    paso({ id, herramienta, texto: que, detalle }) {
      cuantos++;
      const fila = crear('details', 'paso-obra');
      const cabeza = crear('summary');
      cabeza.append(icono(DIBUJOS[herramienta] || 'ventana'), crear('span', '', que));
      fila.append(cabeza);
      if (detalle) fila.append(crear('pre', '', detalle));
      pasos.append(fila);
      abiertos.set(id, fila);
      texto.textContent = que;
    },
    pasoFin({ id, mal, resultado }) {
      const fila = abiertos.get(id);
      if (!fila) return;
      if (mal) fila.classList.add('mal');
      if (resultado) fila.append(crear('pre', 'salida', resultado));
    },
    terminar(interrumpida = false) {
      clearInterval(tic);
      puntos.remove();
      caja.classList.add('hecha');
      caja.open = Boolean(equipo.children.length); // Con agentes se deja abierto: puede que sigan.
      texto.textContent = `${t(interrumpida ? 'obraCortada' : 'obraHecha', reloj(Date.now() - inicio))}${cuantos ? ` · ${t(cuantos === 1 ? 'unPaso' : 'pasos', cuantos)}` : ''}`;
      tiempo.remove();
    },
  };
}
