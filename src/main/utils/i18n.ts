// i18n module for main process

type Translations = {
  [key: string]: string
}

type LocaleTranslations = {
  tray: Translations
  menu: Translations
  notification: Translations
  dialog: Translations
  error: Translations
  ui: Translations
}

const zhCN: LocaleTranslations = {
  tray: {
    userCancelled: '用户取消操作',
    userCancelledCheck: '用户已取消',
    coreStartError: '内核启动失败',
    showWindow: '显示窗口',
    enable: '连接',
    disable: '断开连接',
    rule: '规则',
    global: '全局',
    direct: '直连',
    modeLabel: '代理模式（{{mode}}）',
    ruleMode: '规则模式',
    globalMode: '全局模式',
    subscriptionConfig: '订阅',
    quitKeepCore: '退出并保留内核',
    restartApp: '重启应用',
    quitApp: '退出应用',
    retest: '测试延迟',
    controllerListenError: '外部控制器启动失败',
    tunStartFailed: 'TUN 启动失败：内核没有权限。请前往“设置 → 内核”授予权限'
  },
  menu: {
    about: '关于',
    aboutApp: '关于 Koala Clash',
    hide: '隐藏',
    hideOthers: '隐藏其他',
    showAll: '显示全部',
    quitKeepCore: '退出并保留内核',
    restartApp: '重启应用',
    quitApp: '退出应用',
    edit: '编辑',
    undo: '撤销',
    redo: '重做',
    cut: '剪切',
    copy: '复制',
    paste: '粘贴',
    delete: '删除',
    selectAll: '全选',
    tools: '工具',
    openDirectory: '打开目录',
    appDirectory: '应用目录',
    workDirectory: '工作目录',
    coreDirectory: '内核目录',
    logDirectory: '日志目录',
    reload: '重新加载',
    devTools: '开发者工具',
    window: '窗口',
    minimize: '最小化',
    close: '关闭',
    bringAllToFront: '前置所有窗口',
    help: '帮助',
    learnMore: '了解更多',
    reportIssue: '报告问题',
    version: '版本 {{version}}',
    ok: '确定'
  },
  notification: {
    sysProxyEnabled: '系统代理已开启',
    sysProxyDisabled: '系统代理已关闭',
    tunEnabled: 'TUN 已开启',
    tunDisabled: 'TUN 已关闭',
    serviceUnavailable: '服务不可用',
    serviceUnavailableBody: '内核已在没有服务的情况下运行',
    serviceUnavailableTunOff: '内核已在没有服务的情况下运行，TUN 已关闭',
    sysProxyRestored: '系统代理已被更改，已恢复',
    sysProxyRestoreFailed: '无法恢复系统代理',
    switchedToRuleMode: '已切换至规则模式',
    switchedToGlobalMode: '已切换至全局模式',
    switchedToDirectMode: '已切换至直连模式',
    profileImportSuccess: '订阅导入成功'
  },
  dialog: {
    appInitFailed: 'Koala Clash 启动失败',
    profileImportFailed: '订阅导入失败',
    selectFile: '选择文件'
  },
  error: {
    missingUrlParam: '导入链接中缺少订阅地址（url 参数）',
    keyCannotBeEmpty: '密钥不能为空',
    publicKeyNotInitialized: '公钥未初始化',
    privateKeyNotInitialized: '私钥未初始化',
    serviceApiNotInitialized: '服务 API 未初始化',
    keyManagerNotInitialized: '密钥管理器未初始化',
    keyManagerNotInitializedHint: '密钥管理器未初始化，请先调用 initKeyManager',
    userCancelled: '用户取消操作',
    userCancelledCheck: '用户已取消',
    serviceInitFailed: '服务初始化失败：{{error}}',
    serviceInstallFailed: '服务安装失败：{{error}}',
    servicePortable: '便携版无法使用服务',
    serviceUninstallFailed: '服务卸载失败：{{error}}',
    serviceStartFailed: '服务启动失败：{{error}}',
    serviceStopFailed: '服务停止失败：{{error}}',
    serviceRestartFailed: '服务重启失败：{{error}}',
    serviceMayNotInstalled: '无法通过服务设置系统代理，请在“设置 → 内核”中检查服务',
    networkResetOrTimeout: '订阅服务器无响应：{{url}}。请检查网络，或在订阅设置中开启“使用代理更新”',
    serverCertExpired: '订阅服务器的证书已过期：{{url}}',
    unableToVerifyCert: '无法验证订阅服务器的证书：{{url}}',
    certVerificationFailed: '订阅服务器的证书验证失败：{{url}}',
    requestFailed: '订阅下载失败：{{error}}',
    duplicateProfile: '该订阅已存在',
    profileEditsNotApplied: '{{name}}：订阅已更新，但套用您的修改后内核无法加载新配置，因此修改未应用。请在配置编辑器中检查',
    subscriptionFormatError: '订阅内容不是有效的配置，请检查链接或联系服务商',
    invalidEncryptionFormat: '无效的加密格式',
    corePathError: '找不到内核文件',
    alphaCoreNotSupported: '当前平台不支持预览版内核',
    windowsElevationFailed: '获取管理员权限失败：{{error}}',
    linuxElevationFailed: '获取管理员权限失败：{{error}}',
    macosElevationFailed: '获取管理员权限失败：{{error}}',
    autoUpdateNotSupported: '当前不支持自动更新，请手动下载新版本',
    sha256NotFound: 'GitHub Release 中没有此文件的 SHA-256 校验值',
    updateChecksumMismatch: '更新文件校验失败：本地为 {{local}}，应为 {{expected}}。请重新下载',
    downloadCancelled: '下载已取消',
    downloadFailed: '更新下载失败',
    userCancelledDownload: '用户取消下载',
    coreUnreachable: '内核无响应',
    unknown: '未知错误'
  },
  ui: {
    defaultTheme: '默认',
    blankSubscription: '空白配置',
    defaultRemoteName: '订阅',
    defaultLocalName: '本地配置'
  }
}

