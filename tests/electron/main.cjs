// Exercise the packaged preload and renderer without starting a network engine or changing system settings.
const { app, BrowserWindow, ipcMain, contentTracing } = require('electron')
const path = require('node:path')
app.setPath('userData', process.env.KOALA_TEST_DIR)
const responses = {
  getAppConfig: { sysProxy: { enable: false }, appTheme: 'dark' },
  getProfileConfig: {
    current: 'test',
    items: [{ id: 'test', name: 'Local fixture', type: 'local' }]
  },
  getControledMihomoConfig: { mode: 'rule' },
  getCoreState: { status: 'stopped' },
  getEffectivePorts: { 'mixed-port': { value: 7890 } },
  getSkippedRules: { rules: [] },
  mihomoGroups: [],
  getVersion: require('../../package.json').version,
  mihomoVersion: { version: 'v1.19.35', meta: true },
  installedCores: ['mihomo'],
  checkCorePermission: { mihomo: false, 'mihomo-alpha': false },
  getEffectiveLogLevel: { value: 'info', fromProfile: false },
  isPortable: false,
  serviceStatus: 'not-installed',
  testServiceConnection: false,
  getAutoRun: false,
  checkAutoRun: false,
  checkElevateTask: false,
  getInterfaces: [],
  getThemes: [],
  getIcon: null,
  getRuntimeConfigStr: 'mode: rule\nlog-level: info\n',
  getCurrentProfileStr: 'mode: direct\n',
  getRawProfileStr: 'mode: direct\n',
  isProfileEdited: false,
  needsFirstRunAdmin: false,
  windowIsMaximized: false,
  setLanguage: null,
  setNativeTheme: null,
  applyTheme: null,
  getAppName: null,
  getIconDataURL: null
}
for (const [channel, response] of Object.entries(responses)) {
  ipcMain.handle(channel, () => response)
}
let win
globalThis.closedIds = []
ipcMain.handle('mihomoCloseConnection', (_, id) => {
  globalThis.closedIds.push(id)
})
ipcMain.handle('mihomoCloseAllConnections', () => {
  globalThis.closedIds.push('*')
})
ipcMain.handle('setMihomoConnectionsWanted', (_, wanted) => {
  if (!wanted) return
  const connections = ['Writer', 'Reader'].map((process) => ({
    id: process,
    start: new Date().toISOString(),
    upload: 10,
    download: 20,
    chains: ['DIRECT'],
    rule: 'Match',
    metadata: { process, processPath: '/' + process, host: process + '.example', network: 'tcp' }
  }))
  win.webContents.send('mihomoConnections', {
    connections,
    downloadTotal: 40,
    uploadTotal: 20,
    memory: 0
  })
})

app.whenReady().then(async () => {
  if (process.env.KOALA_TRACE) {
    await contentTracing.startRecording({
      included_categories: ['blink.user_timing', 'devtools.timeline', 'v8', 'toplevel']
    })
  }
  win = new BrowserWindow({
    width: 1100,
    height: 760,
    webPreferences: { preload: path.resolve('out/preload/index.js'), sandbox: false }
  })
  ipcMain.handle('windowClose', () => win.close())
  win.on('closed', () => app.quit())
  await win.loadFile(path.resolve('out/renderer/index.html'))
})
