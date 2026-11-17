param(
    [string]$Exe = "C:\Users\shenliuyu\WorkBuddy\2026-11-15-16-52-53\epub-studio\build\bin\EPUB Studio.exe",
    [string]$Book = "C:\Users\shenliuyu\WorkBuddy\2026-11-15-16-52-53\epub-studio\sample\shanhai.epub",
    [string]$Target = "C:\Users\shenliuyu\WorkBuddy\2026-11-15-16-52-53\epub-studio\save-test.epub",
    [string]$ShotDir = "C:\Users\shenliuyu\WorkBuddy\2026-11-15-16-52-53\epub-studio"
)

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class W32c {
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
}
"@

try {
    if (Test-Path $Target) { Remove-Item $Target -Force }
    Write-Output "step: launching"
    $p = Start-Process -FilePath $Exe -ArgumentList @($Book) -PassThru
    Start-Sleep -Seconds 6
    $p.Refresh()
    Write-Output ("step: pid=" + $p.Id + " hwnd=" + $p.MainWindowHandle)
    if ($p.MainWindowHandle -eq 0) { Write-Output "NO_WINDOW"; exit 1 }

    $ws = New-Object -ComObject WScript.Shell
    [W32c]::SetWindowPos($p.MainWindowHandle, [IntPtr](-1), 0, 0, 0, 0, 0x0001 -bor 0x0002) | Out-Null
    $activated = $ws.AppActivate($p.Id)
    Write-Output ("step: appactivate=" + $activated)
    Start-Sleep -Milliseconds 800

    Write-Output "step: sending ctrl+s"
    $ws.SendKeys("^s")
    Start-Sleep -Seconds 2

    $bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
    $bmp = New-Object System.Drawing.Bitmap($bounds.Width, $bounds.Height)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen(0, 0, 0, 0, $bmp.Size)
    $bmp.Save((Join-Path $ShotDir "shot-savedialog.png"), [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose()
    Write-Output "step: dialog screenshot saved"

    Write-Output "step: typing path"
    $ws.SendKeys($Target)
    Start-Sleep -Milliseconds 600
    $ws.SendKeys("{ENTER}")
    Start-Sleep -Seconds 3

    if (Test-Path $Target) {
        Write-Output ("SAVED " + (Get-Item $Target).Length + " bytes")
    } else {
        Write-Output "NOT_SAVED"
    }
} catch {
    Write-Output ("ERROR: " + $_.Exception.Message)
}
