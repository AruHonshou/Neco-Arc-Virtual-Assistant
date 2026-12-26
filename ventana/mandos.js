// Los mandos del modo agente: menú de comandos («/») y de archivos («@»), modo plan, modelo,
// esfuerzo, consumo del plan, preguntas con opciones y tareas en segundo plano.
import { icono, pintarPasos } from './tarjetas.js';
import { pintarTexto } from './formato.js';
import { t } from './textos.js';

const $ = (id) => document.getElementById(id);
const crear = (etiqueta, clase = '', texto) => {
  const e = document.createElement(etiqueta);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  if (etiqueta === 'button') e.type = 'button';
  return e;
};
const llano = (x) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// Solo tienen sentido en la terminal o los resuelve esta ventana a su manera.
const OCULTOS = /^(?:_|workflow-launch|design-|heapdump$|color$|focus$|rename$|output-style$|config$|exit$|quit$|clear$|model$|effort$|resume$|help$)/;

export function crearMandos({ inicio, entrada, mandar, decir, globo, alCambiarModelo, alNueva, alAbrir, alVolver, abrirAjustes }) {
  let comandos = [];
  let plan = inicio.planeando;

  // ---------- Comandos propios ----------
  const propios = {
    plan: (resto) => { ponerPlan(true); if (resto) mandar(resto); },
    model: (resto) => elegir('modelo-agente', resto),
    effort: (resto) => elegir('esfuerzo', resto),
    clear: () => alNueva(),
    resume: () => verConversaciones(),
    permissions: () => abrirAjustes(true),
    rewind: () => { if (!alVolver()) decir(t('sinVolver')); },
    memory: async () => decir(t('memoriaAbierta', await window.asistente.memoriaProyecto())),
    export: async () => {
      const a = await window.asistente.exportar();
      if (a) globo('orgullo', pintarPasos([{ icono: 'archivo', texto: '', tarjeta: { tipo: 'archivos', titulo: t('exportada'), filas: [a] } }]));
      else decir(t('sinConversacion'));
    },
    status: () => verEstado(),
    mcp: () => verEstado(true),
    help: () => ayuda(),
  };
  // «/model opus» lo cambia directamente; «/model» solo abre el selector.
  function elegir(grupo, valor) {
    const opcion = valor && [...document.getElementsByName(grupo)].find((o) => llano(o.value).startsWith(llano(valor)) || llano(o.closest('label').textContent).includes(llano(valor)));
    if (opcion) opcion.click();
    else abrirSelector(true);
  }
  const lista = () => [
    ...Object.keys(propios).map((nombre) => ({ nombre, que: t('comandos')[nombre], propio: true })),
    ...comandos.filter((c) => !OCULTOS.test(c.nombre) && !propios[c.nombre]),
  ];
  function ayuda() {
    globo('orgullo', pintarTexto(`${t('ayudaComandos')}\n\n${lista().map((c) => `- \`/${c.nombre}\` ${c.que || ''}`).join('\n')}`, t('copiar')));
  }

  async function verEstado(soloConectores = false) {
    const e = await window.asistente.estado();
    const conectores = e.conectores.length ? e.conectores.map((c) => `- ${c.name}: ${t(c.status === 'connected' ? 'conectado' : 'sinConectar')}`).join('\n') : `- ${t('sinConectores')}`;
    const datos = `| | |\n|---|---|\n| ${t('modeloTitulo')} | ${e.modelo} · ${t('esfuerzos')[e.esfuerzo][0]} |\n| ${t('carpetaTitulo')} | \`${e.carpeta}\` |\n| Claude Code | ${e.version || '—'} |\n| ${t('cuenta')} | ${t('cuentaPlan')} |\n\n`;
    globo('orgullo', pintarTexto(`${soloConectores ? '' : datos}**${t('conectores')}**\n${conectores}${soloConectores ? `\n\n${t('conectoresAyuda')}` : ''}`, t('copiar')));
  }

  // Devuelve true si el texto era un comando de esta ventana.
  function ejecutar(texto) {
    const m = texto.trim().match(/^\/([a-z][\w:-]*)\s*([\s\S]*)$/i);
    if (!m || !Object.hasOwn(propios, m[1].toLowerCase())) return false;
    propios[m[1].toLowerCase()](m[2].trim());
    return true;
  }

  // ---------- Menú al escribir «/» o «@» ----------
  const menu = $('menu');
  let opciones = [];
  let elegida = 0;
  let pedido = 0;
  function pintarMenu() {
    menu.hidden = !opciones.length;
    entrada.setAttribute('aria-expanded', String(!menu.hidden));
    menu.replaceChildren(...opciones.map((o, i) => {
      const b = crear('button', i === elegida ? 'elegida' : '');
      b.setAttribute('role', 'option');
      b.setAttribute('aria-selected', String(i === elegida));
      b.id = `opcion-${i}`;
      b.append(crear('b', '', o.titulo), crear('span', '', o.que || ''));
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); elegida = i; usarOpcion(); });
      return b;
    }));
    if (opciones.length) entrada.setAttribute('aria-activedescendant', `opcion-${elegida}`);
    else entrada.removeAttribute('aria-activedescendant');
    menu.children[elegida]?.scrollIntoView({ block: 'nearest' });
  }
  const cerrarMenu = () => { opciones = []; pintarMenu(); };
  function usarOpcion() {
    const o = opciones[elegida];
    cerrarMenu();
    if (!o) return;
    o.usar();
    entrada.focus();
    entrada.dispatchEvent(new Event('input'));
  }
  async function mirar() {
    if (document.body.dataset.modo !== 'agente') { if (opciones.length) cerrarMenu(); return; }
    const antes = entrada.value.slice(0, entrada.selectionStart);
    const barra = entrada.value.match(/^\/([\w:-]*)$/);
    const arroba = antes.match(/(?:^|\s)@([^\s@]*)$/);
    elegida = 0;
    if (barra) {
      const b = llano(barra[1]);
      const peso = (c) => (llano(c.nombre).startsWith(b) ? 0 : llano(c.nombre).includes(b) ? 1 : llano(c.que || '').includes(b) && b.length > 2 ? 2 : 9);
      opciones = lista().map((c) => [peso(c), c]).filter(([p]) => p < 9).sort((x, y) => x[0] - y[0]).slice(0, 60)
        .map(([, c]) => ({ titulo: `/${c.nombre}`, que: c.que, usar: () => { entrada.value = `/${c.nombre} `; if (c.propio && !['plan', 'model', 'effort'].includes(c.nombre)) { entrada.value = ''; propios[c.nombre](''); } } }));
    } else if (arroba) {
      const n = ++pedido;
      const archivos = await window.asistente.buscarArchivos(arroba[1]);
      if (n !== pedido) return;
      opciones = archivos.map((a) => ({
        titulo: a.split('/').pop(), que: a,
        usar: () => { const i = antes.length - arroba[1].length; entrada.setRangeText(`${/\s/.test(a) ? `"${a}"` : a} `, i, antes.length, 'end'); },
      }));
    } else opciones = [];
    pintarMenu();
  }
  entrada.addEventListener('input', mirar);
  entrada.addEventListener('blur', cerrarMenu);
  // Va antes que el Intro de enviar.
  entrada.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && e.shiftKey && document.body.dataset.modo === 'agente') { e.preventDefault(); ponerPlan(!plan); return; }
    if (menu.hidden) return;
    // Un comando escrito entero se lanza con un solo Intro.
    if (e.key === 'Enter' && opciones[elegida]?.titulo === entrada.value.trim()) { cerrarMenu(); return; }
    const mover = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (mover) elegida = (elegida + mover + opciones.length) % opciones.length;
    else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); e.stopImmediatePropagation(); usarOpcion(); return; } else if (e.key === 'Escape') cerrarMenu();
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
    pintarMenu();
  }, true);

  // ---------- Modo plan, modelo y esfuerzo ----------
  function pintarPlan() {
    $('mando-plan').setAttribute('aria-pressed', String(plan));
    $('mando-plan').lastElementChild.textContent = t(plan ? 'modoPlan' : 'modoNormal');
    $('mando-plan').title = t('modoPlanDetalle');
    document.body.classList.toggle('planeando', plan);
  }
  function ponerPlan(si, avisar = true) {
    plan = si;
    pintarPlan();
    if (avisar) window.asistente.planear(si);
  }
  $('mando-plan').addEventListener('click', () => ponerPlan(!plan));

  // Modelo y esfuerzo comparten menú: son la misma decisión, cuánto pensar y cuánto gastar.
  const ESFUERZOS = ['low', 'medium', 'high', 'xhigh', 'max'];
  let modeloActual = inicio.modelo;
  let esfuerzo = inicio.esfuerzo;
  function abrirSelector(si) {
    $('selector').hidden = !si;
    $('mando-cerebro').setAttribute('aria-expanded', String(si));
    if (si) $('selector').querySelector('input:checked')?.focus();
  }
  function opcion(grupo, valor, elegido, clase, ...contenido) {
    const fila = crear('label', clase);
    const radio = crear('input');
    radio.type = 'radio';
    radio.name = grupo;
    radio.value = valor;
    radio.checked = elegido;
    fila.append(radio, ...contenido);
    return [fila, radio];
  }
  function pintarSelector() {
    const nombres = t('modelos');
    $('mando-cerebro').querySelector('b').textContent = nombres[modeloActual]?.[0] || '';
    $('mando-cerebro').querySelector('span').textContent = t('esfuerzos')[esfuerzo][0];
    $('selector-modelos').replaceChildren(...inicio.modelos.map(({ id }) => {
      const [fila, radio] = opcion('modelo-agente', id, id === modeloActual, 'modelo', crear('b', '', nombres[id][0]), crear('small', '', nombres[id][1]), icono('hecho'));
      radio.addEventListener('change', () => alCambiarModelo(id));
      return fila;
    }));
    $('selector-niveles').replaceChildren(...ESFUERZOS.map((id) => {
      const [fila, radio] = opcion('esfuerzo', id, id === esfuerzo, '', t('esfuerzos')[id][0]);
      radio.addEventListener('change', () => {
        esfuerzo = id;
        window.asistente.esforzar(id);
        $('mando-cerebro').querySelector('span').textContent = t('esfuerzos')[id][0];
        $('nivel-detalle').textContent = t('esfuerzos')[id][1];
      });
      return fila;
    }));
    $('nivel-detalle').textContent = t('esfuerzos')[esfuerzo][1];
  }
  $('mando-cerebro').addEventListener('click', () => abrirSelector($('selector').hidden));
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#selector, #mando-cerebro')) abrirSelector(false); });
  $('selector').addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' && e.key !== 'Enter') return;
    e.preventDefault();
    e.stopPropagation();
    abrirSelector(false);
    entrada.focus();
  });

  // ---------- Consumo del plan ----------
  let uso = inicio.uso;
  function pintarUso() {
    const caja = $('uso');
    caja.hidden = !uso?.horas;
    if (caja.hidden) return;
    const vuelve = (v) => new Date(v.vuelve * 1000).toLocaleString(document.documentElement.lang, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
    caja.replaceChildren(...[[uso.horas, 'uso5h', 'usoVuelve'], [uso.semana, 'usoSemana', 'usoSemanaVuelve']].filter(([v]) => v).map(([v, nombre, cuando]) => {
      const fila = crear('span', v.parte >= 0.8 ? 'mucho' : '');
      const barra = crear('i');
      barra.style.setProperty('--parte', Math.min(1, v.parte));
      fila.title = t(cuando, vuelve(v));
      fila.append(t(nombre), barra, `${Math.round(v.parte * 100)} %`);
      return fila;
    }));
  }

  // ---------- Preguntas y aprobación del plan ----------
  let pendiente = null;
  const cerrarPendiente = (texto) => {
    if (!pendiente) return;
    pendiente.querySelectorAll('button, input, textarea').forEach((x) => { x.disabled = true; });
    pendiente.classList.add('contestada');
    if (texto) pendiente.append(crear('p', 'elegido', texto));
    pendiente = null;
  };
  function preguntar(preguntas) {
    const caja = crear('form', 'pregunta formato');
    const respuestas = preguntas.map(() => new Set());
    preguntas.forEach((p, i) => {
      const grupo = crear('fieldset');
      grupo.append(crear('legend', '', p.question));
      for (const o of p.options || []) {
        const b = crear('button', 'opcion');
        b.setAttribute('aria-pressed', 'false');
        b.append(crear('b', '', o.label), crear('span', '', o.description || ''));
        b.addEventListener('click', () => {
          if (!p.multiSelect) { respuestas[i].clear(); grupo.querySelectorAll('.opcion').forEach((x) => x.setAttribute('aria-pressed', 'false')); }
          const puesto = b.getAttribute('aria-pressed') === 'true';
          b.setAttribute('aria-pressed', String(!puesto));
          if (puesto) respuestas[i].delete(o.label); else respuestas[i].add(o.label);
          // Una sola pregunta de una sola respuesta: basta con pulsar.
          if (preguntas.length === 1 && !p.multiSelect) enviar();
        });
        grupo.append(b);
      }
      const otra = crear('input', 'otra');
      otra.placeholder = t('otraRespuesta');
      otra.setAttribute('aria-label', t('otraRespuesta'));
      grupo.append(otra);
      caja.append(grupo);
    });
    const enviar = () => {
      const dichas = Object.fromEntries(preguntas.map((p, i) => {
        const otra = caja.querySelectorAll('.otra')[i].value.trim();
        return [p.question, [...respuestas[i], ...(otra ? [otra] : [])].join(', ')];
      }).filter(([, v]) => v));
      if (!Object.keys(dichas).length) return;
      window.asistente.contestar(dichas);
      cerrarPendiente(Object.values(dichas).join(' · '));
    };
    const pie = crear('div', 'botones');
    const listo = crear('button', 'principal', t('responder'));
    listo.type = 'submit';
    const saltar = crear('button', 'secundario', t('saltar'));
    saltar.addEventListener('click', () => { window.asistente.contestar(null); cerrarPendiente(t('saltada')); });
    pie.append(listo, saltar);
    caja.append(pie);
    caja.addEventListener('submit', (e) => { e.preventDefault(); enviar(); });
    pendiente = caja;
    globo('duda', caja);
  }
  function aprobarPlan(texto) {
    const caja = crear('div', 'pregunta plan-propuesto formato');
    caja.append(crear('strong', '', t('planPropuesto')), pintarTexto(texto, t('copiar')));
    const pie = crear('div', 'botones');
    const si = crear('button', 'principal', t('planAprobar'));
    const no = crear('button', 'secundario', t('planSeguir'));
    si.addEventListener('click', () => { window.asistente.contestar({ si: true }); cerrarPendiente(t('planAprobado')); });
    no.addEventListener('click', () => { window.asistente.contestar({ si: false }); cerrarPendiente(t('planEnEspera')); entrada.focus(); });
    pie.append(si, no);
    caja.append(pie, crear('small', '', t('planComentar')));
    pendiente = caja;
    globo('orgullo', caja);
  }

  // ---------- Segundo plano ----------
  let tareas = [];
  function pintarTareas() {
    $('tareas').hidden = !tareas.length;
    $('tareas').replaceChildren(...tareas.map((x) => {
      const fila = crear('span', 'tarea');
      const b = crear('button');
      b.title = t('pararTarea', x.nombre);
      b.setAttribute('aria-label', b.title);
      b.append(icono('parar'));
      b.addEventListener('click', () => window.asistente.pararTarea(x.id));
      fila.append(crear('i'), crear('span', '', x.nombre), b);
      return fila;
    }));
  }

  // ---------- Conversaciones anteriores ----------
  async function verConversaciones() {
    const todas = await window.asistente.conversaciones();
    if (!todas.length) { decir(t('sinConversaciones')); return; }
    const caja = crear('div', 'archivos');
    for (const c of todas) {
      const b = crear('button');
      b.append(crear('b', '', c.titulo), crear('small', '', `\u200e${new Date(c.fecha).toLocaleString(document.documentElement.lang, { dateStyle: 'medium', timeStyle: 'short' })} · ${c.carpeta.split(/[\\/]/).pop()}`));
      b.addEventListener('click', async () => alAbrir(await window.asistente.abrirConversacion(c.id)));
      caja.append(b);
    }
    const todo = crear('div', 'formato');
    todo.append(crear('strong', '', t('conversaciones')), caja);
    globo('orgullo', todo);
  }

  return {
    ejecutar,
    cerrarMenu,
    pendiente: () => Boolean(pendiente),
    contestadaEscribiendo: (texto) => cerrarPendiente(texto),
    recibir(m) {
      switch (m.tipo) {
        case 'comandos':
          if (m.comandos) comandos = m.comandos.map((c) => ({ nombre: c.name, que: c.description }));
          else if (!comandos.length) comandos = (m.nombres || []).map((nombre) => ({ nombre }));
          return true;
        case 'modo': ponerPlan(m.plan, false); return true;
        case 'uso': uso = m; pintarUso(); return true;
        case 'tareas': tareas = m.lista; pintarTareas(); return true;
        case 'preguntas': preguntar(m.preguntas); return true;
        case 'plan-propuesto': aprobarPlan(m.texto); return true;
        case 'interaccion-fin': cerrarPendiente(''); return true;
        default: return false;
      }
    },
    traducir(modelo) {
      modeloActual = modelo;
      $('t-modelo').textContent = t('modeloTitulo');
      $('t-esfuerzo').textContent = t('esfuerzo');
      $('selector').setAttribute('aria-label', t('cerebro'));
      pintarSelector();
      menu.setAttribute('aria-label', t('menuComandos'));
      pintarPlan();
      pintarUso();
    },
  };
}
