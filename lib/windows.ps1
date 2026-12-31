# Proceso auxiliar: recibe una petición por línea (JSON en base64) y responde igual.
# Solo admite las acciones de la lista de abajo; nunca ejecuta texto recibido.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

Add-Type -ReferencedAssemblies Accessibility -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public class Ventana { public long Id; public uint Pid; public string Titulo; }

public static class Ventanas {
    delegate bool Proc(IntPtr h, IntPtr p);
    [DllImport("user32.dll")] static extern bool EnumWindows(Proc f, IntPtr p);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint c);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int n);

    public static List<Ventana> Listar() {
        var lista = new List<Ventana>();
        EnumWindows(delegate(IntPtr h, IntPtr x) {
            if (!IsWindowVisible(h) || GetWindow(h, 4) != IntPtr.Zero) return true;
            if ((GetWindowLong(h, -20) & 0x80) != 0) return true;
            int oculta = 0;
            DwmGetWindowAttribute(h, 14, out oculta, 4);
            if (oculta != 0) return true;
            var s = new StringBuilder(512);
            GetWindowText(h, s, 512);
            if (s.Length == 0) return true;
            uint pid; GetWindowThreadProcessId(h, out pid);
            lista.Add(new Ventana { Id = h.ToInt64(), Pid = pid, Titulo = s.ToString() });
            return true;
        }, IntPtr.Zero);
        return lista;
    }
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    public static string Clase(long id) { var s = new StringBuilder(200); GetClassName(new IntPtr(id), s, 200); return s.ToString(); }
    // WM_CLOSE equivale a pulsar la X: el programa puede preguntar si guardas.
    public static bool Cerrar(long id, uint pid) {
        uint actual; GetWindowThreadProcessId(new IntPtr(id), out actual);
        return actual == pid && PostMessage(new IntPtr(id), 0x10, IntPtr.Zero, IntPtr.Zero);
    }
}

[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
    int A(); int B(); int C(); int D();
    [PreserveSig] int SetMasterVolumeLevelScalar(float v, ref Guid g);
    int E();
    [PreserveSig] int GetMasterVolumeLevelScalar(out float v);
    int F(); int G(); int H(); int I();
    [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid g);
    [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m);
}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
    [PreserveSig] int Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o);
}
[Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceCollection { [PreserveSig] int GetCount(out uint n); [PreserveSig] int Item(uint i, out IMMDevice d); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
    [PreserveSig] int EnumAudioEndpoints(int flujo, int estado, out IMMDeviceCollection c);
    [PreserveSig] int GetDefaultAudioEndpoint(int flujo, int rol, out IMMDevice d);
}
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator { }

public static class Raton {
    [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] static extern void mouse_event(uint f, uint x, uint y, int d, UIntPtr e);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr c);
    public static void Escala() { try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { } }
    static void Pausa(int ms) { System.Threading.Thread.Sleep(ms); }
    public static void Clic(int x, int y, bool derecho, bool doble) {
        SetCursorPos(x, y); Pausa(60);
        for (int i = 0; i < (doble ? 2 : 1); i++) {
            mouse_event(derecho ? 8u : 2u, 0, 0, 0, UIntPtr.Zero); Pausa(30);
            mouse_event(derecho ? 16u : 4u, 0, 0, 0, UIntPtr.Zero); Pausa(60);
        }
    }
    public static void Arrastrar(int x, int y, int x2, int y2) {
        SetCursorPos(x, y); Pausa(80); mouse_event(2, 0, 0, 0, UIntPtr.Zero); Pausa(80);
        for (int i = 1; i <= 20; i++) { SetCursorPos(x + (x2 - x) * i / 20, y + (y2 - y) * i / 20); Pausa(12); }
        Pausa(80); mouse_event(4, 0, 0, 0, UIntPtr.Zero);
    }
    public static void Rueda(int x, int y, int pasos) {
        SetCursorPos(x, y); Pausa(60);
        for (int i = 0; i < Math.Abs(pasos); i++) { mouse_event(0x800, 0, 0, pasos > 0 ? -120 : 120, UIntPtr.Zero); Pausa(25); }
    }
}

