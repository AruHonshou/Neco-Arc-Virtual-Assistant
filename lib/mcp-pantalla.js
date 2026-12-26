// Servidor MCP mínimo: ver la pantalla y manejar ratón y teclado.
// Lo abre Claude Code; los permisos los decide el asistente (permisos.js).
'use strict';
const readline = require('node:readline');
const windows = require('./windows');
const { mejorCoincidencia } = require('./ordenes');
const { abrirApp, esAjena } = require('./lanzador');

const entero = { type: 'integer' };
const TIPOS = ['abrir', 'enfocar', 'clic', 'doble_clic', 'clic_derecho', 'arrastrar', 'escribir', 'teclas', 'desplazar', 'ir_pestana', 'cerrar_pestana', 'esperar'];
const HERRAMIENTAS = {
  ver: ['Foto de la ventana que está al frente. Las coordenadas de "hacer" son píxeles de la última foto.', {
    pantalla: { ...entero, description: 'Para ver un monitor entero en vez de la ventana; 1 es el principal.' },
    zona: { type: 'object', description: 'Para ampliar texto pequeño: rectángulo dentro de la última foto.', properties: { x: entero, y: entero, ancho: entero, alto: entero }, required: ['x', 'y', 'ancho', 'alto'] },
  }, []],
  ventanas: ['Lista las ventanas abiertas con su id, de delante hacia atrás.', {}, []],
  pestanas: ['Lista las pestañas abiertas en los navegadores.', {}, []],
  hacer: ['Ejecuta varios pasos seguidos con ratón y teclado y devuelve una foto del resultado. Ya espera lo justo entre pasos. Campos según el tipo: abrir {texto: nombre del programa} (espera a que esté listo y lo deja al frente); enfocar {texto: id de ventana}; clic, doble_clic, clic_derecho {x, y}; arrastrar {x, y, x2, y2}; escribir {texto}; teclas {texto: "ctrl+s", "enter"…}; desplazar {x, y, cantidad: positivo baja}; ir_pestana y cerrar_pestana {texto: parte del título}; esperar {cantidad: segundos}.', {
    pasos: { type: 'array', maxItems: 40, items: { type: 'object', properties: { tipo: { type: 'string', enum: TIPOS }, texto: { type: 'string' }, x: entero, y: entero, x2: entero, y2: entero, cantidad: { type: 'number' } }, required: ['tipo'] } },
    sin_foto: { type: 'boolean', description: 'true si no necesitas ver el resultado.' },
  }, ['pasos']],
};

const PROPIO = Number(process.env.ASISTENTE_PID) || 0;
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
let captura = null; // Escala y origen de la última foto.

function aPantalla(x, y) {
  if (!captura) throw new Error('Primero usa "ver" para saber dónde está cada cosa.');
  if (!(x >= 0 && y >= 0 && x <= captura.ancho && y <= captura.alto)) throw new Error('Ese punto queda fuera de la última foto.');
  return { x: Math.round(captura.x + x / captura.escala), y: Math.round(captura.y + y / captura.escala) };
}

const texto = (t) => [{ type: 'text', text: t }];
const abiertas = async () => (await windows.pedir('ventanas')).filter((v) => esAjena(v, PROPIO));

async function foto({ pantalla, zona } = {}) {
  const v = (await abiertas())[0];
  const datos = zona
    ? { pantalla: 1, zona: { ...aPantalla(zona.x, zona.y), ancho: Math.round(zona.ancho / captura.escala), alto: Math.round(zona.alto / captura.escala) } }
    : { pantalla: pantalla || 1, ventana: pantalla ? undefined : v?.id };
  const { imagen, ...c } = await windows.pedir('captura', datos);
  captura = c;
  return [{ type: 'image', data: imagen, mimeType: 'image/jpeg' }, ...texto(`Foto de ${c.ancho}x${c.alto}. Al frente: ${v ? `${v.descripcion || v.proceso} — ${v.titulo}` : 'nada'}.`)];
}

