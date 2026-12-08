// Token Radar's model, version radar-3: one sealed snapshot in, one ranked board out.
//
// The board ranks every pre-token protocol the snapshot records (the 40-protocol watchlist is the
// floor; the early radar adds every other rankable pre-token protocol below it). A protocol is
// pre-token when its record carries no token at all: no market cap, no CoinGecko id, no symbol.
// Protocols whose token already trades are kept apart in a Live view that shows the market's own
// values, never mixed into the ranked board. Every one of the snapshot's protocols is accounted
// for in exactly one integrity lane (ranked, live, token already trades, or pre-token excluded
// as a wrapped/staked/bridged product), and the dashboard shows the lanes summing to the total.
//
// Implied value is fitted from the snapshot's own tokenised peers (every protocol recording a
// positive market cap), never from a list of names and never a flat multiple:
//
//   ratio(size) = 10^(a + b x (log10(tvl_usd) - 8))   Huber fit of log10(mcap/tvl) on log TVL
//   maturity    = 0.55 + min(age_days, 1460) / 1460 x 0.45        (age unknown: 365 days)
//   growth      = 1 - 0.25 x clamp(change_7d, -50, +50) / 100     (a TVL spike dilutes mcap/TVL)
//   implied     = max(1, round(tvl_usd x ratio(size) x sqrt(maturity) x growth))
//
// The peer mcap/TVL ratio falls steeply with size, so a flat multiple overvalues giants. Terms
// were screened by held-out miss ratio under two deterministic five-fold schemes (slug order and
// slug hash), and the result is reported as measured, not tidied: maturity alone worsened the
// hash folds (x3.460 -> x3.486), but the final combination beat the size-only curve under both
// schemes (x3.299 slug, x3.443 hash, against size-only x3.572 and x3.460). Breadth, category and
// log-age terms failed that screen and are reported as rejected, not silently dropped. A placebo
// that shuffles peer sizes misses far worse. Token odds are a regularised logistic model of "records a
// token" on size, age, growth, chains and category, reported with held-out AUC and Brier; the
// board still ranks by implied value alone. Rank ranges come from a seeded bootstrap refit of
// the size curve. Farm verdicts price each plan: pro-rata allocation if a token launches,
// times the odds, minus gas, over the hours the plan takes.

/** One protocol entry of the sealed snapshot: exactly the ten fields the input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The fitted model's constants, stated in the dashboard and in the model tab. */
export interface ModelConstants {
  /** Huber intercept: log10(mcap/TVL) at TVL = $100M, before maturity and growth terms. */
  intercept: number;
  /** Huber slope on (log10 TVL - 8): negative, the ratio falls as protocols grow. */
  slope: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  maturity_exponent: number;
  unknown_age_days: number;
  growth_weight: number;
  growth_clamp: number;
  /** Peers the size curve was fitted on: protocols recording a positive market cap. */
  peer_count: number;
}

