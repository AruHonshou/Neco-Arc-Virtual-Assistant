// Solo para capturas y pruebas visuales. Se carga antes que main.js.
// Devuelve en orden las respuestas preparadas. No inicia Claude ni interpreta mensajes.
'use strict';
module.exports = function simularClaude({ caso = 'listo', respuestas = [] } = {}) {
  const claude = require('../lib/claude');
  const estado = { instalado: caso !== 'nada', sesion: caso === 'listo' };
  claude.hayClaude = () => estado.instalado;
  claude.estadoClaude = async () => estado;
  claude.prepararClaude = async () => { throw new Error('La prueba no instala Claude ni inicia sesión.'); };
  const crear = () => ({
    calentar: async () => {},
    terminar() {},
    async pensar() {
      if (!estado.sesion || !respuestas.length) throw new Error('No se esperaba otra consulta en la simulación.');
      return { respuesta: '', ordenes: [], ...respuestas.shift() };
    },
  });
  claude.crearClaude = crear;
  require('../lib/agente').crearAgente = crear;
  console.log('Claude simulado para la prueba visual.');
};
