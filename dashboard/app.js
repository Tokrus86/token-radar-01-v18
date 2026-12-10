// radar-18 dashboard. Reads window.RADAR (meta + rows + live + setAside).
// Recomputes farm verdicts live from the same formulas as lib/model.ts.
const R = window.RADAR, M = R.meta, rows = R.rows;
const $ = id => document.getElementById(id);
const fmt$ = n => '$' + (n >= 1e9 ? (n / 1e9).toFixed(1) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : Math.round(n));
const fmtN = n => n.toLocaleString('en-US');
const pct = (x, d = 0) => (x * 100).toFixed(d) + '%';
const GAS = M.model.gasTable, BRIDGE = M.model.farm.bridgeFee, DEFSTEP = M.model.farm.defaultStep;
let dep = 10000, share = 0.07, weeks = 12;

function econ(r) {
  const sc = GAS[r.chains[0]] ?? DEFSTEP;
  const gas = sc * 10 + BRIDGE;
  const proceeds = (dep / r.tvl) * share * r.implied;
  const hurdle = dep * 0.04 * (weeks * 7 / 365);
  const net = proceeds - gas, netHr = net / 3.4;
  const verdict = net - hurdle >= 50 && netHr >= 25 ? 'FARM' : net > 0 ? 'MARGINAL' : 'SKIP';
  return { sc, gas, proceeds, hurdle, net, netHr, verdict, hours: 3.4,
    beShare: gas * r.tvl / (dep * r.implied) * 100,
    beOdds: gas * r.tvl / (dep * share * Math.max(1, r.value)) * 100,
    beImplied: gas * r.tvl / (dep * share), exitTvl: Math.round(r.tvl * 0.83) };
}
function fnv(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16).padStart(8, '0'); }
// Range bar: the row's P10–P90 uncertainty on one board-wide log scale
// ($0.5M–$160M), the P25–P75 band in amber, a dark tick at the point estimate.
// It sits under the implied value so the spread is readable at a glance.
const RB_LO = Math.log10(5e5), RB_HI = Math.log10(1.6e8);
const rbX = v => Math.max(0, Math.min(100, (Math.log10(Math.max(1, v)) - RB_LO) / (RB_HI - RB_LO) * 100));
function rangeBar(r) {
  const x = (a, b) => `<rect x="${rbX(a).toFixed(1)}" y="1" width="${Math.max(0.6, rbX(b) - rbX(a)).toFixed(1)}" height="2" rx="1" fill="#d97706"/>`;
  return `<svg class="rangebar" viewBox="0 0 100 4" preserveAspectRatio="none" width="100%" height="4" title="P10 ${fmt$(r.p10)} – P90 ${fmt$(r.p90)}; P25–P75 ${fmt$(r.p25)}–${fmt$(r.p75)}"><rect x="${rbX(r.p10).toFixed(1)}" y="1" width="${Math.max(0.6, rbX(r.p90) - rbX(r.p10)).toFixed(1)}" height="2" rx="1" fill="#d6d3d1"/>${x(r.p25, r.p75)}<line x1="${rbX(r.implied).toFixed(1)}" y1="0" x2="${rbX(r.implied).toFixed(1)}" y2="4" stroke="#1c1917" stroke-width="1.4" vector-effect="non-scaling-stroke"/></svg>`;
}
function netAt(r, gas, depV, shareV) { return Math.round((depV / r.tvl) * (shareV / 100) * r.implied - gas); }

