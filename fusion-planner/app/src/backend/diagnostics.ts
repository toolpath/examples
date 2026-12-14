// Sends the palette's errors and its WebGL support to Python's palette.log (see entry.py
// `_handle_log`): nothing else can see inside the palette while Fusion runs it.

import { sendToFusion } from '../api/fusion-bridge'

export function log(level: 'info' | 'error', message: string): void {
  void sendToFusion('log', { level, message })
}

export function reportToFusion(): void {
  window.addEventListener('error', (e) => log('error', `${e.message} @ ${e.filename}:${e.lineno}`))
  window.addEventListener('unhandledrejection', (e) =>
    log('error', `unhandled: ${String(e.reason?.stack ?? e.reason)}`),
  )
  const canvas = document.createElement('canvas')
  const gl2 = canvas.getContext('webgl2')
  timing('palette scripts running (since the page began loading)', performance.now() / 1000)
  log(
    'info',
    `palette up: ${navigator.userAgent}; platform=${navigator.platform}; webgl2=${gl2 ? 'yes' : 'no'}; ${location.href.slice(0, 60)}`,
  )
}

/** How long one of the palette's stages took, kept in timings.log with the add-in's (`_handle_log`). */
export function timing(stage: string, seconds: number): void {
  void sendToFusion('log', { level: 'timing', message: stage, seconds })
}

/** Run `work`, noting how long it took as `stage` when that was long enough to matter (≥ 20 ms). */
export function timed<T>(stage: string, work: () => T): T {
  const began = performance.now()
  const out = work()
  const ms = performance.now() - began
  if (ms >= 20) {
    timing(stage, ms / 1000)
  }
  return out
}
