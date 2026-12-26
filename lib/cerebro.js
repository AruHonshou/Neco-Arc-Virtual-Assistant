// Los dos tipos de chat usan la misma instalación de Claude Code.
'use strict';
const { crearClaude, hayClaude } = require('./claude');
const { crearAgente } = require('./agente');

const MODELOS = {
  sonnet: { nombre: 'Sonnet 5.6', modelo: 'claude-sonnet-5-6', esfuerzo: 'medium' },
  opus: { nombre: 'Opus 5.6', modelo: 'claude-opus-5-6', esfuerzo: 'medium' },
  haiku: { nombre: 'Haiku 5.5', modelo: 'claude-haiku-5-5', esfuerzo: 'medium' },
};
const INICIAL = 'sonnet';
const ESFUERZOS = ['low', 'medium', 'high', 'xhigh', 'max'];

function crearCerebro(avatar, eventos = {}) {
  let actual = Object.hasOwn(MODELOS, eventos.inicial) ? eventos.inicial : INICIAL;
  let ia = null;
  let agente = eventos.modoAgente === true && hayClaude();
  let esfuerzo = ESFUERZOS.includes(eventos.esfuerzo) ? eventos.esfuerzo : 'medium'; // Solo del modo agente.

  function usar() {
    if (!ia) {
      const m = MODELOS[actual];
      ia = agente ? crearAgente({ avatar, modelo: m.modelo, esfuerzo, eventos }) : crearClaude({ avatar, modelo: m.modelo, esfuerzo: m.esfuerzo, eventos });
    }
    return ia;
  }

  return {
    pensar: async (...datos) => usar().pensar(...datos),
    calentar: async (apps) => usar().calentar(apps),
    parar: (motivo) => ia?.parar?.(motivo),
    esAgente: () => agente,
    ponerAgente(si) {
      agente = si && hayClaude();
      ia?.terminar();
      ia = null;
      return agente;
    },
    planear: (si) => { if (agente) usar().planear?.(si); },
    planeando: () => Boolean(ia?.planeando?.()),
    volver: (marca, archivos, apps) => usar().volver(marca, archivos, apps),
    pararTarea: (id) => ia?.pararTarea?.(id),
    esfuerzo: () => esfuerzo,
    esforzar(nivel) {
      if (!ESFUERZOS.includes(nivel)) return false;
      if (nivel !== esfuerzo) { esfuerzo = nivel; if (agente) { ia?.terminar(); ia = null; } }
      return true;
    },
    reiniciar() { ia?.terminar(); ia = null; },
    modelo: () => actual,
    nombre: () => MODELOS[actual].nombre,
    lista: () => Object.entries(MODELOS).map(([id, m]) => ({ id, nombre: m.nombre })),
    cambiar(id) {
      if (!Object.hasOwn(MODELOS, id)) throw new Error('No conozco ese modelo.');
      if (id === actual) return;
      ia?.terminar();
      ia = null;
      actual = id;
    },
    terminar() {
      ia?.terminar();
      ia = null;
    },
  };
}

module.exports = { crearCerebro };