public static class Teclado {
    [StructLayout(LayoutKind.Explicit, Size=40)] struct Entrada {
        [FieldOffset(0)] public uint Tipo; [FieldOffset(8)] public ushort Vk; [FieldOffset(10)] public ushort Scan;
        [FieldOffset(12)] public uint Flags; [FieldOffset(16)] public uint Hora; [FieldOffset(24)] public IntPtr Extra;
    }
    [DllImport("user32.dll", SetLastError=true)] static extern uint SendInput(uint n, Entrada[] e, int t);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool si);

    static Entrada Tecla(ushort vk, bool sube) { return new Entrada { Tipo = 1, Vk = vk, Flags = sube ? 2u : 0u }; }
    static void Mandar(List<Entrada> l) { SendInput((uint)l.Count, l.ToArray(), Marshal.SizeOf(typeof(Entrada))); }

    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out Marco v, int n);
    [StructLayout(LayoutKind.Sequential)] public struct Marco { public int Izq, Arr, Der, Aba; }
    public static Marco Zona(long id) { Marco m; DwmGetWindowAttribute(new IntPtr(id), 9, out m, 16); return m; }
    public static long Activa() { return GetForegroundWindow().ToInt64(); }
    public static bool Enfocar(long id) {
        var h = new IntPtr(id);
        if (IsIconic(h)) ShowWindow(h, 9);
        for (int i = 0; i < 12; i++) {
            if (GetForegroundWindow() == h) return true;
            uint p; uint otro = GetWindowThreadProcessId(GetForegroundWindow(), out p); uint yo = GetCurrentThreadId();
            if (otro != 0) AttachThreadInput(yo, otro, true);
            SetForegroundWindow(h);
            if (otro != 0) AttachThreadInput(yo, otro, false);
            System.Threading.Thread.Sleep(50);
        }
        return GetForegroundWindow() == h;
    }
    // Solo escribe si la ventana esperada sigue delante: nunca teclea en otro programa.
    public static bool Combinar(long id, ushort mod, ushort vk) {
        if (Activa() != id) return false;
        var l = new List<Entrada>();
        foreach (ushort m in new ushort[] { 0x10, 0x11, 0x12, 0x5B }) l.Add(Tecla(m, true));
        if (mod != 0) l.Add(Tecla(mod, false));
        l.Add(Tecla(vk, false)); l.Add(Tecla(vk, true));
        if (mod != 0) l.Add(Tecla(mod, true));
        Mandar(l); return true;
    }
    public static void Acorde(ushort[] teclas) {
        var l = new List<Entrada>();
        foreach (ushort t in teclas) l.Add(Tecla(t, false));
        for (int i = teclas.Length - 1; i >= 0; i--) l.Add(Tecla(teclas[i], true));
        Mandar(l);
    }
    public static bool Escribir(long id, string texto) {
        if (Activa() != id) return false;
        var l = new List<Entrada>();
        foreach (char c in texto) {
            if (char.IsControl(c)) continue;
            l.Add(new Entrada { Tipo = 1, Scan = c, Flags = 4 }); l.Add(new Entrada { Tipo = 1, Scan = c, Flags = 6 });
        }
        Mandar(l); return true;
    }
}

public static class Audio {
    static IAudioEndpointVolume Abrir() {
        var e = (IMMDeviceEnumerator)(new MMDeviceEnumerator());
        IMMDevice d; Marshal.ThrowExceptionForHR(e.GetDefaultAudioEndpoint(0, 1, out d));
        Guid id = typeof(IAudioEndpointVolume).GUID; object o;
        Marshal.ThrowExceptionForHR(d.Activate(ref id, 23, IntPtr.Zero, out o));
        return (IAudioEndpointVolume)o;
    }
    public static int Leer() { float v; Marshal.ThrowExceptionForHR(Abrir().GetMasterVolumeLevelScalar(out v)); return (int)Math.Round(v * 100); }
    public static bool Silencio() { bool m; Marshal.ThrowExceptionForHR(Abrir().GetMute(out m)); return m; }
    public static void Poner(int v) { Guid g = Guid.Empty; Marshal.ThrowExceptionForHR(Abrir().SetMasterVolumeLevelScalar(Math.Max(0, Math.Min(100, v)) / 100f, ref g)); }
    public static void Silenciar(bool m) { Guid g = Guid.Empty; Marshal.ThrowExceptionForHR(Abrir().SetMute(m, ref g)); }
}

// Los juegos con protección no dejan leer su ruta con Get-Process; así sí.
public static class Procesos {
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint a, bool h, uint p);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, uint f, StringBuilder s, ref uint n);
    public static string Ruta(uint pid) {
        var h = OpenProcess(0x1000, false, pid); if (h == IntPtr.Zero) return "";
        try { var s = new StringBuilder(1024); uint n = 1024; return QueryFullProcessImageName(h, 0, s, ref n) ? s.ToString() : ""; } finally { CloseHandle(h); }
    }
}

