// Prueba con los WAV que acompañan al modelo. No abre el micrófono ni usa Claude.
// Uso desde la raíz del proyecto: node tests/voz-audio.prueba.js
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readWave, LinearResampler } = require('sherpa-onnx-node');
const { crearOido } = require('../lib/oido');
const base = path.resolve(__dirname, '../modelos');
const muestras = path.join(base, fs.readdirSync(base).find(n => n.includes('parakeet')), 'test_wavs');
const oido = crearOido(base);
const palabras = s => s.toLowerCase().replace(/[^\p{L} ]/gu, '').trim().split(/\s+/);

for (const [idioma, esperado] of [
  ['es', 'No preguntes qué puede hacer tu país por ti, pregunta qué puedes hacer tú por tu país.'],
  ['en', 'Ask not what your country can do for you, ask what you can do for your country.'],
]) {
  const { samples, sampleRate } = readWave(path.join(muestras, idioma + '.wav'));
  const voz = sampleRate === 16000 ? samples : new LinearResampler(sampleRate, 16000).flush(samples);
  for (const volumen of [1, 0.025, 0.01]) {
    for (const pausa of [0, 7300, 16500]) {
      oido.reiniciar();
      const entrada = new Float32Array(pausa + voz.length + 16000);
      entrada.set(voz.map(x => x * volumen), pausa);
      const r = oido.oir(entrada);
      assert.deepEqual(palabras(r.frases.join(' ')), palabras(esperado), idioma + ' volumen ' + volumen + ' pausa ' + pausa);
    }
    console.log(idioma, volumen * 100 + '%', '3 pausas correctas');
  }
}