const enUS: LocaleTranslations = {
  tray: {
    userCancelled: 'User cancelled operation',
    userCancelledCheck: 'User cancelled',
    coreStartError: "The core couldn't start",
    showWindow: 'Show window',
    enable: 'Connect',
    disable: 'Disconnect',
    rule: 'Rule',
    global: 'Global',
    direct: 'Direct',
    modeLabel: 'Mode: {{mode}}',
    ruleMode: 'Rule',
    globalMode: 'Global',
    subscriptionConfig: 'Profiles',
    quitKeepCore: 'Quit, keep core running',
    restartApp: 'Restart',
    quitApp: 'Quit',
    retest: 'Test latency',
    controllerListenError: "The external controller couldn't start",
    tunStartFailed:
      "TUN couldn't start because the core has no permissions. Grant them in Settings → Core"
  },
  menu: {
    about: 'About',
    aboutApp: 'About Koala Clash',
    hide: 'Hide',
    hideOthers: 'Hide Others',
    showAll: 'Show All',
    quitKeepCore: 'Quit, Keep Core Running',
    restartApp: 'Restart App',
    quitApp: 'Quit Koala Clash',
    edit: 'Edit',
    undo: 'Undo',
    redo: 'Redo',
    cut: 'Cut',
    copy: 'Copy',
    paste: 'Paste',
    delete: 'Delete',
    selectAll: 'Select All',
    tools: 'Tools',
    openDirectory: 'Open Folder',
    appDirectory: 'App Folder',
    workDirectory: 'Work Folder',
    coreDirectory: 'Core Folder',
    logDirectory: 'Logs Folder',
    reload: 'Reload',
    devTools: 'Developer Tools',
    window: 'Window',
    minimize: 'Minimize',
    close: 'Close',
    bringAllToFront: 'Bring All to Front',
    help: 'Help',
    learnMore: 'Learn More',
    reportIssue: 'Report an Issue',
    version: 'Version {{version}}',
    ok: 'OK'
  },
  notification: {
    sysProxyEnabled: 'System proxy on',
    sysProxyDisabled: 'System proxy off',
    tunEnabled: 'TUN on',
    tunDisabled: 'TUN off',
    serviceUnavailable: 'Service unavailable',
    serviceUnavailableBody: 'The core runs without it',
    serviceUnavailableTunOff: 'The core runs without it, TUN is off',
    sysProxyRestored: 'System proxy was changed and has been restored',
    sysProxyRestoreFailed: "Couldn't restore the system proxy",
    switchedToRuleMode: 'Mode: Rule',
    switchedToGlobalMode: 'Mode: Global',
    switchedToDirectMode: 'Mode: Direct',
    profileImportSuccess: 'Subscription added'
  },
  dialog: {
    appInitFailed: "Koala Clash couldn't start",
    profileImportFailed: "Couldn't add the subscription",
    selectFile: 'Select a file'
  },
  error: {
    missingUrlParam: 'The import link has no subscription URL (url parameter)',
    keyCannotBeEmpty: 'Key cannot be empty',
    publicKeyNotInitialized: 'Public key not initialized',
    privateKeyNotInitialized: 'Private key not initialized',
    serviceApiNotInitialized: 'Service API not initialized',
    keyManagerNotInitialized: 'Key manager not initialized',
    keyManagerNotInitializedHint: 'Key manager not initialized; call initKeyManager first',
    userCancelled: 'User cancelled operation',
    userCancelledCheck: 'User cancelled',
    serviceInitFailed: "Couldn't initialize the service: {{error}}",
    serviceInstallFailed: "Couldn't install the service: {{error}}",
    servicePortable: "The portable version can't use the service",
    serviceUninstallFailed: "Couldn't uninstall the service: {{error}}",
    serviceStartFailed: "Couldn't start the service: {{error}}",
    serviceStopFailed: "Couldn't stop the service: {{error}}",
    serviceRestartFailed: "Couldn't restart the service: {{error}}",
    serviceMayNotInstalled:
      "Couldn't set the system proxy through the service. Check the service in Settings → Core",
    networkResetOrTimeout:
      'The subscription server didn\'t respond: {{url}}. Check your connection or turn on "Update via proxy" in the profile settings',
    serverCertExpired: "The subscription server's certificate has expired: {{url}}",
    unableToVerifyCert: "Couldn't verify the subscription server's certificate: {{url}}",
    certVerificationFailed: "The subscription server's certificate failed verification: {{url}}",
    requestFailed: "Couldn't download the subscription: {{error}}",
    duplicateProfile: 'This subscription is already added',
    profileEditsNotApplied:
      "{{name}}: updated without your edits because the core can't load the new version with them. Review them in the profile editor",
    subscriptionFormatError:
      "The link didn't return a configuration. Check the link or contact your provider",
    invalidEncryptionFormat: 'Invalid encryption format',
    corePathError: 'The core file was not found',
    alphaCoreNotSupported: "The alpha core isn't available for this platform",
    windowsElevationFailed: "Couldn't get administrator rights: {{error}}",
    linuxElevationFailed: "Couldn't get administrator rights: {{error}}",
    macosElevationFailed: "Couldn't get administrator rights: {{error}}",
    autoUpdateNotSupported: "Automatic updates don't work here. Download the new version manually",
    sha256NotFound: 'The GitHub release has no SHA-256 checksum for this file',
    updateChecksumMismatch:
      "The update file is damaged: checksum {{local}} doesn't match {{expected}}. Download the update again",
    downloadCancelled: 'Download cancelled',
    downloadFailed: "Couldn't download the update",
    userCancelledDownload: 'Download cancelled',
    coreUnreachable: "The core isn't responding",
    unknown: 'Unknown error'
  },
  ui: {
    defaultTheme: 'Default',
    blankSubscription: 'Empty profile',
    defaultRemoteName: 'Subscription',
    defaultLocalName: 'Local profile'
  }
}

