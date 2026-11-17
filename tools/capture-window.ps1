param(
    [string]$Exe = "C:\Users\shenliuyu\WorkBuddy\2026-11-15-16-52-53\epub-studio\build\bin\EPUB Studio.exe",
    [string]$Arg = "C:\Users\shenliuyu\WorkBuddy\2026-11-15-16-52-53\epub-studio\sample\shanhai.epub",
    [string]$Out = "C:\Users\shenliuyu\WorkBuddy\2026-11-15-16-52-53\epub-studio\shot-wails.png",
    [int]$Wait = 5
)

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class W32 {
    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hwnd, IntPtr hdcBlt, uint nFlags);
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
"@

$null = [W32]::SetProcessDPIAware()

$args_ = @()
if ($Arg -and (Test-Path $Arg)) { $args_ += $Arg }
$p = Start-Process -FilePath $Exe -ArgumentList $args_ -PassThru
Start-Sleep -Seconds $Wait
$p.Refresh()

if ($p.MainWindowHandle -eq 0) {
    Write-Output "NO_WINDOW process exited=$($p.HasExited)"
    exit 1
}

$h = $p.MainWindowHandle
[W32]::ShowWindow($h, 5) | Out-Null
[W32]::SetWindowPos($h, [IntPtr](-1), 0, 0, 0, 0, 0x0001 -bor 0x0002) | Out-Null   # TOPMOST, NOMOVE|NOSIZE
[W32]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 1200

$r = New-Object W32+RECT
[W32]::GetWindowRect($h, [ref]$r) | Out-Null
$w = $r.Right - $r.Left
$hh = $r.Bottom - $r.Top
Write-Output "window $w x $hh at $($r.Left),$($r.Top)"

$bmp = New-Object System.Drawing.Bitmap($w, $hh)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$hdc = $g.GetHdc()
$ok = [W32]::PrintWindow($h, $hdc, 2)   # PW_RENDERFULLCONTENT
$g.ReleaseHdc($hdc)
Write-Output "printwindow=$ok"

if (-not $ok) {
    $g.CopyFromScreen($r.Left, $r.Top, 0, 0, $bmp.Size)
}
$bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose()
$bmp.Dispose()

[W32]::SetWindowPos($h, [IntPtr](-2), 0, 0, 0, 0, 0x0001 -bor 0x0002) | Out-Null   # NOTOPMOST
Write-Output "saved $Out"
