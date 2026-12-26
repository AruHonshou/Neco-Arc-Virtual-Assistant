// Destinos admitidos y nombres alternativos para las acciones de Claude.
// Las claves van en minúsculas y sin acentos.
'use strict';

const NAVEGADORES = {
  brave: 'brave', breif: 'brave', breiv: 'brave', breive: 'brave', 'brave browser': 'brave',
  chrome: 'chrome', crom: 'chrome', 'google chrome': 'chrome',
  edge: 'msedge', 'microsoft edge': 'msedge', firefox: 'firefox', opera: 'opera', vivaldi: 'vivaldi',
};

const SITIOS = {
  youtube: 'https://www.youtube.com', yutub: 'https://www.youtube.com', 'youtube music': 'https://music.youtube.com',
  google: 'https://www.google.com', gmail: 'https://mail.google.com', correo: 'https://mail.google.com', drive: 'https://drive.google.com',
  'google drive': 'https://drive.google.com', docs: 'https://docs.google.com', 'google docs': 'https://docs.google.com', calendar: 'https://calendar.google.com',
  maps: 'https://maps.google.com', 'google maps': 'https://maps.google.com', traductor: 'https://translate.google.com', translate: 'https://translate.google.com',
  whatsapp: 'https://web.whatsapp.com', telegram: 'https://web.telegram.org', messenger: 'https://www.messenger.com', discord: 'https://discord.com/app',
  facebook: 'https://www.facebook.com', instagram: 'https://www.instagram.com', twitter: 'https://x.com', x: 'https://x.com', tiktok: 'https://www.tiktok.com',
  reddit: 'https://www.reddit.com', pinterest: 'https://www.pinterest.com', linkedin: 'https://www.linkedin.com', threads: 'https://www.threads.net',
  twitch: 'https://www.twitch.tv', kick: 'https://kick.com', netflix: 'https://www.netflix.com', 'prime video': 'https://www.primevideo.com',
  'disney plus': 'https://www.disneyplus.com', max: 'https://www.max.com', crunchyroll: 'https://www.crunchyroll.com', spotify: 'https://open.spotify.com',
  amazon: 'https://www.amazon.com', 'mercado libre': 'https://www.mercadolibre.com', ebay: 'https://www.ebay.com', aliexpress: 'https://www.aliexpress.com',
  steam: 'https://store.steampowered.com', 'epic games': 'https://store.epicgames.com', roblox: 'https://www.roblox.com', gamebanana: 'https://gamebanana.com',
  github: 'https://github.com', 'stack overflow': 'https://stackoverflow.com', wikipedia: 'https://www.wikipedia.org', canva: 'https://www.canva.com',
  figma: 'https://www.figma.com', notion: 'https://www.notion.so', trello: 'https://trello.com', mixamo: 'https://www.mixamo.com',
  claude: 'https://claude.ai', chatgpt: 'https://chatgpt.com', gemini: 'https://gemini.google.com', outlook: 'https://outlook.live.com', paypal: 'https://www.paypal.com',
};

// {q} es lo que se busca.
const BUSCADORES = {
  google: 'https://www.google.com/search?q={q}', internet: 'https://www.google.com/search?q={q}', 'la web': 'https://www.google.com/search?q={q}', 'the web': 'https://www.google.com/search?q={q}',
  youtube: 'https://www.youtube.com/results?search_query={q}', amazon: 'https://www.amazon.com/s?k={q}', wikipedia: 'https://{idioma}.wikipedia.org/w/index.php?search={q}',
  maps: 'https://www.google.com/maps/search/{q}', 'google maps': 'https://www.google.com/maps/search/{q}', github: 'https://github.com/search?q={q}',
  twitch: 'https://www.twitch.tv/search?term={q}', tiktok: 'https://www.tiktok.com/search?q={q}', reddit: 'https://www.reddit.com/search/?q={q}',
  pinterest: 'https://www.pinterest.com/search/pins/?q={q}', netflix: 'https://www.netflix.com/search?q={q}', ebay: 'https://www.ebay.com/sch/i.html?_nkw={q}',
  'mercado libre': 'https://listado.mercadolibre.com/{q}', steam: 'https://store.steampowered.com/search/?term={q}', gamebanana: 'https://gamebanana.com/search?_sSearchString={q}',
  imagenes: 'https://www.google.com/search?udm=2&q={q}', images: 'https://www.google.com/search?udm=2&q={q}',
};

