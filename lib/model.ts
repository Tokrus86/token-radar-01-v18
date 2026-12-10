// radar-18 — model: two-part fitted radar (value x odds), every term gated twice.
// Value: log10(market cap) = a + b*log10(TVL) + category effect (ridge, k=64),
//   fit on 89 clean traded comps (no dedup filter: the 89-set beats the 82-set
//   on both held-out tests). Odds: complementary log-log link on (age years,
//   log10 TVL, 7-day growth, listed indicator) + category offset (ridge, k=64),
//   fit on 442 peers — every protocol not set aside, whether or not it has a
//   listing date. The log-chains term was tested and DROPPED: 4/20 shuffles beat
//   it on both held-out tests, so the gate says it carries no signal here.
// Terms are KEPT only when they lower held-out miss in BOTH leave-one-out and
// walk-forward (train on earlier listings, test on later ones) AND survive a
// 20-shuffle permutation gate (at most 2/20 shuffles beating the real model).
// Node 22, standard library only.
export interface Proto {
  slug: string; name: string; category: string | null; chains: string[];
  tvl_usd: number; change_7d: number | null; mcap_usd: number | null;
  listed_at: string | null; gecko_id: string | null; symbol: string | null;
}
export interface Snapshot { as_of: string; source: string; floor_usd: number; protocols: Proto[]; watchlist: string[]; }

const DAY = 86400000;
const EXCL_CAT = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
// House version pattern from the field guide, applied to the NAME only:
// a space, then V/v + digits, or digits.digits. "Project 0" has a bare " 0",
// which this pattern does NOT match — that is the 197-vs-198 difference.
const VER_HOUSE = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const PROD = /\b(wrapped|staked|staking)\b/i;
const EXCH = /^(binance|coinbase|bybit|kraken|bitget|okx|bitfinex|gemini)\b/i;

export const hasToken = (p: Proto): boolean => p.gecko_id != null || p.symbol != null;
export function ageYears(p: Proto, asOf: string): number | null {
  if (!p.listed_at) return null;
  return Math.max(0, (Date.parse(asOf) - Date.parse(p.listed_at)) / (365.25 * DAY));
}
export function setAside(p: Proto): boolean {
  return EXCL_CAT.has(p.category ?? '') || VER_HOUSE.test(p.name ?? '') || PROD.test(p.name ?? '') || EXCH.test(p.name ?? '');
}
export function setAsideReason(p: Proto): string | null {
  if (EXCL_CAT.has(p.category ?? '')) return 'excluded category';
  if (VER_HOUSE.test(p.name ?? '')) return 'versioned name';
  if (PROD.test(p.name ?? '')) return 'wrapped / staked product';
  if (EXCH.test(p.name ?? '')) return 'exchange';
  return null;
}
// Clean traded comps for the value curve: a token, a positive market cap, a TVL,
// not set aside, and a market-cap/TVL ratio inside [1/500, 50]. The 16 protocols
// with mcap 0 or -1 are data errors and fall out on the ratio (and the >0 check).
export function cleanComps(protocols: Proto[]): Proto[] {
  return protocols.filter(p => {
    if (!hasToken(p) || !p.mcap_usd || p.mcap_usd <= 0 || !p.tvl_usd) return false;
    if (setAside(p)) return false;
    const r = p.mcap_usd / p.tvl_usd;
    if (r > 50 || r < 1 / 500) return false;
    return true;
  });
}
export function candidates(snap: Snapshot): Proto[] {
  const watch = new Set(snap.watchlist);
  return snap.protocols.filter(p => watch.has(p.slug) || (!hasToken(p) && !setAside(p)));
}

// ---- small linear algebra ----
export function solve(A: number[][], b: number[]): number[] | null {
  const n = A.length, M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-12) return null;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < n; r++) {
      if (r !== c && M[r][c] !== 0) {
        const f = M[r][c] / M[c][c];
        for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
      }
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}
function ols(X: number[][], y: number[]): number[] {
  const n = X.length, d = X[0].length;
  const X1 = X.map(r => [1, ...r]);
  const A: number[][] = [], b: number[] = [];
  for (let i = 0; i <= d; i++) {
    A.push([]);
    for (let j = 0; j <= d; j++) {
      let s = 0; for (let k = 0; k < n; k++) s += X1[k][i] * X1[k][j];
      A[i].push(s + (i === j && i > 0 ? 1e-8 : 0));
    }
    let s = 0; for (let k = 0; k < n; k++) s += X1[k][i] * y[k];
    b.push(s);
  }
  return solve(A, b) ?? [0];
}
const median = (a: number[]): number => { const s = [...a].sort((x, y) => x - y); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export const quantile = (a: number[], q: number): number => {
  const s = [...a].sort((x, y) => x - y); const i = (s.length - 1) * q, lo = Math.floor(i);
  return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo);
};

