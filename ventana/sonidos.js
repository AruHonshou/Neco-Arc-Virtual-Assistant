// Los sonidos del asistente, de avatar/sonidos. Suenan al azar con cualquier respuesta;
// si alguno se llama como un gesto («risa-1.wav»), se reserva para ese gesto.
const FUERZA = 0.07; // Volumen medio al que se igualan todos.

// «alSonar» recibe cuánto dura y una función con el volumen de cada momento.
export function crearSonidos({ propios = [], gestos = [], activos = true, alSonar }) {
  let analizador = null;
  let muestras = null;
  function volumen() {
    analizador.getFloatTimeDomainData(muestras);
    let suma = 0;
    for (const v of muestras) suma += v * v;
    return Math.sqrt(suma / muestras.length);
  }
  let contexto = null;
  let sonando = null;
  let sesion = 0;
  function detener() {
    sesion++; // También invalida los audios que aún se estén cargando.
    sonando?.stop();
    sonando = null;
  }
  const cargados = new Map();
  const barajas = new Map();
  const de = (gesto) => propios.filter((f) => f.nombre.toLowerCase().startsWith(gesto)).map((f) => f.url);
  let generales = [];
  function repartir() {
    const reservados = new Set(gestos.flatMap(de));
    generales = propios.map((f) => f.url).filter((u) => !reservados.has(u));
  }
  repartir();

  // Como barajar cartas: suenan todos antes de repetir, y nunca el mismo dos veces seguidas.
  function siguiente(gesto) {
    const suyos = de(gesto);
    const [clave, lista] = suyos.length ? [gesto, suyos] : ['', generales];
    if (!lista.length) return null;
    const antes = barajas.get(clave) || { quedan: [], ultimo: null };
    if (!antes.quedan.length) {
      antes.quedan = [...lista];
      for (let i = antes.quedan.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [antes.quedan[i], antes.quedan[j]] = [antes.quedan[j], antes.quedan[i]];
      }
      if (antes.quedan.length > 1 && antes.quedan.at(-1) === antes.ultimo) antes.quedan.unshift(antes.quedan.pop());
    }
    antes.ultimo = antes.quedan.pop();
    barajas.set(clave, antes);
    return antes.ultimo;
  }

  async function cargar(ruta) {
    const sonido = await contexto.decodeAudioData(await (await fetch(ruta)).arrayBuffer());
    // El volumen se mide solo donde suena, sin contar los silencios.
    const s = sonido.getChannelData(0);
    let suma = 0;
    let n = 0;
    for (const v of s) if (Math.abs(v) > 0.02) { suma += v * v; n++; }
    return { sonido, nivel: n ? Math.min(1, FUERZA / Math.sqrt(suma / n)) : 0 };
  }

  return {
    // Los sonidos de otro personaje.
    usar(nuevos) {
      detener();
      propios = nuevos;
      barajas.clear();
      repartir();
    },
    activar(si) {
      activos = si;
      if (!si) detener();
    },
    async sonar(gesto) {
      if (!activos) return null;
      const ruta = siguiente(gesto);
      if (!ruta) return null;
      const turno = sesion;
      contexto ||= new AudioContext();
      if (!cargados.has(ruta)) cargados.set(ruta, cargar(ruta).catch((e) => { console.error(`[sonido] ${e.message}`); return null; }));
      const listo = await cargados.get(ruta);
      if (!listo || !activos || turno !== sesion) return null;
      sonando?.stop();
      const fuente = contexto.createBufferSource();
      const nivel = contexto.createGain();
      nivel.gain.value = listo.nivel;
      fuente.buffer = listo.sonido;
      if (!analizador) {
        analizador = contexto.createAnalyser();
        analizador.fftSize = 1024;
        muestras = new Float32Array(analizador.fftSize);
        analizador.connect(contexto.destination);
      }
      fuente.connect(nivel).connect(analizador);
      fuente.start();
      alSonar?.({ segundos: listo.sonido.duration, nivel: volumen });
      sonando = fuente;
      fuente.onended = () => { if (sonando === fuente) sonando = null; };
      return ruta;
    },
  };
}