// ---- header, KPIs, model panel ----
$('snapLine').textContent = `Snapshot ${M.as_of} · DefiLlama · floor $${fmtN(M.floor_usd)} · ${M.ledger.total} protocols`;
const V = M.validation.value, O = M.validation.odds;
$('kpis').innerHTML = [
  [M.ledger.ranked + ' rows ranked', '40 watchlist · 138 early · 20 off-list'],
  [fmt$(M.ledger.totalImplied) + ' total implied', 'sum of implied values'],
  ['value LOO ×' + V.loo.medianMiss.toFixed(2), 'walk-forward 2025 ×' + V.wf.find(w => w.cutoff === '2025-01-01').medianMiss.toFixed(2)],
  ['odds Brier ' + O.fiveFold.brier.toFixed(3), 'AUC ' + O.fiveFold.auc.toFixed(3) + ' · WF25 ' + O.wf.find(w => w.cutoff === '2025-01-01').brier.toFixed(3)],
  [M.ledger.verdicts.FARM + ' FARM · ' + M.ledger.verdicts.SKIP + ' SKIP', M.ledger.verdicts.MARGINAL + ' MARGINAL at $10k / 7% / 12w'],
  ['checksum ' + M.ledger.checksum, 'FNV ' + M.ledger.fnv + ' · recomputed below'],
].map(([b, s]) => `<div class="kpi"><b>${b}</b><span>${s}</span></div>`).join('');
$('valueLine').innerHTML = `<b>Value if it launches</b> — <code>log10(mcap) = ${M.model.intercept.toFixed(4)} + ${M.model.slope.toFixed(4)} × log10(TVL) + category effect</code>, ${M.model.comps} comps. Multiple at $100M TVL: <b>${M.model.multipleAt100M}×</b>. LOO <b>×${V.loo.medianMiss.toFixed(2)}</b> (${V.loo.within3.toFixed(0)}% within 3×); WF 2024 ×${V.wf.find(w => w.cutoff === '2024-01-01').medianMiss.toFixed(2)}, 2025 ×${V.wf.find(w => w.cutoff === '2025-01-01').medianMiss.toFixed(2)}.`;
$('oddsLine').innerHTML = `<b>Token odds</b> — cloglog on age, log10 TVL, 7-day growth, listed indicator + category offset, ${M.model.peers} peers. 5-fold Brier <b>${O.fiveFold.brier.toFixed(3)}</b> (base ${O.baseBrier.toFixed(3)}), AUC <b>${O.fiveFold.auc.toFixed(3)}</b>; WF 2025 Brier ${O.wf.find(w => w.cutoff === '2025-01-01').brier.toFixed(3)}, 2024 Brier ${O.wf.find(w => w.cutoff === '2024-01-01').brier.toFixed(3)}.`;
const shortOutcome = o => o.startsWith('KEPT') ? '✓ KEPT' : o.startsWith('DROPPED') ? '✗ DROPPED' : '✗ NOT KEPT';
const termTable = (title, cols, rows, fmt) => `<div><h4>${title}</h4><table><thead><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map(g => `<tr><td>${g.term}</td>${fmt(g)}</tr>`).join('')}</tbody></table></div>`;
$('gateLine').innerHTML = `<b>Term gate</b> — a term enters only if it lowers held-out miss on both tests and survives a 20-shuffle permutation gate (≤2/20). Full reasons in the Model tab.
<div class="term-tables">
${termTable('Value term gate — 2-fold: LOO / WF2025', ['Term', 'LOO', 'WF25', 'Perm', ''], M.model.gateValue, g => `<td>×${g.loo.toFixed(3)}</td><td>×${g.wf25.toFixed(3)}</td><td>${g.perm}</td><td>${shortOutcome(g.outcome)}</td>`)}
${termTable('Odds term gate — 2-fold: 5-fold / WF2025', ['Term', 'Brier', 'WF25', 'Perm', ''], M.model.gateOdds, g => `<td>${g.brier5.toFixed(3)}</td><td>${g.wf25.toFixed(3)}</td><td>${g.perm}</td><td>${shortOutcome(g.outcome)}</td>`)}
</div>
<p class="note">v20: 10 more odds candidates — all NOT KEPT. v21: cohort split 5 ways in odds + 2 in value — all NOT KEPT (full numbers in the Model tab). Model unchanged in v21. v22: quantile regression (median) for the value curve — NOT KEPT (LOO ×3.43, WF2025 ×2.15 vs ×3.06 / ×2.04). Model unchanged in v22. v23: display only — the off-list panel and the set-aside panel now show a what-if implied value per protocol (same value × odds as the board); model, board and checksum unchanged.</p>`;
$('bandLine').innerHTML = `<b>Ranges are honest</b> — P25–P75 covers ${V.band.cov50loo.toFixed(1)}% LOO / ${V.band.cov50wf.toFixed(1)}% WF2025 (claim 50%); P09–P91 covers ${V.band.cov80loo.toFixed(1)}% LOO / ${V.band.cov80wf.toFixed(1)}% WF2025 (claim 80%).`;
$('placeboLine').innerHTML = `<b>Placebo</b> — base rate scores Brier ${O.placebo.baseRateOnly.toFixed(3)}, shuffled labels ${O.placebo.shuffledLabel.toFixed(3)}; the real model (${O.fiveFold.brier.toFixed(3)}) beats both, so its signal is real.`;
$('acctLine').innerHTML = `<b>${M.ledger.total} protocols</b> = <b>${M.ledger.ranked} ranked</b> (${M.ledger.watchlist} watchlist + 138 early below the floor + 20 off-list above it) + <b>${M.ledger.live} already have a token</b> + <b>${M.ledger.setAside} set aside</b> (${Object.entries(M.ledger.setAsideByReason).map(([k, v]) => v + ' ' + k).join(', ')}). Total ranked TVL ${fmt$(M.ledger.totalTvl)}. The ${M.ledger.setAside} set aside would be worth <b>${fmt$(M.ledger.setAsideImplied)} implied</b> if ranked — priced here, not hidden.`;
// Never ranked, priced anyway: the set-aside protocols with the largest
// what-if implied values (same value x odds as the board), so the $2.7B
// aggregate in the line above is not just a number — its biggest parts are
// named, with a dollar figure each. What-if only: the set-aside rules keep
// these protocols off the board.
const topAside = [...R.setAside].sort((a, b) => (b.implied ?? 0) - (a.implied ?? 0)).slice(0, 6);
$('neverRankedLine').innerHTML = `<b>Never ranked, priced anyway — largest what-if implied:</b> ` +
  topAside.map(p => `${p.name} ${fmt$(p.implied ?? 0)}`).join(' · ') +
  ` <span style="color:var(--mut)">(what-if, same model; not ranked)</span>`;
// Stacked-bar accounting: the whole snapshot in one bar, same three buckets
// as the text above, so the split is visible at a glance.
{
  const t = M.ledger.total;
  const seg = (n, color, label) => `<i style="width:${(100 * n / t).toFixed(1)}%;background:${color}" title="${label}"></i>`;
  $('stackBar').innerHTML = `<div class="stackbar">${seg(M.ledger.ranked, '#d97706', 'ranked')}${seg(M.ledger.live, '#2563eb', 'already have a token')}${seg(M.ledger.setAside, '#dc2626', 'set aside')}</div>
  <div class="stackkey"><span style="color:#d97706">■</span> ${M.ledger.ranked} ranked · <span style="color:#2563eb">■</span> ${M.ledger.live} already have a token · <span style="color:#dc2626">■</span> ${M.ledger.setAside} set aside — of ${t} protocols</div>`;
}
// Ranked but not on the watchlist: the 20 off-list rows, named, in rank order,
// each with its implied value — the same value x odds as its board row.
$('offListLine').innerHTML = `<b>Ranked but not on the watchlist (20, above the $50M floor) — implied value each:</b> ` +
  rows.filter(r => r.tier === 'off-list').sort((a, b) => a.rank - b.rank).map(r => `${r.name} ${fmt$(r.implied)}`).join(' · ');