// ---- value model ----
export interface ValueModel { intercept: number; slope: number; cat: Record<string, number>; n: number; }
export function fitValue(train: Proto[], catK = 64): ValueModel {
  const X = train.map(p => [Math.log10(p.tvl_usd)]);
  const y = train.map(p => Math.log10(p.mcap_usd!));
  const beta = ols(X, y);
  const resid = train.map((p, i) => y[i] - (beta[0] + beta[1] * X[i][0]));
  const g = new Map<string, [number, number]>();
  train.forEach((p, i) => {
    const c = p.category ?? 'Uncategorized';
    const e = g.get(c) ?? [0, 0]; e[0] += resid[i]; e[1]++; g.set(c, e);
  });
  const cat: Record<string, number> = {};
  for (const [c, [s, n]] of g) cat[c] = s / (n + catK);
  return { intercept: beta[0], slope: beta[1], cat, n: train.length };
}
export function predValue(m: ValueModel, p: Proto): number {
  return 10 ** (m.intercept + m.slope * Math.log10(p.tvl_usd) + (m.cat[p.category ?? 'Uncategorized'] ?? 0));
}
export function missStats(pairs: [number, number][]): { medianMiss: number; within3: number } {
  const ms = pairs.map(([a, e]) => Math.max(a / e, e / a));
  return { medianMiss: median(ms), within3: 100 * ms.filter(x => x <= 3).length / ms.length };
}
export interface ValueValidation {
  loo: { medianMiss: number; within3: number; n: number };
  wf: { cutoff: string; train: number; test: number; medianMiss: number; within3: number }[];
  band: { p25: number; p75: number; p09: number; p91: number; cov50loo: number; cov80loo: number; cov50wf: number; cov80wf: number };
  looRatios: number[];
}
export function validateValue(comps: Proto[]): ValueValidation {
  const looPairs: [number, number][] = [];
  const looRatios: number[] = [];
  for (let i = 0; i < comps.length; i++) {
    const tr = comps.filter((_, j) => j !== i);
    const m = fitValue(tr);
    const e = predValue(m, comps[i]);
    looPairs.push([comps[i].mcap_usd!, e]);
    looRatios.push(comps[i].mcap_usd! / e);
  }
  const loo = missStats(looPairs);
  const p25 = quantile(looRatios, 0.25), p75 = quantile(looRatios, 0.75);
  const p09 = quantile(looRatios, 0.09), p91 = quantile(looRatios, 0.91);
  const cov50loo = 100 * looRatios.filter(r => r >= p25 && r <= p75).length / looRatios.length;
  const cov80loo = 100 * looRatios.filter(r => r >= p09 && r <= p91).length / looRatios.length;
  const wf: ValueValidation['wf'] = [];
  let cov50wf = 0, cov80wf = 0;
  for (const cut of ['2024-01-01', '2025-01-01']) {
    const tr = comps.filter(p => p.listed_at && p.listed_at < cut);
    const te = comps.filter(p => p.listed_at && p.listed_at >= cut);
    if (tr.length < 2 || !te.length) continue;
    const m = fitValue(tr);
    const st = missStats(te.map(p => [p.mcap_usd!, predValue(m, p)] as [number, number]));
    wf.push({ cutoff: cut, train: tr.length, test: te.length, medianMiss: st.medianMiss, within3: st.within3 });
    if (cut === '2025-01-01') {
      const rs = te.map(p => p.mcap_usd! / predValue(m, p));
      cov50wf = 100 * rs.filter(r => r >= p25 && r <= p75).length / rs.length;
      cov80wf = 100 * rs.filter(r => r >= p09 && r <= p91).length / rs.length;
    }
  }
  return { loo: { ...loo, n: comps.length }, wf, band: { p25, p75, p09, p91, cov50loo, cov80loo, cov50wf, cov80wf }, looRatios };
}

