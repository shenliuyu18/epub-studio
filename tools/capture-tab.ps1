param(
    [string]$Exe = "C:\Users\shenliuyu\WorkBuddy\2026-11-15-16-52-53\epub-studio\build\bin\EPUB Studio.exe",
    [string]$Arg = "C:\Users\shenliuyu\WorkBuddy\2026-11-15-16-52-53\epub-studio\sample\shanhai.epub",
    [string]$Out = "C:\Users\shenliuyu\WorkBuddy\2026-11-15-16-52-53\epub-studio\docs\screenshot-toc.png",
    [double]$ClickX = 365,
    [double]$ClickY = 192,
    [int]$Wait = 5
)

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class W32t {
    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hwnd, IntPtr hdcBlt, uint nFlags);
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] public static extern bool GetCursorPos(out System.Drawing.Point p);
    [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, int extra);
}
"@
$null = [W32t]::SetProcessDPIAware()

$p = Start-Process -FilePath $Exe -ArgumentList @($Arg) -PassThru
Start-Sleep -Seconds $Wait
$p.Refresh()
if ($p.MainWindowHandle -eq 0) { Write-Output "NO_WINDOW"; exit 1 }
$h = $p.MainWindowHandle

[W32t]::SetWindowPos($h, [IntPtr](-1), 0, 0, 0, 0, 0x0001 -bor 0x0002) | Out-Null
[W32t]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 1200

# 点一下目录标签
$saved = New-Object System.Drawing.Point
$null = [W32t]::GetCursorPos([ref]$saved)
[W32t]::SetCursorPos([int]$ClickX, [int]$ClickY) | Out-Null
Start-Sleep -Milliseconds 250
[W32t]::mouse_event(0x0002, 0, 0, 0, 0)
Start-Sleep -Milliseconds 60
[W32t]::mouse_event(0x0004, 0, 0, 0, 0)
Start-Sleep -Milliseconds 900

$r = New-Object W32t+RECT
[W32t]::GetWindowRect($h, [ref]$r) | Out-Null
$w = $r.Right - $r.Left
$hh = $r.Bottom - $r.Top
$bmp = New-Object System.Drawing.Bitmap($w, $hh)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$hdc = $g.GetHdc()
$ok = [W32t]::PrintWindow($h, $hdc, 2)
$g.ReleaseHdc($hdc)
$bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
[W32t]::SetWindowPos($h, [IntPtr](-2), 0, 0, 0, 0, 0x0001 -bor 0x0002) | Out-Null
[W32t]::SetCursorPos($saved.X, $saved.Y) | Out-Null
Write-Output "saved $Out (printwindow=$ok)"