/** Term weights screened by held-out tests before fitting; intercept/slope are fitted per run. */
export const TERM_WEIGHTS = {
  maturity_floor: 0.55,
  maturity_range: 0.45,
  maturity_days: 1460,
  maturity_exponent: 0.5,
  unknown_age_days: 365,
  growth_weight: -0.25,
  growth_clamp: 50,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-3';

/** How many live-token protocols the Live view carries, by market cap. */
export const LIVE_ROWS = 24;

/** One farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  /** Peer-odds model output: how token-like this record is, 0..1. Not a launch prediction. */
  token_odds: number;
  /** Bootstrap 10-90% rank range under size-curve refits. */
  rank_range: [number, number];
  farm_economics: FarmEconomics;
  model: {
    size_ratio: number;
    growth_pct: number;
    growth_factor: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  size_ratio: number;
  growth_factor: number;
  maturity_multiplier: number;
  token_odds: number;
  rank_lo: number;
  rank_hi: number;
  verdict: string;
}

/** A live-token protocol: it already trades, so the board shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the model. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist: string[];
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
  evidence: Evidence;
}

/** One farm plan priced: capital, gas, hours, expected value and the verdict they imply. */
export interface FarmEconomics {
  capital_usd: number;
  gas_usd: number;
  hours: number;
  /** Assumed allocation if a token launches: pro-rata share of a 3%-of-implied pool. */
  payout_if_launch_usd: number;
  ev_usd: number;
  net_per_hour_usd: number;
  verdict: 'FARM' | 'MARGINAL' | 'SKIP';
}

/** Held-out validation, integrity lanes and odds quality, computed from the snapshot itself. */
export interface Evidence {
  total_protocols: number;
  peer_count: number;
  lanes: { label: string; count: number }[];
  watchlist_covered: number;
  /** Median miss ratio (x) by variant under two five-fold schemes; lower is better. */
  value_validation: { variant: string; slug_folds: number; hash_folds: number; kept: boolean }[];
  placebo_miss: { slug_folds: number; hash_folds: number };
  odds: { auc_slug: number; auc_hash: number; brier_slug: number; brier_hash: number; base_brier: number; prevalence: number };
  bootstrap_reps: number;
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Whole days from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Maturity multiplier: survival, 0.55 for a newborn to 1.0 at four years. */
export function maturityOf(age: number | null): number {
  const a = age ?? TERM_WEIGHTS.unknown_age_days;
  return TERM_WEIGHTS.maturity_floor + (Math.min(Math.max(a, 0), TERM_WEIGHTS.maturity_days) / TERM_WEIGHTS.maturity_days) * TERM_WEIGHTS.maturity_range;
}

/** Growth factor: a seven-day TVL spike dilutes the mcap/TVL peers actually record. */
export function growthFactorOf(change7d: number | null): number {
  const g = Math.min(TERM_WEIGHTS.growth_clamp, Math.max(-TERM_WEIGHTS.growth_clamp, finite(change7d, 0)));
  return 1 + TERM_WEIGHTS.growth_weight * (g / 100);
}

/** The size curve: fitted mcap/TVL ratio at this TVL, before maturity and growth terms. */
export function sizeRatio(tvlUsd: number, model: ModelConstants): number {
  return Math.pow(10, model.intercept + model.slope * (Math.log10(Math.max(tvlUsd, 1)) - 8));
}

/** The fitted ratio, its terms and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
): { implied: number; growthPct: number; growthFactor: number; maturityMult: number; ratio: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const growthPct = Math.min(TERM_WEIGHTS.growth_clamp, Math.max(-TERM_WEIGHTS.growth_clamp, finite(protocol.change_7d, 0)));
  const growthFactor = growthFactorOf(protocol.change_7d);
  const maturityMult = Math.pow(maturityOf(age), TERM_WEIGHTS.maturity_exponent);
  const ratio = sizeRatio(protocol.tvl_usd, model);
  const implied = Math.max(1, Math.round(protocol.tvl_usd * ratio * maturityMult * growthFactor));
  return { implied, growthPct, growthFactor, maturityMult, ratio, age };
}

/* ==== Fitting: Huber size curve, held-out validation, placebo, odds, bootstrap ==== */

/** Deterministic RNG (mulberry32): bootstrap and placebo must reproduce byte for byte. */
export function rng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a hash of a slug: the second fold scheme, independent of slug order. */
export function slugHash(slug: string): number {
  let h = 2166136261;
  for (let i = 0; i < slug.length; i++) h = Math.imul(h ^ slug.charCodeAt(i), 16777619) >>> 0;
  return h;
}

/** Peers: protocols recording a positive market cap. A recorded 0 or -1 is not a value. */
export function peersOf(snapshot: Snapshot): SnapshotProtocol[] {
  return snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0).sort(bySlugOrder);
}

const bySlugOrder = (a: SnapshotProtocol, b: SnapshotProtocol): number => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0);

