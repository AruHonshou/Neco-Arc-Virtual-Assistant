// Prueba el manos libres con grabaciones WAV mono en bloques de 100 ms.
// Uso: node tests/oido.prueba.js uno.wav [dos.wav…]
'use strict';
const { readWave, LinearResampler } = require('sherpa-onnx-node');
const path = require('node:path');
const { crearOido } = require('../lib/oido');
const { trasLlamada } = require('../lib/ordenes');
const { llamada } = require('../avatar/avatar.json');
const oido = crearOido(path.join(__dirname, '..', 'modelos'));
for (const archivo of process.argv.slice(2)) {
  const { samples, sampleRate } = readWave(archivo);
  const voz = sampleRate === 16000 ? samples : new LinearResampler(sampleRate, 16000).flush(samples);
  const audio = new Float32Array(voz.length + 16000); // Pausa final para no perder la última palabra.
  audio.set(voz);
  oido.reiniciar();
  let empezo = null;
  let oyo = null;
  let peor = 0;
  console.log(`\n${path.basename(archivo)}`);
  for (let i = 0; i < audio.length; i += 1600) {
    const t = performance.now();
    const r = oido.oir(audio.slice(i, i + 1600));
    peor = Math.max(peor, performance.now() - t);
    const s = (i / 16000).toFixed(1);
    if (r.hablando && empezo === null) empezo = i / 16000;
    if (r.provisional && oyo === null && trasLlamada(r.provisional, llamada) !== null) { oyo = i / 16000; console.log(`  ${s} s: oye su nombre, ${(oyo - empezo).toFixed(1)} s después de empezar a hablar («${r.provisional}»)`); }
    for (const f of r.frases) { console.log(`  ${s} s: «${f}» → ${JSON.stringify(trasLlamada(f, llamada))}`); empezo = null; }
  }
  console.log(`  lo que más tardó un trozo: ${Math.round(peor)} ms`);
}
