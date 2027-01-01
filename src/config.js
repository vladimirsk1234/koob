// All tunable Koob numbers live here so a later simulation pass can retune
// the run without hunting through gameplay or UI code.
export const CONFIG = Object.freeze({
  version: '0.6.5',

  startSeconds: 120,
  timeCap: 140,
  mistakePenalty: 4,
  timeBonusMin: 1,
  timeBonusBase: 1,
  timeBonusAmplitude: 7.8,
  timeBonusDecay: 34,
  warnAtSeconds: 10,

  milestoneEvery: 10,
  milestoneSeconds: 3,
  maxMultiplier: 5,
  basePoints: 6,
  pointsPerLargerTile: 1,
  comboWindowSeconds: 3,
  comboFactor: 2,
  specialScoreFactor: 1.5,
  starAnswers: 3,
  freezeSeconds: 5,
  specialTimeSeconds: 5,

  hintsPerRun: 2,

  lockMovesShort: 2,
  lockMovesLong: 3,
  lockLongChanceStart: 0.25,
  lockLongChanceEnd: 0.7,

  earlyCap: 99,
  lateCapMax: 150,
  lateCapAfterSeconds: 480,
  lateCapAfterCorrect: 90,
  lateCapStep: 10,
  lateCapEverySeconds: 60,

  stage2At: 15,
  stage3At: 30,
  stage4At: 50,
  stage5At: 70,
  ring3At: 30,
  ring4At: 70,
  sawtoothEasyMoves: 3,
  adaptMistakes: 2,
  adaptRecoverStreak: 6,
  minPairsSmall: 2,
  minPairsLarge: 3,

  stage1TileMax: 19,
  stage1TargetMin: 10,
  stage1TargetMax: 16,
  stage2TileMax: 29,
  stage2TargetMax: 30,
  stage3FactorMax: 5,
  stage3ProductMax: 50,
  stage4FactorMax: 9,
  stage4ProductMax: 99,
  stage5DividendMax: 99,

  unlockAppearWithin: 2,
  roundMin: 4,
  roundMax: 6,
  firstSubtractRound: 5,
  addSubTargetEveryMin: 3,
  addSubTargetEveryMax: 4,
  mulDivTargetEvery: 1,
  mulDivTargetCap: 50,
  targetRampAfter: 15,
  targetRampEvery: 1,
  targetRampStepDown: 4,
  subtractStartMax: 16,
  subtractRampAfter: 15,

  bonusDelaySeconds: 45,
  bonusCooldownMoves: 7,
  bonusChanceBase: 0.16,
  bonusChancePerDifficulty: 0.06,
  bonusMissBoost: 0.35,
  bonusChanceCap: 0.42,

  minTilePx: 44,
  lockFlashMs: 350,
  reopenStaggerMs: 40,
  milestoneMs: 1350,
  rotateDelayMs: 350,
  rotationMs: 800,
  rotationReducedMs: 160,
  cameraPullScale: 0.92,
  growPopMs: 420,

  adEveryRuns: 2,
  adMinSessionSeconds: 180,
  adNativeTimeoutMs: 12000
});

export const SPECIALS = Object.freeze(['time', 'freeze', 'star', 'burst']);

export function boardSizeForRings(rings) {
  return rings * 2 + 1;
}

export function centerOf(size) {
  return Math.floor((size * size) / 2);
}

export function timeBonusSeconds(correctSoFar) {
  const n = Math.max(0, Number(correctSoFar) || 0);
  const raw = CONFIG.timeBonusBase + CONFIG.timeBonusAmplitude * Math.exp(-n / CONFIG.timeBonusDecay);
  return Math.max(CONFIG.timeBonusMin, raw);
}

export function stageFromCorrect(correct) {
  const n = Math.max(0, correct);
  if (n >= CONFIG.stage5At) return 5;
  if (n >= CONFIG.stage4At) return 4;
  if (n >= CONFIG.stage3At) return 3;
  if (n >= CONFIG.stage2At) return 2;
  return 1;
}

export function valueCapAt(playSeconds, correct, lateStartedAt) {
  const late = playSeconds >= CONFIG.lateCapAfterSeconds || correct >= CONFIG.lateCapAfterCorrect;
  if (!late) return CONFIG.earlyCap;
  const started = Number.isFinite(lateStartedAt) ? lateStartedAt : playSeconds;
  const steps = Math.max(0, Math.floor((playSeconds - started) / CONFIG.lateCapEverySeconds));
  return Math.min(CONFIG.lateCapMax, CONFIG.earlyCap + steps * CONFIG.lateCapStep);
}

export function ringsFor(correct, maxSize) {
  let rings = 2;
  if (correct >= CONFIG.ring3At) rings = 3;
  if (boardSizeForRings(rings) > maxSize) rings = 2;
  return rings;
}

export function gentleTargetMax(correct, adaptNotch = 0) {
  const n = Math.max(0, correct);
  const grown = n < CONFIG.targetRampAfter
    ? CONFIG.stage1TargetMax
    : CONFIG.stage1TargetMax + Math.floor((n - CONFIG.targetRampAfter + 1) / CONFIG.targetRampEvery);
  return Math.max(CONFIG.stage1TargetMin, grown - Math.max(0, adaptNotch) * CONFIG.targetRampStepDown);
}