// Los navegadores solo dejan leer sus páginas si algo se lo pide como lo hace un lector de pantalla.
public static class Paginas {
    delegate bool Proc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h, Proc p, IntPtr l);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("oleacc.dll")] static extern int AccessibleObjectFromWindow(IntPtr h, uint id, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out Accessibility.IAccessible a);
    public static void Despertar(long id) {
        EnumChildWindows(new IntPtr(id), delegate(IntPtr c, IntPtr x) {
            var s = new StringBuilder(200); GetClassName(c, s, 200);
            if (s.ToString() != "Chrome_RenderWidgetHostHWND") return true;
            var g = new Guid("618736E0-3C3D-11CF-810C-00AA00389B71"); Accessibility.IAccessible a;
            try { if (AccessibleObjectFromWindow(c, 0xFFFFFFFC, ref g, out a) == 0 && a != null) { var nada = a.get_accName(0); var hijos = a.accChildCount; } } catch { }
            return true;
        }, IntPtr.Zero);
    }
}
'@

[Raton]::Escala()
Add-Type -AssemblyName System.Drawing, System.Windows.Forms

function Get-Captura([int]$Numero, $Zona, $Ventana) {
    $pantallas = @([Windows.Forms.Screen]::AllScreens | Sort-Object { -not $_.Primary })
    if ($Numero -lt 1 -or $Numero -gt $pantallas.Count) { throw "Solo hay $($pantallas.Count) monitores." }
    $r = $pantallas[$Numero - 1].Bounds
    if ($Ventana -and -not $Zona) {
        $m = [Teclado]::Zona([long]$Ventana)
        $r = [Drawing.Rectangle]::Intersect([Windows.Forms.SystemInformation]::VirtualScreen, [Drawing.Rectangle]::FromLTRB($m.Izq, $m.Arr, $m.Der, $m.Aba))
    }
    if ($Zona) { $r = [Drawing.Rectangle]::Intersect([Windows.Forms.SystemInformation]::VirtualScreen, (New-Object Drawing.Rectangle ([int]$Zona.x), ([int]$Zona.y), ([int]$Zona.ancho), ([int]$Zona.alto))) }
    if ($r.Width -lt 20 -or $r.Height -lt 20) { throw 'Esa zona es demasiado pequeña.' }
    $escala = [Math]::Min(1.0, 1500.0 / [Math]::Max($r.Width, $r.Height))
    $ancho = [int]($r.Width * $escala); $alto = [int]($r.Height * $escala)
    $entera = New-Object Drawing.Bitmap $r.Width, $r.Height
    $chica = New-Object Drawing.Bitmap $ancho, $alto
    $flujo = New-Object IO.MemoryStream
    try {
        $g = [Drawing.Graphics]::FromImage($entera); $g.CopyFromScreen($r.Location, [Drawing.Point]::Empty, $r.Size); $g.Dispose()
        $g = [Drawing.Graphics]::FromImage($chica); $g.InterpolationMode = 'HighQualityBicubic'; $g.DrawImage($entera, 0, 0, $ancho, $alto); $g.Dispose()
        $codec = [Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/jpeg'
        $calidad = New-Object Drawing.Imaging.EncoderParameters 1
        $calidad.Param[0] = New-Object Drawing.Imaging.EncoderParameter ([Drawing.Imaging.Encoder]::Quality), 80L
        $chica.Save($flujo, $codec, $calidad)
        $activa = [Teclado]::Activa()
        $titulo = [string]([Ventanas]::Listar() | Where-Object Id -eq $activa | Select-Object -First 1).Titulo
        @{ imagen = [Convert]::ToBase64String($flujo.ToArray()); ancho = $ancho; alto = $alto; escala = $escala; x = $r.X; y = $r.Y; pantallas = $pantallas.Count; activa = $titulo }
    } finally { $entera.Dispose(); $chica.Dispose(); $flujo.Dispose() }
}

$TECLAS = @{ ctrl = 0x11; control = 0x11; alt = 0x12; shift = 0x10; mayus = 0x10; win = 0x5B; enter = 0x0D; intro = 0x0D; tab = 0x09; esc = 0x1B; escape = 0x1B
    punto = 0xBE; coma = 0xBC; '/' = 0xBF; '-' = 0xBD; ',' = 0xBC; space = 0x20; plus = 0xBB; minus = 0xBD; mas = 0xBB; menos = 0xBD; espacio = 0x20; backspace = 0x08; borrar = 0x08; delete = 0x2E; supr = 0x2E; insert = 0x2D; home = 0x24; inicio = 0x24; end = 0x23; fin = 0x23
    pageup = 0x21; repag = 0x21; pagedown = 0x22; avpag = 0x22; left = 0x25; izquierda = 0x25; up = 0x26; arriba = 0x26; right = 0x27; derecha = 0x27; down = 0x28; abajo = 0x28; printscreen = 0x2C }
function Send-Teclas([string]$Combinacion) {
    $codigos = foreach ($t in ($Combinacion.ToLowerInvariant() -split '\+')) {
        $t = $t.Trim()
        if ($TECLAS.ContainsKey($t)) { $TECLAS[$t] }
        elseif ($t -match '^f([1-9]|1[0-2])$') { 0x6F + [int]$Matches[1] }
        elseif ($t -match '^[a-z0-9]$') { [int][char]$t.ToUpperInvariant() }
        else { throw "No conozco la tecla '$t'." }
    }
    [Teclado]::Acorde([uint16[]]@($codigos))
}

# Pega el texto (es instantáneo y no pierde letras) y devuelve el portapapeles a como estaba.
# Si había algo que no es texto, lo teclea para no perderlo.
function Send-Texto([string]$Texto) {
    $c = [Windows.Forms.Clipboard]
    $habia = $c::ContainsText()
    $otro = -not $habia -and @($c::GetDataObject().GetFormats()).Count -gt 0
    if (-not $otro) {
        $previo = if ($habia) { $c::GetText() } else { $null }
        try {
            $c::SetText($Texto)
            Send-Teclas 'ctrl+v'
            Start-Sleep -Milliseconds 250
            if ($previo) { $c::SetText($previo) } else { $c::Clear() }
            return $true
        } catch { }
    }
    foreach ($linea in ($Texto -split '(\r?\n)')) {
        if ($linea -match '^\r?\n$') { Send-Teclas 'enter'; continue }
        for ($i = 0; $i -lt $linea.Length; $i += 20) {
            if (-not [Teclado]::Escribir([Teclado]::Activa(), $linea.Substring($i, [Math]::Min(20, $linea.Length - $i)))) { return $false }
            Start-Sleep -Milliseconds 15
        }
    }
    $true
}

# Pestañas de los navegadores, leídas de su propia barra (sin entrar en las páginas).
function Find-Pestanas {
    Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
    $pasos = [Windows.Automation.TreeWalker]::ControlViewWalker
    $esPestana = [Windows.Automation.ControlType]::TabItem
    $esPagina = [Windows.Automation.ControlType]::Document
    foreach ($v in [Ventanas]::Listar()) {
        $p = Get-Process -Id $v.Pid -ErrorAction SilentlyContinue
        if (-not $p -or $p.ProcessName -notin 'brave', 'chrome', 'msedge', 'firefox', 'opera', 'vivaldi') { continue }
        $cola = New-Object Collections.Queue
        $cola.Enqueue([Windows.Automation.AutomationElement]::FromHandle([IntPtr]$v.Id))
        for ($vistos = 0; $cola.Count -and $vistos -lt 500; $vistos++) {
            $hijo = $pasos.GetFirstChild($cola.Dequeue())
            while ($hijo) {
                $clase = $hijo.Current.ControlType
                if ($clase -eq $esPestana) { @{ ventana = $v.Id; pid = $v.Pid; elemento = $hijo; nombre = $hijo.Current.Name } }
                elseif ($clase -ne $esPagina) { $cola.Enqueue($hijo) }
                $hijo = $pasos.GetNextSibling($hijo)
            }
        }
    }
}
function ConvertTo-Llano([string]$t) { -join ($t.Normalize('FormD').ToCharArray() | Where-Object { [Globalization.CharUnicodeInfo]::GetUnicodeCategory($_) -ne 'NonSpacingMark' }) }
function Invoke-Pestana([string]$Modo, [string]$Buscado) {
    $b = ConvertTo-Llano $Buscado
    $halladas = @(Find-Pestanas | Where-Object { (ConvertTo-Llano $_.nombre).IndexOf($b, [StringComparison]::OrdinalIgnoreCase) -ge 0 })
    if ($Modo -eq 'ir') { $halladas = @($halladas | Select-Object -First 1) }
    $hechas = 0
    foreach ($h in $halladas) {
        $patron = $null
        if ($Modo -eq 'cerrar') {
            # El botón de cerrar de la propia pestaña; si no está a la vista, se elige y se usa Ctrl+W.
            $boton = $h.elemento.FindFirst('Descendants', (New-Object Windows.Automation.PropertyCondition ([Windows.Automation.AutomationElement]::ControlTypeProperty, [Windows.Automation.ControlType]::Button)))
            if ($boton -and $boton.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern, [ref]$patron)) { $patron.Invoke(); $hechas++; Start-Sleep -Milliseconds 80; continue }
        }
        if ($h.elemento.TryGetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern, [ref]$patron)) { $patron.Select() }
        elseif ($h.elemento.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern, [ref]$patron)) { $patron.Invoke() }
        else { continue }
        if (-not [Teclado]::Enfocar($h.ventana)) { continue }
        if ($Modo -eq 'cerrar') { Start-Sleep -Milliseconds 120; Send-Teclas 'ctrl+w'; Start-Sleep -Milliseconds 120 }
        $hechas++
    }
    @{ halladas = $halladas.Count; hechas = $hechas; nombre = [string]($halladas | Select-Object -First 1).nombre }
}

