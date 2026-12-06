// Token launch radar — value model fitted on the snapshot's own live protocols.
//
// Methodology (winner pattern: every term fitted and tested held-out, kept only
// if it improves held-out fit on TWO blind splits of the 128 live-token
// protocols in the sealed snapshot; target = log10(mcap_usd)).
//   split A: even/odd by slug.  split B: first/second half by slug.
//   Held-out log10 RMSE (lower is better):
//     TVL only ......................... A 0.9068  B 0.9148  (baseline)
//     TVL + 7d growth .................. A 0.9037  B 0.9137  KEPT
//     + age, 5 forms (log/sqrt/cap730/   A 0.9056-0.9239  B 0.9084-0.9191  DROPPED
//       binary365/years<=2) ............  (no form improves BOTH splits)
//     + chain count (log / multi>3) .... A 0.9118-0.9129  B 0.9101-0.9291  DROPPED
//     + raw category dummies ........... A 1.0675  B 0.9553  DROPPED (overfits)
//     + shrunk category offsets k=3/5/10  mixed on A/B  DROPPED
//     + shrunk category offsets k=20 ... A 0.8981  B 0.8926  KEPT
//     FINAL (TVL + growth + shrink k=20) A 0.8981  B 0.8926, in-sample 0.8571
//   Age without a token is NOT a dollar term (it failed both blind splits);
//   it is shown as context and breaks ties (older first). Chain count is not
//   a dollar term either; chains drive the farm plan and the dashboard filter.
//   Growth tilt is winsorized to +/-0.30 dex: the unclamped fit is dominated
//   by 3 protocols above +100% in 7d; winsorizing does not change held-out fit.
//   Dollar scale is circulating-mcap scale, fitted in-snapshot. External
//   cross-check (CoinGecko, 126 matched live tokens, 6 Dec 2026): median
//   FDV/mcap 1.41x, median FDV/TVL 0.245 vs snapshot mcap/TVL median 0.205 —
//   same order of magnitude, so no extra scale factor is applied.
//   Example: TVL $100M -> ~$16M implied (dex, flat growth); $1B -> ~$53M.
// Board eligibility (v2): mcap-null alone does not prove pre-token, so every
// board candidate passes the traded-token screens in exclusionReason (CEX,
// bridge, liquid-staking, wrapped/staked, version marker, gecko-listed,
// BTC-pegged) — deterministic rules from snapshot fields, no hardcoded
// names. The 40 watchlist rows are exempt (competition gate requires them
// all). Rows the screens cannot clear are NOT silently kept: a recorded
// ticker (symbol) is carried as an explicit per-row token_status
// ('pre-token' vs 'ticker-recorded') and filterable in the dashboard.
// The screens do not touch the fit set (128 live comparables), so the
// fitted constants and held-out RMSE above are unchanged in v2.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export type CategoryGroup =
  | 'dex'
  | 'lend'
  | 'yield'
  | 'bridge'
  | 'rwa'
  | 'basis'
  | 'cex'
  | 'other';

export interface ModelConstants {
  intercept: number;
  tvlSlope: number;
  growthCoef: number;
  growthWinsorDex: number;
  catOffsets: Record<CategoryGroup, number>;
}

export const MODEL: ModelConstants = {
  intercept: 2.8229,
  tvlSlope: 0.5292,
  growthCoef: -1.6129,
  growthWinsorDex: 0.3,
  catOffsets: {
    basis: 0.1567,
    bridge: 0.095,
    cex: 0.1054,
    dex: 0.0323,
    lend: -0.2482,
    other: 0.1568,
    rwa: 0.057,
    yield: -0.1476,
  },
};

export const MODEL_VERSION = 'radar-2-heldout-v2-screen';
export const BOARD_ROWS = 240;
export const LIVE_ROWS = 24;

