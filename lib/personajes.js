// Los personajes que se pueden elegir: cada .json de la carpeta avatar es uno.
// El principal va primero. Las variantes de Neco comparten el mapa de expresiones.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const PRINCIPAL = 'avatar.json';
function leerPersonajes(carpeta) {
  const leer = (n) => JSON.parse(fs.readFileSync(path.join(carpeta, n), 'utf8'));
  const principal = leer(PRINCIPAL);
  const otros = fs.readdirSync(carpeta).filter((n) => n.endsWith('.json') && n !== PRINCIPAL).sort();
  const secundarios = otros.map((n) => ({ gestos: principal.gestos, ...leer(n) }));
  return [principal, ...secundarios.filter((p) => p.sonidos !== false), ...secundarios.filter((p) => p.sonidos === false)];
}

const PERSONAJES = leerPersonajes(path.join(__dirname, '..', 'avatar'));
module.exports = { leerPersonajes, PERSONAJES };