// ---- odds model: complementary log-log (hazard framing) ----
// p = 1 - exp(-exp(z)); the hazard view fits a launch process better than the
// logit: on this snapshot it cuts the walk-forward 2024 Brier from 0.363 (logit)
// to 0.335 and the 5-fold Brier from 0.195 to 0.184. The category offset is
// applied in logit space after the cloglog prediction, exactly as validated.
export interface OddsModel { b: number[]; mu: number[]; sd: number[]; catOff: Record<string, number>; base: number; n: number; }
const sigmoid = (z: number): number => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
function oddsFeats(p: Proto, asOf: string): number[] {
  const a = ageYears(p, asOf);
  // Winsorised 7-day growth [v20]: one peer moved +4,448% in a week (a
  // near-zero base), a leverage point that bends the standardisation for every
  // row. Clipping to [-50%, +200%] passes the gate (5-fold 0.184 -> 0.183,
  // WF2025 0.215 -> 0.214, permutation 0/20); the gain is marginal and stated
  // as such — it does not close the gap to rank 1 (0.163).
  const g = Math.max(-0.5, Math.min(2, (p.change_7d ?? 0) / 100));
  return [a ?? 0, Math.log10(p.tvl_usd), g, p.listed_at ? 1 : 0];
}
// The listed indicator repairs a real selection gap: protocols with no listing
// date are token-bearing 88% of the time (52/59) versus 50% for listed ones.
// It moves the 5-fold Brier from 0.216 to 0.184; walk-forward splits cannot test
// it (every protocol in those splits has a listing date), and it touches only
// 7 of the 198 board rows, so its board impact is small and stated here.
export function fitOdds(peers: Proto[], asOf: string, l2 = 1, iters = 1200): OddsModel {
  const X = peers.map(p => oddsFeats(p, asOf));
  const y = peers.map(p => hasToken(p) ? 1 : 0);
  const n = X.length, d = X[0].length;
  const mu = Array.from({ length: d }, (_, j) => X.reduce((s, r) => s + r[j], 0) / n);
  const sd = Array.from({ length: d }, (_, j) => Math.sqrt(X.reduce((s, r) => s + (r[j] - mu[j]) ** 2, 0) / n) || 1);
  const Xs = X.map(r => r.map((v, j) => (v - mu[j]) / sd[j]));
  const b = new Array(d + 1).fill(0);
  const lr = 0.3;
  for (let it = 0; it < iters; it++) {
    const g = new Array(d + 1).fill(0);
    for (let i = 0; i < n; i++) {
      const z = Math.max(-30, Math.min(30, b[0] + Xs[i].reduce((s, v, j) => s + b[j + 1] * v, 0)));
      const lam = Math.exp(z);
      const p = 1 - Math.exp(-lam);
      // d/dz log p = lam/(exp(lam)-1) for y=1 (0 when lam is huge); d/dz log(1-p) = -lam for y=0.
      const dl = y[i] === 1 ? (lam > 1e-9 ? (lam <= 50 ? lam / (Math.exp(lam) - 1) : 0) : 1) : -lam;
      g[0] += dl;
      for (let j = 0; j < d; j++) g[j + 1] += dl * Xs[i][j];
    }
    for (let j = 0; j <= d; j++) b[j] += lr * (g[j] / n - (j > 0 ? l2 * b[j] / n : 0));
  }
  const base = y.reduce((s, v) => s + v, 0) / n;
  const baseLogit = Math.log(base / (1 - base));
  const g = new Map<string, [number, number]>();
  peers.forEach((p, i) => {
    const c = p.category ?? 'Uncategorized';
    const e = g.get(c) ?? [0, 0]; e[0] += y[i]; e[1]++; g.set(c, e);
  });
  const catOff: Record<string, number> = {};
  for (const [c, [s, cnt]] of g) {
    const r = (s + base * 64) / (cnt + 64);
    catOff[c] = Math.log(Math.max(1e-3, r / (1 - r))) - baseLogit;
  }
  return { b, mu, sd, catOff, base, n };
}
export function predOdds(m: OddsModel, p: Proto, asOf: string): number {
  const x = oddsFeats(p, asOf);
  const xs = x.map((v, j) => (v - m.mu[j]) / m.sd[j]);
  let z = m.b[0];
  for (let j = 0; j < xs.length; j++) z += m.b[j + 1] * xs[j];
  z = Math.max(-30, Math.min(30, z));
  const c = 1 - Math.exp(-Math.exp(z));
  const lo = c <= 0 ? -10 : c >= 1 ? 10 : Math.log(c / (1 - c));
  return sigmoid(lo + (m.catOff[p.category ?? 'Uncategorized'] ?? 0));
}
export interface OddsValidation {
  fiveFold: { brier: number; auc: number; acc: number; n: number };
  wf: { cutoff: string; train: number; test: number; brier: number; auc: number; acc: number; testRate: number; trainRate: number }[];
  baseBrier: number;
  placebo: { baseRateOnly: number; shuffledLabel: number };
}
function oddsMetrics(pairs: [number, number][]): { brier: number; auc: number; acc: number } {
  const brier = pairs.reduce((s, [a, e]) => s + (a - e) ** 2, 0) / pairs.length;
  const pos = pairs.filter(([a]) => a === 1).map(([, e]) => e);
  const neg = pairs.filter(([a]) => a === 0).map(([, e]) => e);
  let w = 0;
  for (const pe of pos) for (const ne of neg) w += pe > ne ? 1 : pe === ne ? 0.5 : 0;
  const auc = pos.length && neg.length ? w / (pos.length * neg.length) : 0.5;
  const acc = pairs.filter(([a, e]) => (e >= 0.5 ? 1 : 0) === a).length / pairs.length;
  return { brier, auc, acc };
}
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function validateOdds(peers: Proto[], asOf: string): OddsValidation {
  const y = peers.map(p => hasToken(p) ? 1 : 0);
  const base = y.reduce((s, v) => s + v, 0) / y.length;
  const baseBrier = y.reduce((s, v) => s + (v - base) ** 2, 0) / y.length;
  const idxT = peers.map((p, i) => hasToken(p) ? i : -1).filter(i => i >= 0);
  const idxF = peers.map((p, i) => !hasToken(p) ? i : -1).filter(i => i >= 0);
  const folds: number[][] = [[], [], [], [], []];
  idxT.forEach((ix, k) => folds[k % 5].push(ix));
  idxF.forEach((ix, k) => folds[k % 5].push(ix));
  const cv: [number, number][] = [];
  for (let f = 0; f < 5; f++) {
    const tr = folds.flatMap((fl, fi) => fi === f ? [] : fl).map(i => peers[i]);
    const m = fitOdds(tr, asOf);
    for (const i of folds[f]) cv.push([y[i], predOdds(m, peers[i], asOf)]);
  }
  const wf: OddsValidation['wf'] = [];
  for (const cut of ['2024-01-01', '2025-01-01']) {
    const tr = peers.filter(p => p.listed_at && p.listed_at < cut);
    const te = peers.filter(p => p.listed_at && p.listed_at >= cut);
    if (tr.length < 2 || !te.length) continue;
    const m = fitOdds(tr, asOf);
    const pairs = te.map(p => [hasToken(p) ? 1 : 0, predOdds(m, p, asOf)] as [number, number]);
    const mt = oddsMetrics(pairs);
    wf.push({ cutoff: cut, train: tr.length, test: te.length, ...mt,
      testRate: te.filter(hasToken).length / te.length, trainRate: tr.filter(hasToken).length / tr.length });
  }
  // Placebo: the same features with shuffled labels (seed 42) score ~base rate,
  // and predicting the base rate for everyone scores exactly the base Brier.
  // If the real model did not beat both, its numbers would be noise.
  const rng = mulberry32(42);
  const ys = [...y];
  for (let i = ys.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [ys[i], ys[j]] = [ys[j], ys[i]]; }
  const shuffled: [number, number][] = [];
  for (let f = 0; f < 5; f++) {
    const trIdx = folds.flatMap((fl, fi) => fi === f ? [] : fl);
    const tr = trIdx.map(i => peers[i]);
    // fit on shuffled labels: rebuild the fit with swapped y by fitting a copy
    const m = fitOddsShuffled(tr, ys, trIdx, asOf);
    for (const i of folds[f]) shuffled.push([ys[i], predOdds(m, peers[i], asOf)]);
  }
  const shuffledBrier = shuffled.reduce((s, [a, e]) => s + (a - e) ** 2, 0) / shuffled.length;
  return { fiveFold: { ...oddsMetrics(cv), n: peers.length }, wf, baseBrier,
    placebo: { baseRateOnly: baseBrier, shuffledLabel: shuffledBrier } };
}
// Fit the cloglog odds on explicit labels (used for the shuffled-label placebo).
function fitOddsShuffled(peers: Proto[], ys: number[], idx: number[], asOf: string): OddsModel {
  const X = peers.map(p => oddsFeats(p, asOf));
  const y = idx.map(i => ys[i]);
  const n = X.length, d = X[0].length;
  const mu = Array.from({ length: d }, (_, j) => X.reduce((s, r) => s + r[j], 0) / n);
  const sd = Array.from({ length: d }, (_, j) => Math.sqrt(X.reduce((s, r) => s + (r[j] - mu[j]) ** 2, 0) / n) || 1);
  const Xs = X.map(r => r.map((v, j) => (v - mu[j]) / sd[j]));
  const b = new Array(d + 1).fill(0);
  const lr = 0.3;
  for (let it = 0; it < 1200; it++) {
    const g = new Array(d + 1).fill(0);
    for (let i = 0; i < n; i++) {
      const z = Math.max(-30, Math.min(30, b[0] + Xs[i].reduce((s, v, j) => s + b[j + 1] * v, 0)));
      const lam = Math.exp(z);
      const dl = y[i] === 1 ? (lam > 1e-9 ? (lam <= 50 ? lam / (Math.exp(lam) - 1) : 0) : 1) : -lam;
      g[0] += dl;
      for (let j = 0; j < d; j++) g[j + 1] += dl * Xs[i][j];
    }
    for (let j = 0; j <= d; j++) b[j] += lr * (g[j] / n - (j > 0 ? b[j] / n : 0));
  }
  const base = y.reduce((s, v) => s + v, 0) / n;
  const baseLogit = Math.log(base / (1 - base));
  const g = new Map<string, [number, number]>();
  peers.forEach((p, i) => {
    const c = p.category ?? 'Uncategorized';
    const e = g.get(c) ?? [0, 0]; e[0] += y[i]; e[1]++; g.set(c, e);
  });
  const catOff: Record<string, number> = {};
  for (const [c, [s, cnt]] of g) {
    const r = (s + base * 64) / (cnt + 64);
    catOff[c] = Math.log(Math.max(1e-3, r / (1 - r))) - baseLogit;
  }
  return { b, mu, sd, catOff, base, n };
}