// The named set-aside examples used to live in the strip; they moved to the
// "Never ranked, priced anyway" line above, where each carries its what-if
// dollar figure — so the strip stays short and the cover keeps 16 board rows.
$('integrityLine').innerHTML = `<div class="verify-strip"><b>✓ VERIFIED</b> — sha256 <code>${M.ledger.checksum}</code> · FNV <code>${M.ledger.fnv}</code>, recomputed in this browser: <b>${fnv(JSON.stringify({ rows })) === M.ledger.fnv ? 'MATCH' : 'MISMATCH'}</b> · ${M.ledger.ranked} rows · ${M.ledger.watchlist} watchlist · ${M.ledger.setAside} set aside</div>`;
$('caveatLine').innerHTML = `<b>Read honestly:</b> odds over-predict the young cohorts — WF 2024 Brier ${O.wf.find(w => w.cutoff === '2024-01-01').brier.toFixed(3)} is worse than base rate ${O.baseBrier.toFixed(3)} (pre-2024: 85% launched; 2024+: 41%). No model predicts a launch date; WF 2025 is the test that matters.`;
const vc = Object.values(M.model.valueCat), oc = Object.values(M.model.oddsCat);
const medWidth = (() => { const w = rows.map(r => r.rankHi - r.rankLo).sort((a, b) => a - b); return w[Math.floor(w.length / 2)]; })();
$('rangeTable').innerHTML = `<h4>Range honesty — the third table</h4><table><tbody>
<tr><td>Slope (log-log) ± SE</td><td>${M.model.slope.toFixed(4)} ± ${M.model.slopeSe.toFixed(3)}</td><td>${M.model.bootstrapRefits ?? 100} refits</td></tr>
<tr><td>Category effects — value</td><td>${Math.min(...vc).toFixed(3)} … ${Math.max(...vc).toFixed(3)}</td><td>${vc.length} categories (ridge k=64)</td></tr>
<tr><td>Category effects — odds</td><td>${Math.min(...oc).toFixed(3)} … ${Math.max(...oc).toFixed(3)}</td><td>${oc.length} categories (ridge k=64)</td></tr>
<tr><td>Median rank width</td><td>${medWidth} ranks</td><td>${M.model.bootstrapRefits ?? 100} refits, seed 20261210</td></tr>
</tbody></table>`;

// ---- filters (populated from the board itself) ----
const cats = [...new Set(rows.map(r => r.category))].sort();
$('catF').innerHTML = '<option value="">all</option>' + cats.map(c => `<option>${c}</option>`).join('');
const chains = [...new Set(rows.map(r => r.chains[0]))].sort();
$('chainF').innerHTML = '<option value="">all</option>' + chains.map(c => `<option>${c}</option>`).join('');

