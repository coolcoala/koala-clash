import axios, { AxiosInstance, InternalAxiosRequestConfig } from 'axios'
import WebSocket from 'ws'
import { KeyManager } from './key'
import { requestBody, signedHeaders } from './auth'
import { serviceIpcPath } from '../utils/dirs'
import { t } from '../utils/i18n'

let serviceAxios: AxiosInstance | null = null
let keyManager: KeyManager | null = null

export class ServiceAPIError extends Error {
  status?: number

  constructor(message: string, status?: number) {
    super(message)
    this.name = 'ServiceAPIError'
    this.status = status
  }
}

export function serviceAuthHeaders(
  method: string,
  pathWithQuery: string,
  body: Buffer = Buffer.alloc(0)
): Record<string, string> {
  if (!keyManager?.isInitialized()) {
    throw new Error(t('error.serviceApiNotInitialized'))
  }
  return signedHeaders(keyManager, method, pathWithQuery, body)
}

function signRequest(
  instance: AxiosInstance,
  config: InternalAxiosRequestConfig
): InternalAxiosRequestConfig {
  // Unsigned, the service answers as for a client it was not initialised with
  if (!keyManager?.isInitialized()) return config
  const body = requestBody(config.data)
  config.data = body.length > 0 ? body : undefined
  const url = new URL(instance.getUri(config))
  config.headers.set(
    serviceAuthHeaders(config.method ?? 'get', `${url.pathname}${url.search}`, body)
  )
  return config
}

// Requests to the service itself, or through it to the core's controller under /core/controller.
// The caller decides what an error turns into.
export function createSignedServiceAxios(baseURL = 'http://localhost'): AxiosInstance {
  const instance = axios.create({
    baseURL,
    socketPath: serviceIpcPath(),
    timeout: 15000,
    // As for the core controller: no redirects here, and follow-redirects leaks a socket listener
    // per request on a kept-alive connection
    maxRedirects: 0,
    headers: {
      'Content-Type': 'application/json'
    }
  })
  instance.interceptors.request.use((config) => signRequest(instance, config))
  return instance
}

export function createServiceWebSocket(pathWithQuery: string): WebSocket {
  return new WebSocket(`ws+unix:${serviceIpcPath()}:${pathWithQuery}`, {
    headers: serviceAuthHeaders('GET', pathWithQuery)
  })
}

function toServiceError(error: unknown): unknown {
  if (!axios.isAxiosError(error)) return error
  const data = error.response?.data as { message?: unknown; error?: unknown } | undefined
  const message = data && (data.message || data.error)
  return new ServiceAPIError(message ? String(message) : error.message, error.response?.status)
}

export const initServiceAPI = (km: KeyManager): void => {
  keyManager = km
  serviceAxios = createSignedServiceAxios()
  serviceAxios.interceptors.response.use(
    (response) => response.data,
    (error) => Promise.reject(toServiceError(error))
  )
}

export const getServiceAxios = (): AxiosInstance => {
  if (!serviceAxios) {
    throw new Error(t('error.serviceApiNotInitialized'))
  }
  return serviceAxios
}

export const getKeyManager = (): KeyManager => {
  if (!keyManager) {
    throw new Error(t('error.keyManagerNotInitialized'))
  }
  return keyManager
}

// The service is not there: not installed, stopped, or still starting
export function isServiceConnectionError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return [
    'ECONNREFUSED',
    'ECONNRESET',
    'ENOENT',
    'EPIPE',
    'ETIMEDOUT',
    'socket hang up',
    'connect ',
    'no such file'
  ].some((fragment) => message.toLowerCase().includes(fragment.toLowerCase()))
}

// Not initialised, bound to another user, or signed with a key it does not know
export function isServiceAuthError(error: unknown): boolean {
  return error instanceof ServiceAPIError && [401, 403, 409, 503].includes(error.status ?? 0)
}

export function isServiceUnavailableError(error: unknown): boolean {
  return isServiceConnectionError(error) || isServiceAuthError(error)
}

export const ping = async (): Promise<Record<string, unknown>> => {
  const instance = getServiceAxios()
  return await instance.get('/ping')
}

export const test = async (): Promise<Record<string, unknown>> => {
  const instance = getServiceAxios()
  return await instance.get('/test')
}

// Fails while no core runs
export const getCoreStatus = async (): Promise<Record<string, unknown>> => {
  const instance = getServiceAxios()
  return await instance.get('/core')
}

export type ServiceCore = 'mihomo' | 'mihomo-alpha'

// What the service needs to run the core. It finds the binary by name, adds the controller and its
// own post-up hook, and writes the core's output to its own log directory.
export interface ServiceCoreLaunchProfile {
  core: ServiceCore
  args: string[]
  cpu_priority?: string
  max_log_file_size_mb?: number
}

// Returns once the core has applied the whole config, or failed to
export const startCore = async (
  profile: ServiceCoreLaunchProfile
): Promise<Record<string, unknown>> => {
  const instance = getServiceAxios()
  // Providers fetched for the first time can take long. The service gives up after 60 s and says
  // why, so this waits a little longer.
  return await instance.post('/core/start', profile, { timeout: 70000 })
}

export const stopCore = async (): Promise<Record<string, unknown>> => {
  const instance = getServiceAxios()
  return await instance.post('/core/stop')
}

// Cores the service can run: bundled with the app, or downloaded by the service
export const getInstalledCores = async (): Promise<
  Partial<Record<ServiceCore, { version: string; source: 'bundled' | 'downloaded' }>>