const ruRU: LocaleTranslations = {
  tray: {
    userCancelled: 'Операция отменена пользователем',
    userCancelledCheck: 'Отменено пользователем',
    coreStartError: 'Не удалось запустить ядро',
    showWindow: 'Показать окно',
    enable: 'Подключиться',
    disable: 'Отключиться',
    rule: 'по правилам',
    global: 'глобальный',
    direct: 'прямой',
    modeLabel: 'Режим: {{mode}}',
    ruleMode: 'По правилам',
    globalMode: 'Глобальный',
    subscriptionConfig: 'Профили',
    quitKeepCore: 'Выйти, оставив ядро',
    restartApp: 'Перезапустить приложение',
    quitApp: 'Выйти',
    retest: 'Проверить задержку',
    controllerListenError: 'Не удалось запустить внешний контроллер',
    tunStartFailed:
      'Не удалось включить TUN: у ядра нет прав. Выдайте их в разделе «Настройки → Ядро»'
  },
  menu: {
    about: 'О программе',
    aboutApp: 'О Koala Clash',
    hide: 'Скрыть',
    hideOthers: 'Скрыть остальные',
    showAll: 'Показать все',
    quitKeepCore: 'Выйти, оставив ядро',
    restartApp: 'Перезапустить приложение',
    quitApp: 'Завершить Koala Clash',
    edit: 'Правка',
    undo: 'Отменить',
    redo: 'Повторить',
    cut: 'Вырезать',
    copy: 'Скопировать',
    paste: 'Вставить',
    delete: 'Удалить',
    selectAll: 'Выбрать все',
    tools: 'Инструменты',
    openDirectory: 'Открыть папку',
    appDirectory: 'Папка приложения',
    workDirectory: 'Рабочая папка',
    coreDirectory: 'Папка ядра',
    logDirectory: 'Папка логов',
    reload: 'Перезагрузить',
    devTools: 'Инструменты разработчика',
    window: 'Окно',
    minimize: 'Свернуть',
    close: 'Закрыть',
    bringAllToFront: 'Все окна — на передний план',
    help: 'Справка',
    learnMore: 'Подробнее',
    reportIssue: 'Сообщить о проблеме',
    version: 'Версия {{version}}',
    ok: 'ОК'
  },
  notification: {
    sysProxyEnabled: 'Системный прокси включён',
    sysProxyDisabled: 'Системный прокси выключен',
    tunEnabled: 'TUN включён',
    tunDisabled: 'TUN выключен',
    serviceUnavailable: 'Служба недоступна',
    serviceUnavailableBody: 'Ядро запущено без неё',
    serviceUnavailableTunOff: 'Ядро запущено без неё, TUN выключен',
    sysProxyRestored: 'Системный прокси изменили, он возвращён',
    sysProxyRestoreFailed: 'Не удалось вернуть системный прокси',
    switchedToRuleMode: 'Режим: по правилам',
    switchedToGlobalMode: 'Режим: глобальный',
    switchedToDirectMode: 'Режим: прямой',
    profileImportSuccess: 'Подписка добавлена'
  },
  dialog: {
    appInitFailed: 'Не удалось запустить Koala Clash',
    profileImportFailed: 'Не удалось добавить подписку',
    selectFile: 'Выберите файл'
  },
  error: {
    missingUrlParam: 'В ссылке импорта нет адреса подписки (параметра url)',
    keyCannotBeEmpty: 'Ключ не может быть пустым',
    publicKeyNotInitialized: 'Открытый ключ не инициализирован',
    privateKeyNotInitialized: 'Закрытый ключ не инициализирован',
    serviceApiNotInitialized: 'API службы не инициализирован',
    keyManagerNotInitialized: 'Менеджер ключей не инициализирован',
    keyManagerNotInitializedHint:
      'Менеджер ключей не инициализирован, сначала вызовите initKeyManager',
    userCancelled: 'Операция отменена пользователем',
    userCancelledCheck: 'Отменено пользователем',
    serviceInitFailed: 'Не удалось инициализировать службу: {{error}}',
    serviceInstallFailed: 'Не удалось установить службу: {{error}}',
    servicePortable: 'Портативная версия не может работать через службу',
    serviceUninstallFailed: 'Не удалось удалить службу: {{error}}',
    serviceStartFailed: 'Не удалось запустить службу: {{error}}',
    serviceStopFailed: 'Не удалось остановить службу: {{error}}',
    serviceRestartFailed: 'Не удалось перезапустить службу: {{error}}',
    serviceMayNotInstalled:
      'Не удалось настроить системный прокси через службу. Проверьте её в разделе «Настройки → Ядро»',
    networkResetOrTimeout:
      'Сервер подписки не ответил: {{url}}. Проверьте интернет или включите «Обновлять через прокси» в настройках профиля',
    serverCertExpired: 'У сервера подписки истёк сертификат: {{url}}',
    unableToVerifyCert: 'Не удалось проверить сертификат сервера подписки: {{url}}',
    certVerificationFailed: 'Сертификат сервера подписки не прошёл проверку: {{url}}',
    requestFailed: 'Не удалось загрузить подписку: {{error}}',
    duplicateProfile: 'Эта подписка уже добавлена',
    profileEditsNotApplied:
      '{{name}}: подписка обновлена без ваших правок, потому что с ними ядро не принимает её новую версию. Проверьте правки в редакторе профиля',
    subscriptionFormatError:
      'По ссылке пришла не конфигурация. Проверьте ссылку или напишите в поддержку провайдера',
    invalidEncryptionFormat: 'Неверный формат шифрования',
    corePathError: 'Не найден файл ядра',
    alphaCoreNotSupported: 'Альфа-версия ядра недоступна для этой платформы',
    windowsElevationFailed: 'Не удалось получить права администратора: {{error}}',
    linuxElevationFailed: 'Не удалось получить права администратора: {{error}}',
    macosElevationFailed: 'Не удалось получить права администратора: {{error}}',
    autoUpdateNotSupported: 'Здесь автообновление не работает. Скачайте новую версию вручную',
    sha256NotFound: 'В релизе на GitHub нет контрольной суммы SHA-256 для этого файла',
    updateChecksumMismatch:
      'Файл обновления повреждён: контрольная сумма {{local}} не совпадает с {{expected}}. Скачайте обновление заново',
    downloadCancelled: 'Загрузка отменена',
    downloadFailed: 'Не удалось скачать обновление',
    userCancelledDownload: 'Загрузка отменена',
    coreUnreachable: 'Ядро не отвечает',
    unknown: 'Неизвестная ошибка'
  },
  ui: {
    defaultTheme: 'По умолчанию',
    blankSubscription: 'Пустой профиль',
    defaultRemoteName: 'Подписка',
    defaultLocalName: 'Локальный профиль'
  }
}

const locales: { [key: string]: LocaleTranslations } = {
  'zh-CN': zhCN,
  'en-US': enUS,
  'ru-RU': ruRU
}

let currentLanguage = 'ru-RU'

export function setLanguage(lang: string): void {
  if (locales[lang]) {
    currentLanguage = lang
  }
}

// {{name}} in a translation is replaced by params.name, as in the renderer's i18next
export function t(key: string, params?: Record<string, string | number>): string {
  const [namespace, translationKey] = key.split('.')
  const ns = namespace as keyof LocaleTranslations
  // an unknown language and a missing key both fall back to English
  const text =
    locales[currentLanguage]?.[ns]?.[translationKey] ?? locales['en-US'][ns]?.[translationKey]
  if (text === undefined) return key
  if (!params) return text
  return text.replace(/\{\{(\w+)\}\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match
  )
}