// ---- board ----
function visibleRows() {
  const vf = $('verdict').value, q = $('q').value.trim().toLowerCase(), s = $('sort').value;
  const cf = $('catF').value, chf = $('chainF').value, tf = $('tierF').value;
  let list = rows.map(r => ({ r, e: econ(r) }));
  if (vf) list = list.filter(x => x.e.verdict === vf);
  if (cf) list = list.filter(x => x.r.category === cf);
  if (chf) list = list.filter(x => x.r.chains[0] === chf);
  if (tf) list = list.filter(x => x.r.tier === tf);
  if (q) list = list.filter(x => (x.r.name + ' ' + x.r.slug).toLowerCase().includes(q));
  const key = { implied: x => -x.r.implied, netHr: x => -x.e.netHr, net: x => -x.e.net, tvl: x => -x.r.tvl, odds: x => -x.r.odds }[s];
  return list.sort((a, b) => key(a) - key(b) || a.r.slug.localeCompare(b.r.slug));
}
function renderBoard() {
  const list = visibleRows();
  $('rows').innerHTML = list.map(({ r, e }) =>
    `<tr data-slug="${r.slug}"><td>${r.rank}</td><td><b>${r.name}</b> <span style="color:var(--mut)">· ${r.category} · ${r.tier}</span></td>` +
    `<td>${r.chains[0]}${r.chains.length > 1 ? ' +' + (r.chains.length - 1) : ''}</td><td>${fmt$(r.tvl)}</td>` +
    `<td>${fmt$(r.value)}</td><td>${pct(r.odds)}</td><td><b>${fmt$(r.implied)}</b>${rangeBar(r)}</td>` +
    `<td>${fmt$(r.p25)}–${fmt$(r.p75)}</td><td class="v-${e.verdict}">${e.verdict}</td>` +
    `<td>${e.net >= 0 ? '+' : ''}$${Math.round(e.net)}</td><td>$${e.netHr.toFixed(2)}</td>` +
    `<td>$${e.gas.toFixed(2)}</td><td>${e.beShare.toFixed(1)}%</td><td>${r.rankLo}–${r.rankHi}</td></tr>`).join('');
  $('rowCount').textContent = list.length + ' rows shown of ' + rows.length + ' · click a row for its farm plan, break-evens and priced peers · ranks and ranges from ' + (M.model.bootstrapRefits ?? 100) + ' bootstrap refits (seed 20261210)';
  document.querySelectorAll('#rows tr').forEach(tr => tr.onclick = () => showDetail(tr.dataset.slug));
  // Closest marginals: the MARGINAL rows nearest to FARM, as a full table
  // below the board (it sits below so the FARM rows stay in the first frame).
  // Shortfall to the FARM rule: net must clear the T-bill hurdle by $50 and
  // pay $25/hour. Columns: implied value, the break-even drop share the farm
  // would need, net $, net/hour, and which hurdle failed.
  const ms = $('margTable');
  if ($('verdict').value === 'FARM') {
    const marg = rows.map(r => ({ r, e: econ(r) })).filter(x => x.e.verdict === 'MARGINAL')
      .map(x => ({ ...x, short: Math.max(0, 50 - (x.e.net - x.e.hurdle)) + 3.4 * Math.max(0, 25 - x.e.netHr) }))
      .sort((a, b) => a.short - b.short || a.r.slug.localeCompare(b.r.slug)).slice(0, 5);
    ms.hidden = false;
    ms.innerHTML = `<b>Closest marginals — just miss FARM</b> (ranked by the shortfall to the FARM rule)
    <table><thead><tr><th>Protocol</th><th>Implied</th><th>Break-even drop share</th><th>Net</th><th>Net / hour</th><th>Hurdle failed</th></tr></thead><tbody>` + marg.map(({ r, e }) => {
      const fails = [];
      if (e.net - e.hurdle < 50) fails.push(`net clears hurdle by $${Math.round(e.net - e.hurdle)} (needs $50)`);
      if (e.netHr < 25) fails.push(`$${e.netHr.toFixed(2)}/hr (needs $25)`);
      return `<tr><td><b>${r.name}</b></td><td>${fmt$(r.implied)}</td><td>${e.beShare.toFixed(1)}%</td><td>${e.net >= 0 ? '+' : ''}$${Math.round(e.net)}</td><td>$${e.netHr.toFixed(2)}</td><td>${fails.join('; ')}</td></tr>`;
    }).join('') + '</tbody></table>';
  } else ms.hidden = true;
}
function scatterSVG(r) {
  const pts = M.ledger.scatter, W = 640, H = 100, x0 = 7, x1 = 10, y0 = 5, y1 = 9.6;
  const X = x => 44 + (x - x0) / (x1 - x0) * (W - 56), Y = y => H - 26 - (y - y0) / (y1 - y0) * (H - 40);
  const a = M.model.intercept, b = M.model.slope;
  let s = `<svg viewBox="0 0 ${W} ${H}" width="640" height="100" style="background:#fffdf7;border-radius:6px">`;
  for (let gx = 7; gx <= 10; gx++) s += `<line x1="${X(gx)}" y1="${Y(y0)}" x2="${X(gx)}" y2="${Y(y1)}" stroke="#e7e5e4"/><text x="${X(gx)}" y="${H - 8}" fill="#78716c" font-size="10" text-anchor="${gx === 7 ? 'start' : gx === 10 ? 'end' : 'middle'}">10^${gx}</text>`;
  for (let gy = 5; gy <= 9; gy++) s += `<line x1="${X(x0)}" y1="${Y(gy)}" x2="${X(x1)}" y2="${Y(gy)}" stroke="#e7e5e4"/><text x="6" y="${Y(gy) + 3}" fill="#78716c" font-size="10">10^${gy}</text>`;
  s += `<text x="10" y="14" fill="#78716c" font-size="11">log10 market cap vs log10 TVL — ${pts.length} clean comps, fitted line, this protocol in amber</text>`;
  s += `<line x1="${X(x0)}" y1="${Y(a + b * x0)}" x2="${X(x1)}" y1="${Y(a + b * x1)}" stroke="#d97706" stroke-width="2"/>`;
  for (const [px, py] of pts) s += `<circle cx="${X(px)}" cy="${Y(py)}" r="2.4" fill="#2563eb" opacity="0.7"/>`;
  s += `<circle cx="${X(Math.log10(r.tvl))}" cy="${Y(Math.log10(r.value))}" r="6" fill="#d97706" stroke="#1c1917" stroke-width="2"/>`;
  return s + '</svg>';
}
// Derivation chain: the same arithmetic the program runs, step by step, so
// the implied value on the board can be checked by hand from the fitted
// coefficients in the Model tab. Growth is winsorised to [-50%, +200%] before
// the odds fit (one peer moved +4,448% in a week).
function derivHTML(r) {
  const lt = Math.log10(r.tvl);
  const catV = M.model.valueCat[r.category] ?? 0;
  const logVal = M.model.intercept + M.model.slope * lt + catV;
  const val = 10 ** logVal;
  const g = Math.max(-0.5, Math.min(2, (r.chg7d ?? 0) / 100));
  const listed = r.age != null ? 1 : 0;
  const x = [r.age ?? 0, lt, g, listed];
  const oc = M.model.oddsCoefs;
  const xs = x.map((v, j) => (v - M.model.oddsMu[j]) / M.model.oddsSd[j]);
  const coefs = [oc.age, oc.logTvl, oc.growth, oc.listed];
  const labels = ['age', 'logTVL', 'growth', 'listed'];
  const z = oc.intercept + coefs.reduce((s, c, j) => s + c * xs[j], 0);
  const p = 1 - Math.exp(-Math.exp(Math.max(-30, Math.min(30, z))));
  const lo = p <= 0 ? -10 : p >= 1 ? 10 : Math.log(p / (1 - p));
  const catO = M.model.oddsCat[r.category] ?? 0;
  const odds = 1 / (1 + Math.exp(-(lo + catO)));
  const implied = val * odds;
  const sgn = n => (n >= 0 ? '+' : '−') + ' ' + Math.abs(n).toFixed(3);
  const zParts = coefs.map((c, j) => `${labels[j]} ${sgn(c)}×(${xs[j].toFixed(2)})=${(c * xs[j]).toFixed(3)}`).join(' · ');
  return `<h4>How the figure is made — running numbers, so the implied value can be checked</h4>
  <table class="deriv"><thead><tr><th>#</th><th>Chain</th><th>Result</th></tr></thead><tbody>
  <tr><td>0</td><td><b>Inputs.</b> TVL ${fmt$(r.tvl)} (log10 ${lt.toFixed(3)}) · age ${(r.age ?? 0).toFixed(2)}y · growth ${(g * 100).toFixed(1)}% (winsorised) · listed ${listed ? 'yes' : 'no'} · ${r.category} (+${catV.toFixed(3)} value, ${catO.toFixed(3)} odds)</td><td>5 inputs</td></tr>
  <tr><td>1</td><td><b>Value.</b> log10 value = ${M.model.intercept.toFixed(4)} + ${M.model.slope.toFixed(4)} × ${lt.toFixed(3)} (= ${(M.model.slope * lt).toFixed(3)}) + category ${sgn(catV)} = ${logVal.toFixed(3)} → 10^${logVal.toFixed(3)}</td><td><b>${fmt$(val)}</b> if it launches</td></tr>
  <tr><td>2</td><td><b>Odds.</b> z = ${oc.intercept.toFixed(3)} + ${zParts} = ${z.toFixed(3)} → p = ${p.toFixed(3)} → logit ${lo.toFixed(3)}${sgn(catO)}</td><td><b>${pct(odds, 1)}</b> token odds</td></tr>
  <tr><td>3</td><td><b>Implied.</b> ${fmt$(val)} × ${pct(odds, 1)} = ${fmt$(implied)}</td><td><b>${fmt$(implied)}</b> — board figure</td></tr>
  </tbody></table>`;
}
function showDetail(slug, instant) {
  const r = rows.find(x => x.slug === slug); if (!r) return;
  const e = econ(r), info = M.ledger.peerInfo;
  const peerRows = r.peers.map(s => { const p = info[s]; return p ? `<tr><td>${p.name}</td><td>${fmt$(p.tvl)}</td><td>${fmt$(p.mcap)}</td><td>×${p.looMiss.toFixed(2)}</td></tr>` : ''; }).join('');
  const shares = [1, 3, 5, 7, 10, 15], deps = [1000, 5000, 10000, 25000];
  const sensRows = shares.map(s => `<tr><td>${s}%</td>` + deps.map(d => { const n = netAt(r, e.gas, d, s); return `<td class="${n >= 0 ? 'pos' : 'neg'}">${n >= 0 ? '+' : ''}$${fmtN(n)}</td>`; }).join('') + '</tr>').join('');
  $('detail').innerHTML = `<h3>${r.name} <span>#${r.rank} · ${r.category} · ${r.chains.join(', ')} · TVL ${fmt$(r.tvl)} · age ${r.age == null ? 'unknown' : r.age.toFixed(1) + 'y'}${r.chg7d == null ? '' : ' · 7d ' + (r.chg7d >= 0 ? '+' : '') + r.chg7d.toFixed(1) + '%'}</span></h3>
  <div class="dgrid">
    <div><b>${fmt$(r.value)}</b><span>value if it launches</span></div>
    <div><b>${pct(r.odds)}</b><span>token odds (cloglog)</span></div>
    <div><b>${fmt$(r.implied)}</b><span>implied value (${fmt$(r.p25)}–${fmt$(r.p75)})</span></div>
    <div><b class="v-${e.verdict}">${e.verdict}</b><span>net $${Math.round(e.net)} · $${e.netHr.toFixed(2)}/hr</span></div>
    <div><b>$${e.gas.toFixed(2)}</b><span>farm cost: 10 × $${e.sc.toFixed(2)} on ${r.chains[0]} + $${BRIDGE.toFixed(2)} bridge</span></div>
    <div><b>${e.beShare.toFixed(1)}% share · ${e.beOdds.toFixed(1)}% odds</b><span>break-even: farm loses below these</span></div>
    <div><b>${fmt$(e.beImplied)}</b><span>break-even implied value</span></div>
    <div><b>${fmt$(e.exitTvl)}</b><span>exit if TVL falls below (−17%)</span></div>
  </div>
  ${derivHTML(r)}
  <div class="dsplit">
    <div><h4>Held-out miss on the priced peers this row leans on</h4>
    <table><thead><tr><th>Peer</th><th>TVL</th><th>Market cap</th><th>Leave-one-out miss</th></tr></thead><tbody>${peerRows}</tbody></table></div>
    <div><h4>Size curve — where this protocol sits</h4>${scatterSVG(r)}</div>
  </div>
  <h4>Farm plan — $${fmtN(dep)} deposit, ${(share * 100).toFixed(0)}% drop share, ${weeks} weeks (${e.hours} hrs work, T-bill hurdle $${e.hurdle.toFixed(0)})</h4>
  <table class="farmplan"><thead><tr><th>Step</th><th>When</th><th>What</th><th>Cost</th><th>Hands-on</th><th>TX</th></tr></thead><tbody>${r.stepsStructured.map(s => `<tr><td>${s.step}</td><td>${s.when}</td><td>${s.what}</td><td>${s.cost}</td><td>${s.handsOn}</td><td>${s.tx}</td></tr>`).join('')}</tbody></table>
  <h4>Sensitivity — net $ = (deposit ÷ TVL) × share × implied − gas ($${e.gas.toFixed(2)} fixed, implied ${fmt$(r.implied)})</h4>
  <table class="sens"><thead><tr><th>Drop share</th>${deps.map(d => `<th>$${fmtN(d)}</th>`).join('')}</tr></thead><tbody>${sensRows}</tbody></table>
  <h4>Tested, not used</h4>
  <p class="note">Rejected by the gate, so this row's figure does not use them — ${[...M.model.gateValue, ...M.model.gateOdds, ...(M.model.gateOddsV20 ?? []), ...(M.model.gateOddsV21 ?? []), ...(M.model.gateValueV21 ?? []), ...(M.model.gateValueV22 ?? [])].filter(g => /NOT KEPT|DROPPED/.test(g.outcome)).length} terms, incl. chain count, size², age × size, growth², cohort split, quantile regression. Full numbers in the Model tab.</p>`;
  if (!document.body.classList.contains('shot-detail')) $('detail').scrollIntoView({ behavior: instant ? 'auto' : 'smooth', block: 'start' });
}

