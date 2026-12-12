import axios, { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios'
import { expect, it, vi } from 'vitest'
import {
  initServiceAPI,
  isServiceAccessDeniedError,
  isServiceAuthError,
  isServiceConnectionError,
  isServiceUnavailableError,
  ping,
  ServiceAPIError,
  toServiceError
} from '../src/main/service/api'
import { KeyManager } from '../src/main/service/key'

// A socket or pipe nobody listens on
vi.mock('../src/main/utils/dirs', async () => {
  const { join } = await import('node:path')
  const { tmpdir } = await import('node:os')
  const name = `koala-clash-test-missing-${process.pid}`
  return {
    serviceIpcPath: () =>
      process.platform === 'win32' ? `\\\\.\\pipe\\${name}` : join(tmpdir(), `${name}.sock`)
  }
})

const config = { headers: new AxiosHeaders() } as InternalAxiosRequestConfig

// As the http adapter wraps a socket error: the system code ends up in the AxiosError's code
function socketError(code: string): AxiosError {
  const error = Object.assign(new Error(`connect ${code} /run/koala-clash-service.sock`), {
    code,
    syscall: 'connect'
  })
  return AxiosError.from(error, undefined, config, {})
}

function responseError(status: number, data: unknown): AxiosError {
  const code = status >= 500 ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_BAD_REQUEST
  const response = { status, statusText: '', headers: {}, config, data }
  return new AxiosError(`Request failed with status code ${status}`, code, config, {}, response)
}

function converted(error: AxiosError): ServiceAPIError {
  const result = toServiceError(error)
  expect(result).toBeInstanceOf(ServiceAPIError)
  return result as ServiceAPIError
}

it.each(['ENOENT', 'ECONNREFUSED', 'ECONNRESET', 'EPIPE', 'ETIMEDOUT', 'EBUSY'])(
  'treats %s as a service that is not there',
  (code) => {
    const error = converted(socketError(code))
    expect(error).toMatchObject({ code, status: undefined, reason: undefined })
    expect(error.message).toBe(`connect ${code} /run/koala-clash-service.sock`)
    expect(axios.isAxiosError(error.cause)).toBe(true)
    expect(isServiceConnectionError(error)).toBe(true)
    expect(isServiceAccessDeniedError(error)).toBe(false)
    expect(isServiceAuthError(error)).toBe(false)
    expect(isServiceUnavailableError(error)).toBe(true)
  }
)

it('treats a timeout as a service that is not there', () => {
  const timeout = new AxiosError('timeout of 15000ms exceeded', AxiosError.ECONNABORTED, config, {})
  const error = converted(timeout)
  expect(error.code).toBe('ECONNABORTED')
  expect(isServiceConnectionError(error)).toBe(true)
})

it.each(['EACCES', 'EPERM'])('treats %s as a socket that refuses this user', (code) => {
  const error = converted(socketError(code))
  expect(isServiceAccessDeniedError(error)).toBe(true)
  expect(isServiceConnectionError(error)).toBe(false)
  expect(isServiceAuthError(error)).toBe(false)
  expect(isServiceUnavailableError(error)).toBe(true)
})

it.each([
  [503, 'auth_not_initialized'],
  [403, 'auth_caller_not_bound'],
  [401, 'auth_invalid'],
  [400, 'auth_invalid'],
  [409, 'auth_replayed']
])('treats HTTP %i with %s as an auth failure', (status, reason) => {
  const data = { status: 'error', message: 'denied', code: reason }
  const error = converted(responseError(status, data))
  expect(error).toMatchObject({ message: 'denied', status, reason, code: undefined })
  expect(isServiceAuthError(error)).toBe(true)
  expect(isServiceConnectionError(error)).toBe(false)
  expect(isServiceAccessDeniedError(error)).toBe(false)
  expect(isServiceUnavailableError(error)).toBe(true)
})

it.each([
  [503, 'cannot reach the core controller'],
  [409, 'service is not running'],
  [403, 'the core is updated through /core/update']
])('does not take HTTP %i without a code for an auth failure', (status, message) => {
  const error = converted(responseError(status, { status: 'error', message }))
  expect(error).toMatchObject({ message, status, reason: undefined, code: undefined })
  expect(isServiceAuthError(error)).toBe(false)
  expect(isServiceConnectionError(error)).toBe(false)
  expect(isServiceUnavailableError(error)).toBe(false)
})

it.each(['dial unix: connect refused', 'open /etc/koala: no such file or directory'])(
  'does not read the message of an answered request: %s',
  (message) => {
    const error = converted(responseError(500, { status: 'error', message }))
    expect(isServiceConnectionError(error)).toBe(false)
    expect(isServiceAccessDeniedError(error)).toBe(false)
  }
)

it('classifies errors that bypassed the interceptor by code alone', () => {
  expect(isServiceConnectionError(socketError('ENOENT'))).toBe(true)
  expect(isServiceAccessDeniedError(socketError('EACCES'))).toBe(true)
  expect(isServiceConnectionError(Object.assign(new Error('x'), { code: 'ECONNREFUSED' }))).toBe(
    true
  )
  expect(isServiceAccessDeniedError(Object.assign(new Error('x'), { code: 'EPERM' }))).toBe(true)
  expect(isServiceConnectionError(responseError(503, { message: 'connect ECONNREFUSED' }))).toBe(
    false
  )
  expect(isServiceConnectionError(new Error('connect ECONNREFUSED /run/service.sock'))).toBe(false)
  expect(isServiceConnectionError(undefined)).toBe(false)
  expect(isServiceConnectionError('ENOENT')).toBe(false)
})

it('leaves other errors as they are', () => {
  const error = new Error('not from axios')
  expect(toServiceError(error)).toBe(error)
})

it('keeps the system code through the interceptor', async () => {
  initServiceAPI(new KeyManager())
  const error = await ping().catch((e: unknown) => e)
  expect(error).toBeInstanceOf(ServiceAPIError)
  expect(error).toMatchObject({ code: 'ENOENT', status: undefined })
  expect(isServiceConnectionError(error)).toBe(true)
})