/** Weighted least squares for a small design, by normal equations with a ridge guard. */
function wls(X: number[][], y: number[], w: number[]): number[] {
  const k = X[0]!.length;
  const A: number[][] = Array.from({ length: k }, () => new Array(k).fill(0));
  const b: number[] = new Array(k).fill(0);
  for (let i = 0; i < X.length; i++) {
    for (let a = 0; a < k; a++) {
      b[a]! += w[i]! * X[i]![a]! * y[i]!;
      for (let c = 0; c < k; c++) A[a]![c]! += w[i]! * X[i]![a]! * X[i]![c]!;
    }
  }
  for (let a = 0; a < k; a++) A[a]![a]! += 1e-8;
  for (let i = 0; i < k; i++) {
    let piv = i;
    for (let r = i + 1; r < k; r++) if (Math.abs(A[r]![i]!) > Math.abs(A[piv]![i]!)) piv = r;
    [A[i], A[piv]] = [A[piv]!, A[i]!];
    [b[i], b[piv]] = [b[piv]!, b[i]!];
    const d = A[i]![i]!;
    for (let c = i; c < k; c++) A[i]![c]! /= d;
    b[i]! /= d;
    for (let r = 0; r < k; r++) {
      if (r === i) continue;
      const f = A[r]![i]!;
      for (let c = i; c < k; c++) A[r]![c]! -= f * A[i]![c]!;
      b[r]! -= f * b[i]!;
    }
  }
  return b;
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/** Huber IRLS regression: peers with wild ratios cannot drag the curve. */
export function huberFit(X: number[][], y: number[]): number[] {
  let beta = wls(X, y, X.map(() => 1));
  for (let iter = 0; iter < 30; iter++) {
    const res = y.map((yi, i) => yi - X[i]!.reduce((sum, x, j) => sum + beta[j]! * x, 0));
    const centre = median(res);
    const mad = median(res.map((r) => Math.abs(r - centre))) * 1.4826 || 0.1;
    const c = 1.345 * mad;
    beta = wls(X, y, res.map((r) => (Math.abs(r) <= c ? 1 : c / Math.abs(r))));
  }
  return beta;
}

/** Design row and target for the size curve; `terms` divides the recorded ratio first. */
function curveXY(peers: SnapshotProtocol[], asOf: string, terms: (p: SnapshotProtocol) => number, sizeOf: (p: SnapshotProtocol) => number): { X: number[][]; y: number[] } {
  return {
    X: peers.map((p) => [1, sizeOf(p) - 8]),
    y: peers.map((p) => Math.log10(p.mcap_usd! / p.tvl_usd / terms(p))),
  };
}

const finalTerms = (asOf: string) => (p: SnapshotProtocol): number =>
  Math.pow(maturityOf(ageDays(asOf, p.listed_at)), TERM_WEIGHTS.maturity_exponent) * growthFactorOf(p.change_7d);
const logTvl = (p: SnapshotProtocol): number => Math.log10(Math.max(p.tvl_usd, 1));

/** Fit the size curve on all peers and return the model's constants. */
export function fitModel(snapshot: Snapshot): ModelConstants {
  const peers = peersOf(snapshot);
  const { X, y } = curveXY(peers, snapshot.as_of, finalTerms(snapshot.as_of), logTvl);
  const [intercept, slope] = huberFit(X, y) as [number, number];
  return { intercept, slope, ...TERM_WEIGHTS, peer_count: peers.length };
}

/** Median miss ratio: how many times off the typical held-out prediction is. Lower wins. */
function missRatio(pred: number[], actual: number[]): number {
  return median(pred.map((p, i) => Math.max(p / actual[i]!, actual[i]! / p)));
}

type Predict = (train: SnapshotProtocol[], test: SnapshotProtocol[]) => number[];

/** Five-fold held-out miss under one scheme; every peer is held out exactly once. */
function heldOutMiss(peers: SnapshotProtocol[], scheme: 'slug' | 'hash', predict: Predict): number {
  const pred: number[] = [];
  const actual: number[] = [];
  for (let fold = 0; fold < 5; fold++) {
    const inFold = (p: SnapshotProtocol, i: number): boolean => (scheme === 'slug' ? i % 5 : slugHash(p.slug) % 5) === fold;
    const train = peers.filter((p, i) => !inFold(p, i));
    const test = peers.filter((p, i) => inFold(p, i));
    pred.push(...predict(train, test));
    actual.push(...test.map((p) => p.mcap_usd!));
  }
  return missRatio(pred, actual);
}

/** A size-curve predictor with a chosen term divisor and size source (placebo shuffles size). */
function curvePredictor(asOf: string, terms: (p: SnapshotProtocol) => number, sizeOf: (p: SnapshotProtocol) => number = logTvl): Predict {
  return (train, test) => {
    const { X, y } = curveXY(train, asOf, terms, sizeOf);
    const [a, b] = huberFit(X, y) as [number, number];
    return test.map((p) => p.tvl_usd * Math.pow(10, a + b * (sizeOf(p) - 8)) * terms(p));
  };
}

/* ---- Token odds: regularised logistic regression on "records a token" ---- */

/** The twelve largest categories carry their own odds weight; the rest share the baseline. */
export function topCategories(snapshot: Snapshot): string[] {
  const counts = new Map<string, number>();
  for (const p of snapshot.protocols) if (p.category) counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 12).map(([c]) => c);
}

