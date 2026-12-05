# Token Launch Radar — 240 pre-token protocols, every value term fitted and tested held-out

[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/lalangweb3/token-radar-best/rank.svg)](https://make.fun/bounty/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/lalangweb3/token-radar-best/reward.svg)](https://make.fun/bounty/token-radar-01)

Entry for the [make.fun token-radar-01 bounty](https://make.fun/bounty/token-radar-01): a radar that reads a sealed DefiLlama snapshot (758 protocols, 40 on the watchlist) and ranks the protocols with no token yet by what their launch would be worth — each with a concrete farm plan, and a sortable, filterable dashboard.

## The model (fitted, not assumed)

Every value term was fitted on the snapshot's own 128 live-token protocols (target: log10 of market cap) and kept only if it improved held-out fit on **two blind splits** (even/odd by slug; first/second half by slug):

| Term | Split A | Split B | Verdict |
|---|---:|---:|---|
| log10(TVL) only | 0.9068 | 0.9148 | baseline |
| + 7-day growth | 0.9037 | 0.9137 | kept |
| + age without a token (5 forms) | 0.9056–0.9239 | 0.9084–0.9191 | dropped |
| + chain count | 0.9118–0.9129 | 0.9101–0.9291 | dropped |
| + raw category dummies | 1.0675 | 0.9553 | dropped (overfits) |
| + shrunk category offsets, k=20 | 0.8981 | 0.8926 | kept |

Final model: `log10(implied) = 2.8229 + 0.5292·log10(TVL) − 1.6129·growth + category offset`, with the growth tilt winsorized to ±0.30 dex and category offsets shrunk toward zero (k=20). Age is not a dollar term — it is shown as context and breaks ties (older first). Cross-checked against CoinGecko (126 matched live tokens): median FDV/mcap 1.41×, median FDV/TVL 0.245 vs snapshot mcap/TVL 0.205 — same scale, no extra factor applied.

## Board

240 rows: all 40 watchlist protocols plus the highest-implied pre-token protocols. Rank 1..240, implied value strictly non-increasing, 7 concrete farm steps per row (cost + time on the protocol's own chain). The 24 largest live-token protocols ride along in the dashboard as comparables (fitted value vs actual market cap).

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

Node 22, stdlib only, no network at grading. Deterministic: two runs write byte-identical output.

## Layout

- `main.ts` — entrypoint: reads the snapshot, writes `board.json`, `data.js`, dashboard, screenshots, `dossier.json`
- `lib/model.ts` — the fitted model, board builder, farm plans
- `vendor/makefun-board.ts` — dossier builder from the kit
- `dashboard/` — static dashboard (no network): sort, filter, detail view per protocol
- `screenshots/` — board, detail, and filtered views rendered from the dashboard
