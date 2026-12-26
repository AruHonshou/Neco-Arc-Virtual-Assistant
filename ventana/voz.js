// Micrófono: «una frase» (botón o atajo) o «manos libres» (hay que llamarlo por su nombre).
// El audio solo va al proceso local que lo convierte en texto; no se guarda ni se envía fuera.
const SIN_HABLAR = 8000;  // Cuánto espera una orden tras llamarlo o pulsar el botón.
const MAXIMO = 20000;     // Con ruido de fondo puede no haber pausas.
const SIGUE = 700;        // Si la frase no parece completa, cuánto espera a que siga.
const FALTA = 2200;       // Y si se ha quedado a medias («en Spotify…», «abre la…»).

export function crearVoz({ alFrase, alEstado, alError, alDespertar }) {
  let audio = null;       // { contexto, flujo } mientras el micrófono está abierto.
  let manosLibres = false;
  let despierto = false;  // Lo que se oiga ahora es para él.
  let hablando = false;
  let dicho = '';         // Lo que ya ha dicho, si la frase va por partes.
  let sesion = 0;
  let relojes = [];

  const avisar = (texto = '', preliminar = false) => alEstado(despierto || preliminar ? 'escuchando' : manosLibres ? 'atento' : 'apagado', hablando, texto);
  const olvidar = () => { relojes.forEach(clearTimeout); relojes = []; };
  const luego = (hacer, ms) => relojes.push(setTimeout(hacer, ms));

  async function abrir(id) {
    const flujo = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    let contexto;
    try {
      if (id !== sesion) return false;
      contexto = new AudioContext({ sampleRate: 16000 });
      await contexto.audioWorklet.addModule('microfono.js');
      if (id !== sesion) return false;
      const nodo = new AudioWorkletNode(contexto, 'microfono', { numberOfOutputs: 0 });
      nodo.port.onmessage = ({ data }) => { if (id === sesion) window.asistente.audio(id, data); };
      contexto.createMediaStreamSource(flujo).connect(nodo);
      audio = { contexto, flujo };
      return true;
    } finally {
      if (audio?.flujo !== flujo) {
        flujo.getTracks().forEach((t) => t.stop());
        contexto?.close();
      }
    }
  }
  function cerrar() {
    if (!audio) return;
    audio.flujo.getTracks().forEach((t) => t.stop());
    audio.contexto.close();
    audio = null;
  }

  function despertar() {
    olvidar();
    despierto = true;
    luego(() => { if (!hablando && !dicho) dormir(); }, SIN_HABLAR);
    luego(() => window.asistente.acabarOido(sesion), MAXIMO);
  }
  function dormir() {
    olvidar();
    despierto = false;
    dicho = '';
    if (!manosLibres) { cerrar(); hablando = false; sesion++; }
    avisar();
  }
  function mandar() {
    const texto = dicho;
    dormir();
    if (texto) alFrase(texto);
  }

  async function empezar() {
    if (audio) return true;
    const id = ++sesion;
    try {
      window.asistente.reiniciarOido();
      return await abrir(id);
    } catch (e) {
      if (id !== sesion) return false;
      manosLibres = false;
      dormir();
      alError(e.name === 'NotAllowedError' ? 'sinPermiso' : 'sinMicro');
      return false;
    }
  }

  // Los avisos del oído se atienden de uno en uno, en orden.
  let cola = Promise.resolve();
  window.asistente.alOir((m) => { cola = cola.then(() => atender(m)).catch(console.error); });

  async function atender(m) {
    if (m.tipo === 'error') {
      manosLibres = false;
      dormir();
      alError('falloVoz', m.mensaje);
      return;
    }
    if (m.tipo !== 'oido' || m.sesion !== sesion || !audio) return;
    hablando = m.hablando;

    for (const frase of m.frases) {
      const r = await window.asistente.paraMi(frase, despierto);
      if (m.sesion !== sesion || !audio) return;
      if (!r) continue; // No le hablaban a él.
      if (r.texto) dicho = `${dicho} ${r.texto}`.trim();
      if (!dicho) { despertar(); alDespertar(); continue; } // Solo ha dicho el nombre: le contesta y espera la orden.
      if (!despierto) despertar();
      const { completa, falta } = (dicho === r.texto ? r : await window.asistente.paraMi(dicho, true)) || {};
      if (m.sesion !== sesion || !audio) return;
      olvidar();
      if (completa && !m.final) { mandar(); return; }
      luego(() => { if (!hablando) mandar(); }, falta ? FALTA : SIGUE); // Quizá solo ha hecho una pausa.
    }
    if (m.final) { if (dicho) mandar(); else dormir(); return; }

    // Muestra que parece haber oído su nombre. Solo la frase definitiva puede despertarlo.
    const preliminar = Boolean(m.provisional && !despierto && manosLibres && await window.asistente.paraMi(m.provisional, false));
    if (m.sesion !== sesion || !audio) return;
    if (!hablando && dicho && !relojes.length) luego(mandar, SIGUE);
    avisar(despierto || preliminar ? `${dicho} ${m.provisional || ''}`.trim() : '', preliminar);
  }

  return {
    async unaVez() {
      // Pulsar otra vez termina la frase sin esperar a la pausa.
      if (despierto) { window.asistente.acabarOido(sesion); return; }
      if (!await empezar()) return;
      despertar();
      avisar();
    },
    async manosLibres(si) {
      manosLibres = si;
      if (si) await empezar();
      if (!manosLibres) dormir();
      avisar();
      return manosLibres;
    },
  };
}
