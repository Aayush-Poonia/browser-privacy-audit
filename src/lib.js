// Pure helpers for the Browser Privacy Audit.
// Everything here is framework-free and unit-testable (node test-*.mjs).
// The browser-only probing lives in src/audit.js.

export const CHECKS = [
  {
    id: 'browser',
    label: 'Browser and operating system',
    risk: 'medium',
    reveals: 'Your browser name and version, and your operating system.',
    meaning:
      'Websites see this in the User-Agent header on every request. It is the same for many people, so on its own it does not identify you — but combined with the other items below it narrows you down.',
    fix: 'Use a browser that reduces fingerprinting, such as Firefox with resistFingerprinting, or Brave. Keep your browser updated.',
  },
  {
    id: 'screen',
    label: 'Screen size and resolution',
    risk: 'medium',
    reveals: 'Your screen size, colour depth and pixel ratio.',
    meaning:
      'An unusual screen size makes you stand out. A common laptop resolution (for example 1920 x 1080) blends in; a rare one does not.',
    fix: 'Avoid maximising unusual window sizes. Some privacy browsers report a standard screen size instead of the real one.',
  },
  {
    id: 'timezone',
    label: 'Timezone and language',
    risk: 'medium',
    reveals: 'Your timezone, your browser language and your preferred languages.',
    meaning:
      'A timezone plus a language is a strong hint about where you are. A rare combination (for example, a timezone in one region with a language from another) is more identifying.',
    fix: 'Set your browser language to a widely used one (for example en-US) unless you need another. A VPN does not hide your timezone.',
  },
  {
    id: 'cookies',
    label: 'Cookies enabled',
    risk: 'high',
    reveals: 'Whether your browser accepts cookies, which websites use to remember you.',
    meaning:
      'Cookies let a site recognise you when you come back, and let trackers follow you across sites that embed them.',
    fix: 'Block third-party cookies in your browser settings, and clear cookies regularly. Use your browser’s “clear on exit” option.',
  },
  {
    id: 'dnt',
    label: 'Do Not Track setting',
    risk: 'low',
    reveals: 'Whether you have asked sites not to track you.',
    meaning:
      'Do Not Track is a polite request, not a rule. Most sites ignore it, so having it on helps very little — but having it off is still a small signal about your settings.',
    fix: 'Turn Do Not Track on, but do not rely on it. Use a tracker blocker as well.',
  },
  {
    id: 'storage',
    label: 'Local and session storage',
    risk: 'medium',
    reveals: 'Whether websites can store data in your browser beyond cookies.',
    meaning:
      'Local storage works like a cookie that never expires unless you clear it. Sites can use it to store an ID that survives cookie clearing.',
    fix: 'Clear site data regularly. Some browsers let you clear storage when you close the browser.',
  },
  {
    id: 'canvas',
    label: 'Canvas fingerprint',
    risk: 'high',
    reveals: 'A short hash of how your device draws text and shapes.',
    meaning:
      'Every device draws the same picture slightly differently (fonts, graphics chip, drivers). That difference becomes a fingerprint that can recognise your device even without cookies. This tool only shows the first 12 characters of the hash — the full value never leaves your device.',
    fix: 'Use a browser that blocks or randomises canvas fingerprinting, such as Brave or Firefox with canvas protection. Avoid installing unusual fonts.',
  },
  {
    id: 'webgl',
    label: 'WebGL renderer',
    risk: 'high',
    reveals: 'Your graphics chip and driver, as reported by WebGL.',
    meaning:
      'Your graphics card model is one of the most identifying things a browser leaks. Combined with your screen and canvas fingerprint it makes your device much easier to recognise.',
    fix: 'Some privacy browsers hide the real GPU name. Disabling WebGL entirely breaks some sites, so a blocker that spoofs it is the practical middle ground.',
  },
  {
    id: 'hardware',
    label: 'Hardware details',
    risk: 'medium',
    reveals: 'How many processor cores you have, and how much device memory the browser reports.',
    meaning:
      'A 16-core machine with 8 GB of memory is a smaller group than a 4-core machine with 4 GB. These two numbers alone do not identify you, but they add to the picture.',
    fix: 'There is no setting for this. Privacy browsers can report a standard value instead of the real one.',
  },
  {
    id: 'touch',
    label: 'Touch support',
    risk: 'low',
    reveals: 'Whether your device has a touchscreen, and how many touch points it supports.',
    meaning:
      'Touch support splits devices into two big groups — phones and tablets on one side, most desktops on the other. A small signal on its own.',
    fix: 'Nothing to do. This is a minor signal and hiding it is not practical.',
  },
]

