// Los juegos instalados, leídos de lo que guardan Steam y Epic en el disco, y la tienda de Steam.
'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');

const NO_SON = new Set(['228980', '1070560', '1391110', '1628350', '1493710']); // Piezas de Steam, no juegos.
const campo = (texto, nombre) => new RegExp(`"${nombre}"\\s+"([^"]*)"`, 'i').exec(texto)?.[1];

async function deSteam(raiz) {
  if (!raiz) return [];
  const indice = await fs.readFile(path.join(raiz, 'steamapps', 'libraryfolders.vdf'), 'utf8').catch(() => '');
  const bibliotecas = new Set([raiz, ...[...indice.matchAll(/"path"\s+"([^"]+)"/gi)].map((m) => m[1].replace(/\\\\/g, '\\'))].map((x) => path.normalize(x).toLowerCase()));
  const juegos = [];
  for (const b of bibliotecas) {
    const dir = path.join(b, 'steamapps');
    for (const n of await fs.readdir(dir).catch(() => [])) {
      if (!/^appmanifest_\d+\.acf$/i.test(n)) continue;
      const t = await fs.readFile(path.join(dir, n), 'utf8').catch(() => '');
      const id = campo(t, 'appid');
      const nombre = campo(t, 'name');
      if (!id || !nombre || NO_SON.has(id) || /^(?:proton|steam linux runtime|steamworks)/i.test(nombre)) continue;
      juegos.push({ nombre: nombre.replace(/[™®©]/g, '').trim(), enlace: `steam://rungameid/${id}`, carpeta: path.join(dir, 'common', campo(t, 'installdir') || nombre).toLowerCase(), steam: id });
    }
  }
  return juegos;
}
async function deEpic(dir = path.join(process.env.ProgramData || 'C:\\ProgramData', 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests')) {
  const juegos = [];
  for (const n of await fs.readdir(dir).catch(() => [])) {
    if (!n.endsWith('.item')) continue;
    try {
      const j = JSON.parse(await fs.readFile(path.join(dir, n), 'utf8'));
      if (!j.DisplayName || !j.AppName || (j.AppCategories && !j.AppCategories.includes('games'))) continue;
      const id = [j.CatalogNamespace, j.CatalogItemId, j.AppName].filter(Boolean).join('%3A');
      juegos.push({ nombre: j.DisplayName, enlace: `com.epicgames.launcher://apps/${id}?action=launch&silent=true`, carpeta: String(j.InstallLocation || '').replace(/\//g, '\\').toLowerCase() });
    } catch { /* Una ficha rota no impide leer las demás. */ }
  }
  return juegos;
}
const listarJuegos = async (raizSteam) => [...await deSteam(raizSteam), ...await deEpic()];

// También cuenta lo que esté en una carpeta de juegos aunque no salga en las listas.
const EN_CARPETA = /\\steamapps\\common\\|\\epic games\\|\\riot games\\|\\xboxgames\\|\\gog galaxy\\games\\|\\ea games\\|\\ubisoft game launcher\\games\\/;
const LANZADORES = /\\(?:epic games\\launcher|riot games\\riot client)\\|\\wallpaper_engine\\/;
function juegoDe(ruta, juegos) {
  const r = String(ruta || '').toLowerCase();
  if (!r || LANZADORES.test(r)) return null;
  const suyo = juegos.find((j) => j.carpeta && r.startsWith(`${j.carpeta}\\`));
  return suyo || (EN_CARPETA.test(r) ? { nombre: '' } : null);
}

module.exports = { listarJuegos, juegoDe };
