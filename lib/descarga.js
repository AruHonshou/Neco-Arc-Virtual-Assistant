// Descarga el reconocedor de voz la primera vez. Comprueba la huella de cada archivo antes
// de usarlo y no deja nada a medias si falla o se cancela.
'use strict';
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// Siempre la misma versión, por su número de cambio: así nadie puede reemplazar los archivos.
// (La copia comprimida de GitHub la sustituyeron el 25/12/2026 y dejó de coincidir la huella.)
const MODELO = 'sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8';
const VERSION = `https://huggingface.co/csukuangfj/${MODELO}/resolve/47ae16ffe8296c615b38407145d645adf5f9e8c0`;
const ARCHIVOS = [
  { nombre: 'encoder.int8.onnx', bytes: 653312901, sha256: '269c3819b33395c9a85b68afa6378d76cb52ccb2f38cb9e657285c23e0a1ebe8' },
  { nombre: 'decoder.int8.onnx', bytes: 11845274, sha256: '0222a86147299d4dee90edf95b6d13827edb42ad8b7c9cf0b2582f030937c0b5' },
  { nombre: 'joiner.int8.onnx', bytes: 6355277, sha256: 'cbd02f3696e9944970111fb439d9c3fd365a80374565f13f2b9c7007d253fc98' },
  { nombre: 'tokens.txt', bytes: 93939, sha256: 'd58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d' },
  { nombre: 'README.md', bytes: 4905, sha256: '701a3375e3fe77308d280c673d34146162d2f1602b44f97d99086e3f537a1119' },
].map((x) => ({ ...x, url: `${VERSION}/${x.nombre}`, carpeta: MODELO }));
ARCHIVOS.push({ nombre: 'silero_vad.onnx', url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/silero_vad.onnx', bytes: 643854, sha256: '9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6' });

async function bajar(url, destino, { bytes, sha256 }, sumar, signal) {
  const r = await fetch(url, { signal });
  if (!r.ok || !r.body) throw new Error(`el servidor respondió ${r.status}`);
  const huella = createHash('sha256');
  const salida = fs.createWriteStream(destino);
  let total = 0;
  try {
    for await (const trozo of r.body) {
      total += trozo.length;
      if (total > bytes) throw new Error('el archivo no es el esperado');
      huella.update(trozo);
      if (!salida.write(trozo)) await new Promise((listo, mal) => { salida.once('drain', listo); salida.once('error', mal); });
      sumar(trozo.length);
    }
  } finally {
    await new Promise((listo) => { salida.end(listo); });
  }
  if (huella.digest('hex') !== sha256) throw new Error('la descarga llegó dañada');
}

// El antivirus puede tener ocupada la carpeta recién creada.
async function mover(de, a) {
  for (let i = 0; ; i++) {
    try { return fs.renameSync(de, a); } catch (e) {
      if (i >= 20) throw e;
      await new Promise((r) => setTimeout(r, 500));
    }
  }
}

// avance({ fase: 'bajando' | 'preparando', parte: 0 a 1 })
async function descargarVoz(carpeta, { avance = () => {}, signal, archivos = ARCHIVOS } = {}) {
  const obra = path.join(carpeta, '.descarga');
  fs.rmSync(obra, { recursive: true, force: true });
  fs.mkdirSync(obra, { recursive: true });
  try {
    const total = archivos.reduce((a, x) => a + x.bytes, 0);
    const libre = fs.statfsSync(carpeta);
    if (libre.bavail * libre.bsize < total * 1.2) throw new Error('no hay espacio suficiente en el disco');
    let hecho = 0;
    let antes = 0;
    for (const x of archivos) {
      const sitio = path.join(obra, x.carpeta || '');
      fs.mkdirSync(sitio, { recursive: true });
      await bajar(x.url, path.join(sitio, x.nombre), x, (n) => {
        hecho += n;
        if (hecho - antes > total / 200 || hecho === total) { antes = hecho; avance({ fase: 'bajando', parte: hecho / total }); }
      }, signal);
    }
    avance({ fase: 'preparando', parte: 1 });
    // El archivo pequeño va el último: su presencia indica que está todo.
    for (const nombre of new Set(archivos.map((x) => x.carpeta || x.nombre))) {
      fs.rmSync(path.join(carpeta, nombre), { recursive: true, force: true });
      await mover(path.join(obra, nombre), path.join(carpeta, nombre));
    }
  } finally {
    fs.rmSync(obra, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
}

module.exports = { descargarVoz, MEGAS: Math.round(ARCHIVOS.reduce((a, x) => a + x.bytes, 0) / 1e6) };