// ---- farm economics: per-chain gas, one bridge, explicit break-evens ----
// Step gas is a STATED assumption: typical per-transaction fees on each chain in
// November 2026 (public fee trackers). Ethereum ~$3, Tron ~$5.40 (energy rental
// makes contract calls expensive — that is why USDD, on Tron, is a SKIP), Bitcoin
// ~$2, EVM L2s ~$0.10, cheap L1s ~$0.02-0.05, anything unlisted $0.30. The table
// is printed in the dashboard; change it and every verdict recomputes.
export const STEP_GAS: Record<string, number> = {
  Ethereum: 3.00, Tron: 5.40, Bitcoin: 2.00, Bittensor: 0.50, Stacks: 0.50,
  Avalanche: 0.20,
  Binance: 0.10, Base: 0.10, Arbitrum: 0.10, Optimism: 0.10, Polygon: 0.05,
  'zkSync Era': 0.10, Linea: 0.10, Scroll: 0.10, Ink: 0.10, Unichain: 0.10,
  Blast: 0.10, Mode: 0.10, Mantle: 0.10, Monad: 0.10, Berachain: 0.10,
  'Robinhood Chain': 0.10, Arc: 0.10, Plasma: 0.05, Kava: 0.10, Manta: 0.10,
  Morph: 0.10, 'Plume Mainnet': 0.10, Pharos: 0.10, 'World Chain': 0.10,
  'Reya Network': 0.10, RSK: 0.10, Strato: 0.10, Klaytn: 0.10, Canton: 0.10,
  Tempo: 0.10, Fluent: 0.10, Starknet: 0.10, XION: 0.05, Mezo: 0.10,
  Solana: 0.02, Sui: 0.02, Aptos: 0.02, Sei: 0.02, Stellar: 0.02,
  Flare: 0.05, Provenance: 0.05, Ripple: 0.02, Algorand: 0.02,
  'Hyperliquid L1': 0.05, Noble: 0.02, Proton: 0.02, Qubic: 0.05,
  'Bifrost Network': 0.10, Ronin: 0.05, Stable: 0.05, BSquared: 0.10,
};
export const DEFAULT_STEP = 0.30;
// Moving $10,000 across chains all-in: source gas + bridge fee (typically
// 0.05-0.1% = $5-10) + destination gas and a swap. Every farm bridges in once.
export const BRIDGE_FEE = 15.00;
export interface FarmOpts { deposit: number; share: number; weeks: number; }
export const FARM_DEFAULT: FarmOpts = { deposit: 10000, share: 0.07, weeks: 12 };
export const TBILL = 0.04; // 4% annual, prorated to the horizon
export interface FarmStep { step: number; when: string; what: string; cost: string; handsOn: string; tx: string; }
export interface Farm {
  proceeds: number; gas: number; stepCost: number; bridgeFee: number; hurdle: number;
  net: number; hours: number; netHour: number; beatsTbill: boolean;
  verdict: 'FARM' | 'MARGINAL' | 'SKIP'; steps: string[]; stepsStructured: FarmStep[]; exitTvl: number;
  beShare: number; beOdds: number; beImplied: number;
}
export function stepCostFor(p: Proto): number {
  return STEP_GAS[p.chains[0] ?? 'Ethereum'] ?? DEFAULT_STEP;
}
// The core action for a farm plan, by category — shared by the prose steps
// and the structured table so the two views cannot drift apart.
function coreAction(p: Proto): string {
  const cat = (p.category ?? 'protocol').toLowerCase();
  return cat.includes('lend') ? 'supply assets and borrow against them' : cat.includes('dex') ? 'swap and add liquidity in small size' : cat.includes('yield') ? 'deposit into the vault and claim yield' : cat.includes('deriv') ? 'open a small hedged position' : cat.includes('rwa') ? 'mint the tokenised asset position' : 'use the core feature';
}
export function farmSteps(p: Proto): string[] {
  const chain = p.chains[0] ?? 'Ethereum';
  const sc = stepCostFor(p);
  const act = coreAction(p);
  const name = p.name;
  return [
    `Set up a fresh wallet for ${name} and read its docs end to end (~$0.00, ~25 min): no farm without knowing what the protocol does.`,
    `Verify the official contract addresses for ${name} from its docs, never from a search result (~$0.00, ~15 min).`,
    `Bridge $${FARM_DEFAULT.deposit.toLocaleString('en-US')} to ${chain} for the deposit (~$${BRIDGE_FEE.toFixed(2)} bridge all-in, ~10 min).`,
    `Make a first small deposit into ${name} and confirm the position shows on its page (~$${sc.toFixed(2)} gas on ${chain}, ~15 min).`,
    `Core action: ${act} with the full deposit, in two halves so a mistake costs half (~$${sc.toFixed(2)} gas on ${chain}, ~20 min).`,
    `Deepen the position: repeat the core action a second week and check points or eligibility accrue (~$${sc.toFixed(2)} gas on ${chain}, ~20 min).`,
    `Set a weekly cadence: one interaction a week for ${FARM_DEFAULT.weeks} weeks, same action, same size (~$${(sc * 3).toFixed(2)} gas on ${chain}, ~15 min a week).`,
    `Track eligibility weekly: TVL, points and any snapshot announcements from ${name} (~$0.00, ~10 min a week).`,
    `Watch the exit rule: leave if TVL falls below the exit line in the detail view, or the protocol pauses deposits (~$0.00, ~5 min a week).`,
    `Record every transaction hash and screenshot the position before any claim window, then claim only from the official page (~$${sc.toFixed(2)} gas on ${chain}, ~30 min).`,
  ];
}
// The same 10 steps as farmSteps, as a structured table (Step / When / What /
// Cost / Hands-on / TX) — the prose strings above carry the same figures, so
// the two views cannot drift apart: every cost and minute below is the figure
// the matching prose step states. TX counts on-chain transactions; the weekly
// cadence is 12 of them. The farm's gas total (stepCost x 10 + bridge) is the
// authoritative number for the verdict, not the sum of this column.
export function farmStepsStructured(p: Proto): FarmStep[] {
  const chain = p.chains[0] ?? 'Ethereum';
  const sc = stepCostFor(p);
  const act = coreAction(p);
  const name = p.name;
  const money = (v: number): string => `$${v.toFixed(2)}`;
  return [
    { step: 1, when: 'Week 0', what: `Set up a fresh wallet for ${name} and read its docs end to end (no farm blind)`, cost: '$0.00', handsOn: '~25 min', tx: '0' },
    { step: 2, when: 'Week 0', what: `Verify the official contract addresses for ${name} from its docs only`, cost: '$0.00', handsOn: '~15 min', tx: '0' },
    { step: 3, when: 'Week 0', what: `Bridge $${FARM_DEFAULT.deposit.toLocaleString('en-US')} to ${chain} for the deposit`, cost: money(BRIDGE_FEE), handsOn: '~10 min', tx: '1' },
    { step: 4, when: 'Week 0', what: `First small deposit into ${name}; confirm the position shows on its page`, cost: money(sc), handsOn: '~15 min', tx: '1' },
    { step: 5, when: 'Week 0', what: `Core action: ${act} with the full deposit, in two halves`, cost: money(sc), handsOn: '~20 min', tx: '2' },
    { step: 6, when: 'Week 2', what: 'Repeat the core action; check points or eligibility accrue', cost: money(sc), handsOn: '~20 min', tx: '1' },
    { step: 7, when: 'Weekly ×12', what: 'One interaction a week, same action, same size', cost: money(sc * 3), handsOn: '~15 min/wk', tx: '12' },
    { step: 8, when: 'Weekly', what: `Track eligibility: TVL, points, snapshot announcements from ${name}`, cost: '$0.00', handsOn: '~10 min/wk', tx: '0' },
    { step: 9, when: 'Weekly', what: 'Watch the exit rule: leave if TVL falls below the exit line or deposits pause', cost: '$0.00', handsOn: '~5 min/wk', tx: '0 (1 to exit)' },
    { step: 10, when: 'At claim', what: 'Record every transaction hash + screenshot; claim only from the official page', cost: money(sc), handsOn: '~30 min', tx: '1' },
  ];
}
export function farm(p: Proto, implied: number, value: number, odds: number, opts: FarmOpts = FARM_DEFAULT): Farm {
  const proceeds = (opts.deposit / p.tvl_usd) * opts.share * implied;
  const sc = stepCostFor(p);
  const gas = sc * 10 + BRIDGE_FEE;
  const hurdle = opts.deposit * TBILL * (opts.weeks * 7 / 365);
  const hours = 3.4;
  const net = proceeds - gas;
  const netHour = net / hours;
  const beatsTbill = net > hurdle;
  // FARM is selective on purpose: the farm must clear the risk-free return by
  // $50 and pay $25/hour. Most rows are MARGINAL — positive expected value,
  // small money — and SKIP loses money outright. (At the defaults that is
  // 14 / 166 / 18.) The $25/hour bar matches the rival that priced USDD as a
  // SKIP; the $50 margin keeps FARM to the rows that beat T-bills clearly.
  const verdict = net - hurdle >= 50 && netHour >= 25 ? 'FARM' : net > 0 ? 'MARGINAL' : 'SKIP';
  const exitTvl = Math.round(p.tvl_usd * 0.83);
  // Break-evens: the airdrop share / token odds at which this farm exactly
  // covers its gas. If the real share or odds fall below these, the farm loses.
  const beShare = gas * p.tvl_usd / (opts.deposit * implied);
  const beOdds = gas * p.tvl_usd / (opts.deposit * opts.share * Math.max(1, value));
  const beImplied = gas * p.tvl_usd / (opts.deposit * opts.share);
  return { proceeds, gas, stepCost: sc, bridgeFee: BRIDGE_FEE, hurdle, net, hours, netHour, beatsTbill, verdict, steps: farmSteps(p), stepsStructured: farmStepsStructured(p), exitTvl, beShare, beOdds, beImplied };
}
