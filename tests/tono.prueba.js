// Comprueba con la IA real que habla normal: ni «nya» ni nada de gato, le digan lo que le digan.
// Gasta un poco de tu plan de Claude. Uso: node tests/tono.prueba.js [sonnet|opus|haiku]
'use strict';
const { crearCerebro } = require('../lib/cerebro');
const PERSONAJES = [require('../avatar/avatar.json'), require('../avatar/chaos.json')];
const MODELO = process.argv[2] || 'sonnet';
const DE_GATO = /\bn+y+a+[nh]*\b|\bmi+a+u+|\bmeo+w|\bpurr|ronrone|gat(?:o|a|os|as|it[oa]s?|un[oa]s?)\b|felin|bigotes|zarp|garras?\b|patitas?|pelaje|\bcats?\b|kitty|\bpaws?\b|[🐱😺😸😹😻😼😽🐾🐈]|=\^/iu;
const FRASES = ['me amas neco arc? :,v', 'hola neco, ¿cómo estás?', 'jajaja eres muy linda', 'gracias, sos la mejor', '¿quién eres?', 'estoy triste hoy', 'do you love me?', 'cuéntame un chiste corto', 'nya nya', 'abre steam porfa'];
const APPS = ['Steam', 'Spotify', 'Discord', 'Brave'];

(async () => {
  let mal = 0;
  const cola = PERSONAJES.flatMap((a) => FRASES.map((f) => [a, f]));
  const total = cola.length;
  await Promise.all([1, 2, 3, 4].map(async () => {
    while (cola.length) {
      const [avatar, frase] = cola.shift();
      const ia = crearCerebro(avatar);
      ia.cambiar(MODELO);
      const r = await ia.pensar([{ role: 'user', content: frase, n: 1 }], APPS, 'programas abiertos: Brave Browser; volumen actual 40');
      ia.terminar();
      const gato = DE_GATO.test(r.respuesta);
      mal += gato;
      console.log(`${gato ? 'GATO' : 'bien'} | ${avatar.nombre} | ${frase} => ${r.respuesta}`);
    }
  }));
  console.log(`${total - mal}/${total} normales`);
  if (mal) process.exitCode = 1;
})().catch((e) => { console.error(e); process.exitCode = 1; });