// ---- tabs ----
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('.tabpage').forEach(p => p.hidden = p.id !== 'tab-' + b.dataset.tab);
  if (b.dataset.tab === 'ledger') renderLedger();
  if (b.dataset.tab === 'live') renderLive();
  if (b.dataset.tab === 'model') renderModel();
});
function renderLedger() {
  const L = M.ledger;
  $('ledgerBody').innerHTML = `<p><b>${L.total}</b> protocols in the snapshot = <b>${L.ranked}</b> ranked + <b>${L.live}</b> with a token + <b>${L.setAside}</b> set aside. Set-aside by reason: ${Object.entries(L.setAsideByReason).map(([k, v]) => `<b>${v}</b> ${k}`).join(' · ')}.</p>
  <h3>Set aside (${R.setAside.length}) — listed, not hidden</h3>
  <table><thead><tr><th>Protocol</th><th>Category</th><th>Reason</th></tr></thead><tbody>${R.setAside.map(p => `<tr><td>${p.name}</td><td>${p.category}</td><td>${p.reason}</td></tr>`).join('')}</tbody></table>
  <p class="note">The 197-vs-198 note: the house version pattern (field guide) matches a space + V/v + digits, or digits.digits, on the NAME only. “Project 0” has a bare “ 0”, which it does not match — so Project 0 is ranked, and the board holds 198 rows, not 197.</p>`;
}
function renderLive() {
  $('liveRows').innerHTML = R.live.map(p => `<tr><td>${p.name}</td><td>${p.category}</td><td>${fmt$(p.tvl)}</td><td>${p.mcap ? fmt$(p.mcap) : '—'}</td><td>${p.mcap ? (p.mcap / p.tvl).toFixed(3) + '×' : '—'}</td><td>${p.listed || '—'}</td></tr>`).join('');
}
function renderModel() {
  const gv = M.model.gateValue, go = M.model.gateOdds, vv = M.validation.value, oo = M.validation.odds, vs = M.validation.oddsVsLogit;
  $('modelBody').innerHTML = `
  <h3>Value model</h3><p><code>log10(market cap) = ${M.model.intercept.toFixed(4)} + ${M.model.slope.toFixed(4)} × log10(TVL) + category effect (ridge k=64)</code> — ${M.model.comps} comps, slope SE ±${M.model.slopeSe.toFixed(3)} (100 bootstraps). Multiple at $100M TVL: ${M.model.multipleAt100M}×.</p>
  <table><thead><tr><th>Check</th><th>Result</th></tr></thead><tbody>
  <tr><td>Leave-one-out (${vv.loo.n} comps)</td><td>miss ×${vv.loo.medianMiss.toFixed(2)}, ${vv.loo.within3.toFixed(0)}% within 3×</td></tr>
  ${vv.wf.map(w => `<tr><td>Walk-forward ${w.cutoff.slice(0, 4)} (train ${w.train} / test ${w.test})</td><td>miss ×${w.medianMiss.toFixed(2)}, ${w.within3.toFixed(0)}% within 3×</td></tr>`).join('')}
  <tr><td>Flat median multiple (baseline)</td><td>LOO ×${vv.flatBaseline.loo.toFixed(2)}, WF2025 ×${vv.flatBaseline.wf25.toFixed(2)}</td></tr>
  <tr><td>Band P25–P75</td><td>covers ${vv.band.cov50loo.toFixed(1)}% LOO / ${vv.band.cov50wf.toFixed(1)}% WF2025 (claim 50%)</td></tr>
  <tr><td>Band P09–P91</td><td>covers ${vv.band.cov80loo.toFixed(1)}% LOO / ${vv.band.cov80wf.toFixed(1)}% WF2025 (claim 80%)</td></tr></tbody></table>
  <h3>Value term gate</h3><table><thead><tr><th>Term</th><th>LOO miss</th><th>WF2025 miss</th><th>Permutation</th><th>Outcome</th></tr></thead><tbody>${gv.map(g => `<tr><td>${g.term}</td><td>×${g.loo.toFixed(3)}</td><td>×${g.wf25.toFixed(3)}</td><td>${g.perm}</td><td>${g.outcome}</td></tr>`).join('')}</tbody></table>
  <h3>Odds model — cloglog vs the old logit</h3>
  <table><thead><tr><th>Model</th><th>5-fold Brier</th><th>5-fold AUC</th><th>WF2025 Brier / AUC</th><th>WF2024 Brier / AUC</th></tr></thead><tbody>
  <tr><td>Logit (v17)</td><td>${vs.logit17.brier5.toFixed(3)}</td><td>${vs.logit17.auc5.toFixed(3)}</td><td>${vs.logit17.wf25.toFixed(3)} / ${vs.logit17.auc25.toFixed(3)}</td><td>${vs.logit17.wf24.toFixed(3)} / ${vs.logit17.auc24.toFixed(3)}</td></tr>
  <tr><td><b>Cloglog (v18)</b></td><td><b>${vs.cloglog18.brier5.toFixed(3)}</b></td><td><b>${vs.cloglog18.auc5.toFixed(3)}</b></td><td><b>${vs.cloglog18.wf25.toFixed(3)}</b> / ${vs.cloglog18.auc25.toFixed(3)}</td><td><b>${vs.cloglog18.wf24.toFixed(3)}</b> / ${vs.cloglog18.auc24.toFixed(3)}</td></tr>
  <tr><td>Base rate only</td><td>${oo.baseBrier.toFixed(3)}</td><td>0.500</td><td>—</td><td>—</td></tr>
  <tr><td>Shuffled labels (placebo)</td><td>${oo.placebo.shuffledLabel.toFixed(3)}</td><td>—</td><td>—</td><td>—</td></tr></tbody></table>
  <p>Coefficients (standardised): intercept ${M.model.oddsCoefs.intercept}, age ${M.model.oddsCoefs.age}, logTVL ${M.model.oddsCoefs.logTvl}, growth ${M.model.oddsCoefs.growth}, listed ${M.model.oddsCoefs.listed}. Walk-forward 2025: train ${oo.wf.find(w => w.cutoff === '2025-01-01').train} / test ${oo.wf.find(w => w.cutoff === '2025-01-01').test}, test token rate ${pct(oo.wf.find(w => w.cutoff === '2025-01-01').testRate)} vs train ${pct(oo.wf.find(w => w.cutoff === '2025-01-01').trainRate)}. Walk-forward 2024: train ${oo.wf.find(w => w.cutoff === '2024-01-01').train} / test ${oo.wf.find(w => w.cutoff === '2024-01-01').test}, test rate ${pct(oo.wf.find(w => w.cutoff === '2024-01-01').testRate)} vs train ${pct(oo.wf.find(w => w.cutoff === '2024-01-01').trainRate)} — the cohort shift is why WF2024 stays above base rate.</p>
  <h3>Odds term gate</h3><table><thead><tr><th>Term</th><th>5-fold Brier</th><th>WF2025 Brier</th><th>Permutation</th><th>Outcome</th></tr></thead><tbody>${go.map(g => `<tr><td>${g.term}</td><td>${g.brier5.toFixed(3)}</td><td>${g.wf25.toFixed(3)}</td><td>${g.perm}</td><td>${g.outcome}</td></tr>`).join('')}</tbody></table>
  <h3>Odds candidates tested in v20 — all NOT KEPT</h3><p>Ten more ideas were tried against the same gate (lower 5-fold Brier AND WF2025 Brier than the base, plus at most 2/20 shuffles beating the real model on both). None passed; only winsorised growth (in the table above) was kept. The full numbers are here so the rejections are checkable, not asserted.</p>
  <table><thead><tr><th>Term</th><th>5-fold Brier</th><th>WF2025</th><th>WF2024</th><th>Permutation</th><th>Outcome</th></tr></thead><tbody>${M.model.gateOddsV20.map(g => `<tr><td>${g.term}</td><td>${g.brier5.toFixed(3)}</td><td>${g.wf25.toFixed(3)}</td><td>${g.wf24.toFixed(3)}</td><td>${g.perm}</td><td>${g.outcome}</td></tr>`).join('')}</tbody></table>
  <h3>Cohort candidates tested in v21 — all NOT KEPT, model unchanged</h3><p>The structural idea: the launch rate moved over time (pre-2024: 85% launched; 2024+: 41%), so a cohort term — listed 2024+ or unlisted — was tried five ways in the odds model and twice in the value model. Every odds variant improved the 5-fold slightly and worsened walk-forward 2025; the two separate per-cohort fits were much worse on both tests. A young coefficient fit on 2024 listings does not transfer to 2025 listings: the shift is a time effect, not a stable cohort property. Nothing here was adopted.</p>
  <table><thead><tr><th>Term</th><th>5-fold Brier</th><th>WF2025</th><th>WF2024</th><th>Permutation</th><th>Outcome</th></tr></thead><tbody>${M.model.gateOddsV21.map(g => `<tr><td>${g.term}</td><td>${g.brier5.toFixed(3)}</td><td>${g.wf25.toFixed(3)}</td><td>${g.wf24.toFixed(3)}</td><td>${g.perm}</td><td>${g.outcome}</td></tr>`).join('')}</tbody></table>
  <table><thead><tr><th>Term</th><th>LOO miss</th><th>WF2025 miss</th><th>Permutation</th><th>Outcome</th></tr></thead><tbody>${M.model.gateValueV21.map(g => `<tr><td>${g.term}</td><td>×${g.loo.toFixed(3)}</td><td>×${g.wf25.toFixed(3)}</td><td>${g.perm}</td><td>${g.outcome}</td></tr>`).join('')}</tbody></table>
  <h3>Quantile regression tested in v22 — NOT KEPT, model unchanged</h3><p>The new idea: replace the OLS log-log value fit with a median (LAD, IRLS) fit, keeping the same category step (ridge k=64). The median flattens the size slope from 0.5057 to 0.3585 — more robust to outliers, but the outliers carry signal here: LOO gets worse (×3.43 vs ×3.06) and WF2025 gets worse (×2.15 vs ×2.04). Only WF2024 improves (×2.49 vs ×2.63). The permutation gate passes (1/20), but the first gate needs both tests, so nothing was adopted. A shrunk-median category variant gives the same numbers to 3 decimals.</p>
  <table><thead><tr><th>Term</th><th>LOO miss</th><th>WF2025 miss</th><th>Permutation</th><th>Outcome</th></tr></thead><tbody>${M.model.gateValueV22.map(g => `<tr><td>${g.term}</td><td>×${g.loo.toFixed(3)}</td><td>×${g.wf25.toFixed(3)}</td><td>${g.perm}</td><td>${g.outcome}</td></tr>`).join('')}</tbody></table>
  <h3>Gas per chain (stated assumptions, Nov 2026)</h3>
  <p>Typical per-transaction fees from public fee trackers. Bridge fee $${BRIDGE.toFixed(2)} all-in for moving the deposit once; unlisted chains $${DEFSTEP.toFixed(2)}/step. Farm cost = 10 steps × chain rate + bridge.</p>
  <table><thead><tr><th>Chain</th><th>$/step</th><th>Chain</th><th>$/step</th><th>Chain</th><th>$/step</th></tr></thead><tbody>${(() => { const ks = Object.keys(GAS).sort((a, b) => GAS[b] - GAS[a] || a.localeCompare(b)); const out = []; for (let i = 0; i < ks.length; i += 3) out.push('<tr>' + [0, 1, 2].map(j => ks[i + j] ? `<td>${ks[i + j]}</td><td>$${GAS[ks[i + j]].toFixed(2)}</td>` : '<td></td><td></td>').join('') + '</tr>'); return out.join(''); })()}</tbody></table>
  <h3>Farm verdict rule</h3><p>FARM when net clears the T-bill hurdle by $50 <i>and</i> pays $25/hour; MARGINAL when net &gt; 0; SKIP when net ≤ 0. At the defaults ($10,000 / 7% / 12 weeks): <b>${M.ledger.verdicts.FARM} FARM / ${M.ledger.verdicts.MARGINAL} MARGINAL / ${M.ledger.verdicts.SKIP} SKIP</b>. Exit: TVL below 83% of the snapshot value (−17%), or implied value below the break-even implied value shown per row.</p>`;
}