> => {
  const instance = getServiceAxios()
  return await instance.get('/core/installed')
}

// The service fetches the newest release of the core into its own directory; the next start of
// the core uses it. proxyPort is the core's mixed port, to reach GitHub through.
export const updateCore = async (
  core: ServiceCore,
  proxyPort: number
): Promise<{ core: ServiceCore; version: string; updated: boolean }> => {
  const instance = getServiceAxios()
  return await instance.post('/core/update', { core, proxy_port: proxyPort }, { timeout: 600000 })
}

// The service runs the installer the app downloaded, once its SHA-256 matches the latest
// release's sha256sums.txt, and starts the app again afterwards
export const installAppUpdate = async (file: string, proxyPort: number): Promise<void> => {
  const instance = getServiceAxios()
  return await instance.post('/app/update', { file, proxy_port: proxyPort }, { timeout: 300000 })
}

export type ServiceCoreEventType =
  | 'starting'
  | 'started'
  | 'stopping'
  | 'stopped'
  | 'exited'
  | 'restarting'
  | 'restart_failed'
  | 'takeover'
  | 'ready'
  | 'failed'
  | 'log'

export interface ServiceCoreEvent {
  seq?: number
  type: ServiceCoreEventType
  time: string
  running: boolean
  pid?: number
  old_pid?: number
  message?: string
  error?: string
}

interface EventStreamHandlers<T> {
  onEvent: (event: T) => void
  // The service went away; the stream keeps reconnecting until stopped
  onDisconnect: () => void
}

// A service event stream that reconnects on its own while wanted. The service replays its last
// event to every new subscriber.
function createEventStream<T>(path: string): {
  start: (handlers: EventStreamHandlers<T>) => Promise<void>
  stop: () => void
} {
  let ws: WebSocket | null = null
  let handlers: EventStreamHandlers<T> | null = null
  let reconnectTimer: NodeJS.Timeout | null = null

  const connect = (): Promise<void> => {
    if (!handlers) return Promise.resolve()
    let socket: WebSocket
    try {
      socket = createServiceWebSocket(path)
    } catch {
      scheduleReconnect()
      return Promise.resolve()
    }
    ws = socket
    socket.on('message', (data) => {
      try {
        handlers?.onEvent(JSON.parse(data.toString()) as T)
      } catch {
        // ignore a malformed event
      }
    })
    socket.on('close', () => {
      if (ws !== socket) return
      ws = null
      handlers?.onDisconnect()
      scheduleReconnect()
    })
    socket.on('error', () => {})
    // Bounded, so a service that hangs does not hold up the core's start
    return new Promise((resolve) => {
      const done = (): void => {
        clearTimeout(timer)
        resolve()
      }
      const timer = setTimeout(done, 1500)
      socket.once('open', done)
      socket.once('close', done)
    })
  }

  const scheduleReconnect = (): void => {
    if (!handlers || reconnectTimer) return
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      connect()
    }, 1000)
  }

  return {
    start: (next) => {
      handlers = next
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        return Promise.resolve()
      }
      return connect()
    },
    stop: () => {
      handlers = null
      if (reconnectTimer) {
        clearTimeout(reconnectTimer)
        reconnectTimer = null
      }
      const socket = ws
      ws = null
      if (socket) {
        socket.removeAllListeners()
        socket.on('error', () => {})
        socket.close()
      }
    }
  }
}

export const serviceCoreEvents = createEventStream<ServiceCoreEvent>('/core/events')

export interface ServiceSysproxyEvent {
  seq?: number
  type:
    | 'guard_started'
    | 'guard_stopped'
    | 'guard_changed'
    | 'guard_restored'
    | 'guard_restore_failed'
    | 'guard_check_failed'
    | 'guard_watch_failed'
  time: string
  guard: boolean
  message?: string
  error?: string
}

export const serviceSysproxyEvents = createEventStream<ServiceSysproxyEvent>('/sysproxy/events')

export const getProxyStatus = async (): Promise<Record<string, unknown>> => {
  const instance = getServiceAxios()
  return await instance.get('/sysproxy/status')
}

// With guard the service puts the setting back whenever something else changes it
export const setPac = async (
  url: string,
  device?: string,
  onlyActiveDevice?: boolean,
  guard?: boolean
): Promise<void> => {
  const instance = getServiceAxios()
  return await instance.post('/sysproxy/pac', {
    url,
    device,
    only_active_device: onlyActiveDevice,
    guard
  })
}

export const setProxy = async (
  server: string,
  bypass?: string,
  device?: string,
  onlyActiveDevice?: boolean,
  guard?: boolean
): Promise<void> => {
  const instance = getServiceAxios()
  return await instance.post('/sysproxy/proxy', {
    server,
    bypass,
    device,
    only_active_device: onlyActiveDevice,
    guard
  })
}

export const disableProxy = async (device?: string, onlyActiveDevice?: boolean): Promise<void> => {
  const instance = getServiceAxios()
  return await instance.post('/sysproxy/disable', { device, only_active_device: onlyActiveDevice })
}

// Inbound rules for the cores and the app, which the service finds in the install directory
export const setupFirewall = async (appRule: string): Promise<void> => {
  const instance = getServiceAxios()
  return await instance.post('/sys/firewall', { app_rule: appRule })
}

export const setSysDns = async (device?: string, servers?: string[]): Promise<void> => {
  const instance = getServiceAxios()
  return await instance.post('/sys/dns/set', { servers, device })
}
