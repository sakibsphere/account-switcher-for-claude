; Always install for the current user only: skips the "all users / only me" page
; (one less step) and keeps the startup entry and its cleanup in the same user hive.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

; Extra uninstall step for the NSIS installer.
; Removes the "start with your computer" entry the app registers, but only on a real
; uninstall (not during an upgrade). Account profile folders are left in place so
; nobody loses their Claude sign-ins by uninstalling; the README explains where they live.
; The value name must match LOGIN_ITEM_NAME in src/main/autostart.ts.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Account Switcher for Claude"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "Account Switcher for Claude"
  ${endIf}
!macroend