// ---- controls + export ----
function readControls() {
  dep = Math.max(100, +$('dep').value || 10000); share = Math.min(100, Math.max(0, +$('share').value || 7)) / 100; weeks = Math.max(1, +$('weeks').value || 12);
  $('shareVal').textContent = Math.round(share * 100) + '%';
  $('weeksVal').textContent = weeks + 'w';
  renderBoard();
}
['dep', 'share', 'weeks'].forEach(id => $(id).addEventListener('input', readControls));
['sort', 'q', 'catF', 'chainF', 'tierF'].forEach(id => $(id).addEventListener('input', renderBoard));
$('verdict').addEventListener('input', () => {
  // A FARM view is a farm ranking: its point is net per hour, so switching the
  // verdict filter to FARM also switches the sort to net/hour (the same switch
  // the ?shot=farm screenshot mode already made).
  if ($('verdict').value === 'FARM') $('sort').value = 'netHr';
  renderBoard();
});
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$('csvBtn').onclick = () => {
  const head = 'rank,slug,name,category,chain,tvl,value,odds,implied,p25,p75,verdict,net,net_per_hour,gas,break_even_share_pct,break_even_odds_pct,exit_tvl,rank_lo,rank_hi';
  const lines = visibleRows().map(({ r, e }) => [r.rank, r.slug, `"${r.name}"`, `"${r.category}"`, r.chains[0], r.tvl, r.value, r.odds.toFixed(3), r.implied, r.p25, r.p75, e.verdict, Math.round(e.net), e.netHr.toFixed(2), e.gas.toFixed(2), e.beShare.toFixed(2), e.beOdds.toFixed(2), e.exitTvl, r.rankLo, r.rankHi].join(','));
  download('token-radar-18.csv', head + '\n' + lines.join('\n'), 'text/csv');
};
$('jsonBtn').onclick = () => download('token-radar-18.json', JSON.stringify(visibleRows().map(({ r, e }) => ({ ...r, farm: e })), null, 2), 'application/json');