const GROUP_OF_CATEGORY: Record<string, CategoryGroup> = {
  Dexs: 'dex',
  Derivatives: 'dex',
  Options: 'dex',
  'Liquidity Manager': 'dex',
  Lending: 'lend',
  CDP: 'lend',
  'Liquid Staking': 'lend',
  'Liquid Restaking': 'lend',
  Restaking: 'lend',
  'Staking Pool': 'lend',
  'Leveraged Farming': 'lend',
  Yield: 'yield',
  'Yield Aggregator': 'yield',
  Farm: 'yield',
  'Risk Curators': 'yield',
  'Onchain Capital Allocator': 'yield',
  Bridge: 'bridge',
  'Cross Chain Bridge': 'bridge',
  'Canonical Bridge': 'bridge',
  RWA: 'rwa',
  'Basis Trading': 'basis',
  CEX: 'cex',
};

export function groupOf(category: string): CategoryGroup {
  return GROUP_OF_CATEGORY[category] ?? 'other';
}

export function catMultiplier(category: string): number {
  return Math.pow(10, MODEL.catOffsets[groupOf(category)]);
}

export class SnapshotError extends Error {}

export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot is not valid JSON');
  }
  if (typeof raw !== 'object' || raw === null) throw new SnapshotError('snapshot is not an object');
  const s = raw as Record<string, unknown>;
  if (typeof s.as_of !== 'string' || !Array.isArray(s.protocols) || !Array.isArray(s.watchlist)) {
    throw new SnapshotError('snapshot is missing as_of, protocols or watchlist');
  }
  for (const p of s.protocols as Array<Record<string, unknown>>) {
    if (typeof p.slug !== 'string' || typeof p.tvl_usd !== 'number' || !Array.isArray(p.chains)) {
      throw new SnapshotError('snapshot protocol is missing slug, tvl_usd or chains');
    }
  }
  return raw as Snapshot;
}

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (!listedAt) return null;
  const start = Date.parse(listedAt);
  const end = Date.parse(asOf);
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  return Math.max(0, Math.floor((end - start) / 86_400_000));
}

/** 7d change as a fraction, clamped to [-50%, +200%] (percent units in snapshot). */
export function growthFraction(p: SnapshotProtocol): number {
  if (p.change_7d === null || p.change_7d === undefined) return 0;
  return Math.max(-0.5, Math.min(2, p.change_7d / 100));
}

export interface ImpliedBreakdown {
  implied: number;
  logValue: number;
  growthPct: number;
  growthContribDex: number;
  catGroup: CategoryGroup;
  catMult: number;
  age: number | null;
}

export function impliedValue(p: SnapshotProtocol, asOf: string): ImpliedBreakdown {
  const tvl = p.tvl_usd > 0 ? p.tvl_usd : 1;
  const g = growthFraction(p);
  const rawContrib = MODEL.growthCoef * g;
  const contrib = Math.max(-MODEL.growthWinsorDex, Math.min(MODEL.growthWinsorDex, rawContrib));
  const group = groupOf(p.category);
  const offset = MODEL.catOffsets[group];
  const logValue =
    MODEL.intercept + MODEL.tvlSlope * Math.log10(tvl) + contrib + offset;
  const implied = Math.max(1, Math.round(Math.pow(10, logValue)));
  return {
    implied,
    logValue,
    growthPct: p.change_7d ?? 0,
    growthContribDex: contrib,
    catGroup: group,
    catMult: Math.pow(10, offset),
    age: ageDays(asOf, p.listed_at),
  };
}

