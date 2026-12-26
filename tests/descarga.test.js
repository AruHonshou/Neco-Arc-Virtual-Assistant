'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { descargarVoz } = require('../lib/descarga');

test('descarga, comprueba la huella y no deja restos si algo falla', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'voz-'));
  fs.mkdirSync(path.join(base, 'modelo'));
  fs.writeFileSync(path.join(base, 'modelo', 'pesos.bin'), 'a'.repeat(5000));
  fs.writeFileSync(path.join(base, 'modelo', 'tokens.txt'), 'hola');
  fs.writeFileSync(path.join(base, 'fin.onnx'), 'fin');
  const servidor = http.createServer((q, r) => { const f = path.join(base, q.url); if (fs.existsSync(f)) r.end(fs.readFileSync(f)); else { r.statusCode = 404; r.end(); } });
  await new Promise((l) => { servidor.listen(0, '127.0.0.1', l); });
  const origen = `http://127.0.0.1:${servidor.address().port}`;
  const ficha = (nombre, carpeta) => { const b = fs.readFileSync(path.join(base, carpeta || '', nombre)); return { nombre, carpeta, url: `${origen}/${carpeta ? `${carpeta}/` : ''}${nombre}`, bytes: b.length, sha256: createHash('sha256').update(b).digest('hex') }; };
  const buenos = [ficha('pesos.bin', 'modelo'), ficha('tokens.txt', 'modelo'), ficha('fin.onnx')];
  try {
    const bien = path.join(base, 'bien');
    const pasos = [];
    await descargarVoz(bien, { archivos: buenos, avance: (a) => pasos.push(a.fase) });
    assert.deepEqual(fs.readdirSync(bien).sort(), ['fin.onnx', 'modelo']);
    assert.equal(fs.readFileSync(path.join(bien, 'modelo', 'pesos.bin'), 'utf8').length, 5000);
    assert.deepEqual(fs.readdirSync(path.join(bien, 'modelo')).sort(), ['pesos.bin', 'tokens.txt']);
    assert.equal(pasos.at(-1), 'preparando');

    const mal = path.join(base, 'mal');
    for (const archivos of [[buenos[1], { ...buenos[0], sha256: '0'.repeat(64) }], [{ ...buenos[0], bytes: 10 }], [{ ...buenos[2], url: `${origen}/no-existe` }]]) {
      await assert.rejects(descargarVoz(mal, { archivos }));
      assert.deepEqual(fs.readdirSync(mal), []);
    }
  } finally {
    servidor.close();
    fs.rmSync(base, { recursive: true, force: true });
  }
});
