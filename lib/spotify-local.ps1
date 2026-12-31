# Solo para el modo local. Usa las funciones de windows.ps1, nunca el reproductor global.
function ConvertTo-SpotifyTexto([string]$Texto) {
    (($Texto.ToLowerInvariant().Normalize('FormD') -replace '\p{Mn}', '') -replace '[^\p{L}\p{Nd}]+', ' ').Trim()
}

function Get-SpotifyControles([long]$Ventana, [string[]]$Tipos, $Desde = $null) {
    Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
    $a = [Windows.Automation.AutomationElement]
    $raiz = if ($Desde) { $Desde } else { $a::FromHandle([IntPtr]$Ventana) }
    $filtro = [Windows.Automation.Condition]::TrueCondition
    if ($Tipos) {
        $condiciones = foreach ($tipo in $Tipos) {
            [Windows.Automation.PropertyCondition]::new($a::ControlTypeProperty, [Windows.Automation.ControlType]::$tipo)
        }
        $filtro = if ($Tipos.Count -eq 1) { $condiciones } else { [Windows.Automation.OrCondition]::new([Windows.Automation.Condition[]]$condiciones) }
    }
    # Una sola consulta a Spotify en vez de una llamada por propiedad y botón.
    $cache = [Windows.Automation.CacheRequest]::new()
    foreach ($p in $a::ControlTypeProperty, $a::NameProperty, $a::IsOffscreenProperty, $a::IsEnabledProperty) { $cache.Add($p) }
    $uso = $cache.Activate()
    try {
        foreach ($e in $raiz.FindAll('Descendants', $filtro)) {
            if ($e.Cached.IsOffscreen) { continue }
            $e
        }
    } finally { $uso.Dispose() }
}

function Get-SpotifySesionLocal {
    # No basta con que sea el reproductor activo: podría ser el navegador.
    try {
        foreach ($m in Get-Medios) {
            if ($m.app -match '^(?:SpotifyAB\.SpotifyMusic_[\w]+!|.*\\)?Spotify(?:\.exe)?$') { return $m.sesion }
        }
    } catch { }
}

function Get-SpotifyEstado($Sesion) {
    if (-not $Sesion) { return @{ hecho = $false; estado = 'sin-sesion' } }
    $tema = Get-Titulo $Sesion
    $tema.suena = [string]$Sesion.GetPlaybackInfo().PlaybackStatus -eq 'Playing'
    $tema.estado = if ($tema.titulo) { 'ok' } else { 'sin-sesion' }
    $tema.hecho = [bool]$tema.titulo
    $tema
}

function Invoke-SpotifyBoton($Boton) {
    $patron = $null
    if (-not $Boton -or -not $Boton.Current.IsEnabled) { return $false }
    if ($Boton.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern, [ref]$patron)) { $patron.Invoke(); return $true }
    if ($Boton.TryGetCurrentPattern([Windows.Automation.TogglePattern]::Pattern, [ref]$patron)) { $patron.Toggle(); return $true }
    if ($Boton.TryGetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern, [ref]$patron)) { $patron.Select(); return $true }
    $false
}

function Get-SpotifyVentana([bool]$Abrir) {
    $v = Find-VentanaSpotify
    if ($v -or -not $Abrir) { return $v }
    if (-not (Test-Path 'Registry::HKEY_CLASSES_ROOT\spotify')) { return 0 }
    Start-Process 'spotify:'
    $reloj = [Diagnostics.Stopwatch]::StartNew()
    do {
        Start-Sleep -Milliseconds 120
        $v = Find-VentanaSpotify
    } while (-not $v -and $reloj.ElapsedMilliseconds -lt 9000)
    $v
}