/** A protocol is pre-token when the snapshot records no traded market cap. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return !(p.mcap_usd !== null && p.mcap_usd !== undefined && p.mcap_usd > 0);
}

export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && typeof p.tvl_usd === 'number' && p.tvl_usd > 0 && p.slug.length > 0;
}

// ---------------------------------------------------------------------------
// Traded-token screens (v2): the snapshot's mcap field alone does NOT prove a
// protocol is pre-token — it is null for whole families whose token already
// trades (centralized venues, bridges, wrapped/staked receipts). The board
// therefore screens every candidate with deterministic rules read off the
// snapshot's own fields — category, name, gecko_id — never a hardcoded list
// of names. A rule returns its id, or null when the protocol passes.
//   E1  category is CEX — a trading venue, not a token launch.
//   E2  bridge group (Bridge / Cross Chain Bridge / Canonical Bridge) — a
//       bridged representation of an asset that already trades.
//   E3  Liquid Staking / Liquid Restaking / Staking Pool — a receipt token
//       for an asset that already trades (stETH-style derivatives).
//   E4  name (or category) contains wrapped/staked/wrap — same receipt logic,
//       caught by wording instead of category.
//   E5  version marker in the name (V2, V3, V4, V12, …) — a versioned
//       deployment of a protocol whose token already trades.
//   E6  gecko_id present — CoinGecko lists a token for this entry, so a
//       token exists even though the snapshot records no traded mcap.
//   E7  category names a BTC-pegged representation (Anchor BTC, Restaked BTC,
//       Decentralized BTC) — a representation of BTC, which already trades.
// On the sealed snapshot (6 Dec 2026) the screens remove 313 of 630
// mcap-null protocols, 133 of the v1 top 240 — including the entire v1 top
// 10 (CEX venues + bridges) — and leave a 317-protocol pool, enough for a
// 240-row board. The 40 watchlist rows are EXEMPT: the competition's own
// gate requires every watchlist slug on the board, and the watchlist is the
// competition's certified pre-token set (0 of 40 carry a symbol or gecko_id).
// Exactly two watchlist rows trip a screen (reti-pooling, Staking Pool, E3;
// saturn, Stablecoin Wrapper, E4) and are kept for that reason; both are
// named in the dashboard methodology.
//   NOT a screen: the symbol field. All 128 live protocols carry a symbol,
//   but so do 288 of 630 mcap-null protocols — applying it as a hard screen
//   would shrink the pool to 198 rows, below the 240-row board. Instead the
//   symbol is carried as an explicit per-row token status (below), so the
//   board still separates "no ticker recorded" from "ticker recorded, no
//   traded mcap in the snapshot" and the dashboard can filter on it.
//   The fit set is UNCHANGED by the screens: the 128 live protocols are
//   comparables by definition (they trade; their mcap is observed), so the
//   fitted constants and the held-out RMSE (A 0.8981 / B 0.8926) still hold.
// ---------------------------------------------------------------------------

const VERSION_MARKER = /\bV\d+(\.\d+)?\b/i;

export function exclusionReason(p: SnapshotProtocol): string | null {
  if (p.category === 'CEX') return 'E1-cex-category';
  if (groupOf(p.category) === 'bridge') return 'E2-bridge-category';
  if (
    p.category === 'Liquid Staking' ||
    p.category === 'Liquid Restaking' ||
    p.category === 'Staking Pool'
  ) {
    return 'E3-liquid-staking-category';
  }
  const name = (p.name ?? '').toLowerCase();
  if (
    name.includes('wrapped') ||
    name.includes('staked') ||
    p.category.toLowerCase().includes('wrap')
  ) {
    return 'E4-wrapped-staked-name';
  }
  if (VERSION_MARKER.test(p.name ?? '')) return 'E5-version-marker';
  if (p.gecko_id) return 'E6-gecko-listed';
  if (p.category.includes('BTC')) return 'E7-btc-pegged-category';
  return null;
}

/** Board-eligible: passes every traded-token screen. Watchlist rows bypass
 *  the screens (see above) and are forced in by buildBoard instead. */
export function isBoardEligible(p: SnapshotProtocol): boolean {
  return exclusionReason(p) === null;
}

/** Explicit token status, carried on every board row and shown in the
 *  dashboard. 'pre-token': the snapshot records no ticker and no traded
 *  mcap for this entry. 'ticker-recorded': the snapshot records a token
 *  ticker (symbol) but no traded mcap — the token exists in the registry;
 *  verify it is not already trading before farming. */
export type TokenStatus = 'pre-token' | 'ticker-recorded';

export function tokenStatus(p: SnapshotProtocol): TokenStatus {
  return p.symbol ? 'ticker-recorded' : 'pre-token';
}