# Lee el comando con el analizador de PowerShell, sin ejecutarlo. Devuelve $true solo si
# cada pieza está en las listas de lo que únicamente consulta.
$LECTURA = 'Select-Object', 'Where-Object', 'Sort-Object', 'Measure-Object', 'Group-Object', 'ForEach-Object', 'Compare-Object', 'Select-String',
    'Format-Table', 'Format-List', 'Format-Wide', 'Out-String', 'Out-Null', 'ConvertTo-Json', 'ConvertTo-Csv', 'ConvertFrom-Json', 'ConvertFrom-Csv',
    'Test-Path', 'Resolve-Path', 'Join-Path', 'Split-Path', 'Convert-Path', 'Write-Output', 'Write-Host', 'New-TimeSpan', 'Start-Sleep', 'Import-Csv',
    'hostname', 'whoami', 'tasklist', 'systeminfo'
$PREGUNTAR = 'Get-Credential', 'Get-Clipboard', 'Get-Secret', 'Get-Help'
$TIPOS_LIBRES = 'math', 'int', 'int32', 'int64', 'long', 'double', 'decimal', 'float', 'string', 'bool', 'datetime', 'timespan', 'array', 'char', 'version',
    'pscustomobject', 'ordered', 'hashtable', 'switch', 'regex', 'string[]', 'int[]', 'object[]', 'system.math', 'system.string', 'system.datetime', 'environment', 'system.environment'