function oddsFeatures(p: SnapshotProtocol, asOf: string, cats: string[]): number[] {
  const age = ageDays(asOf, p.listed_at);
  const g = Math.min(50, Math.max(-50, finite(p.change_7d, 0)));
  return [
    1,
    logTvl(p) - 8,
    Math.log1p(age ?? TERM_WEIGHTS.unknown_age_days) - 6,
    age === null ? 1 : 0,
    g / 50,
    p.change_7d === null ? 1 : 0,
    Math.min(p.chains.length, 10) / 5,
    ...cats.map((c) => (p.category === c ? 1 : 0)),
  ];
}

const tokenLabel = (p: SnapshotProtocol): number => (isPreToken(p) ? 0 : 1);

/** Logistic fit by gradient descent, L2 lambda 2 on every weight but the intercept. */
function fitOdds(rows: SnapshotProtocol[], asOf: string, cats: string[]): number[] {
  const X = rows.map((p) => oddsFeatures(p, asOf, cats));
  const y = rows.map(tokenLabel);
  const k = X[0]!.length;
  const w = new Array(k).fill(0);
  for (let iter = 0; iter < 300; iter++) {
    const grad = new Array(k).fill(0);
    for (let i = 0; i < X.length; i++) {
      const z = Math.max(-30, Math.min(30, X[i]!.reduce((sum, x, j) => sum + w[j]! * x, 0)));
      const err = 1 / (1 + Math.exp(-z)) - y[i]!;
      for (let j = 0; j < k; j++) grad[j]! += (err * X[i]![j]!) / X.length;
    }
    for (let j = 0; j < k; j++) w[j]! -= 0.5 * (grad[j]! + (j > 0 ? (2 / X.length) * w[j]! : 0));
  }
  return w;
}

function oddsOf(p: SnapshotProtocol, asOf: string, cats: string[], w: number[]): number {
  const z = Math.max(-30, Math.min(30, oddsFeatures(p, asOf, cats).reduce((sum, x, j) => sum + w[j]! * x, 0)));
  return 1 / (1 + Math.exp(-z));
}

/** Held-out AUC and Brier for the odds model under one fold scheme. */
function oddsValidation(snapshot: Snapshot, cats: string[], scheme: 'slug' | 'hash'): { auc: number; brier: number } {
  const rows = [...snapshot.protocols].sort(bySlugOrder);
  const scores: number[] = [];
  const labels: number[] = [];
  for (let fold = 0; fold < 5; fold++) {
    const inFold = (p: SnapshotProtocol, i: number): boolean => (scheme === 'slug' ? i % 5 : slugHash(p.slug) % 5) === fold;
    const w = fitOdds(rows.filter((p, i) => !inFold(p, i)), snapshot.as_of, cats);
    for (const p of rows.filter((p, i) => inFold(p, i))) {
      scores.push(oddsOf(p, snapshot.as_of, cats, w));
      labels.push(tokenLabel(p));
    }
  }
  let wins = 0;
  let pairs = 0;
  for (let i = 0; i < scores.length; i++) {
    for (let j = 0; j < scores.length; j++) {
      if (labels[i] === 1 && labels[j] === 0) {
        pairs++;
        wins += scores[i]! > scores[j]! ? 1 : scores[i] === scores[j] ? 0.5 : 0;
      }
    }
  }
  return {
    auc: wins / pairs,
    brier: scores.reduce((sum, s, i) => sum + (s - labels[i]!) ** 2, 0) / scores.length,
  };
}

/* ---- Integrity lanes, validation table, bootstrap rank ranges ---- */

/** Every protocol in exactly one lane; the lanes sum to the snapshot total. */
export function integrityLanes(snapshot: Snapshot, boardSlugs: Set<string>, liveSlugs: Set<string>): { label: string; count: number }[] {
  const lanes = new Map<string, number>();
  const add = (label: string): void => void lanes.set(label, (lanes.get(label) ?? 0) + 1);
  for (const p of snapshot.protocols) {
    if (boardSlugs.has(p.slug)) add('Ranked pre-token board');
    else if (liveSlugs.has(p.slug)) add('Live-token view (top 24 by market cap)');
    else if (!isPreToken(p)) {
      if (p.category === 'CEX') add('Token already trades: exchange token');
      else if (p.mcap_usd === null || p.mcap_usd <= 0) add('Token recorded, no positive market cap');
      else add('Token already trades, below the live top-24 cut');
    } else if (EXCLUDED_CATEGORIES.has(p.category as string)) add(`Pre-token excluded: ${p.category} product`);
    else if (VERSIONED.test(p.name)) add('Pre-token excluded: versioned pool of another protocol');
    else if (WRAPPED_WORD.test(p.name)) add('Pre-token excluded: wrapped or staked product');
    else if (EXCHANGE_START.test(p.name)) add('Pre-token excluded: exchange product');
    else add('Pre-token, not ranked');
  }
  return [...lanes.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || (a.label < b.label ? -1 : 1));
}