// ---------------------------------------------------------------------------
// Farm plans: concrete steps with cost + time, templated by category group and
// by the protocol's own first chain (gas tier looked up from the chain name).
// ---------------------------------------------------------------------------

const GAS_TIERS: Array<[string, string]> = [
  ['ethereum', '$4-$12 per tx'],
  ['arbitrum', '$0.10-$0.50 per tx'],
  ['optimism', '$0.10-$0.50 per tx'],
  ['base', '$0.05-$0.30 per tx'],
  ['solana', '~$0.01 per tx'],
  ['bsc', '$0.10-$0.40 per tx'],
  ['binance', '$0.10-$0.40 per tx'],
  ['polygon', '$0.02-$0.10 per tx'],
  ['avalanche', '$0.10-$0.50 per tx'],
];

export function gasFor(chain: string): string {
  const c = chain.toLowerCase();
  for (const [key, gas] of GAS_TIERS) if (c.includes(key)) return gas;
  return '$0.10-$1.00 per tx';
}

function coreSteps(group: CategoryGroup, name: string, chain: string, gas: string): string[] {
  switch (group) {
    case 'dex':
      return [
        `Add $100-$500 of liquidity to the deepest ${name} pool on ${chain} (50/50 pair, gas ${gas}) - fees accrue daily, mind impermanent loss, about 15 min.`,
        `Route one real swap per week through ${name} on ${chain} to build volume history (gas ${gas}, 5 min each) - keep each swap above $25 so it counts.`,
        `Hold the LP position for at least 30 days; snapshots usually reward duration over size, and unstake only after the token launches or TVL falls 30% in 7 days.`,
      ];
    case 'lend':
      return [
        `Supply $100-$500 of collateral (ETH or a stablecoin) to ${name} on ${chain} (gas ${gas}, about 15 min) - borrow at most 40% of the collateral value to stay safe.`,
        `Borrow a small stablecoin amount and repay it within a week to register borrow activity (interest roughly 3-8% APR, 10 min) - never borrow more than you can repay at once.`,
        `Keep the health factor above 1.8 and top up collateral if it drops below 1.5; check once a week (5 min) so a price dip cannot liquidate you.`,
      ];
    case 'yield':
      return [
        `Deposit $100-$500 into the highest-TVL ${name} vault on ${chain} (gas ${gas}, about 10 min) - the vault auto-compounds, so one deposit is enough to start.`,
        `Stake the vault receipt token if ${name} offers staking - extra yield on top of the vault, about 5 min and one more transaction (gas ${gas}).`,
        `Claim or restake rewards once a month (gas ${gas}, 10 min) and keep the position for at least 30 days; short stays rarely qualify for points.`,
      ];
    case 'bridge':
      return [
        `Bridge a $25 test transfer through ${name} to ${chain} first, then move the main $100-$500 once it arrives (gas ${gas} per hop, about 20 min total).`,
        `Repeat the same bridge route once a month in both directions to build a usage streak (gas ${gas} each way, 10 min) - streaks beat one-off volume.`,
        `Keep the destination wallet funded; a failed delivery costs a re-bridge, so confirm receipt on the explorer before the next hop (about 15 min to retry).`,
      ];
    case 'rwa':
      return [
        `Buy $100-$500 of the tokenized asset on ${name} (${chain}) after reading the custodian and audit note (gas ${gas}, about 15 min) - skip it if no audit exists.`,
        `Hold through one full yield cycle, usually 30 days, to qualify for loyalty points - no extra cost beyond the purchase and the redemption fee.`,
        `Redeem a small amount once to verify the redemption path works (fee about 1%, about 20 min) - a broken exit is worse than no entry.`,
      ];
    case 'basis':
      return [
        `Deposit $100-$500 into the ${name} basis vault on ${chain} (gas ${gas}, about 10 min) - delta-neutral yield, so the position does not bet on price direction.`,
        `Check the funding-rate note once a week; pause new deposits if funding stays negative for two weeks in a row (5 min per check, no cost to look).`,
        `Withdraw a test amount monthly to confirm the exit queue is short (gas ${gas}, about 15 min) - withdraw fully if the queue passes 7 days.`,
      ];
    case 'cex':
      return [
        `Create and verify an account on the ${name} venue and switch on two-factor auth (free, about 15 min) - never farm from an unverified account.`,
        `Trade $100-$500 of spot volume across 3-5 days to build activity (fees about 0.1% per trade) - small daily trades look more organic than one big one.`,
        `Hold a small balance on the venue for 30+ days; distributions often weight tenure, so keep the account active and the balance above $50.`,
      ];
    default:
      return [
        `Use ${name} on ${chain} for its core function with $100-$500 after reading the docs (gas ${gas}, about 20 min) - one real use beats ten empty transactions.`,
        `Complete any points or quest checklist ${name} publishes (free except gas ${gas}, about 15 min) and save screenshots of each completed step.`,
        `Repeat the core action once a week for 4 weeks to build a usage streak (about 10 min each) and stop if fees pass $5 per action.`,
      ];
  }
}