$METODOS_LIBRES = 'ToString', 'Split', 'Replace', 'Trim', 'TrimStart', 'TrimEnd', 'Substring', 'StartsWith', 'EndsWith', 'Contains', 'IndexOf', 'ToLower', 'ToUpper',
    'Round', 'Floor', 'Ceiling', 'Max', 'Min', 'Abs', 'AddDays', 'AddHours', 'AddMinutes', 'AddMonths', 'PadLeft', 'PadRight', 'GetFolderPath', 'Join', 'Format',
    'IsNullOrEmpty', 'IsNullOrWhiteSpace', 'ContainsKey', 'GetOwner'
function Test-SoloLectura([string]$Comando) {
    $errores = $null; $piezas = $null
    $arbol = [Management.Automation.Language.Parser]::ParseInput($Comando, [ref]$piezas, [ref]$errores)
    if ($errores.Count) { return $false }
    foreach ($n in $arbol.FindAll({ $true }, $true)) {
        switch ($n.GetType().Name) {
            'FunctionDefinitionAst' { return $false }
            'TypeDefinitionAst' { return $false }
            'UsingStatementAst' { return $false }
            'ConfigurationDefinitionAst' { return $false }
            'DynamicKeywordStatementAst' { return $false }
            'FileRedirectionAst' { if ($n.Location.Extent.Text -ne '$null') { return $false } }
            'AssignmentStatementAst' {
                if ($n.Left -isnot [Management.Automation.Language.VariableExpressionAst] -or $n.Left.VariablePath.DriveName) { return $false }
            }
            'UnaryExpressionAst' { if ($n.TokenKind -match 'PlusPlus|MinusMinus' -and $n.Child -isnot [Management.Automation.Language.VariableExpressionAst]) { return $false } }
            { $_ -in 'TypeExpressionAst', 'ConvertExpressionAst', 'TypeConstraintAst' } {
                $tipo = if ($n -is [Management.Automation.Language.ConvertExpressionAst]) { $n.Type.TypeName.FullName } else { $n.TypeName.FullName }
                if ($tipo -notin $TIPOS_LIBRES) { return $false }
            }
            'InvokeMemberExpressionAst' {
                if ($n.Member -isnot [Management.Automation.Language.StringConstantExpressionAst] -or $n.Member.Value -notin $METODOS_LIBRES) { return $false }
            }
            'CommandAst' {
                if ($n.InvocationOperator -ne 'Unknown') { return $false }
                $nombre = $n.GetCommandName()
                if (-not $nombre) { return $false }
                $alias = Get-Alias -Name ([Management.Automation.WildcardPattern]::Escape($nombre)) -ErrorAction SilentlyContinue
                if ($alias) { $nombre = $alias.Definition }
                if ($nombre -in $PREGUNTAR) { return $false }
                if ($nombre -notin $LECTURA -and $nombre -notmatch '^Get-[A-Za-z]+$') { return $false }
                # «% Delete» llama a un método por su nombre: ForEach-Object solo con bloques.
                if ($nombre -eq 'ForEach-Object') {
                    foreach ($e in ($n.CommandElements | Select-Object -Skip 1)) {
                        if ($e -isnot [Management.Automation.Language.ScriptBlockExpressionAst]) { return $false }
                    }
                }
            }
        }
    }
    $true
}

