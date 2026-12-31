; Asks a running Nook to quit by itself, so that it puts the taskbar, cursors and power plan back before the installer
; would end it. Without a running Nook this repairs what a crash left behind and returns at once.
!macro NOOK_QUIT
  ${If} ${FileExists} "$INSTDIR\nook.exe"
    ExecWait '"$INSTDIR\nook.exe" --quit'
    Sleep 1500
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro NOOK_QUIT
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro NOOK_QUIT
!macroend
