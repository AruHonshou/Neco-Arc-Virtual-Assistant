// Modo agente: Claude Code completo dentro de la ventana del asistente, con la sesión del
// propio usuario. Agentes, comandos con barra, modo plan, preguntas, habilidades, conectores
// y tareas en segundo plano funcionan como en Claude Code; aquí solo se traducen a eventos.
'use strict';
const { randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { instrucciones, aOrden, FORMATO_AGENTE, MAX_ACCIONES } = require('./instrucciones');
const { ejecutable, entorno, matar, explicar, contar } = require('./claude');
const { revisar } = require('./permisos');

const ESPERA = 240000;             // Sin noticias de Claude y sin nada en marcha.
const ESPERA_HERRAMIENTA = 3600000; // Un agente o un comando pueden tardar mucho.
const CONTROL = ['plan', 'recuerda', 'olvida', 'gesto', 'accion', 'avance'];
const OCULTAS = new Set(['ToolSearch', 'AskUserQuestion', 'ExitPlanMode', 'EnterPlanMode']); // Tienen su propia forma de verse.

function corto(contenido) {
  const texto = typeof contenido === 'string' ? contenido : (contenido || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
  return texto.trim().slice(0, 4000);
}

// Lo que se enseña al abrir un paso. En los cambios de archivos, qué se quita y qué se pone.
function detalle(nombre, d = {}) {
  if (nombre === 'Edit') return `${d.file_path}\n${String(d.old_string).split('\n').map((l) => `- ${l}`).join('\n')}\n${String(d.new_string).split('\n').map((l) => `+ ${l}`).join('\n')}`.slice(0, 3000);
  if (nombre === 'Write') return `${d.file_path}\n${d.content}`.slice(0, 3000);
  const directo = d.command || d.file_path || d.url || d.query || d.pattern || d.skill;
  return String(directo || (Object.keys(d).length ? JSON.stringify(d, null, 1) : '')).slice(0, 3000);
}

// «eventos»: los de claude.js y además preguntar, aprobarPlan, modo, comandos, uso, agente,
// agentePaso, agenteFin, tareas, ocupado y espontaneo.
function crearAgente({ avatar, modelo, esfuerzo, eventos = {}, lanzar = spawn }) {
  let proceso = null;
  let programa = '';
  let turno = null;
  let limite = null;
  let sesionNueva = null;
  let visto = 0;
  let primerMensaje = true;
  let hizoAcciones = false;
  let modo = 'default';     // «plan» propone sin tocar nada hasta que el usuario aprueba.
  let tareas = [];          // Lo que sigue trabajando en segundo plano.
  let pedido = 0;
  const agentes = new Set();
  const esperas = new Map(); // Órdenes de control que esperan contestación.
  // «fin» es el último mensaje de Claude; «corte», hasta dónde retomar la sesión tras volver
  // atrás. Lo guarda quien lo usa, para que sobreviva a un cambio de modelo o a un reinicio.
  const punto = eventos.punto || { fin: null, corte: null };

  const escribir = (dato) => proceso?.stdin.write(`${JSON.stringify(dato)}\n`);
  function controlar(request) {
    const id = `c${++pedido}`;
    escribir({ type: 'control_request', request_id: id, request });
    return new Promise((listo) => {
      esperas.set(id, listo);
      setTimeout(() => { esperas.delete(id); listo(null); }, 15000);
    });
  }
  const enviar = (contenido, uuid = randomUUID()) => escribir({ type: 'user', uuid, message: { role: 'user', content: contenido } });

  function nuevoTurno(datos) {
    return { ordenes: [], texto: '', visible: '', mostrado: '', enBloque: false, enMarcha: new Set(), escritos: new Map(), archivos: new Set(), ...datos };
  }
  function cerrarTurno(error, valor) {
    if (!turno) return;
    const t = turno;
    turno = null;
    clearTimeout(t.reloj);
    if (t.espontaneo) {
      eventos.ocupado?.(false);
      if (valor && (valor.respuesta || valor.ordenes.length)) eventos.espontaneo?.(valor);
      t.alCerrar?.();
    } else if (error) t.reject(error);
    else t.resolve({ ...valor, marca: t.marca });
  }
  function vigilar(pausa = false) {
    if (!turno) return;
    clearTimeout(turno.reloj);
    if (pausa) return;
    turno.reloj = setTimeout(() => {
      apagar();
      cerrarTurno(new Error('Claude tardó demasiado y lo he parado. Revisa tu conexión.'));
    }, turno.enMarcha.size ? ESPERA_HERRAMIENTA : ESPERA);
  }
  function apagar() {
    const p = proceso;
    proceso = null;
    primerMensaje = true;
    if (tareas.length) eventos.tareas?.(tareas = []);
    if (p) matar(p);
  }

  // ---------- Lo que Claude pregunta ----------
  async function atenderPermiso(m) {
    const p = proceso;
    const { tool_name: herramienta, input } = m.request;
    const permitir = (updatedInput = input) => ({ behavior: 'allow', updatedInput });
    const negar = (message) => ({ behavior: 'deny', message });
    let respuesta = negar('El usuario ha dicho que no. No lo intentes de otra forma.');
    vigilar(true); // Mientras decide el usuario no corre el tiempo.
    try {
      if (herramienta === 'AskUserQuestion') {
        const respuestas = await eventos.preguntar?.(input.questions);
        respuesta = respuestas ? permitir({ ...input, answers: respuestas }) : negar('El usuario ha preferido no responder.');
      } else if (herramienta === 'ExitPlanMode') {
        const r = await eventos.aprobarPlan?.(String(input.plan || ''));
        respuesta = r?.si ? permitir() : negar(r?.comentario ? `El usuario quiere cambios en el plan: ${r.comentario}` : 'El usuario no aprueba el plan todavía. Sigue en modo plan y espera sus indicaciones.');
      } else {
        const r = await revisar(herramienta, input, eventos.analizar || (async () => false), Boolean(eventos.total?.()));
        const si = r.decision === 'permitir' || Boolean(await eventos.permiso?.(r));
        if (r.decision !== 'permitir') eventos.registrar?.({ que: 'permiso', herramienta, datos: input, respuesta: si ? 'sí' : 'no' });
        if (si) respuesta = permitir();
      }
    } catch { /* Ante la duda, no. */ }
    vigilar();
    if (proceso === p) escribir({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: respuesta } });
  }

  // ---------- Lo que Claude escribe ----------
  // El texto es para el usuario; las líneas JSON conocidas son para el programa.
  function leerLinea(linea) {
    if (/^\s*(?:```|~~~)/.test(linea)) turno.enBloque = !turno.enBloque;
    const t = linea.trim();
    if (!turno.enBloque && t.startsWith('{"') && t.endsWith('}')) {
      let dato = null;
      try { dato = JSON.parse(t); } catch { /* era texto */ }
      if (dato && CONTROL.some((k) => k in dato)) {
        if (Array.isArray(dato.plan)) {
          eventos.plan?.(dato.plan.filter((x) => typeof x?.paso === 'string').slice(0, 30).map((x) => ({ paso: x.paso.slice(0, 160), estado: ['hecho', 'ahora'].includes(x.estado) ? x.estado : 'pendiente' })));
        }
        if (typeof dato.recuerda === 'string') eventos.recuerda?.(dato.recuerda.slice(0, 300));
        if (typeof dato.olvida === 'string') eventos.olvida?.(dato.olvida.slice(0, 300));
        if (typeof dato.gesto === 'string') turno.gesto = dato.gesto;
        const orden = aOrden(dato);
        if (orden && turno.ordenes.length < MAX_ACCIONES) {
          hizoAcciones = true;
          turno.ordenes.push(orden);
          turno.alOrden?.(orden);
        }
        return;
      }
    }
    turno.visible += `${linea}\n`;
  }
  function recibirTexto(texto) {
    turno.texto += texto;
    let corte;
    while ((corte = turno.texto.indexOf('\n')) >= 0) {
      leerLinea(turno.texto.slice(0, corte));
      turno.texto = turno.texto.slice(corte + 1);
    }
    // Una línea que empieza como control no se enseña hasta saber qué es.
    const resto = !turno.enBloque && /^\s*\{/.test(turno.texto) ? '' : turno.texto;
    const todo = `${turno.visible}${resto}`.trim();
    if (todo && todo !== turno.mostrado) eventos.parcial?.(turno.mostrado = todo);
  }

  function usarHerramienta(c) {
    turno.enMarcha.add(c.id);
    eventos.registrar?.({ que: 'usa', herramienta: c.name, datos: c.input });
    // Lo que dice antes de usar una herramienta es un comentario de trabajo, no la respuesta.
    const nota = turno.visible.trim();
    turno.visible = '';
    turno.mostrado = '';
    if (nota) eventos.nota?.(nota);
    if (c.name === 'Agent' || c.name === 'Task') {
      agentes.add(c.id);
      eventos.agente?.({ id: c.id, nombre: String(c.input?.description || c.input?.name || 'Agente'), clase: String(c.input?.subagent_type || ''), encargo: String(c.input?.prompt || '').slice(0, 4000) });
      return;
    }
    // El plan se enseña para aprobarlo; que lo guarde en un archivo suyo no interesa.
    if (OCULTAS.has(c.name) || /[\\/]\.claude[\\/]plans[\\/]/.test(c.input?.file_path || '')) return;
    const texto = contar(c.name, c.input);
    eventos.avance?.(texto);
    eventos.paso?.({ id: c.id, herramienta: c.name, texto, detalle: detalle(c.name, c.input) });
    if (/^(?:Write|Edit|NotebookEdit)$/.test(c.name) && c.input?.file_path) turno.escritos.set(c.id, c.input.file_path);
  }

  // Un agente trabaja por su cuenta: sus pasos van a su propia ficha.
  function recibirDeAgente(m) {
    for (const c of m.message?.content || []) {
      if (m.type === 'assistant' && c.type === 'tool_use' && !OCULTAS.has(c.name)) {
        eventos.registrar?.({ que: 'usa (agente)', herramienta: c.name, datos: c.input });
        eventos.agentePaso?.({ id: m.parent_tool_use_id, texto: contar(c.name, c.input) });
      } else if (m.type === 'assistant' && c.type === 'text' && c.text.trim()) {
        eventos.agentePaso?.({ id: m.parent_tool_use_id, dicho: c.text.trim().slice(0, 4000) });
      }
    }
  }

  function recibirSistema(m) {
    switch (m.subtype) {
      case 'init':
        // Al volver atrás, la sesión sigue en una copia con otro id.
        if (punto.corte && m.session_id) { punto.corte = null; eventos.sesion?.poner(m.session_id); }
        eventos.comandos?.({ version: m.claude_code_version, nombres: m.slash_commands || [], conectores: m.mcp_servers || [], agentes: m.agents || [] }); break;
      case 'commands_changed': eventos.comandos?.({ comandos: m.commands || [] }); break;
      case 'background_tasks_changed':
        tareas = (m.tasks || []).map((x) => ({ id: x.task_id, nombre: String(x.description || x.task_type || '') }));
        eventos.tareas?.(tareas);
        break;
      case 'task_notification':
        if (agentes.has(m.tool_use_id)) eventos.agenteFin?.({ id: m.tool_use_id, mal: m.status !== 'completed', resultado: String(m.summary || '').slice(0, 4000) });
        break;
      case 'status':
        if (m.permissionMode) cambioDeModo(m.permissionMode);
        if (m.status === 'compacting') eventos.avance?.({ es: 'Resumiendo la conversación para seguir', en: 'Summarizing the conversation to continue' });
        break;
      default:
    }
  }
  function cambioDeModo(nuevo) {
    if (nuevo === modo) return;
    modo = nuevo;
    eventos.modo?.(modo === 'plan');
  }

  function recibir(m) {
    if (m.type === 'rate_limit_event') {
      limite = m.rate_limit_info;
      const v = limite?.unifiedWindows;
      if (v) eventos.uso?.({ horas: v.five_hour && { parte: v.five_hour.utilization, vuelve: v.five_hour.resetsAt }, semana: v.seven_day && { parte: v.seven_day.utilization, vuelve: v.seven_day.resetsAt } });
      return;
    }
    if (m.type === 'control_request') {
      if (m.request?.subtype === 'can_use_tool') atenderPermiso(m);
      return;
    }
    if (m.type === 'control_response') {
      esperas.get(m.response?.request_id)?.(m.response);
      esperas.delete(m.response?.request_id);
      return;
    }
    if (m.type === 'system') { recibirSistema(m); vigilar(); return; }
    if (m.parent_tool_use_id) { recibirDeAgente(m); vigilar(); return; }
    // Al acabar algo en segundo plano, Claude habla sin que nadie le escriba.
    if (!turno && (m.type === 'stream_event' || m.type === 'assistant')) {
      turno = nuevoTurno({ espontaneo: true });
      eventos.ocupado?.(true);
    }
    if (!turno) return;
    // El aviso de una tarea que quedó a medias al cerrar no es la respuesta a lo que se ha pedido.
    if (m.type === 'result' && m.origin?.kind === 'task-notification' && !turno.espontaneo && !turno.parado) return;

    if (m.type === 'stream_event') {
      const e = m.event;
      if (e?.type === 'content_block_delta' && e.delta?.type === 'text_delta') recibirTexto(e.delta.text);
      else if (e?.type === 'content_block_stop' && turno.texto) recibirTexto('\n');
    } else if (m.type === 'assistant') {
      // Lo que contesta el programa sin pensar (como /context) no queda en la sesión.
      if (m.uuid && !m.parent_tool_use_id && m.message?.model !== '<synthetic>') punto.fin = m.uuid;
      for (const c of m.message?.content || []) if (c.type === 'tool_use') usarHerramienta(c);
    } else if (m.type === 'user' && Array.isArray(m.message?.content)) {
      for (const c of m.message.content) {
        if (c.type !== 'tool_result') continue;
        turno.enMarcha.delete(c.tool_use_id);
        if (!c.is_error && turno.escritos.has(c.tool_use_id)) turno.archivos.add(turno.escritos.get(c.tool_use_id));
        const texto = corto(c.content);
        if (!agentes.has(c.tool_use_id)) eventos.pasoFin?.({ id: c.tool_use_id, mal: Boolean(c.is_error), resultado: texto });
        else if (!/^Async agent launched/.test(texto)) eventos.agenteFin?.({ id: c.tool_use_id, mal: Boolean(c.is_error), resultado: texto });
      }
    } else if (m.type === 'result') {
      terminarTurno(m);
      return;
    }
    vigilar();
  }

  function terminarTurno(m) {
    if (turno.parado) {
      cerrarTurno(null, turno.parado === 'corregir' ? { ordenes: [], respuesta: '', interrumpido: true } : { ordenes: [], respuesta: 'Vale, he parado.', gesto: 'calma' });
      return;
    }
    if (m.is_error) {
      const texto = `${m.result || ''} ${(m.errors || []).join(' ')}`;
      if (!turno.repetido && !turno.espontaneo && /no conversation found|session id/i.test(texto)) { empezarDeNuevo(); return; }
      cerrarTurno(new Error(explicar(texto.trim() || String(m.subtype || ''), limite)));
      return;
    }
    if (turno.texto) recibirTexto('\n');
    // Los comandos con barra responden solo en el resultado, sin escribirlo antes.
    const respuesta = turno.visible.trim() || (turno.mostrado || turno.ordenes.length ? '' : String(m.result || '').trim());
    cerrarTurno(null, { ordenes: turno.ordenes, gesto: turno.gesto, respuesta, archivos: [...turno.archivos] });
  }

  // La sesión guardada ya no existe (se borró, por ejemplo): se abre otra con el mismo mensaje.
  function empezarDeNuevo() {
    eventos.sesion?.poner(null);
    punto.corte = null;
    turno.repetido = true;
    apagar();
    encender(turno.apps);
    mandar(turno.contenido);
    vigilar();
  }
  function mandar(contenido) {
    enviar(contenido, turno?.id);
    primerMensaje = false;
    // La sesión existe desde que recibe su primer mensaje.
    if (sesionNueva) { eventos.sesion?.poner(sesionNueva); sesionNueva = null; }
  }

  function encender(apps) {
    const nuevas = instrucciones(apps, avatar, FORMATO_AGENTE, eventos.idioma?.(), Boolean(eventos.total?.()));
    if (proceso && nuevas === programa) return;
    apagar();
    const exe = ejecutable();
    if (!exe) throw new Error('No encuentro Claude Code en este PC. Instálalo para usar el modo agente.');
    programa = nuevas;
    const guardada = eventos.sesion?.leer();
    const id = guardada || randomUUID();
    sesionNueva = guardada ? null : id;
    const pantalla = JSON.stringify({ mcpServers: { pantalla: { command: process.execPath, args: [path.join(__dirname, 'mcp-pantalla.js')], env: { ELECTRON_RUN_AS_NODE: '1', ASISTENTE_PID: String(process.pid) } } } });
    const p = lanzar(exe, [
      '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--forward-subagent-text',
      '--model', modelo, '--effort', esfuerzo, '--append-system-prompt', nuevas, '--permission-mode', modo, '--permission-prompt-tool', 'stdio',
      '--mcp-config', pantalla, guardada ? '--resume' : '--session-id', id, ...(guardada && punto.corte ? ['--resume-session-at', punto.corte, '--fork-session'] : []),
    ], { cwd: eventos.carpeta?.(), env: { ...entorno(true), CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING: '1' }, // Permite deshacer sus cambios.
      windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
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
      primerMensaje = true;
      if (tareas.length) eventos.tareas?.(tareas = []);
      if (turno && !turno.repetido && !turno.espontaneo && !turno.parado && eventos.sesion?.leer()) { empezarDeNuevo(); return; }
      cerrarTurno(new Error('Claude se cerró sin responder. Vuelve a intentarlo.'));
    };
    p.on('error', fin);
    p.on('exit', fin);
  }

  async function pensar(mensajes, apps, estado = '', alOrden = null, corrige = false) {
    if (turno?.espontaneo) await new Promise((listo) => { turno.alCerrar = listo; parar('corregir'); });
    if (turno) throw new Error('Claude todavía está con el mensaje anterior.');
    encender(apps);
    const ultimo = mensajes[mensajes.length - 1];
    const comando = !ultimo.porVoz && /^\/[a-z]/i.test(ultimo.content); // Los comandos con barra se escriben.
    const partes = [];
    if (!comando) {
      const recuerdos = primerMensaje ? eventos.recuerdos?.() || [] : [];
      // Lo que él mismo respondió ya lo sabe; solo le falta lo que hizo el programa por su cuenta.
      const antes = mensajes.slice(0, -1).filter((m) => m.n > visto + (hizoAcciones ? 0 : 1));
      if (recuerdos.length) partes.push(`<recuerdos>\n${recuerdos.map((r) => `- ${r}`).join('\n')}\n</recuerdos>`);
      if (antes.length) partes.push(`<antes>\n${antes.map((m) => `${m.role === 'user' ? 'Usuario' : 'Resultado mostrado'}: ${m.content}`).join('\n')}\n</antes>`);
      if (estado) partes.push(`<estado>${estado}</estado>`);
      if (corrige) partes.push('<nota>El usuario te ha interrumpido con este mensaje mientras trabajabas.</nota>');
      partes.push(`<mensaje>${ultimo.content}</mensaje>`);
    }
    const contenido = comando ? ultimo.content : partes.join('\n');
    visto = ultimo.n;
    hizoAcciones = false;
    return new Promise((resolve, reject) => {
      const id = randomUUID();
      // Solo se puede volver si se sabe dónde acababa lo anterior, o si no había nada.
      const marca = punto.fin || !eventos.sesion?.leer() ? { id, antes: punto.fin } : null;
      turno = nuevoTurno({ resolve, reject, alOrden, apps, contenido, id, marca });
      vigilar();
      mandar(contenido);
    });
  }

  // «corregir» corta lo que hace para atender un mensaje nuevo, sin perder el hilo ni parar
  // lo que haya en segundo plano. Sin motivo, se para todo.
  function parar(motivo = true) {
    if (motivo === true) tareas.forEach((x) => controlar({ subtype: 'stop_task', task_id: x.id }));
    if (!turno || turno.parado) return;
    const t = turno;
    t.parado = motivo;
    controlar({ subtype: 'interrupt' });
    setTimeout(() => {
      if (turno !== t) return;
      apagar();
      terminarTurno({});
    }, 5000);
  }

  return {
    pensar,
    parar,
    calentar: async (apps) => encender(apps),
    planear(si) {
      cambioDeModo(si ? 'plan' : 'default');
      if (proceso) controlar({ subtype: 'set_permission_mode', mode: modo });
    },
    planeando: () => modo === 'plan',
    // Deja la conversación como estaba antes de un mensaje y, si se pide, también los archivos
    // que cambió desde entonces. Lo hecho con comandos sueltos no se puede deshacer así.
    async volver({ id, antes }, archivos, apps) {
      if (turno) throw new Error('Espera a que termine lo que está haciendo.');
      let deshecho = !archivos;
      if (archivos) {
        encender(apps);
        const r = await controlar({ subtype: 'rewind_files', user_message_id: id, dry_run: false });
        deshecho = r?.subtype === 'success' && r.response?.canRewind !== false;
      }
      apagar();
      punto.fin = antes;
      punto.corte = antes;
      if (!antes) eventos.sesion?.poner(null);
      return deshecho;
    },
    pararTarea: (id) => controlar({ subtype: 'stop_task', task_id: id }),
    terminar() {
      apagar();
      cerrarTurno(new Error('Se cambió de modelo.'));
    },
  };
}

module.exports = { crearAgente };