export function gentleSubtractMax(subtractCorrect, adaptNotch = 0) {
  const n = Math.max(0, subtractCorrect);
  const grown = n < CONFIG.subtractRampAfter
    ? CONFIG.subtractStartMax
    : CONFIG.subtractStartMax + Math.floor((n - CONFIG.subtractRampAfter + 1) / CONFIG.targetRampEvery);
  return Math.max(2, grown - Math.max(0, adaptNotch) * CONFIG.targetRampStepDown);
}

export function stageRules(stage, cap = CONFIG.earlyCap) {
  const s = Math.min(5, Math.max(1, stage));
  const limit = Math.max(9, cap);
  if (s === 1) {
    return {
      stage: 1, faces: 1,
      tileMax: Math.min(limit, CONFIG.stage1TileMax),
      targetMin: CONFIG.stage1TargetMin,
      targetMax: Math.min(limit, CONFIG.stage1TargetMax),
      factorMax: 0, productMax: 0, dividendMax: 0
    };
  }
  if (s === 2) {
    return {
      stage: 2, faces: 2,
      tileMax: Math.min(limit, CONFIG.stage2TileMax),
      targetMin: 4,
      targetMax: Math.min(limit, CONFIG.stage2TargetMax),
      factorMax: 0, productMax: 0, dividendMax: 0
    };
  }
  if (s === 3) {
    return {
      stage: 3, faces: 3,
      tileMax: Math.min(limit, CONFIG.stage3ProductMax),
      targetMin: 4,
      targetMax: Math.min(limit, CONFIG.stage2TargetMax),
      factorMax: CONFIG.stage3FactorMax,
      productMax: Math.min(limit, CONFIG.stage3ProductMax),
      dividendMax: 0
    };
  }
  if (s === 4) {
    return {
      stage: 4, faces: 3,
      tileMax: Math.min(limit, CONFIG.stage4ProductMax),
      targetMin: 4,
      targetMax: Math.min(limit, 40),
      factorMax: CONFIG.stage4FactorMax,
      productMax: Math.min(limit, CONFIG.stage4ProductMax),
      dividendMax: 0
    };
  }
  return {
    stage: 5, faces: 4,
    tileMax: Math.min(limit, Math.max(CONFIG.stage5DividendMax, Math.min(limit, 99))),
    targetMin: 4,
    targetMax: Math.min(limit, 48 + Math.max(0, limit - 99)),
    factorMax: Math.min(12, CONFIG.stage4FactorMax + (limit > 99 ? 1 : 0)),
    productMax: Math.min(limit, Math.max(CONFIG.stage4ProductMax, limit > 99 ? limit : 99)),
    dividendMax: Math.min(limit, Math.max(CONFIG.stage5DividendMax, limit > 99 ? limit : 99))
  };
}

export function unlockedFaces(stage) {
  return stageRules(stage).faces;
}

export function streakMultiplier(streak) {
  return Math.min(CONFIG.maxMultiplier, 1 + Math.floor(Math.max(0, streak) / CONFIG.milestoneEvery));
}

export function difficultyAt(stage) {
  return Math.min(1, Math.max(0, (stage - 1) / 4));
}

export function lockLongChance(difficulty) {
  const d = Math.min(1, Math.max(0, difficulty));
  return CONFIG.lockLongChanceStart + (CONFIG.lockLongChanceEnd - CONFIG.lockLongChanceStart) * d;
}

export function bonusAttemptChance(difficulty, consecutiveMisses) {
  const d = Math.min(1, Math.max(0, difficulty));
  const misses = Math.max(0, consecutiveMisses);
  const raw = (CONFIG.bonusChanceBase + CONFIG.bonusChancePerDifficulty * d) * (1 + CONFIG.bonusMissBoost * misses);
  return Math.min(CONFIG.bonusChanceCap, raw);
}

export function clampValue(value, cap) {
  return Math.min(cap, Math.max(1, Math.round(value)));
}

export function pairScore(a, b, { multiplier = 1, combo = false, special = false, star = false } = {}) {
  const larger = Math.max(Number(a) || 0, Number(b) || 0);
  let points = (CONFIG.basePoints + larger * CONFIG.pointsPerLargerTile) * Math.max(1, multiplier);
  if (star) points *= 2;
  if (special) points *= CONFIG.specialScoreFactor;
  if (combo) points *= CONFIG.comboFactor;
  return Math.round(points);
}

export function utcDateKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function dailyNumber(date = new Date()) {
  const start = Date.UTC(2026, 0, 1);
  const today = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return Math.floor((today - start) / 86400000) + 1;
}

export function dailySeed(dateKey = utcDateKey()) {
  let hash = 2166136261;
  for (let i = 0; i < dateKey.length; i++) {
    hash ^= dateKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export function tilePxFor(size, cubePx) {
  const gap = 4;
  const pad = 16;
  return (cubePx - pad - gap * (size - 1)) / size;
}

export function maxBoardSizeFor(cubePx) {
  const room = Number(cubePx) || 0;
  return tilePxFor(7, room) >= CONFIG.minTilePx ? 7 : 5;
}