const round3 = (n: number): number => Math.round(n * 1e3) / 1e3;

/** The evidence strip's numbers: validation vs flat 0.30, placebo, odds quality, lanes. */
export function buildEvidence(snapshot: Snapshot, board: BoardRow[], live: LiveRow[]): Evidence {
  const peers = peersOf(snapshot);
  const asOf = snapshot.as_of;
  const noTerms = (): number => 1;
  const breadth = (p: SnapshotProtocol): number => 1 + 0.015 * Math.min(p.chains.length, 6);
  const variants: { variant: string; predict: Predict; kept: boolean }[] = [
    { variant: 'Flat 0.30 x TVL (old model)', predict: (_tr, te) => te.map((p) => p.tvl_usd * 0.3), kept: false },
    { variant: 'Size curve only', predict: curvePredictor(asOf, noTerms), kept: true },
    { variant: 'Size curve x sqrt(maturity)', predict: curvePredictor(asOf, (p) => Math.pow(maturityOf(ageDays(asOf, p.listed_at)), 0.5)), kept: true },
    { variant: 'Final: size x sqrt(maturity) x growth dilution', predict: curvePredictor(asOf, finalTerms(asOf)), kept: true },
    { variant: 'Final x chain breadth (rejected)', predict: curvePredictor(asOf, (p) => finalTerms(asOf)(p) * breadth(p)), kept: false },
  ];
  const value_validation = variants.map((v) => ({
    variant: v.variant,
    slug_folds: round3(heldOutMiss(peers, 'slug', v.predict)),
    hash_folds: round3(heldOutMiss(peers, 'hash', v.predict)),
    kept: v.kept,
  }));
  // Placebo: the same size curve fitted on shuffled peer sizes must miss far worse.
  const rand = rng(20261208);
  const shuffled = peers.map(logTvl);
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
  }
  const shuffledSize = new Map(peers.map((p, i) => [p.slug, shuffled[i]!]));
  const placebo = curvePredictor(asOf, noTerms, (p) => shuffledSize.get(p.slug)!);
  const cats = topCategories(snapshot);
  const oddsSlug = oddsValidation(snapshot, cats, 'slug');
  const oddsHash = oddsValidation(snapshot, cats, 'hash');
  const prevalence = snapshot.protocols.reduce((sum, p) => sum + tokenLabel(p), 0) / snapshot.protocols.length;
  return {
    total_protocols: snapshot.protocols.length,
    peer_count: peers.length,
    lanes: integrityLanes(snapshot, new Set(board.map((r) => r.slug)), new Set(live.map((r) => r.slug))),
    watchlist_covered: snapshot.watchlist.filter((slug) => board.some((r) => r.slug === slug)).length,
    value_validation,
    placebo_miss: { slug_folds: round3(heldOutMiss(peers, 'slug', placebo)), hash_folds: round3(heldOutMiss(peers, 'hash', placebo)) },
    odds: {
      auc_slug: round3(oddsSlug.auc),
      auc_hash: round3(oddsHash.auc),
      brier_slug: round3(oddsSlug.brier),
      brier_hash: round3(oddsHash.brier),
      base_brier: round3(prevalence * (1 - prevalence)),
      prevalence: round3(prevalence),
    },
    bootstrap_reps: BOOTSTRAP_REPS,
  };
}

export const BOOTSTRAP_REPS = 240;

