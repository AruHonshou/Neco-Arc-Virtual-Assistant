// Usa Claude a través de Claude Code, con la sesión del propio usuario de este PC.
// Mantiene un solo proceso abierto para no pagar el arranque en cada mensaje. Lo frecuente
// lo propone como acciones (asistente.js); para el resto usa herramientas, y cada una pasa
// antes por permisos.js.
'use strict';
const { spawn, spawnSync, execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { instrucciones, aOrden, pulirRespuesta, FORMATO_LINEAS, MAX_ACCIONES } = require('./instrucciones');

const { revisar } = require('./permisos');

const ESPERA = 90000;             // Sin noticias de Claude.
const ESPERA_HERRAMIENTA = 900000; // Una instalación o una copia grande pueden tardar.
const HERRAMIENTAS = 'PowerShell,Read,Write,Edit,Glob,Grep,WebSearch,WebFetch';
const MAX_TURNOS = 40; // Después se empieza de cero con los últimos mensajes, para gastar menos.

function ejecutable() {
  const nombre = process.platform === 'win32' ? 'claude.exe' : 'claude';
  // El instalador oficial, npm y lo que haya en el PATH.
  const npm = process.env.APPDATA ? [path.join(process.env.APPDATA, 'npm', 'node_modules', '@anthropic-ai', 'claude-code', 'bin')] : [];
  const carpetas = [path.join(os.homedir(), '.local', 'bin'), ...(process.env.PATH || '').split(path.delimiter).filter(Boolean), ...npm];
  return carpetas.map((c) => path.join(c, nombre)).find((r) => fs.existsSync(r));
}

// Sin claves heredadas: así siempre usa la sesión del usuario y nunca cobra a una API.
function entorno(completo = false) {
  const limpio = Object.fromEntries(Object.entries(process.env)
    .filter(([k]) => k.toUpperCase() === 'CLAUDE_CONFIG_DIR' || !/^(?:ANTHROPIC|CLAUDE)/i.test(k)));
  return {
    ...limpio,
    CLAUDE_CODE_USE_POWERSHELL_TOOL: '1',
    ...(!completo && { CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1' }), // En el chat rápido, todo a la vista.
    BASH_DEFAULT_TIMEOUT_MS: '600000',
    BASH_MAX_TIMEOUT_MS: '840000',
  };
}

function explicar(texto, limite) {
  if (/authenticat|oauth|log ?in|401/i.test(texto)) {
    return 'Abre Ajustes e inicia sesión en Claude para continuar.';
  }
  if (/limit|429/i.test(texto)) {
    const hora = limite?.resetsAt ? new Date(limite.resetsAt * 1000).toLocaleString('es', { weekday: 'long', hour: '2-digit', minute: '2-digit' }) : '';
    return `Has llegado al límite de tu plan de Claude${hora ? `. Se reinicia el ${hora}` : ''}.`;
  }
  return `Claude dio un error: ${texto.slice(0, 160)}`;
}

// Qué está haciendo ahora, en pocas palabras, para que no parezca parado.
function contar(herramienta, datos = {}) {
  const corto = (t) => String(t || '').split(/[\\/]/).pop().slice(0, 40);
  switch (herramienta) {
    case 'PowerShell': return { es: datos.description || 'Trabajando en el PC', en: datos.description || 'Working on your PC' };
    case 'WebSearch': return { es: `Buscando «${String(datos.query || '').slice(0, 50)}»`, en: `Searching “${String(datos.query || '').slice(0, 50)}”` };
    case 'WebFetch': return { es: 'Leyendo una página', en: 'Reading a page' };
    case 'Read': return { es: `Leyendo ${corto(datos.file_path)}`, en: `Reading ${corto(datos.file_path)}` };
    case 'Write': case 'Edit': return { es: `Guardando ${corto(datos.file_path)}`, en: `Saving ${corto(datos.file_path)}` };
    case 'Glob': case 'Grep': return { es: 'Buscando en tus archivos', en: 'Searching your files' };
    case 'mcp__pantalla__hacer': return { es: 'Usando el programa', en: 'Using the program' };
    case 'Bash': return { es: datos.description || 'Ejecutando un comando', en: datos.description || 'Running a command' };
    case 'Skill': return { es: `Usando la habilidad ${datos.skill || ''}`, en: `Using the ${datos.skill || ''} skill` };
    case 'SendMessage': return { es: 'Hablando con un agente', en: 'Talking to an agent' };
    case 'TaskStop': return { es: 'Parando una tarea', en: 'Stopping a task' };
    case 'Monitor': return { es: datos.description || 'Vigilando una tarea', en: datos.description || 'Watching a task' };
    case 'mcp__pantalla__ver': case 'mcp__pantalla__ventanas': case 'mcp__pantalla__pestanas': return { es: 'Mirando la pantalla', en: 'Looking at the screen' };
    default: { const x = herramienta.replace(/^mcp__/, '').replace(/__/g, ': ').replace(/_/g, ' '); return { es: `Usando ${x}`, en: `Using ${x}` }; }
  }
}

// ¿Está instalado y con la sesión iniciada? Solo se lee sí o no y el tipo de plan: la cuenta la
// guarda Claude Code, y aquí no se toca.
function estadoClaude() {
  const exe = ejecutable();
  if (!exe) return Promise.resolve({ instalado: false, sesion: false });
  return new Promise((listo) => {
    execFile(exe, ['auth', 'status'], { env: entorno(true), windowsHide: true, timeout: 15000 }, (_e, salida) => {
      let r = {};
      try { r = JSON.parse(salida); } catch { /* Sin sesión también puede contestar con texto. */ }
      listo({ instalado: true, sesion: r.loggedIn === true, plan: r.loggedIn ? String(r.subscriptionType || '') : '' });
    });
  });
}
// Las dos cosas las hace el programa oficial, en su propia ventana y a la vista.
function prepararClaude(que) {
  const exe = ejecutable();
  const orden = que === 'instalar' ? 'irm https://claude.ai/install.ps1 | iex' : exe && `& '${exe.replace(/'/g, "''")}' auth login`;
  if (!orden) return false;
  const cifrada = Buffer.from(orden, 'utf16le').toString('base64');
  spawn('cmd.exe', ['/c', 'start', '', 'powershell.exe', '-NoProfile', '-NoExit', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', cifrada], { env: entorno(true), detached: true, stdio: 'ignore' }).unref();
  return true;
}

// Al cerrar el programa hay que esperar: si Claude se va antes, lo que tenía en segundo plano
// se queda suelto y sigue funcionando.
let cerrando = false;
const alCerrar = () => { cerrando = true; };
function matar(p) {
  const orden = ['/PID', String(p.pid), '/T', '/F'];
  if (cerrando && process.platform === 'win32' && p.pid) { spawnSync('taskkill', orden, { windowsHide: true, stdio: 'ignore', timeout: 3000 }); return; }
  // Con sus programas hijos: un comando a medias no debe seguir solo.
  if (process.platform === 'win32' && p.pid) spawn('taskkill', orden, { windowsHide: true, stdio: 'ignore' }).on('error', () => p.kill());
  else p.kill();
}

// «eventos»: permiso(peticion) → true/false, avance(texto), registrar(dato) y analizar(comando).
function crearClaude({ avatar, modelo, esfuerzo, eventos = {}, lanzar = spawn }) {
  let proceso = null;
  let programa = '';   // Instrucciones con las que se abrió el proceso.
  let visto = 0;       // Último mensaje del historial que Claude ya conoce.
  let turnos = 0;
  let turno = null;
  let limite = null;

  function cerrarTurno(error, valor) {
    if (!turno) return;
    const t = turno;
    turno = null;
    clearTimeout(t.reloj);
    if (error) t.reject(error);
    else t.resolve(valor);
  }

  function apagar() {
    const p = proceso;
    proceso = null;
    visto = 0;
    turnos = 0;
    if (p) matar(p);
  }

  function vigilar(ms) {
    if (!turno) return;
    clearTimeout(turno.reloj);
    if (ms) {
      turno.reloj = setTimeout(() => {
        apagar();
        cerrarTurno(new Error('Claude tardó demasiado y lo he parado. Revisa tu conexión.'));
      }, ms);
    }
  }

  async function atenderPermiso(m) {
    const p = proceso;
    const { tool_name: herramienta, input } = m.request;
    const contestar = (response) => {
      if (proceso === p) p.stdin.write(JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } }) + '\n');
    };
    let si = false;
    try {
      const r = await revisar(herramienta, input, eventos.analizar || (async () => false), Boolean(eventos.total?.()));
      if (r.decision === 'permitir') {
        si = true;
      } else {
        vigilar(0); // Mientras decide el usuario no corre el tiempo.
        si = Boolean(turno && eventos.permiso && await eventos.permiso(r));
        eventos.registrar?.({ que: 'permiso', herramienta, datos: input, respuesta: si ? 'sí' : 'no' });
      }
    } catch { /* Ante la duda, no. */ }
    vigilar(ESPERA_HERRAMIENTA);
    contestar(si ? { behavior: 'allow', updatedInput: input } : { behavior: 'deny', message: 'El usuario ha dicho que no. No lo intentes de otra forma.' });
  }

  // Cada línea completa es una acción o la respuesta final.
  function leerLinea(linea) {
    const t = linea.trim();
    if (!t || t.startsWith('```')) return;
    let dato;
    try {
      dato = JSON.parse(t);
    } catch {
      turno.suelto.push(t);
      return;
    }
    if (typeof dato?.respuesta === 'string') {
      turno.respuesta = dato.respuesta;
      turno.gesto = typeof dato.gesto === 'string' ? dato.gesto : undefined;
    }
    if (typeof dato?.avance === 'string') eventos.avance?.({ es: dato.avance, en: dato.avance });
    const orden = aOrden(dato);
    if (orden && turno.ordenes.length < MAX_ACCIONES) {
      turno.ordenes.push(orden);
      turno.alOrden?.(orden);
    }
  }

  function recibirTexto(texto) {
    turno.texto += texto;
    let corte;
    while ((corte = turno.texto.indexOf('\n')) >= 0) {
      leerLinea(turno.texto.slice(0, corte));
      turno.texto = turno.texto.slice(corte + 1);
    }
    // La respuesta se enseña mientras se escribe.
    const m = eventos.parcial && /^\s*\{"respuesta"\s*:\s*"((?:[^"\\]|\\.)+)/.exec(turno.texto);
    if (m) {
      try { eventos.parcial(pulirRespuesta(JSON.parse(`"${m[1]}"`), turno.ordenes.length > 0 && !turno.usadas)); } catch { /* escape a medias */ }
    }
  }

  function recibir(m) {
    if (m.type === 'rate_limit_event') limite = m.rate_limit_info;
    if (m.type === 'control_request' && m.request?.subtype === 'can_use_tool') {
      atenderPermiso(m);
      return;
    }
    if (!turno) return;
    if (m.type === 'stream_event' || m.type === 'user') vigilar(ESPERA);
    if (m.type === 'assistant') {
      for (const c of m.message?.content || []) {
        if (c.type !== 'tool_use') continue;
        turno.usadas++;
        turno.suelto = [];
        eventos.registrar?.({ que: 'usa', herramienta: c.name, datos: c.input });
        eventos.avance?.(contar(c.name, c.input));
        vigilar(ESPERA_HERRAMIENTA);
      }
    } else if (m.type === 'stream_event' && m.event?.type === 'content_block_delta' && m.event.delta?.type === 'text_delta') {
      recibirTexto(m.event.delta.text);
    } else if (m.type === 'stream_event' && m.event?.type === 'content_block_stop') {
      recibirTexto('\n');
    } else if (m.type === 'result') {
      if (turno.parado) {
        apagar();
        cerrarTurno(null, { ordenes: [], respuesta: 'Vale, he parado.', gesto: 'calma' });
        return;
      }
      if (m.is_error) {
        apagar();
        cerrarTurno(new Error(explicar(String(m.result || m.subtype || ''), limite)));
        return;
      }
      recibirTexto('\n');
      const { ordenes, respuesta, suelto, gesto, usadas } = turno;
      cerrarTurno(null, { ordenes, gesto, respuesta: pulirRespuesta(respuesta || (ordenes.length ? '' : suelto.join('\n')), ordenes.length > 0 && !usadas) });
    }
  }

  function encender(apps) {
    const nuevas = instrucciones(apps, avatar, FORMATO_LINEAS, eventos.idioma?.(), Boolean(eventos.total?.()));
    if (proceso && nuevas === programa && turnos < MAX_TURNOS) return;
    apagar();
    const exe = ejecutable();
    if (!exe) throw new Error('No encuentro Claude Code en este PC. Abre Ajustes para instalarlo e iniciar sesión.');
    programa = nuevas;
    const pantalla = JSON.stringify({ mcpServers: { pantalla: { command: process.execPath, args: [path.join(__dirname, 'mcp-pantalla.js')], env: { ELECTRON_RUN_AS_NODE: '1', ASISTENTE_PID: String(process.pid) } } } });
    const p = lanzar(exe, [
      '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
      '--model', modelo, '--effort', esfuerzo, '--system-prompt', nuevas,
      '--tools', HERRAMIENTAS, '--permission-mode', 'default', '--permission-prompt-tool', 'stdio', '--strict-mcp-config', '--mcp-config', pantalla, '--setting-sources', '', '--disable-slash-commands', '--no-chrome', '--no-session-persistence',
    ], { cwd: os.homedir(), env: entorno(), windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    proceso = p;
    let resto = '';
    p.stdout.setEncoding('utf8');
    p.stdout.on('data', (d) => {
      if (proceso !== p) return;
      resto += d;
      let corte;
      while ((corte = resto.indexOf('\n')) >= 0) {
        const linea = resto.slice(0, corte);
        resto = resto.slice(corte + 1);
        let m;
        try { m = JSON.parse(linea); } catch { continue; }
        recibir(m);
      }
    });
    p.stdin.on('error', () => {});
    const fin = () => {
      if (proceso !== p) return;
      proceso = null;
      visto = 0;
      turnos = 0;
      cerrarTurno(new Error('Claude se cerró sin responder. Vuelve a intentarlo.'));
    };
    p.on('error', fin);
    p.on('exit', fin);
  }

  // «mensajes» es el historial con números de orden; solo se envía lo que Claude no ha visto.
  function pensar(mensajes, apps, estado = '', alOrden = null) {
    if (turno) return Promise.reject(new Error('Claude todavía está con el mensaje anterior.'));
    encender(apps);
    const ultimo = mensajes[mensajes.length - 1];
    const antes = mensajes.slice(0, -1).filter((m) => m.n > visto);
    const partes = [];
    const recuerdos = turnos === 0 ? eventos.recuerdos?.() || [] : [];
    if (recuerdos.length) partes.push(`<recuerdos>\n${recuerdos.map((r) => `- ${r}`).join('\n')}\n</recuerdos>`);
    if (antes.length) partes.push(`<antes>\n${antes.map((m) => `${m.role === 'user' ? 'Usuario' : 'Resultado mostrado'}: ${m.content}`).join('\n')}\n</antes>`);
    if (estado) partes.push(`<estado>${estado}</estado>`);
    partes.push(`<mensaje>${ultimo.content}</mensaje>`);

    visto = ultimo.n;
    turnos++;
    return new Promise((resolve, reject) => {
      turno = { resolve, reject, alOrden, texto: '', suelto: [], ordenes: [], respuesta: '', usadas: 0};
      vigilar(ESPERA);
      proceso.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: partes.join('\n') } }) + '\n');
    });
  }

  return {
    pensar,
    calentar: async (apps) => encender(apps),
    // Pide a Claude que pare; si no lo hace enseguida, se cierra con todo lo que esté ejecutando.
    parar() {
      if (!turno || turno.parado) return;
      const t = turno;
      t.parado = true;
      proceso?.stdin.write(JSON.stringify({ type: 'control_request', request_id: 'parar', request: { subtype: 'interrupt' } }) + '\n');
      setTimeout(() => {
        if (turno !== t) return;
        apagar();
        cerrarTurno(null, { ordenes: [], respuesta: 'Vale, he parado.', gesto: 'calma' });
      }, 1500);
    },
    terminar: () => {
      apagar();
      cerrarTurno(new Error('Se cambió de modelo.'));
    },
  };
}

module.exports = { alCerrar, estadoClaude, prepararClaude, crearClaude, ejecutable, entorno, matar, explicar, contar, hayClaude: () => Boolean(ejecutable()) };
