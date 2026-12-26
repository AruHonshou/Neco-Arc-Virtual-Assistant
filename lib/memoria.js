// Lo que el asistente recuerda entre sesiones: ajustes, notas, recordatorios y rutinas.
// Se guarda en un archivo del usuario; sin ruta, solo vive en memoria (para las pruebas).
'use strict';
const fs = require('node:fs');
const path = require('node:path');

function crearMemoria(ruta = null) {
  const vacia = { ajustes: {}, notas: [], avisos: [], rutinas: {}, recuerdos: [] };
  let datos = vacia;
  if (ruta && fs.existsSync(ruta)) {
    try {
      datos = { ...vacia, ...JSON.parse(fs.readFileSync(ruta, 'utf8')) };
    } catch {
      fs.renameSync(ruta, `${ruta}.dañado-${Date.now()}`); // No se pierde: queda para revisarlo.
    }
  }
  function guardar() {
    if (!ruta) return;
    fs.mkdirSync(path.dirname(ruta), { recursive: true });
    fs.writeFileSync(`${ruta}.nuevo`, JSON.stringify(datos, null, 2));
    fs.renameSync(`${ruta}.nuevo`, ruta);
  }
  let siguiente = datos.avisos.reduce((m, a) => Math.max(m, a.id), 0) + 1;

  return {
    ajuste: (k) => datos.ajustes[k],
    ajustar(k, v) { datos.ajustes[k] = v; guardar(); },
    notas: () => [...datos.notas],
    anotar(texto) { datos.notas.push(texto); guardar(); },
    borrarNota(i) { const [n] = datos.notas.splice(i, 1); guardar(); return n; },
    borrarNotas() { datos.notas = []; guardar(); },
    avisos: () => [...datos.avisos].sort((a, b) => a.fecha - b.fecha),
    avisar(fecha, texto) {
      const a = { id: siguiente++, fecha: fecha.getTime(), texto };
      datos.avisos.push(a);
      guardar();
      return a;
    },
    cancelar(id = null) {
      const antes = datos.avisos.length;
      datos.avisos = id === null ? [] : datos.avisos.filter((a) => a.id !== id);
      guardar();
      return antes - datos.avisos.length;
    },
    vencidos(ahora) {
      const listos = datos.avisos.filter((a) => a.fecha <= ahora.getTime());
      if (listos.length) {
        datos.avisos = datos.avisos.filter((a) => a.fecha > ahora.getTime());
        guardar();
      }
      return listos;
    },
    recuerdos: () => [...datos.recuerdos],
    recuerda(texto) {
      const limpio = texto.replace(/\s+/g, ' ').trim();
      if (!limpio || datos.recuerdos.some((r) => r.toLowerCase() === limpio.toLowerCase())) return false;
      datos.recuerdos.push(limpio);
      if (datos.recuerdos.length > 100) datos.recuerdos.shift();
      guardar();
      return true;
    },
    olvida(texto = null) {
      const antes = datos.recuerdos.length;
      const b = texto?.toLowerCase().trim();
      datos.recuerdos = texto === null ? [] : datos.recuerdos.filter((r) => !b || !r.toLowerCase().includes(b));
      guardar();
      return antes - datos.recuerdos.length;
    },
    rutinas: () => Object.values(datos.rutinas),
    rutina: (clave) => (Object.hasOwn(datos.rutinas, clave) ? datos.rutinas[clave] : null),
    aprender(clave, nombre, pasos) { datos.rutinas[clave] = { nombre, pasos }; guardar(); },
    olvidar(clave) {
      const habia = Object.hasOwn(datos.rutinas, clave);
      delete datos.rutinas[clave];
      if (habia) guardar();
      return habia;
    },
  };
}

module.exports = { crearMemoria };
