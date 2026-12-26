# Crea los accesos directos de Neco Arc en el escritorio y en el menu Inicio.
$raiz = Split-Path $PSScriptRoot
$shell = New-Object -ComObject WScript.Shell
foreach ($carpeta in [Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs')) {
    $acceso = Join-Path $carpeta 'Neco Arc Asistente Virtual.lnk'
    # El nombre anterior, solo si es el de este programa.
    $viejo = Join-Path $carpeta 'Neco Arc.lnk'
    if ((Test-Path $viejo) -and $shell.CreateShortcut($viejo).WorkingDirectory -eq $raiz) { Move-Item $viejo $acceso -Force }
    $a = $shell.CreateShortcut($acceso)
    $a.TargetPath = Join-Path $raiz 'node_modules\electron\dist\electron.exe'
    $a.Arguments = '"' + $raiz + '"'
    $a.WorkingDirectory = $raiz
    $icono = Join-Path $raiz 'datos\icono.ico'
    if (Test-Path $icono) { $a.IconLocation = $icono }
    $a.Description = 'Neco Arc Asistente Virtual'
    if ($carpeta -eq [Environment]::GetFolderPath('Programs')) { $a.Hotkey = 'CTRL+ALT+N' } # Lo abre aunque esté cerrado.
    $a.Save()
    "Creado en $carpeta"
}