// Points deducted from 100 for each signal that is present.
// Signals that cannot be changed in practice cost less, so the score
// reflects what you can actually do about it.
export const DEDUCTIONS = {
  browser: 5, // detailed user-agent is always sent
  screen: 5, // unusual resolution costs more — handled in computeScore
  timezone: 5,
  cookies: 10,
  dnt: 5, // DNT off
  storage: 5,
  canvas: 10,
  webgl: 10,
  hardware: 5,
  touch: 0, // minor signal, not counted
}

export function scoreBand(score) {
  if (score >= 80) return { label: 'Low exposure', note: 'Your browser leaks relatively little. A few settings could still be tightened.' }
  if (score >= 60) return { label: 'Moderate exposure', note: 'Your browser leaks enough to be recognisable. The fixes below are worth doing.' }
  if (score >= 40) return { label: 'High exposure', note: 'Your browser gives away a lot about your device. Work through the fixes below.' }
  return { label: 'Very high exposure', note: 'Your browser is easy to recognise. The fixes below would make a real difference.' }
}

// results: { [checkId]: { present: boolean, unusual?: boolean, value: string } }
// "present" means the signal is being exposed. For cookies, present means
// cookies are enabled. For DNT, present means DNT is off (the request is absent).
export function computeScore(results) {
  let score = 100
  for (const check of CHECKS) {
    const r = results[check.id]
    if (!r || !r.present) continue
    let d = DEDUCTIONS[check.id] || 0
    if (check.id === 'screen' && r.unusual) d = 10
    score -= d
  }
  return Math.max(0, Math.min(100, score))
}

export function countExposed(results) {
  return CHECKS.filter((c) => results[c.id] && results[c.id].present).length
}

// --- User-Agent parsing (pure string work) ----------------------------------
export function parseUserAgent(ua) {
  if (!ua) return { browser: 'Unavailable', os: 'Unavailable', raw: '' }
  let browser = 'Unknown browser'
  let m
  if ((m = ua.match(/Edg\/([\d.]+)/))) browser = `Edge ${m[1]}`
  else if ((m = ua.match(/OPR\/([\d.]+)/))) browser = `Opera ${m[1]}`
  else if ((m = ua.match(/Chrome\/([\d.]+)/))) browser = `Chrome ${m[1]}`
  else if ((m = ua.match(/Firefox\/([\d.]+)/))) browser = `Firefox ${m[1]}`
  else if ((m = ua.match(/Version\/([\d.]+).*Safari/))) browser = `Safari ${m[1]}`

  let os = 'Unknown OS'
  if (/Windows NT 10/.test(ua)) os = 'Windows 10/11'
  else if (/Windows NT/.test(ua)) os = 'Windows'
  else if (/Mac OS X/.test(ua)) os = /iPhone|iPad/.test(ua) ? 'iOS' : 'macOS'
  else if (/Android/.test(ua)) os = 'Android'
  else if (/Linux/.test(ua)) os = 'Linux'
  else if (/CrOS/.test(ua)) os = 'ChromeOS'

  return { browser, os, raw: ua }
}

// --- Helpers -----------------------------------------------------------------
export function shortHash(fullHex) {
  if (!fullHex) return 'Unavailable'
  return fullHex.slice(0, 12)
}

export function isCommonResolution(width, height) {
  const common = [
    [1920, 1080], [1366, 768], [1536, 864], [1440, 900], [1280, 720],
    [2560, 1440], [1600, 900], [390, 844], [360, 640], [414, 896],
    [375, 667], [768, 1024], [1024, 768],
  ]
  return common.some(([w, h]) => w === width && h === height)
}

// Build the export text. `results` maps check id -> { label, value, risk }.
export function buildExport(results, score) {
  const lines = []
  lines.push('Browser Privacy Audit — results')
  lines.push(`Privacy score: ${score}/100 (${scoreBand(score).label})`)
  lines.push('Generated locally in your browser. Nothing was sent anywhere.')
  lines.push('')
  for (const check of CHECKS) {
    const r = results[check.id]
    lines.push(`${check.label} [${check.risk} risk]`)
    lines.push(`  Value: ${r ? r.value : 'Unavailable'}`)
    lines.push(`  What it reveals: ${check.reveals}`)
    lines.push(`  Fix: ${check.fix}`)
    lines.push('')
  }
  lines.push('What this tool does NOT check: your IP address or location.')
  lines.push('Those need an external request, and this tool makes none.')
  return lines.join('\n')
}

export function buildExportJson(results, score) {
  const out = {
    tool: 'Browser Privacy Audit',
    score,
    band: scoreBand(score).label,
    generatedLocally: true,
    externalRequests: 0,
    checks: CHECKS.map((c) => ({
      id: c.id,
      label: c.label,
      risk: c.risk,
      value: results[c.id] ? results[c.id].value : 'Unavailable',
      exposed: !!(results[c.id] && results[c.id].present),
    })),
    notChecked: ['IP address', 'Location'],
  }
  return JSON.stringify(out, null, 2)
}
