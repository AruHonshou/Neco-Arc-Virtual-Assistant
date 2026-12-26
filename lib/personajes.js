// Los personajes que se pueden elegir: cada .json de la carpeta avatar es uno.
// Siempre se empieza con el de avatar.json.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const PRINCIPAL = 'avatar.json';
function leerPersonajes(carpeta) {
  const leer = (n) => JSON.parse(fs.readFileSync(path.join(carpeta, n), 'utf8'));
  const otros = fs.readdirSync(carpeta).filter((n) => n.endsWith('.json') && n !== PRINCIPAL).sort();
  return [leer(PRINCIPAL), ...otros.map(leer)];
}

module.exports = { leerPersonajes };
