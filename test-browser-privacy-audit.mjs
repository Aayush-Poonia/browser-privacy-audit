// Unit tests for the Browser Privacy Audit helpers (src/lib.js).
// Run with: npm test   (node test-browser-privacy-audit.mjs)
import {
  CHECKS,
  DEDUCTIONS,
  computeScore,
  countExposed,
  scoreBand,
  parseUserAgent,
  shortHash,
  isCommonResolution,
  buildExport,
  buildExportJson,
} from './src/lib.js'

let passed = 0
let failed = 0
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  PASS ${name}`) }
  else { failed++; console.log(`  FAIL ${name} ${extra}`) }
}
function blankResults() {
  const r = {}
  for (const c of CHECKS) r[c.id] = { value: 'Unavailable', present: false }
  return r
}
function allExposed() {
  const r = {}
  for (const c of CHECKS) r[c.id] = { value: 'something', present: true }
  return r
}

// --- CHECKS metadata ----------------------------------------------------------
check('there are 10 checks', CHECKS.length === 10, `got ${CHECKS.length}`)
check('every check has a label, risk, reveals, meaning and fix',
  CHECKS.every((c) => c.label && ['low', 'medium', 'high'].includes(c.risk) && c.reveals && c.meaning && c.fix))
check('check ids are unique', new Set(CHECKS.map((c) => c.id)).size === CHECKS.length)
check('every check has a deduction entry',
  CHECKS.every((c) => c.id in DEDUCTIONS))
check('canvas and webgl are high risk',
  CHECKS.find((c) => c.id === 'canvas').risk === 'high' &&
  CHECKS.find((c) => c.id === 'webgl').risk === 'high')
check('cookies is high risk',
  CHECKS.find((c) => c.id === 'cookies').risk === 'high')

// --- computeScore --------------------------------------------------------------
check('nothing exposed scores 100', computeScore(blankResults()) === 100)
{
  const r = blankResults()
  r.cookies = { value: 'Enabled', present: true }
  check('cookies enabled costs 10', computeScore(r) === 90)
}
{
  const r = blankResults()
  r.canvas = { value: 'hash', present: true }
  r.webgl = { value: 'GPU', present: true }
  check('canvas + webgl cost 20', computeScore(r) === 80)
}
{
  const r = blankResults()
  r.touch = { value: 'touch', present: true }
  check('touch costs nothing', computeScore(r) === 100)
}
{
  const r = blankResults()
  r.screen = { value: '1280 x 800', present: true, unusual: false }
  check('common screen costs 5', computeScore(r) === 95)
  r.screen.unusual = true
  check('unusual screen costs 10', computeScore(r) === 90)
}
{
  const r = allExposed()
  r.screen.unusual = true
  check('everything exposed never goes below 0', computeScore(r) >= 0 && computeScore(r) <= 100)
  check('everything exposed scores below 40', computeScore(r) < 40, `got ${computeScore(r)}`)
}
check('score ignores unknown check ids', computeScore({ nope: { present: true } }) === 100)
check('score handles an empty results object', computeScore({}) === 100)

// --- countExposed --------------------------------------------------------------
check('countExposed counts only present signals', countExposed(blankResults()) === 0)
check('countExposed counts all 10 when everything is exposed', countExposed(allExposed()) === 10)

// --- scoreBand ------------------------------------------------------------------
check('100 is Low exposure', scoreBand(100).label === 'Low exposure')
check('80 is Low exposure', scoreBand(80).label === 'Low exposure')
check('79 is Moderate exposure', scoreBand(79).label === 'Moderate exposure')
check('60 is Moderate exposure', scoreBand(60).label === 'Moderate exposure')
check('59 is High exposure', scoreBand(59).label === 'High exposure')
check('40 is High exposure', scoreBand(40).label === 'High exposure')
check('39 is Very high exposure', scoreBand(39).label === 'Very high exposure')
check('0 is Very high exposure', scoreBand(0).label === 'Very high exposure')
check('every band has a note', [100, 70, 50, 10].every((s) => scoreBand(s).note.length > 0))

// --- parseUserAgent ---------------------------------------------------------------
{
  const p = parseUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36')
  check('parses Chrome on Windows', p.browser === 'Chrome 120.0.0.0' && p.os === 'Windows 10/11', JSON.stringify(p))
}
{
  const p = parseUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15')
  check('parses Safari on macOS', p.browser === 'Safari 17.0' && p.os === 'macOS', JSON.stringify(p))
}
{
  const p = parseUserAgent('Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0')
  check('parses Firefox on Linux', p.browser === 'Firefox 121.0' && p.os === 'Linux', JSON.stringify(p))
}
{
  const p = parseUserAgent('Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36')
  check('parses Chrome on Android', p.browser.startsWith('Chrome') && p.os === 'Android', JSON.stringify(p))
}
{
  const p = parseUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0')
  check('Edge is detected before Chrome', p.browser.startsWith('Edge'), JSON.stringify(p))
}
check('empty UA is Unavailable',
  parseUserAgent('').browser === 'Unavailable' && parseUserAgent('').os === 'Unavailable')

// --- shortHash / isCommonResolution ------------------------------------------------
check('shortHash keeps the first 12 characters',
  shortHash('abcdef1234567890') === 'abcdef123456')
check('shortHash of an empty value is Unavailable', shortHash('') === 'Unavailable')
check('1920x1080 is a common resolution', isCommonResolution(1920, 1080) === true)
check('1366x768 is a common resolution', isCommonResolution(1366, 768) === true)
check('390x844 is a common mobile resolution', isCommonResolution(390, 844) === true)
check('1280x800 is not in the common list', isCommonResolution(1280, 800) === false)
check('1919x1079 is not a common resolution', isCommonResolution(1919, 1079) === false)

// --- buildExport / buildExportJson --------------------------------------------------
{
  const r = blankResults()
  r.cookies = { value: 'Enabled', present: true }
  r.canvas = { value: 'Fingerprint hash abcdef123456…', present: true }
  const text = buildExport(r, 80)
  check('text export shows the score', text.includes('80/100'))
  check('text export shows the band', text.includes('Low exposure'))
  check('text export lists every check', CHECKS.every((c) => text.includes(c.label)))
  check('text export says IP is not checked', text.includes('IP address'))
  check('text export says nothing was sent', text.includes('Nothing was sent anywhere'))
  check('text export includes the real cookie value', text.includes('Enabled'))
  check('text export never includes a full canvas hash',
    !text.includes('abcdef1234567890'))
  const json = JSON.parse(buildExportJson(r, 80))
  check('JSON export parses', typeof json === 'object')
  check('JSON export has score and band', json.score === 80 && json.band === 'Low exposure')
  check('JSON export has 10 checks', json.checks.length === 10)
  check('JSON export marks cookies as exposed',
    json.checks.find((c) => c.id === 'cookies').exposed === true)
  check('JSON export lists IP as not checked', json.notChecked.includes('IP address'))
  check('JSON export says zero external requests', json.externalRequests === 0)
}

console.log(`\n${passed} tests passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
