; odela-core and relay keep running after the desktop exits, so a normal
; update cannot replace resources/bin/*.exe while they are alive. Stop both
; before any files are written; the new desktop starts core again.
!macro customInit
  nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM odela-core.exe'
  nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM relay.exe'
!macroend
