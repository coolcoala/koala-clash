// Publish the source, generated YAML and diagnostics as a single snapshot, only after a successful
// write. Readers such as the icon loader don't need to depend on the profile builder or its inputs.
interface RuntimeSnapshot {
  profile: MihomoConfig
  yaml: string
  raw: string
  parsed: string
  skipped: SkippedRules
}

let current: RuntimeSnapshot | undefined

export function publishRuntimeConfig(snapshot: RuntimeSnapshot): void {
  current = snapshot
}

export async function getRuntimeConfig(): Promise<MihomoConfig | undefined> {
  return current?.profile
}

export async function getRuntimeConfigStr(): Promise<string> {
  return current?.yaml ?? ''
}

export async function getRawProfileStr(): Promise<string> {
  return current?.raw ?? ''
}

export async function getCurrentProfileStr(): Promise<string> {
  return current?.parsed ?? ''
}

export function getSkippedRules(): SkippedRules {
  return current?.skipped ?? { rules: [] }
}
