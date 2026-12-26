// Comprueba la bienvenida en un PC sin Claude y descarga la voz de verdad (672 MB).
// Uso: node tests/instalado.prueba.js <carpeta de capturas>
'use strict';
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const salida = path.join(process.argv[2], 'instalado');
fs.rmSync(salida, { recursive: true, force: true });
const casa = path.join(salida, 'casa');
fs.mkdirSync(path.join(casa, 'local'), { recursive: true });
const exe = path.join(__dirname, '..', 'instalador', 'win-unpacked', 'Neco Arc Asistente Virtual.exe');
const raiz = process.env.SystemRoot;
const env = { ...process.env, PATH: `${raiz}\\System32;${raiz};${raiz}\\System32\\WindowsPowerShell\\v1.0`, USERPROFILE: casa, LOCALAPPDATA: path.join(casa, 'local'), ASISTENTE_DATOS: path.join(salida, 'datos') };
env.APPDATA = path.join(casa, 'roaming');
for (const k of Object.keys(env)) if (/^(?:CLAUDE|ANTHROPIC|ELECTRON|npm_)/i.test(k)) delete env[k];
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  // El servidor de pantalla para la IA usa el propio programa como motor.
  const mcp = execFileSync(exe, [path.join(path.dirname(exe), 'resources', 'app', 'lib', 'mcp-pantalla.js')], { env: { ...env, ELECTRON_RUN_AS_NODE: '1' }, input: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}\n', timeout: 15000 });
  console.log('control de pantalla:', JSON.parse(mcp.toString()).result.tools.map((x) => x.name).join(', '));

  const p = spawn(exe, ['--remote-debugging-port=9333', '--remote-allow-origins=*'], { env, stdio: ['ignore', 'ignore', 'pipe'] });
  let errores = '';
  p.stderr.on('data', (d) => { errores += d; });
  try {
    let pagina;
    for (let i = 0; i < 60 && !pagina; i++) { await espera(300); pagina = await fetch('http://127.0.0.1:9333/json').then((r) => r.json()).then((l) => l.find((x) => x.type === 'page')).catch(() => null); }
    if (!pagina) throw new Error('la ventana no se abrió');
    const ws = new WebSocket(pagina.webSocketDebuggerUrl);
    await new Promise((r) => { ws.onopen = r; });
    let n = 0;
    const pendientes = new Map();
    ws.onmessage = ({ data }) => { const m = JSON.parse(data); pendientes.get(m.id)?.(m.result); };
    const cdp = (method, params = {}) => new Promise((r) => { pendientes.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
    const js = async (expression) => (await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value;
    const foto = async (nombre) => fs.writeFileSync(path.join(salida, nombre), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'));
    for (let i = 0; !(await js('document.body.dataset.listo || ""')); i++) { if (i > 75) throw new Error('la ventana no terminó de cargar'); await espera(200); }
    await espera(1500);
    console.log('Claude:', await js("document.getElementById('claude').innerText"));
    if (!await js("!document.getElementById('intro').hidden && document.getElementById('empezar').disabled")) throw new Error('Se debe pedir la instalación de Claude antes de empezar.');
    await foto('1-bienvenida.png');
    const t = Date.now();
    await js("document.getElementById('voz-bajar').click()");
    let fotografiada = false;
    for (;;) {
      await espera(400);
      const e = await js("document.getElementById('voz-detalle').textContent");
      if (!fotografiada && /[2-9]\d %/.test(e)) { fotografiada = true; await foto('2-descargando.png'); }
      if (/Lista|No se pudo/.test(e) || Date.now() - t > 70000) { console.log(`voz: ${e} (${Math.round((Date.now() - t) / 1000)} s)`); break; }
    }
    if (!await js("document.getElementById('empezar').disabled")) throw new Error('La descarga de la voz no debe permitir entrar sin Claude.');
    console.log('micrófono disponible:', await js("!document.getElementById('hablar').disabled"), '| voz en disco:', fs.readdirSync(path.join(salida, 'datos', 'modelos')).join(', '));
    await espera(2500);
    console.log('reconocedor:', (await js('window.asistente.inicio().then(x => x.oido)')));
    await foto('3-esperando-claude.png');
  } finally {
    execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore' });
    await espera(1500);
    fs.rmSync(path.join(salida, 'datos'), { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    const malos = errores.split('\n').filter((l) => /\[oido\]|\[windows\]|Error:|Cannot find/.test(l));
    if (malos.length) console.log('errores:', malos.slice(0, 5).join('\n'));
  }
})().catch((e) => { console.error('FALLO', e.message); process.exitCode = 1; });
