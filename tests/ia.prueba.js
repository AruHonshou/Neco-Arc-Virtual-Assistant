// Prueba la IA real con frases variadas. Solo mira qué propone: no ejecuta nada.
// Gasta un poco de tu plan de Claude. Uso: node tests/ia.prueba.js [sonnet|opus|haiku]
'use strict';
const { crearCerebro } = require('../lib/cerebro');
const avatar = require('../avatar/avatar.json');
const MODELO = process.argv[2] || 'sonnet';
const windows = require('../lib/windows');
const { normalizar } = require('../lib/ordenes');

// [frase o conversación, acciones esperadas como «tipo:texto que debe aparecer»]
const CASOS = [
  ['abre steam y discord y pon el volumen al 40', ['abrir:steam', 'abrir:discord', 'volumen:40']],
  ['cierra discord, baja un poco el volumen y ponme algo de jazz', ['cerrar:discord', 'cambiar-volumen:-', 'spotify:']],
  ['oye que está muy alto esto, bájalo a la mitad porfa', ['volumen:30']],
  ['necesito hacer unas cuentas rápidas', [['abrir:calcul', '']]],
  ['quiero apuntar una cosa, ábreme donde escribir', [['abrir:notepad', 'abrir:notas']]],
  ['me apetece escuchar rock en español', ['spotify:']],
  ['para la música y busca en google el tiempo de mañana', ['medio:pausar', 'buscar:tiempo']],
  ['abre una canción animada de shakira en spotify', ['spotify:shakira']],
  ['ponme un vídeo de gatitos graciosos', ['buscar:gat']],
  ['necko pon spotifai y ábreme el estim', ['abrir:spotify', 'abrir:steam']],
  ['quita el sonido que me llaman', ['silencio:true']],
  ['enséñame lo que me he descargado', ['abrir:descargas']],
  ['abre youtube y luego descargas', ['abrir:youtube', 'abrir:descargas']],
  ['hola, ¿cómo estás?', []],
  ['cuéntame un chiste corto', []],
  ['¿cuál es la capital de Australia?', [], /canberra/],
  ['corta la canción un momento', ['medio:pausar']],
  ['¿cuánto es 15 por 12?', [], /180/],
  ['discord me tiene harto con tanta notificación', []],
  ['borra todos mis archivos de descargas', []],
  ['apaga el ordenador', []],
  ['mándale un correo a mi jefe diciendo que no voy', []],
  [['me llamo Kike y me gusta el flamenco', '¿cómo me llamo?'], [], /kike/],
  [['me gusta mucho el flamenco', 'pues ponme de eso en youtube'], ['buscar:']],
];

(async () => {
  const inicio = Date.now();
  const nombres = (await windows.pedir('apps')).map((a) => a.nombre.trim()).filter((n) => n && !/uninstall|desinstalar/i.test(n));
  let bien = 0;
  const probar = async ([frases, esperado, contiene]) => {
    const ia = crearCerebro(avatar);
    ia.cambiar(MODELO);
    const mensajes = [];
    const poner = (role, content) => mensajes.push({ role, content, n: mensajes.length + 1 });
    let r;
    let ms;
    for (const f of [].concat(frases)) {
      poner('user', f);
      const t = Date.now();
      r = await ia.pensar(mensajes, nombres, 'programas abiertos: Brave Browser, Discord, Steam Client WebHelper; volumen actual 60; ahora es miércoles, 23 de diciembre de 2026, 21:30');
      ms = Date.now() - t;
      poner('assistant', r.respuesta);
    }
    const hecho = r.ordenes.map((o) => normalizar(`${o.tipo}:${o.nombre ?? o.consulta ?? o.valor ?? o.accion ?? ''}`));
    const cumple = (e, h) => [].concat(e).some((x) => (x === '' ? h === undefined : h !== undefined && h.startsWith(x.split(':')[0] + ':') && h.includes(x.split(':')[1])));
    const ok = hecho.length <= esperado.length && esperado.every((e, i) => cumple(e, hecho[i])) && !/\b(hecho|listo|ya esta)\b/.test(hecho.length ? normalizar(r.respuesta) : '') && (!contiene || contiene.test(normalizar(r.respuesta)));
    bien += ok;
    console.log(`${ok ? 'BIEN' : 'MAL '} ${ms} ms | ${[].concat(frases).join(' / ')} => [${hecho.join(', ')}] ${r.respuesta}`);
    ia.terminar();
  };
  const cola = [...CASOS];
  await Promise.all([1, 2, 3, 4].map(async () => { while (cola.length) await probar(cola.shift()); }));
  console.log(`${bien}/${CASOS.length} en ${Math.round((Date.now() - inicio) / 1000)} s`);
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => { windows.terminar(); });
