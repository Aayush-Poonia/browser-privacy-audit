import { useState } from 'react'
import { CHECKS, computeScore, scoreBand, countExposed, buildExport, buildExportJson } from './lib.js'
import { runAudit } from './audit.js'

const RISK_LABEL = { high: 'High risk', medium: 'Medium risk', low: 'Low risk' }

export default function App() {
  const [results, setResults] = useState(null)
  const [running, setRunning] = useState(false)
  const [copied, setCopied] = useState(false)
  const [showAll, setShowAll] = useState(false)

  const score = results ? computeScore(results) : null
  const band = score !== null ? scoreBand(score) : null

  async function handleRun() {
    setRunning(true)
    setCopied(false)
    try {
      const r = await runAudit()
      setResults(r)
    } finally {
      setRunning(false)
    }
  }

  async function handleCopy() {
    const text = buildExport(results, score)
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      // Clipboard blocked (for example, non-secure context): fall back to a download.
      downloadText()
    }
  }

  function downloadText() {
    const blob = new Blob([buildExport(results, score)], { type: 'text/plain' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'browser-privacy-audit.txt'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  function downloadJson() {
    const blob = new Blob([buildExportJson(results, score)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'browser-privacy-audit.json'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const exposed = results ? CHECKS.filter((c) => results[c.id] && results[c.id].present) : []

  return (
    <div className="page">
      <header>
        <h1>Browser Privacy Audit</h1>
        <p className="intro">
          Find out what websites can see about your browser — and what to do about it.
          Everything is computed on your device. No data leaves this page, and no
          request is made to any server.
        </p>
      </header>

      <main>
        {!results && (
          <section className="start-box">
            <p>
              The audit reads ten things your browser already tells every website:
              your browser and screen, your timezone and language, your storage and
              tracking settings, and your device fingerprint. It takes a few seconds.
            </p>
            <button className="btn-primary" onClick={handleRun} disabled={running}>
              {running ? 'Running audit…' : 'Run the audit'}
            </button>
            <p className="honest-note">
              What this tool does not check: your IP address or your location. Those
              need an external request, and this tool makes none.
            </p>
          </section>
        )}

        {results && (
          <>
            <section className="score-box">
              <div>
                <div className="score-number">{score}<span className="score-max">/100</span></div>
                <div className="score-label">{band.label}</div>
                <p className="score-note">{band.note}</p>
              </div>
              <div className="score-summary">
                <p>
                  <strong>{countExposed(results)} of {CHECKS.length}</strong> signals are
                  exposed to websites. {exposed.length > 0 && (
                    <>The biggest ones: {exposed.filter((c) => c.risk === 'high').map((c) => c.label).join(', ') || 'none are high risk'}.</>
                  )}
                </p>
                <div className="score-actions">
                  <button className="btn-primary" onClick={handleRun} disabled={running}>
                    {running ? 'Running…' : 'Run again'}
                  </button>
                  <button className="btn" onClick={handleCopy}>
                    {copied ? 'Copied to clipboard' : 'Copy results as text'}
                  </button>
                  <button className="btn" onClick={downloadJson}>Download results (JSON)</button>
                </div>
              </div>
            </section>

            <section>
              <h2>What websites can see</h2>
              <p className="section-note">
                Each item below is something your browser tells every site you visit.
                The value shown is the real value from this browser, right now.
              </p>
              <div className="checks">
                {CHECKS.map((check) => {
                  const r = results[check.id]
                  const exposedNow = r && r.present
                  return (
                    <article key={check.id} className="check-card">
                      <div className="check-head">
                        <h3>{check.label}</h3>
                        <span className={`risk risk-${check.risk}`}>{RISK_LABEL[check.risk]}</span>
                      </div>
                      <p className="check-value">{r ? r.value : 'Unavailable'}</p>
                      {r && r.detail && <p className="check-detail">{r.detail}</p>}
                      <p className="check-meaning">
                        <strong>What this means:</strong> {check.meaning}
                      </p>
                      <p className="check-fix">
                        <strong>What to do:</strong> {check.fix}
                      </p>
                      <p className="check-status">
                        {exposedNow ? 'Exposed to websites.' : 'Not exposed by this browser.'}
                      </p>
                    </article>
                  )
                })}
              </div>
            </section>

            <section className="not-checked">
              <h2>What this audit does not check</h2>
              <ul>
                <li>
                  <strong>Your IP address.</strong> Every site you visit sees it, and it can
                  reveal your city and your internet provider. Finding it needs a request
                  to an outside server, so this tool does not check it. A VPN hides it
                  from websites, but not from the VPN provider.
                </li>
                <li>
                  <strong>Your location.</strong> Browsers only share your location if you
                  allow it per site. Check your browser settings for which sites have
                  location permission.
                </li>
                <li>
                  <strong>Whether you are being tracked.</strong> This tool cannot see
                  trackers on other sites. A tracker blocker (uBlock Origin, Brave
                  Shields) is what stops them.
                </li>
              </ul>
              <p className="section-note">
                A fingerprint is not an identity: these signals can recognise a device,
                but they do not prove who is using it. The score measures how much your
                browser gives away, not who you are.
              </p>
            </section>

            <section>
              <h2>How the score works</h2>
              <p className="section-note">
                You start at 100. Points come off for each signal your browser exposes.
                Signals you cannot change in practice, like touch support, cost nothing.
                Signals that identify your device, like the canvas fingerprint and the
                WebGL renderer, cost the most.
              </p>
              <button className="btn" onClick={() => setShowAll((v) => !v)}>
                {showAll ? 'Hide the full breakdown' : 'Show the full breakdown'}
              </button>
              {showAll && (
                <table className="breakdown">
                  <thead>
                    <tr><th>Signal</th><th>Risk</th><th>Exposed</th></tr>
                  </thead>
                  <tbody>
                    {CHECKS.map((c) => (
                      <tr key={c.id}>
                        <td>{c.label}</td>
                        <td>{RISK_LABEL[c.risk]}</td>
                        <td>{results[c.id] && results[c.id].present ? 'Yes' : 'No'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </>
        )}
      </main>

      <footer>
        <p>
          Free and open source. Runs 100% in your browser — no account, no server,
          no tracking. Your results are never uploaded.
        </p>
      </footer>
    </div>
  )
}
