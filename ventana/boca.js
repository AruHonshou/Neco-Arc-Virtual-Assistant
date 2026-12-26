// La boca del avatar: qué forma tiene y cuánto se abre en cada momento. Con sonido sigue su
// volumen; sin él, las vocales del texto. No sabe nada de Three.js: solo hace cuentas.
export const FORMAS = { a: 'aa', e: 'ee', i: 'ih', o: 'oh', u: 'ou' };
const SILABA = 140;      // Milisegundos por sílaba.
const COLA = 30;         // Sílabas pendientes como mucho: unos cuatro segundos.
const MINIMO = 5;        // Un «Listo» suelto casi no se vería.
const SILENCIO = 0.01;
const CIFRAS = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve'];

export const silabas = (texto) => (texto.replace(/\d/g, (n) => `${CIFRAS[n]} `).normalize('NFD').toLowerCase().match(/[aeiou]+|[.,;:!?\n]+/g) || []).map((x) => FORMAS[x[0]] || '');

export function crearBoca() {
  let cola = [];
  let sonido = null;     // { hasta, nivel } mientras suena algo suyo.
  let empieza = 0;       // Cuándo empezó la sílaba actual.
  let forma = 'aa';
  let abierta = 0;
  let vuelta = 0;
  let pico = 0;          // Lo más fuerte del sonido: unos están grabados más bajos que otros.
  // Sin texto (un saludo, por ejemplo) también tiene que variar.
  const ritmo = (ahora) => Math.sin(Math.PI * Math.min(1, (ahora - empieza + 8) / (SILABA + 8))) ** 0.7;
  const siguiente = () => cola.find((x, i) => x && cola.splice(0, i + 1)) || Object.values(FORMAS)[(vuelta += 2) % 5];

  return {
    // Lo que va diciendo. Si se acumula mucho, sigue por lo último.
    decir(texto) { cola = [...cola, ...silabas(texto)].slice(-COLA); },
    empezar(texto) {
      cola = silabas(texto).slice(0, COLA);
      const vocales = cola.filter(Boolean);
      if (vocales.length) while (cola.length < MINIMO) cola.push(...vocales);
    },
    sonar({ segundos, nivel }, ahora) { sonido = { hasta: ahora + segundos * 1000, nivel }; empieza = 0; pico = 0.04; },
    callar() { cola = []; sonido = null; },
    // Se llama en cada fotograma. Devuelve null con la boca quieta.
    mover(ahora, paso) {
      let meta = 0;
      if (sonido && ahora > sonido.hasta) { sonido = null; cola = []; }
      if (sonido) {
        const volumen = sonido.nivel();
        pico = Math.max(volumen, pico * 0.995);
        if (volumen >= SILENCIO) {
          if (ahora - empieza > SILABA) { forma = siguiente(); empieza = ahora; }
          // El volumen dice cuánto se abre; el ritmo de las sílabas, que se abra y se cierre.
          meta = Math.min(1, 0.3 + volumen / pico) * (0.15 + 0.85 * ritmo(ahora));
        }
      } else if (cola.length) {
        if (ahora - empieza > SILABA) {
          if (empieza && ahora - empieza < SILABA * 3) cola.shift();
          empieza = ahora;
          if (cola[0]) forma = cola[0];
        }
        meta = cola[0] ? ritmo(ahora) : 0;
      }
      abierta += (meta - abierta) * (1 - Math.exp(-paso / (meta > abierta ? 15 : 25)));
      if (!sonido && !cola.length && abierta < 0.03) { abierta = 0; return null; }
      return { forma, abierta };
    },
  };
}
