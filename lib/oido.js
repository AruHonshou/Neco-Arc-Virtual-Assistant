// Proceso aparte que convierte la voz en texto, sin internet y sin usar la gráfica.
// Recibe trozos de audio a 16 kHz y devuelve cada frase cuando el usuario hace una pausa.
'use strict';
const path = require('node:path');
const fs = require('node:fs');

const FRECUENCIA = 16000;
const VENTANA = 512;

function crearOido(carpeta) {
  const { OfflineRecognizer, Vad } = require('sherpa-onnx-node');
  const modelo = path.join(carpeta, fs.readdirSync(carpeta).find((n) => n.includes('parakeet')) || 'falta');
  const reconocedor = new OfflineRecognizer({
    featConfig: { sampleRate: FRECUENCIA, featureDim: 80 },
    modelConfig: {
      transducer: {
        encoder: path.join(modelo, 'encoder.int8.onnx'),
        decoder: path.join(modelo, 'decoder.int8.onnx'),
        joiner: path.join(modelo, 'joiner.int8.onnx'),
      },
      tokens: path.join(modelo, 'tokens.txt'),
      modelType: 'nemo_transducer',
      numThreads: 4,
      provider: 'cpu',
      debug: 0,
    },
  });
  const vad = new Vad({
    sileroVad: { model: path.join(carpeta, 'silero_vad.onnx'), threshold: 0.5, minSpeechDuration: 0.2, minSilenceDuration: 0.35, maxSpeechDuration: 30, windowSize: VENTANA },
    sampleRate: FRECUENCIA, numThreads: 1, provider: 'cpu', debug: 0,
  }, 40);

  const PREVIO = FRECUENCIA * 0.5; // Medio segundo antes de detectar voz: ahí empieza el nombre.
  let picoReciente = 0;
  let resto = new Float32Array(0);
  let previo = [];     // Últimas ventanas en silencio.
  let voz = null;      // Ventanas de la frase en curso.
  let nuevas = 0;      // Muestras desde la última transcripción provisional.
  let provisional = '';

  // La misma frase puede empezar en cualquier punto de un bloque. Al terminarla,
  // iguala los márgenes para que una pausa distinta no cambie las palabras.
  function ajustarFrase(muestras) {
    let pico = 0;
    for (const v of muestras) pico = Math.max(pico, Math.abs(v));
    if (!pico) return muestras;
    const umbral = pico * 0.05;
    const margen = Math.round(FRECUENCIA * 0.2); // Conserva las consonantes suaves.
    const inicio = Math.min(PREVIO, muestras.findIndex(v => Math.abs(v) >= umbral));
    const fin = Math.max(muestras.length - PREVIO, muestras.findLastIndex(v => Math.abs(v) >= umbral));
    const sonido = new Float32Array(fin - inicio + 1 + 2 * margen);
    const desde = Math.max(0, inicio - margen);
    sonido.set(muestras.subarray(desde, fin + margen + 1), desde - inicio + margen);
    const ganancia = Math.min(8, 0.8 / pico);
    for (let i = 0; i < sonido.length; i++) sonido[i] *= ganancia;
    return sonido;
  }

  function transcribir(ventanas, final = false) {
    const muestras = new Float32Array(ventanas.length * VENTANA);
    ventanas.forEach((v, i) => muestras.set(v, i * VENTANA));
    const samples = final ? ajustarFrase(muestras) : muestras;
    const flujo = reconocedor.createStream();
    flujo.acceptWaveform({ samples, sampleRate: FRECUENCIA });
    reconocedor.decode(flujo);
    return reconocedor.getResult(flujo).text.trim();
  }

  function cerrarFrase() {
    const texto = voz ? transcribir(voz, true) : '';
    previo = voz ? voz.slice(-8) : previo;
    voz = null;
    nuevas = 0;
    provisional = '';
    return texto;
  }

  return {
    // Devuelve la frase terminada, lo que lleva dicho y si ahora mismo se oye a alguien.
    oir(trozo) {
      const todo = new Float32Array(resto.length + trozo.length);
      todo.set(resto);
      todo.set(trozo, resto.length);
      const frases = [];
      let i = 0;
      for (; i + VENTANA <= todo.length; i += VENTANA) {
        const ventana = todo.slice(i, i + VENTANA);
        // Las primeras sílabas suaves pueden perderse antes de que se detecte la voz.
        // Sube solo las señales débiles, con un límite y una vuelta gradual tras un pico.
        let pico = 0;
        for (const muestra of ventana) pico = Math.max(pico, Math.abs(muestra));
        picoReciente = Math.max(picoReciente * 0.96, pico);
        if (picoReciente > 0 && picoReciente < 0.1) {
          const ganancia = Math.min(8, 0.1 / picoReciente);
          for (let j = 0; j < ventana.length; j++) ventana[j] *= ganancia;
        }
        vad.acceptWaveform(ventana);
        while (!vad.isEmpty()) vad.pop(); // Se usa el audio propio, que no recorta el principio.
        if (vad.isDetected()) {
          voz ||= [...previo];
          voz.push(ventana);
          nuevas += VENTANA;
          if (voz.length * VENTANA > FRECUENCIA * 25) frases.push(cerrarFrase());
        } else if (voz) {
          voz.push(ventana);
          frases.push(cerrarFrase());
        } else {
          previo.push(ventana);
          if (previo.length * VENTANA > PREVIO) previo.shift();
        }
      }
      resto = todo.slice(i);
      // Cuanto más larga es la frase, más cuesta: se mira con menos frecuencia.
      if (voz && nuevas >= FRECUENCIA * (voz.length * VENTANA > FRECUENCIA * 5 ? 1 : 0.35)) {
        nuevas = 0;
        provisional = transcribir(voz);
      }
      return { frases: frases.filter(Boolean), provisional, hablando: Boolean(voz) };
    },
    // Transcribe ya lo que se haya dicho, sin esperar a una pausa.
    acabar() {
      const frase = cerrarFrase();
      vad.reset();
      resto = new Float32Array(0);
      return { frases: frase ? [frase] : [], provisional: '', hablando: false };
    },
    reiniciar() {
      vad.reset();
      picoReciente = 0;
      nuevas = 0;
      voz = null;
      previo = [];
      provisional = '';
      resto = new Float32Array(0);
    },
  };
}

if (process.parentPort) {
  let oido = null;
  process.parentPort.on('message', ({ data }) => {
    try {
      if (data.tipo === 'preparar') {
        oido = crearOido(data.carpeta);
        process.parentPort.postMessage({ tipo: 'listo' });
      } else if (data.tipo === 'reiniciar') {
        oido?.reiniciar();
      } else if (data.tipo === 'acabar' && oido) {
        process.parentPort.postMessage({ tipo: 'oido', sesion: data.sesion, final: true, ...oido.acabar() });
      } else if (data.tipo === 'audio' && oido) {
        process.parentPort.postMessage({ tipo: 'oido', sesion: data.sesion, ...oido.oir(new Float32Array(data.audio)) });
      }
    } catch (e) {
      process.parentPort.postMessage({ tipo: 'error', mensaje: e.message });
    }
  });
}

module.exports = { crearOido };
