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
    coreStartError: '内核启动出错',
    showWindow: '显示窗口',
    hideFloatingWindow: '关闭悬浮窗',
    showFloatingWindow: '显示悬浮窗',
    enable: '启用',
    disable: '停用',
    systemProxy: '系统代理',
    virtualNetwork: '虚拟网卡',
    outboundMode: '出站模式',
    rule: '规则',
    global: '全局',
    direct: '直连',
    ruleMode: '规则模式',
    globalMode: '全局模式',
    directMode: '直连模式',
    subscriptionConfig: '订阅配置',
    openDirectory: '打开目录',
    appDirectory: '应用目录',
    workDirectory: '工作目录',
    coreDirectory: '内核目录',
    logDirectory: '日志目录',
    copyEnvVariables: '复制环境变量',
    quitKeepCore: '保留内核退出',
    restartApp: '重启应用',
    quitApp: '退出应用',
    retest: '重新测试',
    controllerListenError: '控制器监听错误',
    tunStartFailed: '虚拟网卡启动失败，前往内核设置页尝试手动授予内核权限'
  },
  menu: {
    about: '关于',
    aboutApp: '关于 Koala Clash',
    hide: '隐藏',
    hideOthers: '隐藏其他',
    showAll: '显示全部',
    quitKeepCore: '保留内核退出',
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
    version: '版本',
    electronProxyTool: '一个基于 Electron 的代理工具',
    ok: '确定'
  },
  notification: {
    sysProxyEnabled: '系统代理已开启',
    sysProxyDisabled: '系统代理已关闭',
    tunEnabled: '虚拟网卡已开启',
    tunDisabled: '虚拟网卡已关闭',
    switchedToRuleMode: '已切换至规则模式',
    switchedToGlobalMode: '已切换至全局模式',
    switchedToDirectMode: '已切换至直连模式',
    profileImportSuccess: '订阅导入成功'
  },
  dialog: {
    firstRunAdmin: '首次启动请以管理员权限运行',
    appInitFailed: '应用初始化失败',
    coreStartError: '内核启动出错',
    profileImportFailed: '订阅导入失败',
    selectSubscriptionFile: '选择订阅文件'
  },
  error: {
    missingUrlParam: '缺少参数 url',
    keyCannotBeEmpty: '密钥不能为空',
    publicKeyNotInitialized: '公钥未初始化',
    privateKeyNotInitialized: '私钥未初始化',
    serviceApiNotInitialized: '服务 API 未初始化',
    keyManagerNotInitialized: '密钥管理器未初始化',
    keyManagerNotInitializedHint: '密钥管理器未初始化，请先调用 initKeyManager',
    userCancelled: '用户取消操作',
    userCancelledCheck: '用户已取消',
    serviceInitFailed: '服务初始化失败',
    serviceInstallFailed: '服务安装失败',
    serviceUninstallFailed: '服务卸载失败',
    serviceStartFailed: '服务启动失败',
    serviceStopFailed: '服务停止失败',
    serviceRestartFailed: '服务重启失败',
    serviceMayNotInstalled: '服务可能未安装',
    certFingerprintMismatch: '证书指纹不匹配',
    proxyConnectionFailed: '代理连接失败，状态码',
    networkResetOrTimeout: '网络连接被重置或超时',
    serverCertExpired: '服务器证书已过期',
    unableToVerifyCert: '无法验证服务器证书',
    certVerificationFailed: '证书验证失败',
    requestFailed: '请求失败',
    duplicateProfile: '该订阅已存在',
    profileEditsNotApplied:
      '订阅已更新，但未应用您的修改：内核不接受修改后的新版本配置，请在配置编辑器中检查',
    subscriptionFormatError: '订阅格式错误，无法解析为有效的配置文件',
    invalidEncryptionFormat: '无效的加密格式',
    corePathError: '内核路径错误',
    alphaCoreNotSupported: '当前平台不支持预览版内核',
    windowsElevationFailed: 'Windows 提权执行失败',
    linuxElevationFailed: 'Linux 提权执行失败',
    macosElevationFailed: 'macOS 提权执行失败',
    autoUpdateNotSupported: '不支持自动更新，请手动下载更新',
    sha256NotFound: '无法从 GitHub Release 中找到对应的 SHA-256 信息',
    sha256VerificationFailed: 'SHA-256 校验失败',
    localHash: '本地哈希',
    expectedHash: '与预期',
    mismatch: '不符',
    downloadCancelled: '下载已取消',
    downloadFailed: '下载失败',
    userCancelledDownload: '用户取消下载',
    scriptReturnMustBeObject: '脚本返回值必须是对象',
    coreUnreachable: '内核无响应，可能未在运行',
  },
  ui: {
    defaultTheme: '默认',
    blankSubscription: '空白订阅',
    scriptStarted: '开始执行脚本',
    scriptSuccess: '脚本执行成功',
    scriptFailed: '脚本执行失败'
  }
}