function Invoke-SpotifyTransporte([string]$Accion) {
    $s = Get-SpotifySesionLocal
    $antes = Get-SpotifyEstado $s
    if ($Accion -eq 'estado') { return $antes }
    $salto = $Accion -in 'siguiente', 'anterior'
    if (-not $salto -and $antes.hecho -and $antes.suena -eq ($Accion -eq 'reproducir')) {
        $antes.ya = $true
        return $antes
    }
    $aceptado = $false
    if ($s) {
        $op = switch ($Accion) {
            'pausar' { $s.TryPauseAsync() }
            'reproducir' { $s.TryPlayAsync() }
            'siguiente' { $s.TrySkipNextAsync() }
            'anterior' { $s.TrySkipPreviousAsync() }
        }
        $aceptado = Wait-Operacion $op ([bool])
    }
    if (-not $aceptado) {
        # Al abrir Spotify por primera vez, la sesión multimedia a veces no existe
        # hasta pulsar el botón de reproducción de la barra inferior.
        $v = Get-SpotifyVentana ($Accion -eq 'reproducir')
        if (-not $v) { return @{ hecho = $false; estado = 'sin-sesion' } }
        [Paginas]::Despertar($v)
        $etiqueta = @{
            pausar = '^(pausa|pausar|pause)$'; reproducir = '^(play|reproducir)$'
            siguiente = '^(siguiente|next|skip to next)$'; anterior = '^(anterior|previous|skip to previous)$'
        }[$Accion]
        $reloj = [Diagnostics.Stopwatch]::StartNew()
        do {
            $botones = @(Get-SpotifyControles $v 'Button')
            for ($i = 1; $i -lt $botones.Count - 1; $i++) {
                if ($botones[$i-1].Cached.Name -notmatch '^(previous|anterior)$' -or
                    $botones[$i+1].Cached.Name -notmatch '^(next|siguiente)$') { continue }
                $indice = $i + $(if ($Accion -eq 'anterior') { -1 } elseif ($Accion -eq 'siguiente') { 1 } else { 0 })
                if ($botones[$indice].Cached.Name -match $etiqueta) {
                    $aceptado = Invoke-SpotifyBoton $botones[$indice]
                    break
                }
            }
            if ($aceptado) { break }
            Start-Sleep -Milliseconds 120
        } while ($reloj.ElapsedMilliseconds -lt $(if ($Accion -eq 'reproducir') { 5000 } else { 700 }))
    }
    if (-not $aceptado) { return @{ hecho = $false; estado = 'no-disponible' } }
    # Windows confirma que aceptó el pedido, no que Spotify lo llevó a cabo.
    $reloj = [Diagnostics.Stopwatch]::StartNew()
    do {
        Start-Sleep -Milliseconds 100
        if (-not $s) { $s = Get-SpotifySesionLocal }
        $ahora = Get-SpotifyEstado $s
        if ($ahora.hecho) {
            if ($salto -and ($ahora.titulo -ne $antes.titulo -or $ahora.artista -ne $antes.artista)) { return $ahora }
            if (-not $salto -and $ahora.suena -eq ($Accion -eq 'reproducir')) { return $ahora }
        }
    } while ($reloj.ElapsedMilliseconds -lt 2600)
    $ahora.estado = 'sin-confirmar'
    $ahora.hecho = $false
    $ahora
}

function Get-SpotifyModoBoton([long]$Ventana, [string]$Accion) {
    # La etiqueta describe el paso siguiente del ciclo, no el modo actual.
    foreach ($boton in Get-SpotifyControles $Ventana @('Button','CheckBox')) {
        if (-not $boton.Cached.IsEnabled) { continue }
        $n = ConvertTo-SpotifyTexto $boton.Cached.Name
        $apagar = $n -match '^(disable|turn off|desactivar|apagar|quitar|inhabilitar) '
        if (-not $apagar -and $n -notmatch '^(enable|turn on|activar|habilitar|encender) ') { continue }
        if ($Accion -eq 'aleatorio' -and $n -match '\b(aleatori[oa]|shuffle)\b') {
            return @{ boton = $boton; valor = ($apagar -or $n -match '\b(inteligente|smart)\b'); nombre = $n }
        }
        if ($Accion -eq 'repetir' -and $n -match '\b(repeat|repeticion|repetir)\b') {
            $modo = if ($apagar) { 'una' } elseif ($n -match '\b(one|single|una|cancion|pista)\b') { 'todo' } else { 'no' }
            return @{ boton = $boton; valor = $modo; nombre = $n }
        }
    }
}

