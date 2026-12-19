// Backend selection. Set AIR_DIVE_BACKEND=mbl on macOS to use MacBuddyLive's HTTP API.
export async function getBackend() {
  const wanted = (process.env.AIR_DIVE_BACKEND || '').toLowerCase()
  if (wanted === 'mbl' || wanted === 'macbuddy-live' || wanted === 'macbuddylive') {
    return (await import('./mbl.mjs')).default
  }
  if (wanted && wanted !== 'auto') throw new Error('unknown AIR_DIVE_BACKEND=' + wanted + ' (use auto or mbl)')
  if (process.platform === 'win32') return (await import('./win32.mjs')).default
  if (process.platform === 'darwin') return (await import('./macos.mjs')).default
  throw new Error('air-dive has no native backend for ' + process.platform + ' yet; only Windows and macOS are implemented')
}
