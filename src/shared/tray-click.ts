// What a button does on the tray icon. Until the user picks otherwise it is what each system is
// used to: the menu under the left button on macOS and under the right one elsewhere. On Linux the
// system shows the menu itself, so only the left button runs an action there. Shared by the tray
// (src/main/resolve/tray.ts) and the settings that show the choice.

export type TrayButton = 'left' | 'right'

export function trayClickAction(
  config: Pick<AppConfig, 'trayLeftClick' | 'trayRightClick'> | undefined,
  platform: string,
  button: TrayButton
): TrayClickAction {
  const picked = button === 'left' ? config?.trayLeftClick : config?.trayRightClick
  if (picked) return picked
  if (platform === 'darwin') return button === 'left' ? 'menu' : 'window'
  return button === 'left' ? 'window' : 'menu'
}
