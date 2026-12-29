// Browser-only probing for the Browser Privacy Audit.
// Runs entirely on the device: no network requests, nothing is sent anywhere.
// Canvas fingerprinting: we draw a fixed picture, hash it with WebCrypto, and
// keep only the first 12 hex characters. The hash is never uploaded.

import { parseUserAgent, isCommonResolution } from './lib.js'

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function canvasFingerprintDataUrl() {
  const canvas = document.createElement('canvas')
  canvas.width = 220
  canvas.height = 40
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.textBaseline = 'top'
  ctx.font = '14px Arial'
  ctx.fillStyle = '#f60'
  ctx.fillRect(10, 5, 60, 20)
  ctx.fillStyle = '#069'
  ctx.fillText('Browser Privacy Audit', 12, 12)
  ctx.fillStyle = 'rgba(120, 180, 60, 0.7)'
  ctx.fillRect(120, 10, 80, 18)
  ctx.strokeStyle = '#333'
  ctx.beginPath()
  ctx.arc(200, 20, 12, 0, Math.PI * 2)
  ctx.stroke()
  return canvas.toDataURL()
}

function webglRenderer() {
  try {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl')
    if (!gl) return { value: 'WebGL unavailable', present: false }
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const renderer = ext
      ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(gl.RENDERER)
    return { value: renderer || 'Unavailable', present: !!renderer }
  } catch {
    return { value: 'Unavailable', present: false }
  }
}

function storageAvailable(type) {
  try {
    const s = type === 'local' ? window.localStorage : window.sessionStorage
    const key = '__privacy_audit_test__'
    s.setItem(key, '1')
    s.removeItem(key)
    return true
  } catch {
    return false
  }
}

// Runs every check and returns { [checkId]: { value, present, unusual? } }.
// "present" means the signal is being exposed to websites.
export async function runAudit() {
  const results = {}

  // 1. Browser and OS
  const parsed = parseUserAgent(navigator.userAgent || '')
  results.browser = {
    value: `${parsed.browser} on ${parsed.os}`,
    present: true,
    detail: navigator.userAgent || 'Unavailable',
  }

  // 2. Screen
  const w = window.screen.width
  const h = window.screen.height
  const unusual = !isCommonResolution(w, h)
  results.screen = {
    value: `${w} x ${h} (colour depth ${window.screen.colorDepth}-bit, pixel ratio ${window.devicePixelRatio}, window ${window.innerWidth} x ${window.innerHeight})`,
    present: true,
    unusual,
  }

  // 3. Timezone and language
  let tz = 'Unavailable'
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Unavailable'
  } catch { /* keep Unavailable */ }
  const lang = navigator.language || 'Unavailable'
  const langs = (navigator.languages || []).join(', ') || lang
  results.timezone = {
    value: `${tz}, language ${lang} (preferred: ${langs})`,
    present: tz !== 'Unavailable' || lang !== 'Unavailable',
  }

  // 4. Cookies
  const cookiesOn = navigator.cookieEnabled === true
  results.cookies = {
    value: cookiesOn ? 'Enabled' : 'Disabled',
    present: cookiesOn,
  }

  // 5. Do Not Track
  const dnt = navigator.doNotTrack
  const dntOn = dnt === '1' || dnt === 'yes'
  results.dnt = {
    value: dntOn ? 'On (you asked sites not to track you)' : 'Off or not set',
    present: !dntOn,
  }

  // 6. Storage
  const localOk = storageAvailable('local')
  const sessionOk = storageAvailable('session')
  results.storage = {
    value: `Local storage: ${localOk ? 'available' : 'blocked'}, session storage: ${sessionOk ? 'available' : 'blocked'}`,
    present: localOk || sessionOk,
  }

  // 7. Canvas fingerprint (hash only, first 12 chars shown)
  const dataUrl = canvasFingerprintDataUrl()
  if (dataUrl) {
    try {
      const hash = await sha256Hex(dataUrl)
      results.canvas = {
        value: `Fingerprint hash ${hash.slice(0, 12)}… (SHA-256, first 12 characters only)`,
        present: true,
        detail: 'The full hash is computed locally and never leaves this device.',
      }
    } catch {
      results.canvas = { value: 'Unavailable', present: false }
    }
  } else {
    results.canvas = { value: 'Canvas unavailable', present: false }
  }

  // 8. WebGL renderer
  results.webgl = webglRenderer()

  // 9. Hardware
  const cores = navigator.hardwareConcurrency
  const mem = navigator.deviceMemory
  const parts = []
  if (typeof cores === 'number') parts.push(`${cores} processor cores`)
  if (typeof mem === 'number') parts.push(`about ${mem} GB device memory`)
  results.hardware = {
    value: parts.length ? parts.join(', ') : 'Not reported by this browser',
    present: parts.length > 0,
  }

  // 10. Touch
  const touchPoints = navigator.maxTouchPoints || 0
  const hasTouch = touchPoints > 0 || 'ontouchstart' in window
  results.touch = {
    value: hasTouch ? `Touchscreen detected (${touchPoints} touch points)` : 'No touchscreen detected',
    present: hasTouch,
  }

  return results
}