function Invoke-SpotifyModo($q) {
    $aleatorio = $q.accion -eq 'aleatorio'
    $modos = @{ no = 'None'; todo = 'List'; una = 'Track' }
    if (($aleatorio -and $q.valor -isnot [bool]) -or (-not $aleatorio -and $q.valor -notin $modos.Keys)) {
        return @{ hecho = $false; estado = 'no-disponible' }
    }
    $ok = @{ hecho = $true; estado = 'ok'; valor = $q.valor }
    $s = Get-SpotifySesionLocal
    if ($s) {
        $controles = $s.GetPlaybackInfo().Controls
        $op = if ($aleatorio -and $controles.IsShuffleEnabled) {
            $s.TryChangeShuffleActiveAsync($q.valor)
        } elseif (-not $aleatorio -and $controles.IsRepeatEnabled) {
            $tipo = [Windows.Media.MediaPlaybackAutoRepeatMode, Windows.Media, ContentType = WindowsRuntime]
            $s.TryChangeAutoRepeatModeAsync([Enum]::Parse($tipo, $modos[$q.valor]))
        }
        if ($op -and (Wait-Operacion $op ([bool]))) {
            for ($i = 0; $i -lt 7; $i++) {
                Start-Sleep -Milliseconds 80
                $info = $s.GetPlaybackInfo()
                if (($aleatorio -and $info.IsShuffleActive -eq $q.valor) -or
                    (-not $aleatorio -and [string]$info.AutoRepeatMode -eq $modos[$q.valor])) { return $ok }
            }
        }
    }
    $v = Find-VentanaSpotify
    if (-not $v) { return @{ hecho = $false; estado = 'sin-ventana' } }
    [Paginas]::Despertar($v)
    $previo = ''
    for ($i = 0; $i -lt 3; $i++) {
        $reloj = [Diagnostics.Stopwatch]::StartNew()
        do {
            $modo = Get-SpotifyModoBoton $v $q.accion
            if ($modo -and $modo.nombre -ne $previo) { break }
            Start-Sleep -Milliseconds 100
        } while ($reloj.ElapsedMilliseconds -lt 1000)
        if (-not $modo -or $modo.nombre -eq $previo) { break }
        if ($modo.valor -eq $q.valor) { return $ok }
        if ($i -eq 2 -or -not (Invoke-SpotifyBoton $modo.boton)) { break }
        $previo = $modo.nombre
    }
    @{ hecho = $false; estado = $(if ($previo) { 'sin-confirmar' } else { 'no-disponible' }) }
}