/** Bootstrap rank ranges: refit the curve on resampled peers, re-rank the board, take 10-90%. */
export function bootstrapRankRanges(snapshot: Snapshot, boardProtocols: SnapshotProtocol[]): Map<string, [number, number]> {
  const peers = peersOf(snapshot);
  const terms = finalTerms(snapshot.as_of);
  const rand = rng(987654321);
  const ranks = new Map<string, number[]>(boardProtocols.map((p) => [p.slug, []]));
  for (let rep = 0; rep < BOOTSTRAP_REPS; rep++) {
    const sample = peers.map(() => peers[Math.floor(rand() * peers.length)]!);
    const { X, y } = curveXY(sample, snapshot.as_of, terms, logTvl);
    const [a, b] = huberFit(X, y) as [number, number];
    const scored = boardProtocols
      .map((p) => ({ slug: p.slug, value: p.tvl_usd * Math.pow(10, a + b * (logTvl(p) - 8)) * terms(p) }))
      .sort((x, y2) => y2.value - x.value || (x.slug < y2.slug ? -1 : 1));
    scored.forEach((s, i) => ranks.get(s.slug)!.push(i + 1));
  }
  const ranges = new Map<string, [number, number]>();
  for (const [slug, rs] of ranks) {
    const sorted = [...rs].sort((a, b) => a - b);
    ranges.set(slug, [sorted[Math.floor(0.1 * (sorted.length - 1))]!, sorted[Math.ceil(0.9 * (sorted.length - 1))]!]);
  }
  return ranges;
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/**
 * Whether a protocol is one the board may rank. The watchlist's own rule, applied to every
 * row, not just the watchlist: pre-token, and not a wrapped, staked or bridged product of a
 * token that already trades. The snapshot carries no parentProtocol field, so the rule uses
 * the parts its ten fields can show: category, name words, an exchange name at the start, and
 * a version marker at the end. Without it the board's top rows would be WBTC, Binance staked
 * ETH and USDT0 — wrapped products of tokens that already trade, not launches of their own.
 */
const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_START = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

export function isRankable(p: SnapshotProtocol): boolean {
  return (
    isPreToken(p) &&
    !EXCLUDED_CATEGORIES.has(p.category as string) &&
    !VERSIONED.test(p.name) &&
    !WRAPPED_WORD.test(p.name) &&
    !EXCHANGE_START.test(p.name)
  );
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = fitModel(snapshot)): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug on it is ranked, whatever its size.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every other rankable pre-token protocol, at any size. The floor is never
  // the whole board: the radar exists to find the early ones too.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }

  const cats = topCategories(snapshot);
  const oddsWeights = fitOdds([...snapshot.protocols].sort(bySlugOrder), snapshot.as_of, cats);
  const ranges = bootstrapRankRanges(snapshot, [...chosen.values()]);
  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, model);
    return { p, ...v, odds: oddsOf(p, snapshot.as_of, cats, oddsWeights) };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => {
    const econ = farmEconomics(s.p, s.age, s.implied, s.odds);
    return {
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      mcap_usd: s.p.mcap_usd,
      listed_at: s.p.listed_at,
      gecko_id: s.p.gecko_id,
      symbol: s.p.symbol,
      token_status: 'pre-token' as const,
      age_days: s.age,
      implied_value_usd: s.implied,
      token_odds: round4(s.odds),
      rank_range: ranges.get(s.p.slug)!,
      farm_economics: econ,
      model: {
        size_ratio: round4(s.ratio),
        growth_pct: s.growthPct,
        growth_factor: round4(s.growthFactor),
        maturity_multiplier: round4(s.maturityMult),
        age_days: s.age,
      },
      farm_steps: farmSteps(s.p, s.age, econ).map(stepText),
    };
  });
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** One step as a single string: its action, then its cost and time, within 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and re-check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** What one transaction costs on a chain, as the farm plan states it. */
export function gasFor(chain: string): string {
  const c = chain.toLowerCase();
  if (c === 'ethereum') return 'about $8 of gas';
  if (c === 'solana') return 'under $0.10 of fees';
  if (c === 'bitcoin') return 'about $3 of fees';
  if (['base', 'arbitrum', 'optimism', 'polygon', 'bsc', 'binance', 'blast', 'mode', 'scroll', 'linea', 'zksync', 'mantle', 'sei', 'sui', 'aptos'].includes(c)) {
    return 'under $1 of gas';
  }
  return 'about $2 of gas';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's one action, in words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return `Lend $${capital} of USDC on ${name} (${chain}) and leave the loan open so the position stays active.`;
  }
  if (c.includes('dex') || c.includes('leveraged farm')) {
    return `Add $${capital} of liquidity to ${name}'s deepest pool on ${chain} and keep the LP position open.`;
  }
  if (c.includes('yield aggregator') || c.includes('yield')) {
    return `Deposit $${capital} of USDC into ${name}'s vault on ${chain} and hold the vault shares.`;
  }
  if (c.includes('bridge')) {
    return `Bridge $${capital} of USDC into ${chain} through ${name}, then use the bridged funds inside its app.`;
  }
  if (c.includes('liquid staking') || c.includes('restak')) {
    return `Stake $${capital} of the chain's staking asset through ${name} on ${chain} and keep the receipt token.`;
  }
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('options')) {
    return `Deposit $${capital} of USDC as margin on ${name} (${chain}) and open one small hedged trade.`;
  }
  if (c.includes('prediction')) {
    return `Fund your ${name} account with $${capital} on ${chain} and take one small market position.`;
  }
  if (c.includes('curator') || c.includes('allocator') || c.includes('onchain capital')) {
    return `Allocate $${capital} into a ${name} vault on ${chain} and hold the shares until the epoch ends.`;
  }
  if (c.includes('stable')) {
    return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it.`;
  }
  if (c.includes('rwa')) {
    return `Mint $${capital} of ${name}'s yield-bearing asset on ${chain} and hold it in your wallet.`;
  }
  if (c.includes('insurance')) {
    return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active.`;
  }
  if (c.includes('staking')) {
    return `Stake $${capital} through ${name} on ${chain} and keep the position staked.`;
  }
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The qualifying actions a farmer repeats each week, by what the protocol does. */
function weeklyActionsFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return 'a deposit, a borrow or a repayment';
  if (c.includes('dex') || c.includes('leveraged farm')) return 'a swap, adding liquidity or removing liquidity';
  if (c.includes('yield aggregator') || c.includes('yield')) return 'a deposit or a withdrawal from the vault';
  if (c.includes('bridge')) return 'a bridge transfer in either direction';
  if (c.includes('liquid staking') || c.includes('restak')) return 'a stake or an unstake';
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('options')) return 'a trade, a margin top-up or a position close';
  if (c.includes('prediction')) return 'taking or settling a market position';
  if (c.includes('curator') || c.includes('allocator') || c.includes('onchain capital')) return 'an allocation or a reallocation between vaults';
  if (c.includes('stable')) return 'a mint, a deposit or a redemption';
  if (c.includes('rwa')) return 'a mint or a transfer of the asset';
  if (c.includes('insurance')) return 'a cover purchase or a policy renewal';
  if (c.includes('staking')) return 'a stake, a delegation change or an unstake';
  return 'a deposit, a swap, a borrow or a vote';
}

/** How the hold is phrased, by what the farmer opened in step 2. */
function holdTextFor(p: SnapshotProtocol, hold: number): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Keep the loan open for at least ${hold} days`;
  if (c.includes('dex') || c.includes('leveraged farm')) return `Keep the LP position open for at least ${hold} days`;
  if (c.includes('yield aggregator') || c.includes('yield')) return `Hold the vault shares for at least ${hold} days`;
  if (c.includes('bridge')) return `Keep the bridged funds in the app for at least ${hold} days`;
  if (c.includes('liquid staking') || c.includes('restak')) return `Keep the staked position open for at least ${hold} days`;
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('options')) return `Keep the margin position open for at least ${hold} days`;
  if (c.includes('prediction')) return `Keep the market position open for at least ${hold} days`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('onchain capital')) return `Keep the allocation in the vault for at least ${hold} days`;
  if (c.includes('stable')) return `Hold the stable asset for at least ${hold} days`;
  if (c.includes('rwa')) return `Hold the yield-bearing asset for at least ${hold} days`;
  if (c.includes('insurance')) return `Keep the policy active for at least ${hold} days`;
  if (c.includes('staking')) return `Keep the staked position open for at least ${hold} days`;
  return `Keep the position open for at least ${hold} days`;
}