function Wait-Operacion($Operacion, [type]$Tipo) {
    $metodo = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
        $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and
        $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    } | Select-Object -First 1
    $tarea = $metodo.MakeGenericMethod($Tipo).Invoke($null, @($Operacion))
    if (-not $tarea.Wait(4000)) { throw 'El reproductor no responde.' }
    $tarea.Result
}

# Lo que suena en cada programa: Windows lo sabe de Spotify, de los navegadores y de casi todos.
function Get-Medios {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $tipo = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
    $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
    $gestor = Wait-Operacion ($tipo::RequestAsync()) $tipo
    $actual = $gestor.GetCurrentSession()
    foreach ($s in $gestor.GetSessions()) {
        $app = [string]$s.SourceAppUserModelId
        $clase = if ($app -match 'spotify') { 'spotify' } elseif ($app -match 'brave|chrome|msedge|firefox|opera|vivaldi|308046B0AF4A39CB') { 'navegador' } else { 'otro' }
        @{ sesion = $s; app = $app; clase = $clase; suena = ([string]$s.GetPlaybackInfo().PlaybackStatus -eq 'Playing'); actual = ($actual -and $actual.SourceAppUserModelId -eq $app) }
    }
}
function Get-Titulo($Sesion) {
    try { $m = Wait-Operacion ($Sesion.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties]); @{ titulo = [string]$m.Title; artista = [string]$m.Artist } } catch { @{ titulo = ''; artista = '' } }
}
function Invoke-Medio([string]$Accion) {
    # Para pausar interesa lo que suena. Para seguir, lo que está parado.
    $m = Get-Medios | Sort-Object { if ($Accion -eq 'reproducir') { [int]$_.suena } else { [int](-not $_.suena) } }, { [int](-not $_.actual) } | Select-Object -First 1
    if (-not $m) { return @{ hay = $false } }
    $s = $m.sesion
    $antes = Get-Titulo $s
    # Muchas páginas dicen que sí a «siguiente» sin hacer nada: se mira si de verdad lo admiten.
    if ($Accion -in 'siguiente', 'anterior' -and $m.clase -eq 'navegador') {
        $c = $s.GetPlaybackInfo().Controls
        if (-not $(if ($Accion -eq 'siguiente') { $c.IsNextEnabled } else { $c.IsPreviousEnabled })) { return @{ hay = $true; hecho = $false; clase = $m.clase; titulo = $antes.titulo; artista = $antes.artista } }
    }
    $op = switch ($Accion) {
        'pausar' { if ($m.suena) { $s.TryPauseAsync() } }
        'reproducir' { if (-not $m.suena) { $s.TryPlayAsync() } }
        'siguiente' { $s.TrySkipNextAsync() }
        'anterior' { $s.TrySkipPreviousAsync() }
        default { throw 'Acción no admitida.' }
    }
    $hecho = if ($op) { [bool](Wait-Operacion $op ([bool])) } else { $true }
    $ahora = $antes
    if ($hecho -and $Accion -in 'siguiente', 'anterior') {
        for ($i = 0; $i -lt 10; $i++) { Start-Sleep -Milliseconds 150; $ahora = Get-Titulo $s; if ($ahora.titulo -and $ahora.titulo -ne $antes.titulo) { break } }
    }
    @{ hay = $true; hecho = $hecho; ya = (-not $op); clase = $m.clase; titulo = $ahora.titulo; artista = $ahora.artista }
}

# Spotify recién abierto necesita tiempo hasta que se ven los botones del reproductor.
function Get-BotonesSpotify([long]$Ventana) {
    Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
    $A = [Windows.Automation.AutomationElement]; $C = [Windows.Automation.ControlType]
    $v = $A::FromHandle([IntPtr]$Ventana)
    $cond = New-Object Windows.Automation.PropertyCondition ($A::ControlTypeProperty, $C::Button)
    $lista = @()
    for ($i = 0; $i -lt 6; $i++) {
        $p = New-Object Windows.Automation.CacheRequest
        $p.Add($A::BoundingRectangleProperty)
        $p.Add($A::IsOffscreenProperty)
        $h = $p.Activate(); try { $lista = @($v.FindAll('Descendants', $cond)) } finally { $h.Dispose() }
        $pagina = $v.FindFirst('Descendants', (New-Object Windows.Automation.PropertyCondition ($A::ControlTypeProperty, $C::Document)))
        $web = [Ventanas]::Clase($Ventana) -like 'Chrome_WidgetWin*'
        if (-not $web -or ($pagina -and $lista.Count -gt 3)) { break }
        [Paginas]::Despertar($Ventana); Start-Sleep -Milliseconds 350
    }
    foreach ($e in $lista) {
        $r = $e.Cached.BoundingRectangle
        if ($e.Cached.IsOffscreen -or $r.IsEmpty -or $r.Width -lt 3 -or $r.Height -lt 3) { continue }
        $e
    }
}

