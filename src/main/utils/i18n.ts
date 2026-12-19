import { normalizeLanguage, type Language } from '../../shared/language'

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

const enUS: LocaleTranslations = {
  tray: {
    userCancelled: 'User cancelled operation',
    coreStartError: "The core couldn't start",
    showWindow: 'Show window',
    enable: 'Connect',
    disable: 'Disconnect',
    rule: 'Rule',
    global: 'Global',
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
      "TUN couldn't start. Check the startup mode and permissions in Settings → Core."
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
    sysProxyNoPort: 'System proxy not turned on',
    sysProxyNoPortBody: 'The mixed port is off. Set it in Ports & access',
    tunEnabled: 'TUN on',
    tunDisabled: 'TUN off',
    serviceUnavailable: 'Service unavailable',
    serviceUnavailableBody: 'The core runs without it',
    serviceUnavailableTunOff: 'The core runs without it, TUN is off',
    sysProxyRestored: 'System proxy was changed and has been restored',
    sysProxyRestoreFailed: "Couldn't restore the system proxy",
    switchedToRuleMode: 'Mode: Rule',
    switchedToGlobalMode: 'Mode: Global',
    profileImportSuccess: 'Subscription added',
    alphaCoreMissing: 'Alpha build not found',
    alphaCoreFetchFailed: "Couldn't download the alpha build",
    alphaCoreMissingBody: 'The stable build is running. Download the alpha again in the Core section'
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
    serviceInitFailed: "Couldn't initialize the service: {{error}}",
    serviceInstallFailed: "Couldn't install the service: {{error}}",
    servicePortable: "The portable version can't use the service",
    serviceUninstallFailed: "Couldn't uninstall the service: {{error}}",
    serviceStartFailed: "Couldn't start the service: {{error}}",
    serviceStopFailed: "Couldn't stop the service: {{error}}",
    serviceRestartFailed: "Couldn't restart the service: {{error}}",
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
    updateElevationDeclined: 'Update cancelled: installing it needs administrator rights',
    coreUnreachable: "The core isn't responding",
    unknown: 'Unknown error'
  },
  ui: {
    blankSubscription: 'Empty profile',
    defaultRemoteName: 'Subscription',
    defaultLocalName: 'Local profile'
  }
}

const ruRU: LocaleTranslations = {
  tray: {
    userCancelled: 'Операция отменена пользователем',
    coreStartError: 'Не удалось запустить ядро',
    showWindow: 'Показать окно',
    enable: 'Подключиться',
    disable: 'Отключиться',
    rule: 'по правилам',
    global: 'глобальный',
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
      'Не удалось включить TUN. Проверьте режим запуска и права в разделе «Настройки → Ядро».'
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
    sysProxyNoPort: 'Системный прокси не включён',
    sysProxyNoPortBody: 'Смешанный порт выключен. Задайте его в разделе «Порты и доступ»',
    tunEnabled: 'TUN включён',
    tunDisabled: 'TUN выключен',
    serviceUnavailable: 'Служба недоступна',
    serviceUnavailableBody: 'Ядро запущено без неё',
    serviceUnavailableTunOff: 'Ядро запущено без неё, TUN выключен',
    sysProxyRestored: 'Системный прокси изменили, он возвращён',
    sysProxyRestoreFailed: 'Не удалось вернуть системный прокси',
    switchedToRuleMode: 'Режим: по правилам',
    switchedToGlobalMode: 'Режим: глобальный',
    profileImportSuccess: 'Подписка добавлена',
    alphaCoreMissing: 'Альфа-сборка не найдена',
    alphaCoreFetchFailed: 'Не удалось скачать альфа-сборку',
    alphaCoreMissingBody: 'Работает стабильная сборка. Скачайте альфу заново в разделе «Ядро»'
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
    serviceInitFailed: 'Не удалось инициализировать службу: {{error}}',
    serviceInstallFailed: 'Не удалось установить службу: {{error}}',
    servicePortable: 'Портативная версия не может работать через службу',
    serviceUninstallFailed: 'Не удалось удалить службу: {{error}}',
    serviceStartFailed: 'Не удалось запустить службу: {{error}}',
    serviceStopFailed: 'Не удалось остановить службу: {{error}}',
    serviceRestartFailed: 'Не удалось перезапустить службу: {{error}}',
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
    updateElevationDeclined: 'Обновление отменено: для установки нужны права администратора',
    coreUnreachable: 'Ядро не отвечает',
    unknown: 'Неизвестная ошибка'
  },
  ui: {
    blankSubscription: 'Пустой профиль',
    defaultRemoteName: 'Подписка',
    defaultLocalName: 'Локальный профиль'
  }
}

const locales: Record<Language, LocaleTranslations> = {
  'en-US': enUS,
  'ru-RU': ruRU
}

let currentLanguage: Language = 'en-US'

export function getLanguage(): Language {
  return currentLanguage
}

export function setLanguage(lang: string): void {
  currentLanguage = normalizeLanguage(lang)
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
