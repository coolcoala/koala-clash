import type { ChildProcess } from 'child_process'

// A close event can arrive after exit, even after a replacement core has started.
const stops = new WeakMap<ChildProcess, Promise<void>>()

export function isStopping(child: ChildProcess): boolean {
  return stops.has(child)
}

export function stopChildProcess(
  child: ChildProcess,
  log: (message: string) => void
): Promise<void> {
  const pending = stops.get(child)
  if (pending) return pending

  // Register the intentional stop before sending any signals or triggering an error handler.
  const stop = Promise.resolve().then(() => terminate(child, log))
  stops.set(child, stop)
  return stop
}

function terminate(child: ChildProcess, log: (message: string) => void): Promise<void> {
  // "killed" means the signal was delivered. Only an exit code or signal confirms exit.
  const exited = (): boolean => child.exitCode !== null || child.signalCode !== null
  if (!child.pid || exited()) return Promise.resolve()

  return new Promise<void>((resolve) => {
    function finish(): void {
      clearTimeout(terminateTimer)
      clearTimeout(deadline)
      child.off('exit', finish)
      child.off('close', finish)
      resolve()
    }

    function send(signal: NodeJS.Signals): void {
      if (exited()) return finish()
      try {
        const sent = child.kill(signal)
        if (!sent) log(`Unable to send ${signal} to process ${child.pid}`)
        else if (signal === 'SIGKILL') log(`Sent SIGKILL to process ${child.pid}`)
      } catch (error) {
        log(`Unable to send ${signal} to process ${child.pid}: ${error}`)
      }
    }

    const terminateTimer = setTimeout(() => send('SIGTERM'), 3000)
    const deadline = setTimeout(() => {
      send('SIGKILL')
      finish()
    }, 6000)
    child.once('exit', finish)
    child.once('close', finish)
    send('SIGINT')
  })
}
