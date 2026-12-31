'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { crearAppsLocales } = require('../lib/apps-local');

function ejemplo() {
  const d = { apps: [], extras: [], instaladas: [], juegos: [], ventanas: [], carpetas: [], acciones: [], mantener: false };
  const locales = crearAppsLocales({
    pid: 1, esperar: async () => {},
    juegos: async () => d.juegos,
    abrirRuta: async ruta => d.acciones.push(ruta),
    abrirEnlace: async url => d.acciones.push(url),
    lanzar: async id => d.acciones.push(id),
    pedir: async (que, arg) => {
      if (que === 'apps') return d.apps;
      if (que === 'apps-local') return { explorador: d.carpetas, catalogo: d.extras, instaladas: d.instaladas }[arg.modo];
      if (que === 'ventanas') return d.ventanas;
      if (que === 'enfocar') { d.acciones.push(['enfocar', arg.ventana]); return true; }
      if (que === 'cerrar') {
        d.acciones.push([arg.ventana, arg.pid]);
        if (!d.mantener) for (const k of ['ventanas', 'carpetas']) d[k] = d[k].filter(v => v.id !== arg.ventana);
        return true;
      }
      throw new Error('Acción no prevista');
    },
  });
  return { d, ...locales };
}

test('el catálogo local se renueva al instalar y reconoce los nombres en español e inglés', async () => {
  const { d, precargar, abrir } = ejemplo();
  d.apps = [{ nombre: 'Bloc de notas', id: 'notas' }, { nombre: 'Brave Browser', id: 'brave' }, { nombre: 'Discord', id: 'discord' }];
  await precargar();
  d.apps.push({ nombre: 'Imágenes de prueba', id: 'nueva' });
  for (const x of ['Brepe', 'br', 'Break', 'Brave', 'Block de notas', 'Notepad', 'discort', 'imagenes de prueba']) {
    assert.equal((await abrir(x)).estado, 'abriendo', x);
  }
  assert.deepEqual(d.acciones, ['brave', 'brave', 'brave', 'brave', 'notas', 'notas', 'discord', 'nueva']);
});

test('prefiere un juego conocido y los accesos seguros, y pide confirmación para ejecutables sueltos', async () => {
  const { d, abrir } = ejemplo();
  d.apps = [{ nombre: 'Juego', id: 'duplicado' }];
  d.juegos = [{ nombre: 'Juego', enlace: 'steam://rungameid/123' }];
  d.extras = [
    { nombre: 'Lápiz', ruta: 'C:\\Apps\\Lapiz.exe' },
    { nombre: 'Lienzo', ruta: 'C:\\Apps\\Lienzo.exe', portatil: true },
    { nombre: 'Fiesta', enlace: 'https://invalid.example' },
    { nombre: 'Demo', ruta: 'C:\\Apps\\Demo.cmd' },
    { nombre: 'Pincel', ruta: 'C:\\Apps\\unins000.exe' },
  ];
  await abrir('Juego');
  await abrir('lapiz');
  for (const x of ['Fiesta', 'Demo', 'Pincel', 'C:\\Apps\\Lapiz.exe', 'lapiz --run']) assert.equal((await abrir(x)).estado, 'noEncontrada', x);
  const r = await abrir('lienzo');
  assert.equal(r.estado, 'confirmar');
  assert.deepEqual(d.acciones, ['steam://rungameid/123', 'C:\\Apps\\Lapiz.exe']);
  await r.confirmar();
  assert.equal(d.acciones.at(-1), 'C:\\Apps\\Lienzo.exe');
});

test('no confunde dos versiones ni abre algo por una errata sin preguntar', async () => {
  const { d, abrir } = ejemplo();
  d.apps = [{ nombre: 'Blender 4.3', id: '4.3' }, { nombre: 'Blender 4.5 LTS', id: '4.5' }, { nombre: 'Discord', id: 'd' }];
  const r = await abrir('blender');
  assert.equal(r.estado, 'ambiguo');
  assert.deepEqual(r.opciones, ['Blender 4.3', 'Blender 4.5 LTS']);
  assert.equal((await abrir('discrod')).estado, 'confirmar');
  assert.deepEqual(d.acciones, []);
  assert.equal((await abrir('Blender 4.3')).estado, 'abriendo');
  assert.deepEqual(d.acciones, ['4.3']);
});

test('una instalación sin acceso en Inicio pide permiso y solo admite el ejecutable registrado', async () => {
  const { d, abrir } = ejemplo();
  d.instaladas = [{ nombre: 'Cuaderno', ruta: 'C:\\Apps\\Cuaderno.exe', verificar: true }];
  const r = await abrir('cuaderno');
  assert.equal(r.estado, 'confirmar');
  assert.equal(r.cantidad, 0);
  assert.deepEqual(d.acciones, []);
  await r.confirmar();
  assert.deepEqual(d.acciones, ['C:\\Apps\\Cuaderno.exe']);
});

test('activa una ventana abierta y no usa como programa ni el título de una pestaña ni Neco', async () => {
  const { d, abrir, cerrar } = ejemplo();
  d.ventanas = [
    { id: '12', pid: 3, proceso: 'brave', titulo: 'Discord', descripcion: 'Brave Browser' },
    { id: '13', pid: 1, proceso: 'electron', titulo: 'Neco Arc Asistente Virtual' },
    { id: '14', pid: 7, proceso: 'ApplicationFrameHost', titulo: 'Calculator' },
  ];
  assert.equal((await cerrar('Discord')).estado, 'noAbierta');
  assert.equal((await cerrar('electron')).estado, 'noAbierta');
  assert.equal((await abrir('Brave')).estado, 'abierta');
  assert.equal((await cerrar('calculadora')).estado, 'cerrada');
  assert.deepEqual(d.acciones, [['enfocar', '12'], ['14', 7]]);
});

test('pide permiso para varias ventanas y nunca cierra un identificador reasignado', async () => {
  const { d, cerrar } = ejemplo();
  d.ventanas = [{ id: '12', pid: 3, proceso: 'Discord' }, { id: '14', pid: 3, proceso: 'Discord' }];
  const r = await cerrar('discord');
  assert.equal(r.estado, 'confirmar');
  assert.equal(r.cantidad, 2);
  assert.deepEqual(d.acciones, []);
  d.ventanas[1] = { id: '14', pid: 99, proceso: 'otro' };
  assert.equal((await r.confirmar()).estado, 'cerrada');
  assert.deepEqual(d.acciones, [['12', 3]]);
});

test('no fuerza el cierre si hay cambios sin guardar y distingue el Explorador del escritorio', async () => {
  const { d, cerrar } = ejemplo();
  d.mantener = true;
  d.ventanas = [{ id: '8', pid: 9, proceso: 'notepad' }, { id: '2', pid: 5, proceso: 'explorer' }];
  d.carpetas = [{ id: '3', pid: 5, proceso: 'explorer' }];
  assert.equal((await cerrar('bloc de notas')).estado, 'pendiente');
  d.mantener = false;
  assert.equal((await cerrar('File Explorer')).estado, 'cerrada');
  assert.deepEqual(d.acciones, [['8', 9], ['3', 5]]);
});