# El mezclador de Windows expone el volumen de cada proceso por separado, también
# con Spotify minimizado. No se llama a las funciones del volumen general del equipo.
function Initialize-SpotifyVolumen {
    if ('MezcladorSpotify' -as [type]) { return }
    Add-Type -TypeDefinition @'
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;

public static class MezcladorSpotify {
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Enumerador { }
    [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDispositivos { void EnumAudioEndpoints(); void GetDefaultAudioEndpoint(int flujo, int rol, out IDispositivo d); }
    [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDispositivo { void Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
    [Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IGestor {
        void GetAudioSessionControl(); void GetSimpleAudioVolume(); void GetSessionEnumerator(out ISesiones sesiones);
    }
    [Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ISesiones { void GetCount(out int n); void GetSession(int i, [MarshalAs(UnmanagedType.IUnknown)] out object s); }
    [Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ISesion {
        void GetState(out int estado); void GetDisplayName(); void SetDisplayName(); void GetIconPath(); void SetIconPath();
        void GetGroupingParam(); void SetGroupingParam(); void RegisterAudioSessionNotification(); void UnregisterAudioSessionNotification();
        void GetSessionIdentifier(); void GetSessionInstanceIdentifier(); void GetProcessId(out int pid);
    }
    [Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IVolumen {
        void SetMasterVolume(float valor, ref Guid id); void GetMasterVolume(out float valor);
        void SetMute([MarshalAs(UnmanagedType.Bool)] bool silencio, ref Guid id);
        void GetMute([MarshalAs(UnmanagedType.Bool)] out bool silencio);
    }
    public static int[] Ajustar(int valor, int cambio, int silencio) {
        IDispositivo salida;
        ((IDispositivos)new Enumerador()).GetDefaultAudioEndpoint(0, 1, out salida);
        Guid id = typeof(IGestor).GUID; object gestor;
        salida.Activate(ref id, 23, IntPtr.Zero, out gestor);
        ISesiones sesiones; ((IGestor)gestor).GetSessionEnumerator(out sesiones);
        int total; sesiones.GetCount(out total);
        IVolumen elegido = null;
        for (int i = 0; i < total; i++) {
            try {
                object o; sesiones.GetSession(i, out o);
                int estado, pid; ((ISesion)o).GetState(out estado); ((ISesion)o).GetProcessId(out pid);
                if (estado == 2 || pid == 0) continue;
                using (Process p = Process.GetProcessById(pid)) {
                    if (!String.Equals(p.ProcessName, "Spotify", StringComparison.OrdinalIgnoreCase)) continue;
                }
                elegido = (IVolumen)o;
                if (estado == 1) break;
            } catch (ArgumentException) { } catch (COMException) { }
        }
        if (elegido == null) return null;
        Guid g = Guid.Empty;
        float actual; bool mudo;
        elegido.GetMasterVolume(out actual);
        if (valor >= 0 || cambio != 0) {
            int nuevo = valor >= 0 ? valor : (int)Math.Round(actual * 100) + cambio;
            elegido.SetMasterVolume(Math.Min(100, Math.Max(0, nuevo)) / 100f, ref g);
        }
        if (silencio >= 0) elegido.SetMute(silencio != 0, ref g);
        elegido.GetMasterVolume(out actual); elegido.GetMute(out mudo);
        return new int[] { (int)Math.Round(actual * 100), mudo ? 1 : 0 };
    }
}
'@
}

function Invoke-SpotifyVolumen($q) {
    $silencio = -1; $valor = -1; $cambio = 0
    if ($q.accion -eq 'silenciar') {
        if ($q.valor -isnot [bool]) { return @{ hecho = $false; estado = 'no-disponible' } }
        # En pausa puede no existir todavía una sesión del mezclador. El botón de
        # Spotify funciona también entonces y permite comprobar el cambio.
        $v = Find-VentanaSpotify
        if ($v) {
            [Paginas]::Despertar($v)
            $pulsado = $false
            for ($i = 0; $i -lt 6; $i++) {
                $boton = Get-SpotifyControles $v 'Button' | Where-Object {
                    $_.Cached.IsEnabled -and $_.Cached.Name -match '^(mute|silenciar|unmute|activar (el )?sonido|reactivar (el )?sonido|quitar silencio)$'
                } | Select-Object -First 1
                if ($boton) {
                    $mudo = $boton.Cached.Name -notmatch '^(mute|silenciar)$'
                    if ($mudo -eq $q.valor) { return @{ hecho = $true; estado = 'ok'; silencio = $mudo } }
                    if (-not $pulsado) {
                        $pulsado = Invoke-SpotifyBoton $boton
                        if (-not $pulsado) { break }
                    }
                }
                Start-Sleep -Milliseconds 100
            }
            if ($pulsado) { return @{ hecho = $false; estado = 'sin-confirmar' } }
        }
        $silencio = [int]$q.valor
    } elseif ($null -ne $q.valor) {
        $valor = [Math]::Min(100, [Math]::Max(0, [int]$q.valor))
    } else {
        $cambio = [Math]::Min(100, [Math]::Max(-100, [int]$q.cambio))
    }
    Initialize-SpotifyVolumen
    $r = [MezcladorSpotify]::Ajustar($valor, $cambio, $silencio)
    if (-not $r) { return @{ hecho = $false; estado = 'sin-sesion' } }
    @{ hecho = $true; estado = 'ok'; valor = $r[0]; silencio = [bool]$r[1] }
}

function Test-SpotifyAutor([string]$Buscado, [string]$Autores) {
    if ((ConvertTo-SpotifyTexto $Autores) -eq $Buscado) { return $true }
    foreach ($parte in ($Autores -split '[,;&]|\s(?:feat(?:uring)?\.?|with|and|y)\s')) {
        if ((ConvertTo-SpotifyTexto $parte) -eq $Buscado) { return $true }
    }
    $false
}

function Test-SpotifyCoincidencia($q, $Tema) {
    # Una pista con el mismo nombre que el álbum o la lista no identifica la colección.
    if (-not $Tema.titulo -or $q.tipo -in 'album', 'playlist') { return $false }
    $pedido = ConvertTo-SpotifyTexto $q.consulta
    $titulo = ConvertTo-SpotifyTexto $Tema.titulo
    $artista = ConvertTo-SpotifyTexto $Tema.artista
    $autor = ConvertTo-SpotifyTexto $q.artista
    if ($q.tipo -eq 'artista') { return Test-SpotifyAutor $pedido $Tema.artista }
    # «de» y «by» pueden pertenecer al título. En ese caso se exige el título
    # compuesto completo, no basta la primera palabra ni una coincidencia parcial.
    if ($autor) {
        if ($titulo -in "$pedido de $autor", "$pedido by $autor") { return $true }
        if (-not (Test-SpotifyAutor $autor $Tema.artista)) { return $false }
    }
    $titulo -eq $pedido -or "$titulo $artista" -eq $pedido -or
        $titulo -match ('^' + [regex]::Escape($pedido) + ' (?:\d{4} )?(?:remaster|version original|original mix)')
}

function Test-SpotifyReproducir($q, [string]$Nombre) {
    # No se pulsa un botón genérico, ni se busca el título como mera subcadena.
    $n = ConvertTo-SpotifyTexto $Nombre
    if ($n -notmatch '^(?:reproducir|play|escuchar) (.+)$') { return $false }
    $nombreTema = $Matches[1]
    $titulo = ConvertTo-SpotifyTexto $q.consulta
    if (-not $nombreTema.StartsWith($titulo)) {
        $nombreTema = $nombreTema -replace '^(?:la |el |the )?(?:cancion|song|album|playlist|lista de reproduccion|artista|artist) ', ''
    }
    $autor = ConvertTo-SpotifyTexto $q.artista
    if ($nombreTema -eq $titulo -and -not $autor) { return $true }
    if ($autor -and $q.tipo -notin 'album','artista','playlist') {
        foreach ($compuesto in "$titulo de $autor", "$titulo by $autor") {
            if ($nombreTema -eq $compuesto -or $nombreTema.StartsWith("$compuesto by ") -or $nombreTema.StartsWith("$compuesto de ")) { return $true }
        }
    }
    if ($nombreTema -notmatch ('^' + [regex]::Escape($titulo) + ' (?:de|by|por|del artista) (.+)$')) { return $false }
    -not $autor -or (Test-SpotifyAutor $autor $Matches[1])
}

function Test-SpotifyCampo($Campo, [string]$Busqueda) {
    $valor = $null
    if (-not $Campo.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern, [ref]$valor)) { return $false }
    (ConvertTo-SpotifyTexto $valor.Current.Value) -eq $Busqueda
}

function Find-SpotifyReproduccion([long]$Ventana, $Fila, $q) {
    # Spotify suele mostrar «Play» sin el título. Se identifica ANTES la fila por
    # sus enlaces de título y artista y se usa solo el botón dentro de esa fila.
    $enlaces = @()
    $reproducir = $null
    foreach ($e in Get-SpotifyControles $Ventana @('Button','Hyperlink') $Fila) {
        if ($e.Cached.ControlType -eq [Windows.Automation.ControlType]::Hyperlink) {
            if ($e.Cached.Name) { $enlaces += $e.Cached.Name }
        } elseif ($e.Cached.IsEnabled -and $e.Cached.Name -match '^(Play|Reproducir|Escuchar)$') {
            if ($reproducir) { return $null }
            $reproducir = $e
        }
    }
    if (-not $reproducir -or -not $enlaces.Count) { return $null }
    $titulo = ConvertTo-SpotifyTexto $enlaces[0]
    $artistas = ($enlaces | Select-Object -Skip 1) -join ', '
    if ($q.tipo -in 'album','artista','playlist') {
        if ($titulo -ne (ConvertTo-SpotifyTexto $q.consulta)) { return $null }
        if ($q.artista -and -not (Test-SpotifyAutor (ConvertTo-SpotifyTexto $q.artista) $artistas)) { return $null }
    } elseif (-not (Test-SpotifyCoincidencia $q @{ titulo = $titulo; artista = $artistas })) { return $null }
    $reproducir
}

function Invoke-SpotifyBusqueda($q) {
    $consulta = ([string]$q.consulta + ' ' + [string]$q.artista).Trim()
    $busqueda = ConvertTo-SpotifyTexto $consulta
    if (-not $busqueda -or $consulta.Length -gt 200 -or $consulta -match '[\x00-\x1f]') {
        return @{ hecho = $false; estado = 'sin-resultados' }
    }
    $soloBuscar = $q.accion -eq 'buscar'
    if (-not $soloBuscar) {
        $antes = Get-SpotifyEstado (Get-SpotifySesionLocal)
        if (Test-SpotifyCoincidencia $q $antes) {
            if (-not $antes.suena) { return Invoke-SpotifyTransporte 'reproducir' }
            $antes.ya = $true
            return $antes
        }
    }
    if (-not (Test-Path 'Registry::HKEY_CLASSES_ROOT\spotify')) { return @{ hecho = $false; estado = 'falta' } }
    # El enlace interno abre a la vez la aplicación y la búsqueda. No escribe en
    # la ventana activa ni usa el portapapeles. Los resultados se leen en Spotify.
    $anterior = [Teclado]::Activa()
    $v = Find-VentanaSpotify
    $limite = if ($v) { 8000 } else { 14500 }
    $reloj = [Diagnostics.Stopwatch]::StartNew()
    $misma = $false
    if ($v) {
        # Si acaba de buscar lo mismo, volver a enviar el enlace borra el filtro
        # de canciones después de haber encontrado el resultado.
        try {
            foreach ($campoActual in Get-SpotifyControles $v @('Edit','ComboBox')) {
                if (Test-SpotifyCampo $campoActual $busqueda) { $misma = $true; break }
            }
        } catch { $misma = $false }
    }
    if (!$misma) { Start-Process -FilePath ('spotify:search:' + [uri]::EscapeDataString($consulta)) }
    elseif ($soloBuscar) { $null = [Teclado]::Enfocar($v) }
    $tipo = if ($q.tipo) { $q.tipo } else { 'cancion' }
    $filtro = @{
        cancion = '^(canciones|songs|tracks)$'; artista = '^(artistas|artists)$'
        album = '^(albumes|albums|discos)$'; playlist = '^(playlists|listas|listas de reproduccion)$'
    }[$tipo]
    $filtrar = -not $soloBuscar -or $q.tipo
    $tipos = @('Edit','ComboBox')
    if ($filtrar) { $tipos += @('Hyperlink','TabItem','RadioButton','CheckBox') }
    if (-not $soloBuscar) { $tipos += @('Button','DataItem','ListItem') }
    $intentosFiltro = 0; $desdeFiltro = 0
    $visto = $false; $despierta = $false; $boton = $null; $enFila = $false
    $titulo = ConvertTo-SpotifyTexto $q.consulta
    try {
        while ($reloj.ElapsedMilliseconds -lt $limite) {
            Start-Sleep -Milliseconds 120
            if (-not $v) { $v = Find-VentanaSpotify; if (-not $v) { continue } }
            if (-not $despierta) { [Paginas]::Despertar($v); $despierta = $true }
            try {
                $controles = @(Get-SpotifyControles $v $tipos)
                $categoria = $null; $seleccionada = $null; $campo = $false; $candidato = $null; $filas = @()
                foreach ($e in $controles) {
                    if ($e.Cached.ControlType -in [Windows.Automation.ControlType]::Edit, [Windows.Automation.ControlType]::ComboBox) {
                        if (Test-SpotifyCampo $e $busqueda) { $campo = $true }
                        continue
                    }
                    if (-not $e.Cached.IsEnabled) { continue }
                    $n = ConvertTo-SpotifyTexto $e.Cached.Name
                    if ($filtrar -and $n -match $filtro) {
                        if ($e.Cached.ControlType -eq [Windows.Automation.ControlType]::CheckBox) {
                            $p = $null
                            if ($e.TryGetCurrentPattern([Windows.Automation.TogglePattern]::Pattern, [ref]$p)) {
                                $seleccionada = [string]$p.Current.ToggleState -eq 'On'
                            }
                        } elseif ($e.Cached.ControlType -in [Windows.Automation.ControlType]::Hyperlink,
                                  [Windows.Automation.ControlType]::RadioButton, [Windows.Automation.ControlType]::TabItem) {
                            $categoria = $e
                        }
                    }
                    if ($soloBuscar) { continue }
                    if ($n.Contains($titulo) -and $e.Cached.ControlType -in [Windows.Automation.ControlType]::DataItem, [Windows.Automation.ControlType]::ListItem) {
                        $filas += $e
                    }
                    if ($n -match '^(?:play|reproducir|escuchar) ' -and $e.Cached.ControlType -eq [Windows.Automation.ControlType]::Button -and
                        -not $candidato -and (Test-SpotifyReproducir $q $e.Cached.Name)) { $candidato = $e }
                }
                # La navegación es asíncrona. Verificar el buscador y el filtro en
                # la misma lectura evita actuar en los resultados anteriores.
                if (-not $campo) { continue }
                $visto = $true
                if ($filtrar) {
                    # El buscador se actualiza antes que los resultados. Spotify puede
                    # volver a «Todo» al terminar de cargar una nueva búsqueda.
                    if ($seleccionada -eq $false -or ($null -eq $seleccionada -and $categoria -and !$intentosFiltro)) {
                        if ($categoria -and $intentosFiltro -lt 3 -and (!$intentosFiltro -or $reloj.ElapsedMilliseconds - $desdeFiltro -gt 650)) {
                            if (Invoke-SpotifyBoton $categoria) { $intentosFiltro++; $desdeFiltro = $reloj.ElapsedMilliseconds }
                        }
                        continue
                    }
                    if ($null -eq $seleccionada -and -not $intentosFiltro -and ($tipo -ne 'cancion' -or -not $candidato)) { continue }
                    if (!$misma -and $reloj.ElapsedMilliseconds - $desdeFiltro -lt 340) { continue }
                }
                if ($soloBuscar) { return @{ hecho = $true; estado = 'ok' } }
                if ($candidato) { $boton = $candidato; break }
                foreach ($fila in ($filas | Select-Object -First 12)) {
                    $boton = Find-SpotifyReproduccion $v $fila $q
                    if ($boton) { $enFila = $true; break }
                }
                if ($boton) { break }
            } catch [Windows.Automation.ElementNotAvailableException] { continue }
        }
        if (-not $v) { return @{ hecho = $false; estado = 'sin-ventana' } }
        if (-not $boton) { return @{ hecho = $false; estado = $(if ($visto) { 'sin-resultados' } else { 'sin-confirmar' }) } }
        $correcto = if ($enFila) { $boton.Current.Name -match '^(Play|Reproducir|Escuchar)$' } else { Test-SpotifyReproducir $q $boton.Current.Name }
        if (-not $correcto -or -not (Invoke-SpotifyBoton $boton)) {
            return @{ hecho = $false; estado = 'no-disponible' }
        }
        $reloj.Restart()
        do {
            Start-Sleep -Milliseconds 150
            $ahora = Get-SpotifyEstado (Get-SpotifySesionLocal)
            if (-not $ahora.suena -or -not $ahora.titulo) { continue }
            if (Test-SpotifyCoincidencia $q $ahora) { return $ahora }
            if ($tipo -in 'album', 'playlist' -and ($ahora.titulo -ne $antes.titulo -or $ahora.artista -ne $antes.artista -or -not $antes.suena)) {
                return $ahora
            }
        } while ($reloj.ElapsedMilliseconds -lt 3900)
        @{ hecho = $false; estado = 'sin-confirmar' }
    } finally {
        # Si pidió solo buscar, se dejan los resultados delante.
        if (-not $soloBuscar -and $v -and $anterior -and $anterior -ne $v -and [Teclado]::Activa() -eq $v) {
            $null = [Teclado]::Enfocar($anterior)
        }
    }
}

function Invoke-SpotifyLocal($q) {
    if ($q.accion -eq 'buscar' -or ($q.accion -eq 'reproducir' -and $q.consulta)) { return Invoke-SpotifyBusqueda $q }
    if ($q.accion -in 'volumen', 'silenciar') { return Invoke-SpotifyVolumen $q }
    if ($q.accion -in 'repetir', 'aleatorio') { return Invoke-SpotifyModo $q }
    if ($q.accion -in 'estado', 'pausar', 'siguiente', 'anterior' -or ($q.accion -eq 'reproducir' -and -not $q.consulta)) {
        return Invoke-SpotifyTransporte $q.accion
    }
    @{ estado = 'no-disponible'; hecho = $false }
}