export function farmSteps(p: SnapshotProtocol): string[] {
  const chain = p.chains.length > 0 ? p.chains[0]! : 'Ethereum';
  const gas = gasFor(chain);
  const group = groupOf(p.category);
  const open = `Set up a fresh wallet for farming ${nameOf(p)} and fund it with $150-$600 on ${chain} (gas ${gas}) - keep this wallet separate from your main funds, about 15 min.`;
  const join = `Join the ${nameOf(p)} points or quest program, if one is live, and finish its on-chain checklist (free except gas ${gas}, about 15 min) - skip any step that asks for a payment.`;
  const watch = `Recheck the position weekly (5 min): exit by reversing these steps if the token launches, or if TVL falls more than 30% in 7 days.`;
  return [open, ...coreSteps(group, nameOf(p), chain, gas), join, watch];
}

function nameOf(p: SnapshotProtocol): string {
  return p.name;
}

// ---------------------------------------------------------------------------
// Board: 240 rows (all 40 watchlist forced in), ranked by implied value;
// ties broken by age without a token (older first), then slug. Candidates
// are the mcap-null protocols that pass the traded-token screens
// (exclusionReason); watchlist rows bypass the screens because the gate
// requires all 40. Slots freed by the screens are refilled from the next
// best eligible protocols, so the board stays 240 rows. Live rows are NOT
// board rows: the 24 largest live protocols are comparables in data.js so
// the dashboard can show fitted value vs actual market cap.
// ---------------------------------------------------------------------------

export interface ModelBreakdown {
  growth_pct: number;
  growth_mult: number;
  cat_group: CategoryGroup;
  cat_mult: number;
  age_days: number | null;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: TokenStatus;
  age_days: number | null;
  implied_value_usd: number;
  model: ModelBreakdown;
  farm_steps: string[];
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number;
  implied_value_usd: number;
  mcap_over_implied: number;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: BoardRow[];
  live: LiveRow[];
}

interface Scored {
  p: SnapshotProtocol;
  implied: number;
  breakdown: ImpliedBreakdown;
}

function compareScored(a: Scored, b: Scored): number {
  if (b.implied !== a.implied) return b.implied - a.implied;
  const ageA = a.breakdown.age ?? -1;
  const ageB = b.breakdown.age ?? -1;
  if (ageB !== ageA) return ageB - ageA;
  return a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0;
}

