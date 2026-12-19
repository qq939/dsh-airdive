param([Parameter(Mandatory=$true)][string]$RequestFile)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$out = $null
try {
  [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
  $json = [IO.File]::ReadAllText($RequestFile, [Text.Encoding]::UTF8)
  $req = $json | ConvertFrom-Json

  Add-Type -AssemblyName System.Windows.Forms
  Add-Type -AssemblyName System.Drawing

  $code = @'
using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Collections.Generic;

public static class AirdiveNative {
  [StructLayout(LayoutKind.Sequential)] public struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Sequential)] public struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Sequential)] public struct HARDWAREINPUT { public uint uMsg; public ushort wParamL; public ushort wParamH; }
  [StructLayout(LayoutKind.Explicit)] public struct INPUT {
    [FieldOffset(0)] public uint type;
    [FieldOffset(8)] public MOUSEINPUT mi;
    [FieldOffset(8)] public KEYBDINPUT ki;
    [FieldOffset(8)] public HARDWAREINPUT hi;
  }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  public class WinRow { public long hwnd { get; set; } public string title { get; set; } public uint pid { get; set; } public int x { get; set; } public int y { get; set; } public int w { get; set; } public int h { get; set; } public bool minimized { get; set; } }

  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll", SetLastError=true)] public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT p);
  [DllImport("user32.dll")] static extern void mouse_event(uint dwFlags, uint dx, uint dy, uint dwData, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
  [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr hWnd);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindowsProc cb, IntPtr lParam);

  public static void Init() { try { SetProcessDPIAware(); } catch {} }
  public static int[] CursorPos() { POINT p; GetCursorPos(out p); return new int[] { p.X, p.Y }; }
  public static long Foreground() { return (long)GetForegroundWindow(); }

  public static void SetCursor(int x, int y) { if (!SetCursorPos(x, y)) throw new Exception("SetCursorPos failed"); }

  public static void Mouse(string button, bool down) {
    uint flag;
    if (button == "right") flag = down ? 0x0008u : 0x0010u;
    else if (button == "middle") flag = down ? 0x0020u : 0x0040u;
    else flag = down ? 0x0002u : 0x0004u;
    mouse_event(flag, 0, 0, 0, UIntPtr.Zero);
  }
  public static void Wheel(int delta) { mouse_event(0x0800u, 0, 0, unchecked((uint)delta), UIntPtr.Zero); }

  public static void VkDown(int vk, bool extended) { keybd_event((byte)vk, 0, extended ? 0x0001u : 0u, UIntPtr.Zero); }
  public static void VkUp(int vk, bool extended) { keybd_event((byte)vk, 0, (extended ? 0x0001u : 0u) | 0x0002u, UIntPtr.Zero); }

  public static void TypeString(string text) {
    if (text == null) return;
    foreach (char ch in text) {
      if (ch == '\n') { keybd_event(0x0D, 0, 0, UIntPtr.Zero); keybd_event(0x0D, 0, 2, UIntPtr.Zero); System.Threading.Thread.Sleep(4); continue; }
      if (ch == '\t') { keybd_event(0x09, 0, 0, UIntPtr.Zero); keybd_event(0x09, 0, 2, UIntPtr.Zero); System.Threading.Thread.Sleep(4); continue; }
      INPUT[] a = new INPUT[2];
      a[0].type = 1; a[0].ki.wVk = 0; a[0].ki.wScan = (ushort)ch; a[0].ki.dwFlags = 0x0004;
      a[1].type = 1; a[1].ki.wVk = 0; a[1].ki.wScan = (ushort)ch; a[1].ki.dwFlags = 0x0004 | 0x0002;
      uint sent = SendInput(2, a, Marshal.SizeOf(typeof(INPUT)));
      if (sent != 2) throw new Exception("SendInput(unicode) failed: " + Marshal.GetLastWin32Error());
      System.Threading.Thread.Sleep(2);
    }
  }

  public static WinRow[] ListWindows() {
    var list = new List<WinRow>();
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      if (!IsWindowVisible(h)) return true;
      int n = GetWindowTextLength(h);
      if (n == 0) return true;
      var sb = new StringBuilder(n + 1);
      GetWindowText(h, sb, sb.Capacity);
      string t = sb.ToString().Trim();
      if (t.Length == 0) return true;
      RECT r; GetWindowRect(h, out r);
      uint pid; GetWindowThreadProcessId(h, out pid);
      list.Add(new WinRow { hwnd = (long)h, title = t, pid = pid, x = r.Left, y = r.Top, w = r.Right - r.Left, h = r.Bottom - r.Top, minimized = IsIconic(h) });
      return true;
    }, IntPtr.Zero);
    return list.ToArray();
  }

  public static bool Focus(long hwnd) {
    IntPtr h = new IntPtr(hwnd);
    if (IsIconic(h)) ShowWindow(h, 9);
    return SetForegroundWindow(h);
  }
}
'@
  $cacheDir = Join-Path $env:USERPROFILE '.airdive\cache'
  if (-not (Test-Path $cacheDir)) { New-Item -ItemType Directory -Force -Path $cacheDir | Out-Null }
  $sha = [System.Security.Cryptography.SHA256]::Create()
  $hashBytes = $sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($code))
  $hash = [BitConverter]::ToString($hashBytes).Replace('-', '').Substring(0, 16)
  $dll = Join-Path $cacheDir ('AirdiveNative-' + $hash + '.dll')
  if (-not (Test-Path $dll)) { Add-Type -TypeDefinition $code -Language CSharp -OutputAssembly $dll -OutputType Library | Out-Null }
  Add-Type -Path $dll | Out-Null
  [AirdiveNative]::Init() | Out-Null

  $screen = [System.Windows.Forms.SystemInformation]::VirtualScreen

  switch ([string]$req.action) {
    'hello' { $out = @{ ok = $true; pong = $true } }

    'doctor' {
      $screens = @()
      foreach ($s in [System.Windows.Forms.Screen]::AllScreens) {
        $screens += @{ name = $s.DeviceName; primary = $s.Primary; bounds = @{ x = $s.Bounds.X; y = $s.Bounds.Y; w = $s.Bounds.Width; h = $s.Bounds.Height } }
      }
      $out = @{
        ok = $true
        os = [Environment]::OSVersion.VersionString
        is64 = [Environment]::Is64BitProcess
        interactive = [Environment]::UserInteractive
        sessionId = (Get-Process -Id $PID).SessionId
        virtualScreen = @{ x = $screen.X; y = $screen.Y; w = $screen.Width; h = $screen.Height }
        screens = $screens
        pointer = @{ x = [AirdiveNative]::CursorPos()[0]; y = [AirdiveNative]::CursorPos()[1] }
        foreground = [AirdiveNative]::Foreground()
        psVersion = $PSVersionTable.PSVersion.ToString()
      }
    }

    'screenshot' {
      $path = [string]$req.path
      if (-not $path) {
        $dir = Join-Path $env:USERPROFILE '.airdive\screenshots'
        if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
        $path = Join-Path $dir ('shot-' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff') + '.png')
      }
      $region = $screen
      if ([string]$req.monitor -eq 'primary') { $region = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds }
      $bmp = New-Object System.Drawing.Bitmap $region.Width, $region.Height
      $g = [System.Drawing.Graphics]::FromImage($bmp)
      $g.CopyFromScreen($region.X, $region.Y, 0, 0, $bmp.Size, [System.Drawing.CopyPixelOperation]::SourceCopy)
      $g.Dispose()
      $pw = $bmp.Width; $ph = $bmp.Height
      $maxW = [int]$req.maxWidth
      if ($maxW -gt 0 -and $pw -gt $maxW) {
        $nw = $maxW; $nh = [int][Math]::Round($ph * $maxW / $pw)
        $small = New-Object System.Drawing.Bitmap $nw, $nh
        $g2 = [System.Drawing.Graphics]::FromImage($small)
        $g2.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $g2.DrawImage($bmp, 0, 0, $nw, $nh)
        $g2.Dispose(); $bmp.Dispose(); $bmp = $small
      }
      $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
      $w = $bmp.Width; $h = $bmp.Height
      $bmp.Dispose()
      $out = @{ ok = $true; path = $path; width = $w; height = $h; pixelWidth = $pw; pixelHeight = $ph; scale = ([double]$pw / $w); originX = $region.X; originY = $region.Y; bytes = (Get-Item $path).Length }
    }
    'windows' {
      $wins = @()
      foreach ($w in [AirdiveNative]::ListWindows()) {
        $wins += @{ hwnd = $w.hwnd; title = $w.title; pid = $w.pid; x = $w.x; y = $w.y; w = $w.w; h = $w.h; minimized = $w.minimized }
      }
      $out = @{ ok = $true; count = $wins.Count; windows = $wins }
    }

    'focus' {
      $target = $null
      if ($req.hwnd) {
        foreach ($w in [AirdiveNative]::ListWindows()) { if ($w.hwnd -eq [long]$req.hwnd) { $target = $w; break } }
      } else {
        $needle = [string]$req.title
        foreach ($w in [AirdiveNative]::ListWindows()) { if ($w.title.IndexOf($needle, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) { $target = $w; break } }
      }
      if ($null -eq $target) { throw ('no window title containing "' + $req.title + '"') }
      $ok = [AirdiveNative]::Focus($target.hwnd)
      Start-Sleep -Milliseconds 120
      $out = @{ ok = $true; hwnd = $target.hwnd; title = $target.title; foreground = ([AirdiveNative]::Foreground() -eq $target.hwnd); called = $ok }
    }

    'move' {
      [AirdiveNative]::SetCursor([int]$req.x, [int]$req.y)
      $out = @{ ok = $true; x = [int]$req.x; y = [int]$req.y }
    }

    'click' {
      $cx = [int]$req.x; $cy = [int]$req.y
      if ($cx -lt $screen.X -or $cy -lt $screen.Y -or $cx -ge ($screen.X + $screen.Width) -or $cy -ge ($screen.Y + $screen.Height)) { throw "click point outside virtual screen ($cx,$cy)" }
      $button = [string]$req.button; if (-not $button) { $button = 'left' }
      $count = [int]$req.count; if ($count -lt 1) { $count = 1 }
      [AirdiveNative]::SetCursor($cx, $cy)
      Start-Sleep -Milliseconds 25
      for ($i = 0; $i -lt $count; $i++) {
        [AirdiveNative]::Mouse($button, $true)
        Start-Sleep -Milliseconds 30
        [AirdiveNative]::Mouse($button, $false)
        if ($i -lt ($count - 1)) { Start-Sleep -Milliseconds 80 }
      }
      $out = @{ ok = $true; x = [int]$req.x; y = [int]$req.y; button = $button; count = $count }
    }

    'drag' {
      $x1 = [int]$req.fromX; $y1 = [int]$req.fromY
      $x2 = [int]$req.toX; $y2 = [int]$req.toY
      $button = [string]$req.button; if (-not $button) { $button = 'left' }
      [AirdiveNative]::SetCursor($x1, $y1)
      Start-Sleep -Milliseconds 60
      [AirdiveNative]::Mouse($button, $true)
      Start-Sleep -Milliseconds 60
      for ($i = 1; $i -le 18; $i++) {
        $xx = [int]($x1 + ($x2 - $x1) * $i / 18); $yy = [int]($y1 + ($y2 - $y1) * $i / 18)
        [AirdiveNative]::SetCursor($xx, $yy)
        Start-Sleep -Milliseconds 12
      }
      Start-Sleep -Milliseconds 40
      [AirdiveNative]::Mouse($button, $false)
      $out = @{ ok = $true; from = @($req.fromX, $req.fromY); to = @($req.toX, $req.toY) }
    }

    'scroll' {
      $dir = [string]$req.direction; $amount = [int]$req.amount; if ($amount -lt 1) { $amount = 3 }
      $sign = 1; if ($dir -eq 'down') { $sign = -1 }
      for ($i = 0; $i -lt $amount; $i++) {
        [AirdiveNative]::Wheel($sign * 120)
        Start-Sleep -Milliseconds 40
      }
      $out = @{ ok = $true; direction = $dir; amount = $amount }
    }

    'type' {
      $text = [string]$req.text
      if ($text.Length -eq 0) { throw 'type: empty text' }
      [AirdiveNative]::TypeString($text)
      $out = @{ ok = $true; typed = $text.Length }
    }

    'key' {
      $keys = @($req.keys)
      if ($keys.Count -eq 0) { throw 'key: no keys' }
      $map = @{
        ctrl = 0x11; alt = 0x12; shift = 0x10; win = 0x5B; enter = 0x0D; tab = 0x09; esc = 0x1B; space = 0x20;
        backspace = 0x08; delete = 0x2E; insert = 0x2D; home = 0x24; end = 0x23; pageup = 0x21; pagedown = 0x22;
        up = 0x26; down = 0x28; left = 0x25; right = 0x27; printscreen = 0x2C; capslock = 0x14; numlock = 0x90; scrolllock = 0x91; pause = 0x13; apps = 0x5D
      }
      $ext = @{ 0x21 = $true; 0x22 = $true; 0x23 = $true; 0x24 = $true; 0x25 = $true; 0x26 = $true; 0x27 = $true; 0x28 = $true; 0x2D = $true; 0x2E = $true; 0x5B = $true; 0x5C = $true; 0x5D = $true; 0x90 = $true; 0x2C = $true; 0xA3 = $true; 0xA5 = $true }
      $vks = @()
      foreach ($k in $keys) {
        $kk = ([string]$k).ToLower()
        if ($map.ContainsKey($kk)) { $vks += [int]$map[$kk]; continue }
        if ($kk -match '^f([1-9]|1[0-9]|2[0-4])$') { $n = [int]$Matches[1]; $vks += (0x6F + $n); continue }
        if ($kk.Length -eq 1) {
          $ch = [char]$kk.ToUpper()
          if (($ch -ge 'A' -and $ch -le 'Z') -or ($ch -ge '0' -and $ch -le '9')) { $vks += [int][char]$ch; continue }
          if ($kk -eq ',') { $vks += 0xBC; continue }
          if ($kk -eq '.') { $vks += 0xBE; continue }
          if ($kk -eq '/') { $vks += 0xBF; continue }
          if ($kk -eq ';') { $vks += 0xBA; continue }
          if ($kk -eq "'") { $vks += 0xDE; continue }
          if ($kk -eq '[') { $vks += 0xDB; continue }
          if ($kk -eq ']') { $vks += 0xDD; continue }
          if ($kk -eq '\') { $vks += 0xDC; continue }
          if ($kk -eq '-') { $vks += 0xBD; continue }
          if ($kk -eq '=') { $vks += 0xBB; continue }
          if ($kk -eq '`') { $vks += 0xC0; continue }
        }
        throw ('key: unknown key "' + $k + '"')
      }
      for ($i = 0; $i -lt $vks.Count - 1; $i++) {
        $e = $ext.ContainsKey($vks[$i]); [AirdiveNative]::VkDown([int]$vks[$i], $e); Start-Sleep -Milliseconds 25
      }
      $last = $vks[$vks.Count - 1]; $elast = $ext.ContainsKey($last)
      [AirdiveNative]::VkDown([int]$last, $elast); Start-Sleep -Milliseconds 35
      [AirdiveNative]::VkUp([int]$last, $elast)
      for ($i = $vks.Count - 2; $i -ge 0; $i--) { $e = $ext.ContainsKey($vks[$i]); [AirdiveNative]::VkUp([int]$vks[$i], $e); Start-Sleep -Milliseconds 20 }
      $out = @{ ok = $true; keys = @($keys); vk = @($vks) }
    }

    default { $out = @{ ok = $false; error = ('unknown action ' + [string]$req.action) } }
  }
} catch {
  $out = @{ ok = $false; error = $_.Exception.Message; where = $_.InvocationInfo.PositionMessage }
}
if ($null -eq $out) { $out = @{ ok = $false; error = 'no result' } }
$text = $out | ConvertTo-Json -Depth 10 -Compress
[Console]::Out.Write($text)