async function paso(p) {
  switch (p.tipo) {
    case 'abrir': return void await abrirYEsperar(String(p.texto || ''));
    case 'enfocar':
      if (!await windows.pedir('enfocar', { ventana: p.texto })) throw new Error('no se pudo traer esa ventana al frente');
      return pausa(80);
    case 'clic': case 'doble_clic': case 'clic_derecho':
      await windows.pedir('raton', { tipo: 'clic', ...aPantalla(p.x, p.y), derecho: p.tipo === 'clic_derecho', doble: p.tipo === 'doble_clic' });
      return pausa(150);
    case 'arrastrar': {
      const fin = aPantalla(p.x2, p.y2);
      await windows.pedir('raton', { tipo: 'arrastrar', ...aPantalla(p.x, p.y), x2: fin.x, y2: fin.y });
      return pausa(150);
    }
    case 'desplazar':
      await windows.pedir('raton', { tipo: 'rueda', ...aPantalla(p.x, p.y), pasos: Math.max(-30, Math.min(30, Math.round(p.cantidad || 3))) });
      return pausa(150);
    case 'escribir': case 'teclas': {
      // Va a la ventana de delante que no sea la del asistente.
      const v = (await abiertas())[0];
      if (!v) throw new Error('no hay ninguna ventana donde escribir');
      const hecho = p.tipo === 'escribir'
        ? await windows.pedir('escribir', { ventana: v.id, texto: String(p.texto ?? '').slice(0, 20000) })
        : await windows.pedir('teclas', { ventana: v.id, combinacion: String(p.texto ?? '') });
      if (!hecho) throw new Error('la ventana no aceptó el teclado');
      return pausa(120);
    }
    case 'ir_pestana': case 'cerrar_pestana': {
      const r = await windows.pedir('pestana', { modo: p.tipo === 'ir_pestana' ? 'ir' : 'cerrar', texto: String(p.texto ?? '') });
      if (!r.hechas) throw new Error(`no hay ninguna pestaña con «${p.texto}»`);
      return pausa(150);
    }
    case 'esperar': return pausa(Math.max(0, Math.min(15, Number(p.cantidad) || 1)) * 1000);
    default: throw new Error('ese tipo de paso no existe');
  }
}

async function abrirYEsperar(nombre) {
  const app = mejorCoincidencia(nombre, await windows.pedir('apps'), (x) => x.nombre || '');
  if (!app) throw new Error(`no encuentro el programa «${nombre}»`);
  if (!await abrirApp(app.elemento, windows, PROPIO)) throw new Error(`${app.nombre} no ha mostrado ninguna ventana`);
}

async function usar(nombre, a) {
  switch (nombre) {
    case 'ver': return foto(a);
    case 'ventanas': return texto(JSON.stringify((await abiertas()).map((v) => ({ id: v.id, programa: v.descripcion || v.proceso, titulo: v.titulo }))));
    case 'pestanas': return texto(JSON.stringify((await windows.pedir('pestanas')).map((x) => x.nombre)));
    case 'hacer': {
      const pasos = Array.isArray(a.pasos) ? a.pasos : [];
      let fallo = '';
      for (let i = 0; i < pasos.length && !fallo; i++) {
        try { await paso(pasos[i]); } catch (e) { fallo = `Falló el paso ${i + 1} (${pasos[i]?.tipo}): ${e.message}. Los anteriores sí se hicieron.`; }
      }
      if (a.sin_foto && !fallo) return texto('Hecho.');
      await pausa(250);
      return [...texto(fallo || 'Hecho.'), ...await foto()];
    }
    default: throw new Error(`No existe la herramienta ${nombre}.`);
  }
}

async function atender(m) {
  if (m.method === 'initialize') {
    return { protocolVersion: m.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'pantalla', version: '1.0.0' } };
  }
  if (m.method === 'ping') return {};
  if (m.method === 'tools/list') {
    return { tools: Object.entries(HERRAMIENTAS).map(([name, [description, properties, required]]) => ({ name, description, inputSchema: { type: 'object', properties, required } })) };
  }
  if (m.method === 'tools/call') {
    try {
      return { content: await usar(m.params.name, m.params.arguments || {}) };
    } catch (e) {
      return { content: texto(e.message), isError: true };
    }
  }
  return null;
}

const lector = readline.createInterface({ input: process.stdin });
lector.on('line', async (linea) => {
  let m;
  try { m = JSON.parse(linea); } catch { return; }
  if (m.id === undefined) return;
  const result = await atender(m);
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: m.id, ...(result ? { result } : { error: { code: -32601, message: 'Método no admitido' } }) })}\n`);
});
lector.on('close', () => { windows.terminar(); setTimeout(() => process.exit(0), 300); });
