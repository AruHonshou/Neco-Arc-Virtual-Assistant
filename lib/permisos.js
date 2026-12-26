// Decide qué puede hacer la IA sin preguntar. Regla: consultar es libre; todo lo que
// cambie algo, salga a internet o no se entienda con seguridad, se pregunta.
'use strict';

// Contraseñas, claves y carpetas de red: también se pregunta para leer.
const SENSIBLE = /\.ssh|\.aws|\.gnupg|\.claude|\.git-credentials|credential|login data|cookies|web data|local state|key4\.db|logins\.json|(?:^|[\\/"'\s])\.env|\.kdbx|\.pem\b|\.pfx\b|\.ppk\b|id_rsa|id_ed25519|[\\/]microsoft[\\/](?:protect|vault)|(?:^|["'\s=(])(?:\\\\|\/\/)[^\\/]/i;
// Sitios desde los que algo se ejecuta solo o que son del sistema: nunca entran en «sí a todo».
const DELICADO = /[\\/](?:startup|inicio)[\\/]|profile\.ps1|[\\/]windows[\\/]|[\\/]program ?files|[\\/]programdata[\\/]|\.(?:bat|cmd|ps1|vbs|exe|dll|reg|lnk|scr|msi|js|jse|wsf|hta)$/i;

const TIPOS = [
  [/remove-item|\b(?:rm|del|erase|rd|rmdir|ri)\b|clear-(?:content|recyclebin|item)|deletefile|deletedirectory|\.delete\(|format-volume|clear-disk|remove-partition/i, 'BORRA cosas'],
  [/stop-computer|restart-computer|\bshutdown\b|\blogoff\b/i, 'APAGA o reinicia el PC'],
  [/winget|choco|msiexec|install-|uninstall-|add-appx|remove-appx|setup\.exe/i, 'INSTALA o desinstala'],
  [/set-itemproperty|new-itemproperty|\breg(?:\.exe)?\s+(?:add|delete)|hk(?:lm|cu):|set-service|netsh|set-net|bcdedit|schtasks|scheduledtask/i, 'Cambia ajustes de Windows'],
  [/stop-process|taskkill|\bkill\b/i, 'Cierra programas a la fuerza'],
  [/invoke-webrequest|invoke-restmethod|\biwr\b|\birm\b|curl|start-bitstransfer|downloadfile/i, 'Usa internet'],
];

// Ni con permiso total: no tiene vuelta atrás o deja el PC desprotegido.
const GRAVE = [
  /format-volume|clear-disk|initialize-disk|remove-partition|\bdiskpart\b|\bformat(?:\.com)?\s+[a-z]:|cipher\s+\/w|vssadmin\s+delete|wbadmin\s+delete|\bbcdedit\b/i,
  /\brm\s+(?:-[a-z]+\s+)*-[a-z]*r[a-z]*\s+(?:-[a-z]+\s+)*["']?(?:\/|~|\$HOME|\/[a-z]\/?|\/c\/(?:windows|users)(?:\/[^\/\s"']+)?)\/?\*?["']?(?:\s|$)/i,
  /(?:set|add)-mppreference|set-netfirewallprofile|advfirewall\s+set|enablelua|windefend/i,
  /(?:remove-item|\brm\b|\brd\b|\brmdir\b|\bdel\b|\berase\b|deletedirectory)[^;|\n]*?(?:["'\s(]|^)(?:[a-z]:[\\/]?|[a-z]:[\\/](?:windows|users|program files(?: \(x86\))?|programdata)[\\/]?|(?:[a-z]:[\\/]users[\\/][^\\/"'\s]+|\$home|\$env:userprofile|\$env:systemroot|~)[\\/]?)(?:\*(?:\.\*)?)?(?:["'\s,)]|$)/i,
];

const recortar = (t, n) => (t.length > n ? `${t.slice(0, n)}…` : t);

const permitir = { decision: 'permitir' };
const preguntar = (titulo, detalle, conTodo = false) => ({ decision: 'preguntar', titulo, detalle, conTodo });

// «analizar» comprueba con el propio PowerShell si un comando solo consulta.
async function revisar(herramienta, datos, analizar, total = false) {
  if (total) {
    const todo = JSON.stringify(datos ?? '');
    const comando = String(datos?.command ?? '');
    const grave = GRAVE.some((r) => r.test(comando)) || (SENSIBLE.test(comando || todo) && !/^mcp__|^Web/.test(herramienta));
    if (!grave) return permitir;
    return { ...preguntar(String(datos?.description || 'Esto es delicado'), recortar(comando || todo, 1500)), grave: true };
  }
  const texto = (k) => (typeof datos?.[k] === 'string' ? datos[k] : '');
  switch (herramienta) {
    case 'WebSearch': case 'Agent': case 'Task': case 'Skill': case 'ToolSearch': case 'TaskStop': case 'ListAgents': case 'SendMessage': case 'EnterPlanMode': case 'EnterWorktree': case 'ExitWorktree': return permitir;
    case 'Read': case 'Glob': case 'Grep': {
      const ruta = [texto('file_path'), texto('path'), herramienta === 'Grep' ? texto('glob') : texto('pattern')].join(' ');
      return SENSIBLE.test(ruta) ? preguntar('Quiere leer algo que puede tener contraseñas o claves', ruta.trim()) : permitir;
    }
    case 'PowerShell': {
      const comando = texto('command');
      if (!SENSIBLE.test(comando) && await analizar(comando).catch(() => false)) return permitir;
      const tipos = TIPOS.filter(([r]) => r.test(comando)).map(([, t]) => t);
      return preguntar(texto('description') || 'Quiere ejecutar un comando',
        `${tipos.join(' · ') || (SENSIBLE.test(comando) ? 'Puede leer contraseñas o claves' : 'Puede cambiar algo')}\n${recortar(comando, 1500)}`);
    }
    case 'Bash':
      return preguntar(texto('description') || 'Quiere ejecutar un comando', recortar(texto('command'), 1500));
    case 'Write':
      return preguntar(`Quiere guardar el archivo ${texto('file_path')}`, recortar(texto('content'), 400), !DELICADO.test(texto('file_path')));
    case 'Edit':
      return preguntar(`Quiere cambiar el archivo ${texto('file_path')}`, `Antes: ${recortar(texto('old_string'), 250)}\nDespués: ${recortar(texto('new_string'), 250)}`, !DELICADO.test(texto('file_path')));
    case 'WebFetch':
      return preguntar('Quiere leer una página web', recortar(texto('url'), 300), true);
    case 'mcp__pantalla__ver': case 'mcp__pantalla__ventanas': case 'mcp__pantalla__pestanas':
      return permitir;
    case 'mcp__pantalla__hacer':
      return preguntar('Quiere manejar el ratón y el teclado', recortar(`${herramienta.slice(15)}: ${JSON.stringify(datos)}`, 300), true);
    default:
      return preguntar(`Quiere usar ${herramienta}`, recortar(JSON.stringify(datos), 400));
  }
}

module.exports = { revisar };
