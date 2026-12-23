; odela Windows 安装器升级钩子。
;
; daemon（odelad）与 Bot 终端在桌面退出后仍继续运行，所以覆盖安装前必须结束
; 安装目录内的相关进程，否则 NSIS 无法替换运行中的 exe。旧 0.1.73 的
; odela-core.exe / relay.exe 与新版本的 odelad.exe / odela.exe 都在这里处理。
;
; 只结束「进程名在允许列表内」且「可执行文件路径位于安装目录内」的进程：
; - $INSTDIR（当前选择的安装目录）
; - 注册表 Uninstall 项记录的 odela 安装目录（含旧 0.1.73 的 key / 自定义路径）
; 不按映像名全局 taskkill，避免误杀用户其它无关进程。

!macro _odela_stop_install_processes
  Push $R0
  Push $R1
  Push $R2

  ReadRegStr $R0 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
  ReadRegStr $R1 HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation

  System::Call 'Kernel32::SetEnvironmentVariable(t "ODELA_STOP_DIR", t "$INSTDIR")'
  System::Call 'Kernel32::SetEnvironmentVariable(t "ODELA_STOP_DIR_HKCU", t "$R0")'
  System::Call 'Kernel32::SetEnvironmentVariable(t "ODELA_STOP_DIR_HKLM", t "$R1")'

  DetailPrint "Stopping odela processes in install directories..."
  nsExec::ExecToLog `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "$$ErrorActionPreference='SilentlyContinue'; $$dirs=@($$env:ODELA_STOP_DIR,$$env:ODELA_STOP_DIR_HKCU,$$env:ODELA_STOP_DIR_HKLM); $$dirs+=(Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*','HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' | Where-Object { $$_.DisplayName -like 'odela *' } | ForEach-Object { if ($$_.InstallLocation) { $$_.InstallLocation } elseif ($$_.DisplayIcon) { Split-Path -Parent ($$_.DisplayIcon -replace ',\d+$$','') } }); $$dirs=@($$dirs | Where-Object { $$_ } | ForEach-Object { $$_.TrimEnd('\') } | Select-Object -Unique); if ($$dirs.Count -eq 0) { exit 0 }; if (-not (Get-Command Get-CimInstance -ErrorAction SilentlyContinue)) { exit 3 }; $$names=@('odela.exe','odela-core.exe','relay.exe','odelad.exe'); $$match={ param($$p) $$path=$$p.ExecutablePath; if (-not $$path) { return $$false }; foreach ($$d in $$dirs) { if ($$path.StartsWith($$d+'\', [System.StringComparison]::OrdinalIgnoreCase)) { return $$true } }; return $$false }; foreach ($$n in 1..40) { $$all=@(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue); if ($$all.Count -eq 0) { exit 3 }; $$procs=@($$all | Where-Object { $$names -contains $$_.Name -and (& $$match $$_) }); if ($$procs.Count -eq 0) { break }; foreach ($$proc in $$procs) { Stop-Process -Id $$proc.ProcessId -Force -ErrorAction SilentlyContinue }; Start-Sleep -Milliseconds 250 }; $$all=@(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue); if ($$all.Count -eq 0) { exit 3 }; $$left=@($$all | Where-Object { $$names -contains $$_.Name -and (& $$match $$_) }); if ($$left.Count -gt 0) { exit 4 } else { exit 0 }"`
  Pop $R2

  ; PowerShell 不可用/被策略限制（退出码非 0）时兜底：按允许列表 taskkill。
  ; 这只在 PowerShell 路径失败时执行；正常路径仍按可执行文件路径过滤，避免误杀。
  ${If} $R2 != "0"
    DetailPrint "PowerShell process stop failed (code $R2); falling back to taskkill by image name..."
    nsExec::ExecToLog '"$SYSDIR\taskkill.exe" /F /IM odela.exe'
    nsExec::ExecToLog '"$SYSDIR\taskkill.exe" /F /IM odelad.exe'
    nsExec::ExecToLog '"$SYSDIR\taskkill.exe" /F /IM odela-core.exe'
    nsExec::ExecToLog '"$SYSDIR\taskkill.exe" /F /IM relay.exe'
    Sleep 500
  ${EndIf}

  Pop $R2
  Pop $R1
  Pop $R0
!macroend

; CHECK_APP_RUNNING 在安装文件写入前、卸载文件删除前执行；替换 electron-builder
; 默认的按路径前缀检查逻辑，精确按安装目录 + 进程名过滤。
!macro customCheckAppRunning
  !insertmacro _odela_stop_install_processes
!macroend

; 卸载时先停进程，避免删除 resources\bin 下的运行中二进制失败；
; 用 customUnInstall（不是 customRemoveFiles）以保留 electron-builder 默认的文件删除逻辑。
!macro customUnInstall
  !insertmacro _odela_stop_install_processes
!macroend
