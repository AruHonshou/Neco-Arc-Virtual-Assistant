// Mantiene abierto un PowerShell auxiliar para que las órdenes respondan rápido.
'use strict';
const { spawn } = require('node:child_process');
const path = require('node:path');
const readline = require('node:readline');

const GUION = path.join(__dirname, 'windows.ps1');
const ARRANQUE = '& ([scriptblock]::Create((Get-Content -Raw -Encoding UTF8 -LiteralPath $env:ASISTENTE_GUION)))';

function crearAuxiliar() {
  let proceso = null;
  let siguiente = 1;
  const pendientes = new Map();

  function fallarTodo(mensaje) {
    for (const p of pendientes.values()) {
      clearTimeout(p.reloj);
      p.reject(new Error(mensaje));
    }
    pendientes.clear();
  }

  function iniciar() {
    const nuevo = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ARRANQUE], {
      env: { ...process.env, ASISTENTE_GUION: GUION },
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    proceso = nuevo;
    nuevo.stderr.on('data', (d) => console.error('[windows]', d.toString().trim()));
    nuevo.stdin.on('error', () => {});
    const alTerminar = () => {
      if (proceso !== nuevo) return;
      proceso = null;
      fallarTodo('Se cerró el proceso auxiliar de Windows.');
    };
    nuevo.on('error', alTerminar);
    nuevo.on('exit', alTerminar);
    readline.createInterface({ input: nuevo.stdout }).on('line', (linea) => {
      let r;
      try {
        r = JSON.parse(Buffer.from(linea, 'base64').toString('utf8'));
      } catch {
        return;
      }
      const p = pendientes.get(r.id);
      if (!p) return;
      pendientes.delete(r.id);
      clearTimeout(p.reloj);
      if (r.ok) p.resolve(r.datos);
      else p.reject(new Error(r.error));
    });
  }

  function pedir(accion, datos = {}) {
    if (!proceso) iniciar();
    const id = siguiente++;
    return new Promise((resolve, reject) => {
      const reloj = setTimeout(() => {
        pendientes.delete(id);
        reject(new Error('Windows tardó demasiado en responder.'));
      }, accion === 'spotify' || accion === 'spotify-local' ? 45000 : 30000);
      pendientes.set(id, { resolve, reject, reloj });
      proceso.stdin.write(Buffer.from(JSON.stringify({ ...datos, id, accion })).toString('base64') + '\n');
    });
  }

  function terminar() {
    if (proceso) proceso.stdin.end();
  }

  function cancelar() {
    if (!proceso) return;
    const anterior = proceso;
    proceso = null;
    fallarTodo('Orden cancelada.');
    anterior.kill();
  }
  return { pedir, terminar, cancelar };
}

const rapido = crearAuxiliar();
const lento = crearAuxiliar(); // Spotify tarda segundos y no debe frenar lo demás.
const spotifyLocal = crearAuxiliar();

module.exports = {
  pedir: (accion, datos) => (accion === 'spotify-local' ? spotifyLocal : accion === 'spotify' ? lento : rapido).pedir(accion, datos),
  cancelarSpotifyLocal: spotifyLocal.cancelar,
  terminar: () => { rapido.terminar(); lento.terminar(); spotifyLocal.cancelar(); },
};
