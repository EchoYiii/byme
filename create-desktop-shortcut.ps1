$WshShell = New-Object -ComObject WScript.Shell
$Shortcut = $WshShell.CreateShortcut("$env:USERPROFILE\Desktop\ByMe Desktop Spirit.lnk")
$Shortcut.TargetPath = "powershell.exe"
$Shortcut.Arguments = "-ExecutionPolicy Bypass -File `"$PSScriptRoot\start-byme.ps1`""
$Shortcut.WorkingDirectory = $PSScriptRoot
$Shortcut.Description = "ByMe Desktop Spirit - Quick Launch"
$Shortcut.IconLocation = "$PSScriptRoot\kingfisher-icon.ico"
$Shortcut.Save()

Write-Host "Desktop shortcut with kingfisher icon created: $env:USERPROFILE\Desktop\ByMe Desktop Spirit.lnk" -ForegroundColor Green
