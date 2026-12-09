import { mihomoProxyDelay } from '@renderer/utils/ipc'

type ProxyEntry = ControllerProxiesDetail | ControllerGroupDetail

export function getProviderName(proxy: ProxyEntry): string | undefined {
  return 'provider-name' in proxy ? proxy['provider-name'] : undefined
}

// Adds fresh delay results to the cached groups the way the core records them. Unchanged groups
// and proxies keep their objects, so only what was tested re-renders.
export function withDelays(
  groups: ControllerMixedGroup[],
  delays: Map<string, number>,
  time: string
): ControllerMixedGroup[] {
  return groups.map((group) => {
    let changed = false
    const all = group.all.map((proxy) => {
      const delay = delays.get(proxy.name)
      if (delay === undefined) return proxy
      changed = true
      return { ...proxy, history: [...proxy.history, { time, delay }] }
    })
    return changed ? { ...group, all } : group
  })
}

// Tests the proxies one by one, at most `concurrency` at a time, so that each result can show as
// soon as it is in rather than once the whole group is done. `onDone` gets the delay, 0 for a
// failed test, or nothing when the core answered without one
export async function testProxiesDelay(
  proxies: ProxyEntry[],
  url: string | undefined,
  concurrency: number,
  onDone: (name: string, delay?: number) => void
): Promise<void> {
  const running = new Set<Promise<void>>()
  for (const proxy of proxies) {
    const task = (async (): Promise<void> => {
      let delay: number | undefined
      try {
        const result = await mihomoProxyDelay(proxy.name, url, getProviderName(proxy))
        if (typeof result.delay === 'number') delay = result.delay
      } catch {
        // The core records a failed test as 0, which shows as a timeout
        delay = 0
      }
      onDone(proxy.name, delay)
    })().finally(() => running.delete(task))
    running.add(task)
    if (running.size >= concurrency) await Promise.race(running)
  }
  await Promise.all(running)
}