const enUS: LocaleTranslations = {
  tray: {
    userCancelled: 'User cancelled operation',
    userCancelledCheck: 'User cancelled',
    coreStartError: 'Core startup error',
    showWindow: 'Show Window',
    hideFloatingWindow: 'Hide Floating Window',
    showFloatingWindow: 'Show Floating Window',
    enable: 'Enable',
    disable: 'Disable',
    systemProxy: 'System Proxy',
    virtualNetwork: 'Virtual Network Interface',
    outboundMode: 'Outbound Mode',
    rule: 'Rule',
    global: 'Global',
    direct: 'Direct',
    ruleMode: 'Rule Mode',
    globalMode: 'Global Mode',
    directMode: 'Direct Mode',
    subscriptionConfig: 'Profiles',
    openDirectory: 'Open Directory',
    appDirectory: 'App Directory',
    workDirectory: 'Work Directory',
    coreDirectory: 'Core Directory',
    logDirectory: 'Log Directory',
    copyEnvVariables: 'Copy Environment Variables',
    quitKeepCore: 'Quit Keep Core',
    restartApp: 'Restart App',
    quitApp: 'Quit App',
    retest: 'Retest',
    controllerListenError: 'Controller listen error',
    tunStartFailed:
      'Virtual network interface startup failed, go to core settings to try to manually grant core permissions'
  },
  menu: {
    about: 'About',
    aboutApp: 'About Koala Clash',
    hide: 'Hide',
    hideOthers: 'Hide Others',
    showAll: 'Show All',
    quitKeepCore: 'Quit Keep Core',
    restartApp: 'Restart App',
    quitApp: 'Quit App',
    edit: 'Edit',
    undo: 'Undo',
    redo: 'Redo',
    cut: 'Cut',
    copy: 'Copy',
    paste: 'Paste',
    delete: 'Delete',
    selectAll: 'Select All',
    tools: 'Tools',
    openDirectory: 'Open Directory',
    appDirectory: 'App Directory',
    workDirectory: 'Work Directory',
    coreDirectory: 'Core Directory',
    logDirectory: 'Log Directory',
    reload: 'Reload',
    devTools: 'Developer Tools',
    window: 'Window',
    minimize: 'Minimize',
    close: 'Close',
    bringAllToFront: 'Bring All to Front',
    help: 'Help',
    learnMore: 'Learn More',
    reportIssue: 'Report Issue',
    version: 'Version',
    electronProxyTool: 'An Electron-based proxy tool',
    ok: 'OK'
  },
  notification: {
    sysProxyEnabled: 'System Proxy Enabled',
    sysProxyDisabled: 'System Proxy Disabled',
    tunEnabled: 'Virtual Network Interface Enabled',
    tunDisabled: 'Virtual Network Interface Disabled',
    switchedToRuleMode: 'Switched to Rule Mode',
    switchedToGlobalMode: 'Switched to Global Mode',
    switchedToDirectMode: 'Switched to Direct Mode',
    profileImportSuccess: 'Profile imported successfully',
  },
  dialog: {
    firstRunAdmin: 'Please run as administrator for the first time',
    appInitFailed: 'Application initialization failed',
    coreStartError: 'Core startup error',
    profileImportFailed: 'Profile import failed',
    selectSubscriptionFile: 'Select subscription file'
  },
  error: {
    missingUrlParam: 'Missing parameter: url',
    keyCannotBeEmpty: 'Key cannot be empty',
    publicKeyNotInitialized: 'Public key not initialized',
    privateKeyNotInitialized: 'Private key not initialized',
    serviceApiNotInitialized: 'Service API not initialized',
    keyManagerNotInitialized: 'Key manager not initialized',
    keyManagerNotInitializedHint: 'Key manager not initialized, please call initKeyManager first',
    userCancelled: 'User cancelled operation',
    userCancelledCheck: 'User cancelled',
    serviceInitFailed: 'Service initialization failed',
    serviceInstallFailed: 'Service installation failed',
    serviceUninstallFailed: 'Service uninstallation failed',
    serviceStartFailed: 'Service start failed',
    serviceStopFailed: 'Service stop failed',
    serviceRestartFailed: 'Service restart failed',
    serviceMayNotInstalled: 'Service may not be installed',
    certFingerprintMismatch: 'Certificate fingerprint mismatch',
    proxyConnectionFailed: 'Proxy connection failed, status code',
    networkResetOrTimeout: 'Network connection reset or timed out',
    serverCertExpired: 'Server certificate has expired',
    unableToVerifyCert: 'Unable to verify server certificate',
    certVerificationFailed: 'Certificate verification failed',
    requestFailed: 'Request failed',
    duplicateProfile: 'This subscription already exists',
    profileEditsNotApplied:
      'the subscription was updated without your edits: the core rejects its new version with them. Check them in the profile editor',
    subscriptionFormatError: 'Subscription format error, unable to parse as valid configuration',
    invalidEncryptionFormat: 'Invalid encryption format',
    corePathError: 'Core path error',
    alphaCoreNotSupported: 'The preview core is not available for this platform',
    windowsElevationFailed: 'Windows elevation failed',
    linuxElevationFailed: 'Linux elevation failed',
    macosElevationFailed: 'macOS elevation failed',
    autoUpdateNotSupported: 'Auto-update not supported, please download the update manually',
    sha256NotFound: 'Cannot find SHA-256 information for the file in GitHub Release',
    sha256VerificationFailed: 'SHA-256 verification failed',
    localHash: 'local hash',
    expectedHash: 'expected',
    mismatch: 'mismatch',
    downloadCancelled: 'Download cancelled',
    downloadFailed: 'Download failed',
    userCancelledDownload: 'User cancelled download',
    scriptReturnMustBeObject: 'Script return value must be an object',
    coreUnreachable: 'The core is not responding, it may not be running',
  },
  ui: {
    defaultTheme: 'Default',
    blankSubscription: 'Blank subscription',
    scriptStarted: 'Starting script execution',
    scriptSuccess: 'Script executed successfully',
    scriptFailed: 'Script execution failed'
  }
}

