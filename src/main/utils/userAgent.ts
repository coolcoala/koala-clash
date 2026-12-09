import { version } from '../../../package.json'

// Sent with subscription requests unless the profile names its own
export function getUserAgent(): string {
  return `koala-clash/${version}`
}
