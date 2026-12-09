; The service the app ships in resources\files; its other names are in src/main/utils/dirs.ts
!define KOALA_SERVICE_NAME "KoalaClashService"

!macro customHeader
  ; -WX turns an unused variable into an error, and the uninstaller never reads this one
  !ifndef BUILD_UNINSTALLER
    ; Set by customInit, read by customInstall
    Var koalaServiceWasRunning
  !endif
!macroend

!macro customInit
  ; --- Migration from old Koala Clash (Tauri) app ---

  ; Force current user context to resolve $APPDATA correctly
  ; (perMachine installers may default to all-users context)
  SetShellVarContext current

  ; Check if old profiles.yaml exists and back it up
  ; Try Roaming AppData first, then Local AppData as fallback
  IfFileExists "$APPDATA\io.github.koala-clash\profiles.yaml" 0 check_localappdata
    CopyFiles /SILENT "$APPDATA\io.github.koala-clash\profiles.yaml" "$TEMP\koala-clash-migration-profiles.yaml"
    Goto backup_done
  check_localappdata:
  IfFileExists "$LOCALAPPDATA\io.github.koala-clash\profiles.yaml" 0 backup_done
    CopyFiles /SILENT "$LOCALAPPDATA\io.github.koala-clash\profiles.yaml" "$TEMP\koala-clash-migration-profiles.yaml"
  backup_done:

  ; Try to find and run the old uninstaller
  ; Check Program Files locations first
  IfFileExists "$PROGRAMFILES\Koala Clash\uninstall.exe" 0 check_programfiles64
    ExecWait '"$PROGRAMFILES\Koala Clash\uninstall.exe" /S _?=$PROGRAMFILES\Koala Clash'
    Goto uninstall_done
  check_programfiles64:
  IfFileExists "$PROGRAMFILES64\Koala Clash\uninstall.exe" 0 check_registry
    ExecWait '"$PROGRAMFILES64\Koala Clash\uninstall.exe" /S _?=$PROGRAMFILES64\Koala Clash'
    Goto uninstall_done

  ; Fallback: check registry for uninstall string
  check_registry:
    ReadRegStr $0 HKLM "SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\Koala Clash" "UninstallString"
    StrCmp $0 "" check_registry_user run_registry_uninstaller
  check_registry_user:
    ReadRegStr $0 HKCU "SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\Koala Clash" "UninstallString"
    StrCmp $0 "" uninstall_done run_registry_uninstaller
  run_registry_uninstaller:
    ExecWait '"$0" /S'

  uninstall_done:

  ; Restore context for the rest of the installer
  SetShellVarContext all

  ; The service from before the fork ran from a binary this update removes. Removed whoever
  ; installed it: Sparkle is not used next to Koala Clash.
  nsExec::ExecToStack '"$SYSDIR\net.exe" stop SparkleService'
  Pop $R8
  Pop $R9
  nsExec::ExecToStack '"$SYSDIR\sc.exe" delete SparkleService'
  Pop $R8
  Pop $R9

  ; The service and the core it runs hold their files open. `net stop` waits for both to exit and
  ; succeeds only for a service that was running.
  StrCpy $koalaServiceWasRunning "false"
  nsExec::ExecToStack '"$SYSDIR\net.exe" stop ${KOALA_SERVICE_NAME}'
  Pop $R8
  Pop $R9
  ${If} $R8 == 0
    StrCpy $koalaServiceWasRunning "true"
  ${EndIf}
!macroend

!macro customInstall
  ; --- Copy migration file to new app data directory ---
  SetShellVarContext current
  IfFileExists "$TEMP\koala-clash-migration-profiles.yaml" 0 no_migration_file
    CreateDirectory "$APPDATA\Koala-Clash"
    CopyFiles /SILENT "$TEMP\koala-clash-migration-profiles.yaml" "$APPDATA\Koala-Clash\.migration-profiles.yaml"
    Delete "$TEMP\koala-clash-migration-profiles.yaml"
  no_migration_file:
  SetShellVarContext all

  ; A stopped service forgets its core, the app starts the core again once it runs
  ${If} $koalaServiceWasRunning == "true"
    nsExec::ExecToLog '"$SYSDIR\net.exe" start ${KOALA_SERVICE_NAME}'
    Pop $R8
  ${EndIf}
!macroend

!macro customUnInstall
  ; An update keeps the service. Without the app it would point at a missing binary, so removing
  ; the app removes it. `sc delete` also works for a stopped service, `service uninstall` does not.
  ${ifNot} ${isUpdated}
    nsExec::ExecToStack '"$SYSDIR\net.exe" stop ${KOALA_SERVICE_NAME}'
    Pop $R8
    Pop $R9
    nsExec::ExecToStack '"$SYSDIR\sc.exe" delete ${KOALA_SERVICE_NAME}'
    Pop $R8
    Pop $R9
  ${endIf}
!macroend