const ruRU: LocaleTranslations = {
  tray: {
    userCancelled: 'Операция отменена пользователем',
    userCancelledCheck: 'Отменено пользователем',
    coreStartError: 'Ошибка запуска ядра',
    showWindow: 'Показать окно',
    hideFloatingWindow: 'Скрыть плавающее окно',
    showFloatingWindow: 'Показать плавающее окно',
    enable: 'Включить',
    disable: 'Выключить',
    systemProxy: 'Системный прокси',
    virtualNetwork: 'Режим TUN',
    outboundMode: 'Режим маршрутизации',
    rule: 'Правило',
    global: 'Глобальный',
    direct: 'Прямой',
    ruleMode: 'Режим правил',
    globalMode: 'Глобальный режим',
    directMode: 'Прямой режим',
    subscriptionConfig: 'Профили',
    openDirectory: 'Открыть папку',
    appDirectory: 'Папка приложения',
    workDirectory: 'Рабочая папка',
    coreDirectory: 'Папка ядра',
    logDirectory: 'Папка логов',
    copyEnvVariables: 'Копировать переменные окружения',
    quitKeepCore: 'Выйти, сохранив ядро',
    restartApp: 'Перезапустить приложение',
    quitApp: 'Выйти из приложения',
    retest: 'Повторить тест',
    controllerListenError: 'Ошибка прослушивания контроллера',
    tunStartFailed:
      'Не удалось запустить TUN. Перейдите в настройки ядра и попробуйте предоставить права вручную'
  },
  menu: {
    about: 'О программе',
    aboutApp: 'О Koala Clash',
    hide: 'Скрыть',
    hideOthers: 'Скрыть остальные',
    showAll: 'Показать все',
    quitKeepCore: 'Выйти, сохранив ядро',
    restartApp: 'Перезапустить приложение',
    quitApp: 'Выйти из приложения',
    edit: 'Правка',
    undo: 'Отменить',
    redo: 'Повторить',
    cut: 'Вырезать',
    copy: 'Копировать',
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
    bringAllToFront: 'Вывести все окна на передний план',
    help: 'Помощь',
    learnMore: 'Узнать больше',
    reportIssue: 'Сообщить о проблеме',
    version: 'Версия',
    electronProxyTool: 'Прокси-инструмент на базе Electron',
    ok: 'ОК'
  },
  notification: {
    sysProxyEnabled: 'Системный прокси включён',
    sysProxyDisabled: 'Системный прокси отключён',
    tunEnabled: 'Режим TUN включён',
    tunDisabled: 'Режим TUN отключён',
    switchedToRuleMode: 'Включён режим правил',
    switchedToGlobalMode: 'Включён глобальный режим',
    switchedToDirectMode: 'Включён прямой режим',
    profileImportSuccess: 'Подписка успешно импортирована'
  },
  dialog: {
    firstRunAdmin: 'При первом запуске откройте приложение от имени администратора',
    appInitFailed: 'Ошибка инициализации приложения',
    coreStartError: 'Ошибка запуска ядра',
    profileImportFailed: 'Ошибка импорта подписки',
    selectSubscriptionFile: 'Выберите файл подписки'
  },
  error: {
    missingUrlParam: 'Отсутствует параметр: url',
    keyCannotBeEmpty: 'Ключ не может быть пустым',
    publicKeyNotInitialized: 'Открытый ключ не инициализирован',
    privateKeyNotInitialized: 'Закрытый ключ не инициализирован',
    serviceApiNotInitialized: 'API службы не инициализирован',
    keyManagerNotInitialized: 'Менеджер ключей не инициализирован',
    keyManagerNotInitializedHint:
      'Менеджер ключей не инициализирован, сначала вызовите initKeyManager',
    userCancelled: 'Операция отменена пользователем',
    userCancelledCheck: 'Отменено пользователем',
    serviceInitFailed: 'Ошибка инициализации службы',
    serviceInstallFailed: 'Ошибка установки службы',
    serviceUninstallFailed: 'Ошибка удаления службы',
    serviceStartFailed: 'Ошибка запуска службы',
    serviceStopFailed: 'Ошибка остановки службы',
    serviceRestartFailed: 'Ошибка перезапуска службы',
    serviceMayNotInstalled: 'Служба, возможно, не установлена',
    certFingerprintMismatch: 'Несоответствие отпечатка сертификата',
    proxyConnectionFailed: 'Ошибка подключения через прокси, код состояния',
    networkResetOrTimeout: 'Сетевое соединение сброшено или превышено время ожидания',
    serverCertExpired: 'Сертификат сервера истёк',
    unableToVerifyCert: 'Не удалось проверить сертификат сервера',
    certVerificationFailed: 'Ошибка проверки сертификата',
    requestFailed: 'Ошибка запроса',
    duplicateProfile: 'Эта подписка уже существует',
    profileEditsNotApplied:
      'подписка обновлена без ваших правок: с ними ядро не принимает её новую версию. Проверьте правки в редакторе профиля',
    subscriptionFormatError: 'Неверный формат подписки: не удалось разобрать конфигурационный файл',
    invalidEncryptionFormat: 'Недопустимый формат шифрования',
    corePathError: 'Ошибка пути к ядру',
    alphaCoreNotSupported: 'Предварительное ядро недоступно для этой платформы',
    windowsElevationFailed: 'Ошибка повышения привилегий Windows',
    linuxElevationFailed: 'Ошибка повышения привилегий Linux',
    macosElevationFailed: 'Ошибка повышения привилегий macOS',
    autoUpdateNotSupported: 'Автообновление не поддерживается, скачайте обновление вручную',
    sha256NotFound: 'Не удалось найти SHA-256 для файла в GitHub Release',
    sha256VerificationFailed: 'Ошибка проверки SHA-256',
    localHash: 'локальный хэш',
    expectedHash: 'ожидаемый',
    mismatch: 'не совпадает',
    downloadCancelled: 'Загрузка отменена',
    downloadFailed: 'Ошибка загрузки',
    userCancelledDownload: 'Пользователь отменил загрузку',
    scriptReturnMustBeObject: 'Возвращаемое значение скрипта должно быть объектом',
    coreUnreachable: 'Ядро не отвечает, возможно, оно не запущено'
  },
  ui: {
    defaultTheme: 'По умолчанию',
    blankSubscription: 'Пустой профиль',
    scriptStarted: 'Запуск скрипта',
    scriptSuccess: 'Скрипт выполнен успешно',
    scriptFailed: 'Ошибка выполнения скрипта'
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

export function t(key: string): string {
  const [namespace, translationKey] = key.split('.')
  const locale = locales[currentLanguage] || locales['zh-CN']
  const ns = namespace as keyof LocaleTranslations

  if (locale[ns] && locale[ns][translationKey]) {
    return locale[ns][translationKey]
  }

  // Fallback to English if translation not found
  const fallback = locales['en-US']
  if (fallback[ns] && fallback[ns][translationKey]) {
    return fallback[ns][translationKey]
  }

  return key
}