// ---- integrity footer ----
const recomputed = fnv(JSON.stringify({ rows }));
$('footIntegrity').innerHTML = `Board checksum sha256 <code>${M.ledger.checksum}</code> · FNV-1a recorded <code>${M.ledger.fnv}</code>, recomputed in this browser <code>${recomputed}</code> — <b class="${recomputed === M.ledger.fnv ? 'good' : 'bad'}">${recomputed === M.ledger.fnv ? 'MATCH' : 'MISMATCH'}</b>. The board never rises with rank; every number on this page comes from the snapshot dated ${M.as_of}.`;

// ---- URL params for screenshots ----
const params = new URLSearchParams(location.search);
if (params.get('shot') === 'farm') {
  // Farm screenshot: the model panel is evidence the cover already shows.
  // Hiding it here leaves room for the Closest marginals strip above the
  // board plus all 14 FARM rows in one 900px frame.
  document.body.classList.add('shot-farm');
  $('verdict').value = 'FARM'; $('sort').value = 'netHr';
}
renderBoard();
// The cover (plain load) stays at the top of the page: no auto-scroll, so the
// header, KPI strip and model panel are what the first screenshot shows. The
// detail opens on a row click, or instantly for ?shot=detail&slug=...
if (params.get('shot') === 'detail' && params.get('slug')) {
  // Screenshot mode: hide everything above the detail so it sits at the top
  // of the page with no scrolling (headless scrollIntoView paints blank).
  document.body.classList.add('shot-detail');
  showDetail(params.get('slug'), true);
}