export function buildBoard(snapshot: Snapshot): BoardRow[] {
  const watch = new Set(snapshot.watchlist);
  const scored: Scored[] = [];
  for (const p of snapshot.protocols) {
    if (!isRankable(p)) continue;
    // Watchlist rows bypass the traded-token screens (gate requires all 40);
    // every other candidate must pass them.
    if (!watch.has(p.slug) && !isBoardEligible(p)) continue;
    const breakdown = impliedValue(p, snapshot.as_of);
    scored.push({ p, implied: breakdown.implied, breakdown });
  }
  scored.sort(compareScored);
  let picked = scored.slice(0, BOARD_ROWS);
  const pickedSlugs = new Set(picked.map((s) => s.p.slug));
  const missing = scored.filter((s) => watch.has(s.p.slug) && !pickedSlugs.has(s.p.slug));
  if (missing.length > 0) {
    const keep = picked.filter((s) => watch.has(s.p.slug));
    const fill = picked
      .filter((s) => !watch.has(s.p.slug))
      .slice(0, BOARD_ROWS - keep.length - missing.length);
    picked = [...keep, ...fill, ...missing];
    picked.sort(compareScored);
  }
  return picked.map((s, i) => {
    const b = s.breakdown;
    return {
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      mcap_usd: null, // board rows carry no traded mcap in the snapshot
      listed_at: s.p.listed_at,
      gecko_id: s.p.gecko_id,
      symbol: s.p.symbol,
      token_status: tokenStatus(s.p),
      age_days: b.age,
      implied_value_usd: s.implied,
      model: {
        growth_pct: b.growthPct,
        growth_mult: Math.pow(10, b.growthContribDex),
        cat_group: b.catGroup,
        cat_mult: b.catMult,
        age_days: b.age,
      },
      farm_steps: farmSteps(s.p),
    };
  });
}

export function buildLive(snapshot: Snapshot): LiveRow[] {
  const live = snapshot.protocols
    .filter((p) => !isPreToken(p))
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0))
    .slice(0, LIVE_ROWS);
  return live.map((p) => {
    const implied = impliedValue(p, snapshot.as_of).implied;
    return {
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd ?? 0,
      implied_value_usd: implied,
      mcap_over_implied: implied > 0 ? (p.mcap_usd ?? 0) / implied : 0,
    };
  });
}

export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot);
  const live = buildLive(snapshot);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model: MODEL,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: board.length,
    live_size: live.length,
    rows: board,
    live,
  };
  return { board, radar };
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR = ${JSON.stringify(radar)};\n`;
}

/** Returns a human-readable problem, or null when the board is gate-clean. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) {
    return `board has ${board.length} rows, need 100-4000`;
  }
  const slugs = new Set(snapshot.protocols.map((p) => p.slug));
  for (let i = 0; i < board.length; i++) {
    const row = board[i]!;
    if (row.rank !== i + 1) return `row ${i} has rank ${row.rank}, expected ${i + 1}`;
    if (!slugs.has(row.slug)) return `row ${row.slug} is not in the snapshot`;
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd <= 0) {
      return `row ${row.slug} has a bad implied value`;
    }
    if (i > 0 && row.implied_value_usd > board[i - 1]!.implied_value_usd) {
      return `implied value rises at rank ${row.rank}`;
    }
    if (!Array.isArray(row.farm_steps) || row.farm_steps.length < 3 || row.farm_steps.length > 12) {
      return `row ${row.slug} has ${row.farm_steps.length} farm steps, need 3-12`;
    }
    for (const step of row.farm_steps) {
      if (step.length < 20 || step.length > 600) {
        return `row ${row.slug} has a farm step of ${step.length} chars, need 20-600`;
      }
    }
  }
  for (const w of snapshot.watchlist) {
    if (!board.some((r) => r.slug === w)) return `watchlist slug ${w} is missing from the board`;
  }
  const watch = new Set(snapshot.watchlist);
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  for (const row of board) {
    const p = bySlug.get(row.slug);
    if (!p) return `row ${row.slug} is not in the snapshot`;
    // v2: every non-watchlist row must pass the traded-token screens, and
    // the token status must match the snapshot's symbol field.
    if (!watch.has(row.slug) && !isBoardEligible(p)) {
      return `row ${row.slug} trips traded-token screen ${exclusionReason(p)}`;
    }
    if (row.token_status !== tokenStatus(p)) {
      return `row ${row.slug} has token_status ${row.token_status}, expected ${tokenStatus(p)}`;
    }
  }
  return null;
}