// Nombre de Electron para cada carpeta del usuario.
const CARPETAS = {
  descargas: 'downloads', downloads: 'downloads', documentos: 'documents', documents: 'documents', escritorio: 'desktop', desktop: 'desktop',
  imagenes: 'pictures', fotos: 'pictures', pictures: 'pictures', photos: 'pictures', musica: 'music', music: 'music', videos: 'videos',
};

// Páginas de la Configuración de Windows.
const AJUSTES = {
  '': '', windows: '', wifi: 'network-wifi', 'wi-fi': 'network-wifi', red: 'network', network: 'network', internet: 'network', bluetooth: 'bluetooth',
  sonido: 'sound', audio: 'sound', sound: 'sound', microfono: 'privacy-microphone', microphone: 'privacy-microphone', pantalla: 'display', display: 'display',
  fondo: 'personalization-background', 'fondo de pantalla': 'personalization-background', wallpaper: 'personalization-background', temas: 'themes', themes: 'themes',
  colores: 'colors', colors: 'colors', bateria: 'batterysaver', battery: 'batterysaver', energia: 'powersleep', power: 'powersleep', actualizaciones: 'windowsupdate',
  updates: 'windowsupdate', 'windows update': 'windowsupdate', notificaciones: 'notifications', notifications: 'notifications', almacenamiento: 'storagesense',
  storage: 'storagesense', aplicaciones: 'appsfeatures', programas: 'appsfeatures', apps: 'appsfeatures', idioma: 'regionlanguage', language: 'regionlanguage',
  hora: 'dateandtime', time: 'dateandtime', impresoras: 'printers', printers: 'printers', raton: 'mousetouchpad', mouse: 'mousetouchpad', teclado: 'typing',
  keyboard: 'typing', cuenta: 'yourinfo', account: 'yourinfo', privacidad: 'privacy', privacy: 'privacy', inicio: 'startupapps', startup: 'startupapps',
};

// Otros nombres con los que se conoce a un programa.
const ALIAS = {
  'bloc de notas': ['notepad'], notepad: ['bloc de notas'], notas: ['bloc de notas', 'notepad'], calculadora: ['calculator', 'calc'], calculator: ['calculadora', 'calc'],
  chrome: ['google chrome'], crom: ['google chrome', 'chrome'], brave: ['brave browser'], breif: ['brave', 'brave browser'], breiv: ['brave', 'brave browser'], breive: ['brave', 'brave browser'],
  edge: ['microsoft edge'], word: ['winword', 'microsoft word'], excel: ['microsoft excel'], powerpoint: ['powerpnt', 'microsoft powerpoint'],
  'visual studio code': ['code'], 'vs code': ['visual studio code', 'code'], vscode: ['visual studio code', 'code'], lol: ['league of legends'],
  'administrador de tareas': ['task manager', 'taskmgr'], 'task manager': ['administrador de tareas', 'taskmgr'], camara: ['camera'], camera: ['camara'], paint: ['mspaint'],
  obs: ['obs studio', 'obs64'], steam: ['steam client webhelper', 'steamwebhelper'], 'explorador de archivos': ['file explorer', 'explorer'], 'file explorer': ['explorador de archivos', 'explorer'],
  terminal: ['windows terminal', 'windowsterminal'], recortes: ['snipping tool', 'herramienta recortes'],
};

module.exports = { NAVEGADORES, SITIOS, BUSCADORES, CARPETAS, AJUSTES, ALIAS };
