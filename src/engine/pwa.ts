/**
 * Installable app support. Registers the offline service worker (production builds only) and
 * exposes how this device can install the game: a native prompt (Android / desktop Chrome and
 * Edge), manual "Add to Home Screen" (iPhone / iPad Safari), or nothing (already installed).
 */
type InstallPrompt = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
export type InstallMode = 'prompt' | 'ios' | 'none'

let deferred: InstallPrompt | null = null
const listeners = new Set<() => void>()
let updated = false
const updateListeners = new Set<() => void>()

export function isStandalone(): boolean {
  return matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

function isIos(): boolean {
  // iPadOS reports itself as a Mac; touch support gives it away.
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

export function installMode(): InstallMode {
  if (isStandalone()) return 'none'
  if (deferred) return 'prompt'
  return isIos() ? 'ios' : 'none'
}

/** Show the browser's install dialog. Resolves true when the player accepted. */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false
  const p = deferred
  deferred = null
  await p.prompt()
  const { outcome } = await p.userChoice
  for (const fn of listeners) fn()
  return outcome === 'accepted'
}

/** Called whenever the install options change (prompt became available, app got installed). */
export function onInstallChange(fn: () => void): void {
  listeners.add(fn)
}

/** A new version has been downloaded and took over; reloading the page shows it. */
export function updateReady(): boolean {
  return updated
}
export function onUpdateReady(fn: () => void): void {
  updateListeners.add(fn)
}
export function applyUpdate(): void {
  location.reload()
}

export function setupPwa(): void {
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault()
    deferred = e as InstallPrompt
    for (const fn of listeners) fn()
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    for (const fn of listeners) fn()
  })
  if (import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext) {
    // The very first install also takes control of the page; only a replacement is an update.
    const hadWorker = !!navigator.serviceWorker.controller
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadWorker || updated) return
      updated = true
      for (const fn of updateListeners) fn()
    })
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').then(reg => {
        // Installed apps can stay open in the background for days: look again whenever it comes back.
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden) reg.update().catch(() => {})
        })
      }).catch(err => console.warn('Offline mode unavailable:', err))
    })
  }
}