function Get-SesionSpotify {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $tipo = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
    $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
    $gestor = Wait-Operacion ($tipo::RequestAsync()) $tipo
    foreach ($s in $gestor.GetSessions()) {
        if ($s.SourceAppUserModelId -notmatch 'spotify') { continue }
        $m = Wait-Operacion ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
        return @{ titulo = $m.Title; artista = $m.Artist; suena = ([string]$s.GetPlaybackInfo().PlaybackStatus -eq 'Playing') }
    }
    @{ titulo = ''; artista = ''; suena = $false }
}

function Find-VentanaSpotify {
    foreach ($v in [Ventanas]::Listar()) {
        $p = Get-Process -Id $v.Pid -ErrorAction SilentlyContinue
        if ($p -and $p.ProcessName -eq 'Spotify') { return $v.Id }
    }
    0
}

# Usa la búsqueda rápida de Spotify: Ctrl+K, texto y Mayús+Intro para reproducir lo primero.
function Start-Cancion([string]$Consulta) {
    if (-not (Test-Path 'Registry::HKEY_CLASSES_ROOT\spotify')) { return @{ estado = 'falta' } }
    $anterior = [Teclado]::Activa()
    $antes = Get-SesionSpotify
    $ventana = Find-VentanaSpotify
    if (-not $ventana) {
        Start-Process 'spotify:'
        for ($i = 0; $i -lt 60 -and -not $ventana; $i++) { Start-Sleep -Milliseconds 250; $ventana = Find-VentanaSpotify }
        if (-not $ventana) { return @{ estado = 'sin-ventana' } }
        # Recién abierto tarda en cargar: se espera a que tenga botones, no un tiempo fijo.
        $reloj = [Diagnostics.Stopwatch]::StartNew()
        while ($reloj.ElapsedMilliseconds -lt 9000) {
            Start-Sleep -Milliseconds 600
            $n = 0; try { $n = @(Get-BotonesSpotify $ventana).Count } catch { }
            if ($n -gt 12 -and $reloj.ElapsedMilliseconds -gt 1800) { break }
        }
        Start-Sleep -Milliseconds 700
    }
    try {
        # Si a la primera no suena nada nuevo, se prueba otra vez con más calma.
        foreach ($calma in 1, 2) {
        if (-not [Teclado]::Enfocar($ventana)) { return @{ estado = 'sin-foco' } }
        Start-Sleep -Milliseconds (120 * $calma)
        if (-not [Teclado]::Combinar($ventana, 0x11, 0x4B)) { return @{ estado = 'sin-foco' } }
        Start-Sleep -Milliseconds (350 * $calma)
        Send-Teclas 'ctrl+a'
        if (-not [Teclado]::Escribir($ventana, $Consulta)) { return @{ estado = 'sin-foco' } }
        Start-Sleep -Milliseconds (1300 * $calma)
        if (-not [Teclado]::Combinar($ventana, 0x10, 0x0D)) { return @{ estado = 'sin-foco' } }
        $ahora = $antes
        for ($i = 0; $i -lt 14; $i++) {
            Start-Sleep -Milliseconds 250
            $ahora = Get-SesionSpotify
            if ($ahora.suena -and $ahora.titulo -and $ahora.titulo -ne $antes.titulo) { break }
        }
        if ($ahora.suena -and $ahora.titulo -ne $antes.titulo) { break }
        if ([Teclado]::Activa() -eq $ventana) { $null = [Teclado]::Combinar($ventana, 0, 0x1B); Start-Sleep -Milliseconds 250 }
        }
        $ahora.estado = $(if ($ahora.suena) { 'suena' } else { 'nada' })
        $ahora.cambio = ($ahora.titulo -ne $antes.titulo)
        return $ahora
    } finally {
        if ($anterior -and $anterior -ne $ventana -and [Teclado]::Activa() -eq $ventana) { $null = [Teclado]::Enfocar($anterior) }
    }
}

function Get-Ventanas {
    foreach ($v in [Ventanas]::Listar()) {
        $p = Get-Process -Id $v.Pid -ErrorAction SilentlyContinue
        if ($null -eq $p) { continue }
        $descripcion = ''
        try { $descripcion = [string]$p.MainModule.FileVersionInfo.FileDescription } catch { }
        @{ id = [string]$v.Id; pid = $v.Pid; titulo = $v.Titulo; proceso = $p.ProcessName; descripcion = $descripcion; ruta = [Procesos]::Ruta([uint32]$v.Pid) }
    }
}

