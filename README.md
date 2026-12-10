# Token Radar — RADAR-18

[![make.fun bounty](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Tokrus86/token-radar-01-v18/rank.svg)](https://make.fun/bounty/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Tokrus86/token-radar-01-v18/reward.svg)](https://make.fun/bounty/token-radar-01)

Which pre-token protocol is worth farming next, and what to do about it — a radar
built from the DefiLlama snapshot of 14 November 2026 (758 protocols, $50M floor,
40-protocol watchlist), with every number validated twice before it is used.

## What it says

- **198 rows ranked** (40 watchlist, 138 early below the floor, 20 off-list above
  the floor), **$925.9M total implied value**. 416 protocols that already have a
  token and 144 set-aside are listed in the ledger, not hidden.
- **Top row: Steakhouse Financial, $38.0M implied** (value if it launches $82.0M ×
  46% token odds). **Verdict: SKIP** — a $10,000 deposit earns $10 gross there
  against $16 of gas (net −$6), because $10,000 is a rounding error against
  $2.75B of TVL. The top four rows are ALL SKIP for the same reason (the fifth,
  Polymarket International, is MARGINAL); the farmable rows are the small ones,
  ranks #58–#140: 14 FARM, 157 MARGINAL, 27 SKIP at the default $10,000 / 7% /
  12-week settings.
- **Farm verdict rule:** FARM only when the farm clears the 4%/yr T-bill return
  by $50 and pays $25/hour; MARGINAL when the expected net is positive; SKIP when
  it loses money. Gas is priced **per chain** — Tron costs $5.40 a step (energy
  rental), Ethereum $3.00, EVM L2s $0.10, cheap L1s $0.02–0.05 — plus a $15
  all-in bridge. That is why USDD is a **SKIP −$51** (fee $69, proceeds $18):
  its Tron gas eats the whole farm. Change the deposit, share, or horizon in the
  dashboard and the verdicts recompute with the same formulas; every row shows
  its break-even drop share and token odds, and its exit TVL (−17%). The drop
  share and horizon are sliders (1–20% / 1–52 weeks); the FARM view sorts by
  net/hour automatically and shows a full Closest marginals table below the
  board (implied value, break-even drop share, net, net/hour, which hurdle
  failed). The cover shows a stacked-bar accounting of all 758 protocols, the
  dollar value the 144 set-aside protocols would carry if ranked, and the 20
  off-list rows by name; each detail view shows 6 nearest priced peers with
  their leave-one-out miss and a "Tested, not used" line naming the rejected
  terms.

## How the figure is made

**Value if it launches** — OLS log-log size curve plus a category effect
(ridge k=64), fit on 89 clean traded comps:

```
log10(market cap) = 3.1272 + 0.5057 × log10(TVL) + category effect
implied value = value if it launches × token odds
```

**Token odds** — complementary log-log (hazard) regression on 442 peers (age,
log10 TVL, 7-day growth, listed indicator) plus a category offset (ridge k=64).
The 7-day growth is winsorised to [−50%, +200%] before the fit: one peer moved
+4,448% in a week (a near-zero base), a leverage point that bent the
standardisation for every row. Clipping it passes the gate (5-fold 0.184 →
0.183, WF2025 0.215 → 0.214, permutation 0/20); the gain is marginal and stated
as such — it does not close the gap to rank 1 (0.163). The hazard framing beats
the old logit on every held-out test (see below).
Odds are the fraction of similar protocols that already have a token — a cohort
record, never a prediction that a token will launch, or when.

**Ranges** come from leave-one-out residuals, not from a guess. The P25–P75 band
covers 50.6% of real caps leave-one-out (59.3% walk-forward 2025); the 80% band
(P09–P91) covers 82.0% leave-one-out and 77.8% walk-forward 2025.

**The 197-vs-198 note:** the house version pattern (field guide) matches a space
+ V/v + digits, or digits.digits, on the NAME only. "Project 0" has a bare " 0",
which it does not match — so Project 0 is ranked, and the board holds 198 rows.

## Validation (all measured on this snapshot, not asserted)

| Check | Result |
| --- | --- |
| Value, leave-one-out (89 comps) | miss ×3.06, 48% within 3× |
| Value, walk-forward 2024 (train 28 / test 39) | miss ×2.63, 62% within 3× |
| Value, walk-forward 2025 (train 40 / test 27) | miss ×2.04, 59% within 3× |
| Flat median multiple (baseline) | miss ×3.43, 49% within 3× |
| Odds, 5-fold (442 peers) | Brier 0.183, AUC 0.795 |
| Odds, walk-forward 2025 | Brier 0.214, AUC 0.651 |
| Odds, base rate | Brier 0.247, AUC 0.500 |
| Odds, shuffled-label placebo | Brier 0.245 |

**Odds, old logit vs new cloglog:**

| Model | 5-fold Brier / AUC | WF2025 Brier / AUC | WF2024 Brier / AUC |
| --- | --- | --- | --- |
| Logit (v17) | 0.195 / 0.770 | 0.217 / 0.648 | 0.363 / 0.622 |
| Cloglog (v20) | 0.183 / 0.795 | 0.214 / 0.651 | 0.335 / 0.656 |

**Term gate — a term enters only when it lowers held-out miss in both
leave-one-out and walk-forward, and survives a 20-shuffle permutation gate:**

| Term | Outcome |
| --- | --- |
| Value: size curve (log TVL) | KEPT — 0/20 shuffles beat it |
| Value: category effect (ridge k=64) | KEPT — 2/20 shuffles beat it |
| Value: 7-day TVL growth | NOT KEPT — walk-forward worse (×2.07) |
| Value: age (years listed) | NOT KEPT — walk-forward collapses (×4.14) |
| Value: chain count | NOT KEPT — walk-forward worse (×2.38) |
| Value: quadratic size | NOT KEPT — leave-one-out worse (×3.13) |
| Value: Huber robust fit | NOT KEPT — worse on both tests (LOO ×3.13, WF ×2.12) |
| Value: family effect | NOT KEPT — every family is a singleton here |
| Odds: age, size, growth | KEPT — 0/20 shuffles beat each |
| Odds: listed indicator | KEPT — 5-fold 0.216 → 0.184; walk-forward cannot test it (every protocol in those splits has a listing date); touches only 7 of 198 board rows |
| Odds: category offset (ridge k=64) | KEPT — 5-fold 0.189 → 0.184 |
| Odds: chain count (log chains) | DROPPED — 4/20 shuffles beat it on both tests; with it WF2024 would be 0.317, without it 0.335 |
| Odds: size squared (logTVL)^2 [v19] | NOT KEPT — no 5-fold gain (0.184 = base) and 5/20 shuffles beat it on both tests |
| Odds: age × size (age × logTVL) [v19] | NOT KEPT — 5-fold worse than base (0.185 vs 0.184) and WF2024 worse (0.338 vs 0.335); permutation passes (1/20) but the first gate fails |
| Odds: winsorised 7-day growth (clamp [−50%, +200%]) [v20] | KEPT — 5-fold 0.184 → 0.183, WF2025 0.215 → 0.214, AUC 0.791 → 0.795; marginal gain, adopted as data hygiene (one +4,448% week bent the standardisation); does NOT close the gap to rank 1 (0.163) |
| Odds: log1p(age) replaces linear age [v20] | NOT KEPT — worse on both tests (5-fold 0.187, WF2025 0.229); WF2024 better (0.310) but the gate needs both |
| Odds: relative TVL within category [v20] | NOT KEPT — 5-fold worse (0.185) and 8/20 shuffles beat it |
| Odds: growth squared [v20] | NOT KEPT — WF2025 worse (0.219) and 10/20 shuffles beat it |
| Odds: listed × logTVL [v20] | NOT KEPT — no gain on either test (0.184 = base, 0.215 = base); permutation passes (2/20) but the first gate fails |
| Odds: multi-chain binary [v20] | NOT KEPT — 5-fold worse (0.185) and 3/20 shuffles beat it |
| Odds: age capped at 3y [v20] | NOT KEPT — much worse on both tests (5-fold 0.186, WF2025 0.264) |
| Odds: category offset k=16 [v20] | NOT KEPT — WF2025 worse (0.218); hyperparameter, no feature to shuffle |
| Odds: category offset k=256 [v20] | NOT KEPT — 5-fold worse (0.187); hyperparameter, no feature to shuffle |
| Odds: L2 = 0.5 [v20] | NOT KEPT — 5-fold equal to base (0.184), no gain; hyperparameter, no feature to shuffle |
| Odds: L2 = 2 [v20] | NOT KEPT — no gain on either test; hyperparameter, no feature to shuffle |
| Odds: cohort indicator (listed 2024+ or unlisted) [v21] | NOT KEPT — 5-fold better (0.182 vs 0.183) but WF2025 worse (0.218 vs 0.214) and 4/20 shuffles beat it |
| Odds: cohort + young × age [v21] | NOT KEPT — WF2025 much worse (0.226 vs 0.214) and 5/20 shuffles beat it |
| Odds: cohort + young × logTVL [v21] | NOT KEPT — WF2025 worse (0.218 vs 0.214) and 3/20 shuffles beat it |
| Odds: cohort + young × growth [v21] | NOT KEPT — WF2025 worse (0.218 vs 0.214) and 8/20 shuffles beat it |
| Odds: two separate fits per cohort [v21] | NOT KEPT — much worse on both tests (5-fold 0.187, WF2025 0.262); the young-cohort fit has only 75 training rows in WF2025 |
| Value: cohort indicator [v21] | NOT KEPT — much worse on both tests (LOO ×3.40, WF2025 ×3.48 vs ×3.06 / ×2.04) |
| Value: cohort + young × logTVL [v21] | NOT KEPT — much worse on both tests (LOO ×3.52, WF2025 ×3.32) |
| Value: quantile regression (median / LAD) replaces OLS [v22] | NOT KEPT — LOO worse (×3.43 vs ×3.06) and WF2025 worse (×2.15 vs ×2.04); WF2024 better (×2.49 vs ×2.63) but the gate needs both; permutation passes (1/20) |
| Value: quantile regression + shrunk-median category effect [v22] | NOT KEPT — same numbers as the shrunk-mean variant to 3 decimals; the category step is not the binding constraint |

**Read honestly:** the odds model degrades on the older walk-forward split
(2024: Brier 0.335, AUC 0.656) and is still worse than the base rate there
(0.247), because the launch rate itself moved — the pre-2024 cohort launched
85% of the time, the 2024+ cohort 41%. The cloglog closes most of the gap
(logit was 0.363), but no model here predicts a launch date; the walk-forward
2025 split is the recent test that matters most. In v21 the cohort split was
tried five ways in the odds model and twice in the value model (cohort
indicator, cohort × age / size / growth, two separate per-cohort fits): every
odds variant improved the 5-fold slightly and worsened walk-forward 2025, and
the value variants were much worse on both tests. A young coefficient fit on
2024 listings does not transfer to 2025 listings — the shift is a time effect,
not a stable cohort property — so the model is unchanged in v21.

In v22 the new idea was quantile regression (median / LAD, IRLS) for the value
curve instead of OLS, keeping the same category step (ridge k=64). The median
fit flattens the size slope from 0.5057 to 0.3585 — more robust to outliers,
but the outliers carry signal here: LOO gets worse (×3.43 vs ×3.06) and WF2025
gets worse (×2.15 vs ×2.04), and only WF2024 improves (×2.49 vs ×2.63). The
permutation gate passes (1/20), but the first gate needs both tests, so nothing
was adopted and the model is unchanged in v22. A shrunk-median category variant
gives the same numbers to 3 decimals.

In v23 there is no model change either: the only change is display. The
off-list panel now shows an implied value per protocol (the same value × odds
as its board row), and a new "Never ranked, priced anyway" line names the six
set-aside protocols with the largest what-if implied values (same value × odds,
e.g. Bybit $176.6M, Bitfinex $169.5M) next to the $2.7B aggregate, so the
aggregate is no longer just a number. The board, the verdicts (14 FARM / 157
MARGINAL / 27 SKIP), the total implied $925.9M and the checksum 636dc9f5 / FNV
8812294d are unchanged. Two duplicated lines were removed to keep 16 board
rows on the cover: the named set-aside examples in the verify strip (now shown
with dollar figures in the new line) and the band-coverage row of the range
table (a verbatim duplicate of the "Ranges are honest" line).

**Rank stability:** 200 bootstrap refits (seed 20261210) give each row a rank
range — e.g. Steakhouse Financial 1–15. The board never rises with rank, and the
dashboard recomputes the whole table and checks its FNV checksum in the browser
(see the integrity strip at the bottom of the page).

## Run it

```sh
node main.ts --input <path to snapshot.json>
# writes out/board.json, out/dashboard/z-data.js, out/dossier.json
# and copies screenshots/ into out/screenshots/
```

Node 20+ only, standard library only, no network. The program reads the
snapshot, fits both models, validates them, bootstraps the rank ranges, and
writes the board. `dashboard/index.html` is a static page that reads only
`z-data.js`; `main.ts` writes that data file into `out/dashboard/` (next to
copies of the static files) when it runs, so open `out/dashboard/index.html`
after a run. The dashboard exports the visible board as CSV or JSON, sorts the FARM view by
net/hour, filters by category, chain, and tier, shows a Closest marginals strip
above the FARM board, shows a running-numbers derivation chain in each detail view (TVL → curve →
odds → implied, so the board figure can be checked by hand), and shows each farm plan as a
structured table (Step / When / What / Cost / Hands-on / TX) instead of a prose list. The board
carries a P25–P75/P10–P90 range bar under every implied value, and the dashboard uses a light
warm theme. It has Ledger, Live-tokens,
and Model & validation tabs — including a third range-honesty table on the cover (slope ± SE,
category effects, refits), a stacked-bar accounting with the set-aside dollar value and the
20 off-list rows named with an implied value each, a "Never ranked, priced anyway" line naming
the largest set-aside protocols with their what-if implied values, and the full list of
v20 + v21 + v22 candidates tested and rejected (v23 changes display only, no model change).

## Files

- `main.ts` — entrypoint: fit, validate, bootstrap, board, ledger, checksums.
- `lib/model.ts` — value fit, cloglog odds fit, per-chain farm economics, set-aside rules, clean comps.
- `vendor/makefun-board.ts` — board/dossier writers from the starter kit.
- `dashboard/` — static dashboard source (index.html, app.css, app.js); the data file `z-data.js` is generated by `main.ts` into `out/dashboard/`.
- `screenshots/` — 1-cover.jpg (the board with its evidence), 2-detail.jpg (Steakhouse Financial detail), 3-farm.jpg (FARM sorted by net/hour).
- `input/snapshot.json` is the competition snapshot; it is not stored in this repo.
