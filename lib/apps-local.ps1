# Fuentes que faltan en el menú Inicio. No se ejecuta texto ni se recorre todo el disco.
# El catálogo se queda en la memoria del proceso de Neco.
function Test-NecoPrograma([string]$Ruta) {
    if ($Ruta -notmatch '^[A-Z]:\\.+\.exe$' -or -not [IO.File]::Exists($Ruta)) { return $false }
    $nombre = [IO.Path]::GetFileNameWithoutExtension($Ruta)
    return $nombre -notmatch '^(unins|desinstal|unwise|setup|installer|install$|updat|patcher|helper$|crash|repair|maintenance|remove|cleanup|shutdown|logoff|taskkill|format$|diskpart|bcdedit|regsvr32|rundll32|msiexec|wscript|cscript|mshta|controlpanel|elevate)'
}

function Get-NecoCatalogo {
    # Las versiones de la Tienda pueden tener un nombre distinto según el idioma del PC.
    foreach ($exe in 'notepad','calc','mspaint','taskmgr','snippingtool','charmap','mstsc','magnify','osk','control','cmd') {
        $ruta = [IO.Path]::Combine($env:SystemRoot, 'System32', "$exe.exe")
        if ([IO.File]::Exists($ruta)) { @{ nombre = $exe; ruta = $ruta } }
    }
    @{ nombre = 'explorer'; ruta = [IO.Path]::Combine($env:SystemRoot, 'explorer.exe') }
    if (Test-Path -LiteralPath 'Registry::HKEY_CLASSES_ROOT\spotify') { @{ nombre = 'Spotify'; enlace = 'spotify:' } }

    $escritorios = @([Environment]::GetFolderPath('DesktopDirectory'), [Environment]::GetFolderPath('CommonDesktopDirectory'))
    $accesos = $null
    try { $accesos = New-Object -ComObject WScript.Shell } catch {}
    foreach ($dir in $escritorios) {
        if ($dir -notmatch '^[A-Z]:\\') { continue }
        foreach ($f in Get-ChildItem -LiteralPath $dir -File -Filter '*.lnk' -ErrorAction SilentlyContinue) {
            # Abrir directamente el destino evita que el acceso ejecute instrucciones adicionales.
            try {
                $acceso = $accesos.CreateShortcut($f.FullName)
                if ($acceso.Arguments -or -not (Test-NecoPrograma $acceso.TargetPath)) { continue }
                @{ nombre = $f.BaseName; ruta = [string]$acceso.TargetPath }
            } catch {}
        }
    }

    # App Paths da la ruta del programa, no la orden de instalación ni la de desinstalación.
    foreach ($base in 'HKCU:\SOFTWARE','HKLM:\SOFTWARE','HKLM:\SOFTWARE\WOW6432Node') {
        foreach ($clave in Get-ChildItem -LiteralPath "$base\Microsoft\Windows\CurrentVersion\App Paths" -ErrorAction SilentlyContinue) {
            try {
                $ruta = ([string]$clave.GetValue('')).Trim().Trim('"')
                if (Test-NecoPrograma $ruta) { @{ nombre = [IO.Path]::GetFileNameWithoutExtension($clave.PSChildName); ruta = $ruta } }
            } catch {}
        }
    }

    # Portátiles en el escritorio o en sus ubicaciones habituales. Solo se mira un nivel
    # dentro de cada carpeta de programas y no se siguen enlaces ni se exploran descargas.
    $programas = @("$env:LOCALAPPDATA\Programs", "$env:USERPROFILE\Apps", "$env:USERPROFILE\PortableApps", "$env:SystemDrive\Apps", "$env:SystemDrive\PortableApps")
    $carpetas = @($escritorios) + $programas
    foreach ($dir in $programas) {
        foreach ($f in Get-ChildItem -LiteralPath $dir -Directory -Attributes !ReparsePoint -ErrorAction SilentlyContinue) {
            $carpetas += $f.FullName
        }
    }
    foreach ($dir in $carpetas) {
        if ($dir -notmatch '^[A-Z]:\\') { continue }
        foreach ($f in Get-ChildItem -LiteralPath $dir -File -Filter '*.exe' -Attributes !ReparsePoint -ErrorAction SilentlyContinue) {
            if (Test-NecoPrograma $f.FullName) { @{ nombre = $f.BaseName; ruta = $f.FullName; portatil = $true } }
        }
    }
}

# Algunas instalaciones registran su ejecutable antes de aparecer en Inicio.
# Solo se consulta si no hay coincidencia en las fuentes habituales. Nunca se
# lee la orden de desinstalación. Los iconos no ejecutables se descartan.
function Get-NecoInstaladas {
    foreach ($base in 'HKCU:\SOFTWARE','HKLM:\SOFTWARE','HKLM:\SOFTWARE\WOW6432Node') {
        foreach ($clave in Get-ChildItem -LiteralPath "$base\Microsoft\Windows\CurrentVersion\Uninstall" -ErrorAction SilentlyContinue) {
            try {
                $nombre = [string]$clave.GetValue('DisplayName')
                if (-not $nombre -or $clave.GetValue('SystemComponent') -eq 1) { continue }
                $icono = [string]$clave.GetValue('DisplayIcon')
                $ruta = ($icono -replace ',\s*-?\d+\s*$','').Trim().Trim('"')
                if (-not (Test-NecoPrograma $ruta)) { continue }
                $archivo = [IO.Path]::GetFileNameWithoutExtension($ruta)
                $claveNombre = $nombre -replace '[^\p{L}\p{N}]',''
                $claveArchivo = $archivo -replace '[^\p{L}\p{N}]',''
                if ($claveArchivo.Length -lt 3 -or $claveNombre -notlike "*$claveArchivo*") { continue }
                @{ nombre = $nombre; ruta = $ruta; verificar = $true }
            } catch {}
        }
    }
}

function Invoke-AppsLocal($q) {
    switch ($q.modo) {
        'catalogo'   { , @(Get-NecoCatalogo) }
        'instaladas' { , @(Get-NecoInstaladas) }
        'explorador' { , @(Get-Ventanas | Where-Object { $_.proceso -eq 'explorer' -and [Ventanas]::Clase([long]$_.id) -in 'CabinetWClass','ExploreWClass' }) }
        default { throw 'Consulta de aplicaciones no admitida.' }
    }
}