while ($null -ne ($linea = [Console]::In.ReadLine())) {
    $id = $null
    try {
        $q = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($linea)) | ConvertFrom-Json
        $id = $q.id
        $r = switch ($q.accion) {
            'apps' { , @(Get-StartApps | ForEach-Object { @{ nombre = $_.Name; id = $_.AppID } }) }
            'ventanas' { , @(Get-Ventanas) }
            'cerrar' { [Ventanas]::Cerrar([long]$q.ventana, [uint32]$q.pid) }
            'volumen' {
                if ($null -ne $q.valor) { [Audio]::Poner([int]$q.valor) }
                if ($null -ne $q.silencio) { [Audio]::Silenciar([bool]$q.silencio) }
                @{ valor = [Audio]::Leer(); silencio = [Audio]::Silencio() }
            }
            'captura' { Get-Captura ([int]$q.pantalla) $q.zona $q.ventana }
            'analizar' { Test-SoloLectura ([string]$q.comando) }
            'enfocar' { [Teclado]::Enfocar([long]$q.ventana) }
            'escribir' {
                if ($q.ventana -and -not [Teclado]::Enfocar([long]$q.ventana)) { $false; break }
                Send-Texto ([string]$q.texto)
            }
            'teclas' {
                if ($q.ventana -and -not [Teclado]::Enfocar([long]$q.ventana)) { $false; break }
                Send-Teclas ([string]$q.combinacion); $true
            }
            'web' {
                if ($q.navegador -notin 'brave', 'chrome', 'msedge', 'firefox', 'opera', 'vivaldi' -or $q.url -notmatch '^https?://[^\s"]+$') { throw 'Dirección no admitida.' }
                try { Start-Process -FilePath "$($q.navegador).exe" -ArgumentList $q.url; $true } catch { $false }
            }
            'pestanas' { , @(Find-Pestanas | ForEach-Object { @{ nombre = $_.nombre; ventana = [string]$_.ventana } }) }
            'pestana' { Invoke-Pestana $q.modo ([string]$q.texto) }
            'raton' {
                switch ($q.tipo) {
                    'clic' { [Raton]::Clic([int]$q.x, [int]$q.y, [bool]$q.derecho, [bool]$q.doble) }
                    'arrastrar' { [Raton]::Arrastrar([int]$q.x, [int]$q.y, [int]$q.x2, [int]$q.y2) }
                    'rueda' { [Raton]::Rueda([int]$q.x, [int]$q.y, [int]$q.pasos) }
                    default { throw 'Movimiento no admitido.' }
                }
                $true
            }
            'medio' { Invoke-Medio $q.medio }
            'acceso' {
                # Una combinación en el acceso directo del menú Inicio abre el programa aunque esté cerrado.
                $w = New-Object -ComObject WScript.Shell; $n = 0
                foreach ($f in Get-ChildItem ([Environment]::GetFolderPath('Programs')) -Filter '*.lnk' -Recurse -ErrorAction SilentlyContinue) {
                    $a = $w.CreateShortcut($f.FullName)
                    if ($a.TargetPath -ne [string]$q.programa -or ($q.carpeta -and $a.WorkingDirectory -ne [string]$q.carpeta)) { continue }
                    if ($a.Hotkey -ne 'Alt+Ctrl+N') { $a.Hotkey = 'CTRL+ALT+N'; $a.Save() }
                    $n++
                }
                $n
            }
            'steam' { [string](Get-ItemProperty 'HKCU:\Software\Valve\Steam' -ErrorAction SilentlyContinue).SteamPath }
            'spotify' { Start-Cancion ([string]$q.consulta) }
            'apps-local' {
                if (-not (Test-Path Function:\Invoke-AppsLocal)) {
                    $guion = Join-Path (Split-Path -Parent $env:ASISTENTE_GUION) 'apps-local.ps1'
                    . ([scriptblock]::Create((Get-Content -LiteralPath $guion -Raw -Encoding UTF8)))
                }
                Invoke-AppsLocal $q
            }
            'spotify-local' {
                if (-not (Test-Path Function:\Invoke-SpotifyLocal)) {
                    $guion = Join-Path (Split-Path -Parent $env:ASISTENTE_GUION) 'spotify-local.ps1'
                    . ([scriptblock]::Create((Get-Content -LiteralPath $guion -Raw -Encoding UTF8)))
                }
                Invoke-SpotifyLocal $q.peticion
            }
            default { throw 'Acción no admitida.' }
        }
        $salida = @{ id = $id; ok = $true; datos = $r }
    } catch {
        $salida = @{ id = $id; ok = $false; error = $_.Exception.Message }
    }
    $json = ConvertTo-Json -InputObject $salida -Depth 6 -Compress
    [Console]::Out.WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($json)))
    [Console]::Out.Flush()
}