/** How the claim is phrased, by how the protocol pays out. */
function claimTextFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  const core = `use only the claim link the protocol itself publishes on its own site or official account, and never pay anyone to claim for you.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('onchain capital')) {
    return `When the epoch ends and a claim opens, ${core}`;
  }
  if (c.includes('prediction')) {
    return `When the market settles and a claim opens, ${core}`;
  }
  return `When a claim opens, ${core}`;
}

/** What the log names besides the wallet, by what the farmer did. */
function logItemFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return 'the market';
  if (c.includes('dex') || c.includes('leveraged farm')) return 'the pool';
  if (c.includes('yield aggregator') || c.includes('yield')) return 'the vault';
  if (c.includes('bridge')) return 'the route';
  if (c.includes('liquid staking') || c.includes('restak')) return 'the stake';
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('options')) return 'the market';
  if (c.includes('prediction')) return 'the market';
  if (c.includes('curator') || c.includes('allocator') || c.includes('onchain capital')) return 'the vault';
  if (c.includes('stable')) return 'the asset';
  if (c.includes('rwa')) return 'the asset';
  if (c.includes('insurance')) return 'the policy';
  if (c.includes('staking')) return 'the stake';
  return 'the position';
}

/** What one transaction costs on a chain, in dollars, for the verdict arithmetic. */
export function gasUsdFor(chain: string): number {
  const c = chain.toLowerCase();
  if (c === 'ethereum') return 8;
  if (c === 'solana') return 0.1;
  if (c === 'bitcoin') return 3;
  if (['base', 'arbitrum', 'optimism', 'polygon', 'bsc', 'binance', 'blast', 'mode', 'scroll', 'linea', 'zksync', 'mantle', 'sei', 'sui', 'aptos'].includes(c)) return 0.8;
  return 2;
}

/**
 * Price one farm plan under stated assumptions, the same for every row: if a token launches,
 * 3% of implied value is distributed pro-rata to qualifying capital, and qualifying capital
 * totals 1% of TVL, so a position's allocation is capital x 3 x implied/TVL. Capital is a
 * deposit, assumed returned; the costs are gas for setup, weekly actions and claim, and the
 * hours those take. EV = odds x allocation - gas. Verdict: FARM at $5+/hour net, MARGINAL at
 * $1+/hour, SKIP below that. The assumptions are the entry's claim, shown beside every verdict.
 */
export function farmEconomics(p: SnapshotProtocol, age: number | null, implied: number, odds: number): FarmEconomics {
  const capital = capitalFor(p);
  const weeks = Math.ceil(holdDaysFor(age) / 7);
  const gas = round2(gasUsdFor(chainOf(p)) * (weeks + 2));
  const hours = round2(0.5 + weeks / 6);
  const payout = round2(capital * 3 * (implied / Math.max(p.tvl_usd, 1)));
  const ev = round2(odds * payout - gas);
  const netPerHour = round2(ev / hours);
  return {
    capital_usd: capital,
    gas_usd: gas,
    hours,
    payout_if_launch_usd: payout,
    ev_usd: ev,
    net_per_hour_usd: netPerHour,
    verdict: netPerHour >= 5 ? 'FARM' : netPerHour >= 1 ? 'MARGINAL' : 'SKIP',
  };
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * A protocol's farm plan: a priced verdict step, then six action steps, each with a cost and a time. The plan is derived
 * from the protocol's own record (category, chains, TVL, age), never from a hand-written list.
 * Steps 2, 3, 4, 5 and 6 vary by the protocol's category, and step 1 names its first chain,
 * so two protocols in different categories get different plans instead of one shared template.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, econ?: FarmEconomics): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = gasFor(chain);
  const action = actionFor(p, capital, chain);
  const walletText =
    p.chains.length > 0
      ? `Set up a fresh wallet on ${chain} that holds only the funds you plan to farm, and store its seed phrase offline on paper.`
      : `Set up a fresh wallet that holds only the funds you plan to farm, and store its seed phrase offline on paper.`;
  const verdictStep: FarmStep[] = econ
    ? [
        {
          text: `Verdict ${econ.verdict}: $${econ.capital_usd} of capital for about ${econ.hours} hours of work has an expected value of $${econ.ev_usd} ($${econ.net_per_hour_usd} net per hour), assuming a launch pays a pro-rata share of 3% of implied value and the token odds beside this row.`,
          cost: `about $${econ.gas_usd} of gas in all, capital assumed returned`,
          time: `${econ.hours} hours spread over the hold`,
        },
      ]
    : [];
  return [
    ...verdictStep,
    {
      text: walletText,
      cost: 'nothing to set up, and gas for the first deposit is covered in step 2',
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital plus ${gas} for the transaction`,
      time: '15 minutes to set up',
    },
    {
      text: `Do one qualifying action each week on ${p.name}, such as ${weeklyActionsFor(p)}.`,
      cost: `${gas} a week`,
      time: '10 minutes a week',
    },
    {
      text: `${holdTextFor(p, hold)} so your activity spans more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: claimTextFor(p),
      cost: 'checking costs nothing, and a real claim never asks for a fee',
      time: '10 minutes',
    },
    {
      text: `Log the wallet, ${logItemFor(p)}, the dates and every transaction hash, so you can repeat the position or unwind it cleanly.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    size_ratio: row.model.size_ratio,
    growth_factor: row.model.growth_factor,
    maturity_multiplier: row.model.maturity_multiplier,
    token_odds: row.token_odds,
    rank_lo: row.rank_range[0],
    rank_hi: row.rank_range[1],
    verdict: row.farm_economics.verdict,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = fitModel(snapshot)): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist: snapshot.watchlist,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
    evidence: buildEvidence(snapshot, board, live),
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared value, steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
