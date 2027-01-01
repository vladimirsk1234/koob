// Koob: pure arithmetic, timer, and progression. No DOM, clock, or rendering.
import {
  CONFIG,
  SPECIALS,
  timeBonusSeconds,
  stageFromCorrect,
  stageRules,
  gentleTargetMax,
  gentleSubtractMax,
  unlockedFaces,
  streakMultiplier,
  difficultyAt,
  lockLongChance,
  bonusAttemptChance,
  valueCapAt,
  ringsFor,
  boardSizeForRings,
  centerOf,
  clampValue,
  pairScore
} from './config.js';

export {
  CONFIG,
  SPECIALS,
  timeBonusSeconds,
  stageFromCorrect,
  stageRules,
  gentleTargetMax,
  gentleSubtractMax,
  unlockedFaces,
  streakMultiplier,
  difficultyAt,
  valueCapAt,
  ringsFor,
  centerOf
};

export const OPERATIONS = [
  { id: 'add', sign: '+', title: 'Addition', color: '#2f8a57' },
  { id: 'subtract', sign: '−', title: 'Subtraction', color: '#2f6fbf' },
  { id: 'multiply', sign: '×', title: 'Multiplication', color: '#d07a22' },
  { id: 'divide', sign: '÷', title: 'Division', color: '#7a4fb0' }
];

const int = (rng, lo, hi) => lo + Math.floor(rng() * (Math.max(lo, hi) - lo + 1));
const pick = (rng, list) => list[int(rng, 0, list.length - 1)];

export function answer(op, a, b) {
  switch (op) {
    case 'add': return a + b;
    case 'subtract': return a - b;
    case 'multiply': return a * b;
    case 'divide': return b !== 0 && a % b === 0 ? a / b : NaN;
    default: return NaN;
  }
}

export function pairsFor(face) {
  const result = [];
  const rules = face.rules;
  if (face.op === 'add' || face.op === 'subtract') {
    for (let a = 1; a <= rules.tileMax; a++) for (let b = 1; b <= rules.tileMax; b++) {
      if (answer(face.op, a, b) === face.target) result.push([a, b]);
    }
    return result;
  }
  if (face.op === 'multiply') {
    for (let a = 2; a <= rules.factorMax; a++) for (let b = 2; b <= rules.factorMax; b++) {
      if (a * b === face.target && a * b <= rules.productMax) result.push([a, b]);
    }
    return result;
  }
  for (let factor = 2; factor <= rules.factorMax; factor++) {
    for (let quotient = 2; quotient <= rules.factorMax; quotient++) {
      const dividend = factor * quotient;
      if (dividend <= rules.dividendMax && quotient === face.target) result.push([dividend, factor]);
    }
  }
  return result;
}

function orderedOp(op) { return op === 'subtract' || op === 'divide'; }
function dynamicEvery(op) {
  return op === 'multiply' || op === 'divide' ? CONFIG.mulDivTargetEvery : null;
}

export function usable(tile, move) {
  return Boolean(tile) && tile.lockUntil <= move;
}

export function findSolution(face, move, { bonus = false, required = null } = {}) {
  const found = listSolutions(face, move, { bonus, required });
  return found[0] || null;
}

export function distinctPairCount(face, move) {
  const seen = new Set();
  for (const [i, j] of listSolutions(face, move)) {
    if (face.op === 'subtract' || face.op === 'divide') seen.add(i + ':' + j);
    else seen.add(Math.min(i, j) + ':' + Math.max(i, j));
  }
  return seen.size;
}

export function listSolutions(face, move, { bonus = false, required = null } = {}) {
  const found = [];
  const n = face.tiles.length;
  for (let i = 0; i < n; i++) {
    const a = face.tiles[i];
    if (!usable(a, move)) continue;
    for (let j = 0; j < n; j++) {
      const b = face.tiles[j];
      if (i === j || !usable(b, move)) continue;
      if (required !== null && i !== required && j !== required) continue;
      if (bonus && !a.special && !b.special) continue;
      if (answer(face.op, a.value, b.value) === face.target) found.push([i, j]);
    }
  }
  return found;
}

function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = int(rng, 0, i);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function randomValue(face, rng) {
  const rules = face.rules;
  if (face.op === 'multiply') return int(rng, 2, rules.factorMax);
  if (face.op === 'divide') {
    if (rng() < 0.45) return int(rng, 2, rules.factorMax);
    const factor = int(rng, 2, rules.factorMax);
    const quotient = int(rng, 2, rules.factorMax);
    return Math.min(rules.dividendMax, factor * quotient);
  }
  return int(rng, 1, rules.tileMax);
}

function addTarget(face, rng, previous) {
  const lo = face.rules.targetMin;
  const hi = Math.min(face.cap, face.rules.targetMax, face.rules.tileMax * 2);
  const choices = [];
  for (let n = lo; n <= hi; n++) if (n !== previous) choices.push(n);
  return pick(rng, choices.length ? choices : [lo]);
}

function subtractTarget(face, rng, previous) {
  const hi = Math.max(2, Math.min(face.rules.targetMax, face.rules.tileMax - 1, 12 + face.rules.stage * 2));
  const choices = [];
  for (let n = 2; n <= hi; n++) if (n !== previous) choices.push(n);
  return pick(rng, choices.length ? choices : [2]);
}

function multiplyTarget(face, rng, previous) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const a = int(rng, 2, face.rules.factorMax);
    const b = int(rng, 2, face.rules.factorMax);
    const product = a * b;
    if (product !== previous && product <= face.rules.productMax && product <= face.cap) return product;
  }
  const valid = [];
  for (let a = 2; a <= face.rules.factorMax; a++) for (let b = 2; b <= face.rules.factorMax; b++) {
    const product = a * b;
    if (product !== previous && product <= face.rules.productMax && product <= face.cap) valid.push(product);
  }
  return valid.length ? pick(rng, valid) : 4;
}

function divideTarget(face, rng, previous) {
  const hi = Math.min(face.rules.factorMax, CONFIG.mulDivTargetCap, face.rules.targetMax || CONFIG.mulDivTargetCap);
  const choices = [];
  for (let n = 2; n <= hi; n++) if (n !== previous) choices.push(n);
  return pick(rng, choices.length ? choices : [2]);
}

function targetFits(face) {
  const rules = face.rules;
  const target = face.target;
  if (!Number.isFinite(target) || target < 1 || target > face.cap) return false;
  if (face.op === 'add') return target >= rules.targetMin && target <= Math.min(rules.targetMax, rules.tileMax * 2, face.cap);
  if (face.op === 'subtract') return target >= 2 && target < rules.tileMax;
  if (face.op === 'multiply') return pairsFor(face).length > 0;
  return target >= 2 && target <= rules.factorMax;
}

function targetFor(face, rng, previous = null) {
  if (face.op === 'add') return addTarget(face, rng, previous);
  if (face.op === 'subtract') return subtractTarget(face, rng, previous);
  if (face.op === 'multiply') return multiplyTarget(face, rng, previous);
  return divideTarget(face, rng, previous);
}

function plantPair(face, move, rng, indices) {
  const free = indices ?? face.tiles.flatMap((tile, i) => usable(tile, move) ? [i] : []);
  if (free.length < 2) return null;
  const options = pairsFor(face);
  if (!options.length) return null;
  const pair = pick(rng, options);
  const [i, j] = shuffle([...free], rng);
  face.tiles[i].value = clampValue(pair[0], face.cap);
  face.tiles[j].value = clampValue(pair[1], face.cap);
  return [i, j];
}

function unlockUntilFree(face, move, needed = 2) {
  const locked = face.tiles
    .map((tile, i) => tile && tile.lockUntil > move ? [i, tile.lockUntil] : null)
    .filter(Boolean)
    .sort((a, b) => a[1] - b[1]);
  let free = face.tiles.filter(tile => usable(tile, move)).length;
  const opened = [];
  for (const [i] of locked) {
    if (free >= needed) break;
    face.tiles[i].lockUntil = 0;
    opened.push(i);
    free++;
  }
  return opened;
}

function specialIndex(face, move) {
  return face.tiles.findIndex(tile => usable(tile, move) && tile.special);
}

function ensureBonusPair(face, move, rng) {
  const index = specialIndex(face, move);
  if (index < 0) return [];
  if (findSolution(face, move, { bonus: true, required: index })) return [];
  const partners = face.tiles.flatMap((tile, i) => usable(tile, move) && i !== index ? [i] : []);
  if (!partners.length) return [];
  const options = pairsFor(face);
  if (!options.length) return [];
  const pair = pick(rng, options);
  const partner = pick(rng, partners);
  face.tiles[index].value = clampValue(pair[0], face.cap);
  face.tiles[partner].value = clampValue(pair[1], face.cap);
  return [index, partner];
}

function wantedPairs(face, move) {
  if (move < 15) return face.size >= 7 ? 3 : 3;
  return 2;
}

function minPairs(move) {
  return move < 15 ? 2 : 1;
}

function reshuffleOpen(face, move, rng) {
  const changed = [];
  for (let i = 0; i < face.tiles.length; i++) {
    const tile = face.tiles[i];
    if (!usable(tile, move)) continue;
    tile.value = randomValue(face, rng);
    changed.push(i);
  }
  return changed;
}

function ensureSolvable(face, move, rng) {
  const changed = [];
  if (face.tiles.filter(tile => usable(tile, move)).length < 2) {
    changed.push(...unlockUntilFree(face, move, 2));
  }
  let guard = 0;
  while (distinctPairCount(face, move) < wantedPairs(face, move) && guard++ < 8) {
    const used = new Set(listSolutions(face, move).flat());
    const free = face.tiles.flatMap((tile, i) => usable(tile, move) && !used.has(i) ? [i] : []);
    const planted = plantPair(face, move, rng, free.length >= 2 ? free : null);
    if (!planted) break;
    changed.push(...planted);
  }
  changed.push(...ensureBonusPair(face, move, rng));
  if (distinctPairCount(face, move) < minPairs(move) || !findSolution(face, move)) {
    changed.push(...reshuffleOpen(face, move, rng));
    const planted = plantPair(face, move, rng);
    if (planted) changed.push(...planted);
    guard = 0;
    while (distinctPairCount(face, move) < minPairs(move) && guard++ < 6) {
      const plantedMore = plantPair(face, move, rng);
      if (!plantedMore) break;
      changed.push(...plantedMore);
    }
  }
  if (face.tiles.filter(tile => usable(tile, move)).length < 2) {
    changed.push(...unlockUntilFree(face, move, 2));
  }
  return [...new Set(changed)];
}

function makeTile() {
  return { value: 1, lockUntil: 0, special: null };
}

function remapTiles(face, nextSize, rng) {
  const prevSize = face.size;
  const prev = face.tiles;
  const next = Array.from({ length: nextSize * nextSize }, () => null);
  const grown = [];
  const shift = (nextSize - prevSize) / 2;
  for (let r = 0; r < nextSize; r++) {
    for (let c = 0; c < nextSize; c++) {
      const i = r * nextSize + c;
      if (i === centerOf(nextSize)) continue;
      const or = r - shift;
      const oc = c - shift;
      if (or >= 0 && oc >= 0 && or < prevSize && oc < prevSize) {
        const old = prev[or * prevSize + oc];
        next[i] = old && (or * prevSize + oc) !== centerOf(prevSize) ? old : makeTile();
        if (!old || (or * prevSize + oc) === centerOf(prevSize)) {
          next[i].value = randomValue(face, rng);
          grown.push(i);
        }
      } else {
        next[i] = makeTile();
        next[i].value = randomValue(face, rng);
        grown.push(i);
      }
    }
  }
  face.size = nextSize;
  face.tiles = next;
  return grown;
}

const OP_STAGE = { add: 1, subtract: 2, multiply: 3, divide: 5 };

function rulesFor(op, stage, cap, correct = 0, adaptNotch = 0, subtractCorrect = 0) {
  const rules = { ...stageRules(Math.max(stage, OP_STAGE[op] || 1), cap) };
  if (op === 'add') {
    const gentle = gentleTargetMax(correct, adaptNotch);
    rules.targetMax = cap > CONFIG.earlyCap ? Math.min(cap, Math.max(gentle, cap - adaptNotch * CONFIG.targetRampStepDown)) : Math.min(rules.targetMax, gentle, CONFIG.earlyCap);
  }
  if (op === 'subtract') {
    const gentle = gentleSubtractMax(subtractCorrect, adaptNotch);
    rules.tileMax = Math.min(rules.tileMax, gentle, cap);
    rules.targetMax = Math.min(rules.targetMax, gentle, Math.max(2, rules.tileMax - 1));
  }
  if (op === 'multiply' || op === 'divide') {
    rules.productMax = Math.min(CONFIG.mulDivTargetCap, rules.productMax);
    rules.dividendMax = Math.min(rules.dividendMax, CONFIG.earlyCap);
    rules.factorMax = Math.min(rules.factorMax, CONFIG.mulDivTargetCap);
    rules.targetMax = Math.min(CONFIG.mulDivTargetCap, rules.productMax || rules.factorMax);
  }
  return rules;
}

function capFor(op, cap) {
  return op === 'multiply' || op === 'divide' ? Math.min(cap, CONFIG.earlyCap) : cap;
}

function makeFace(op, rules, cap, size, rng) {
  const face = {
    op,
    rules,
    size,
    cap,
    target: 10,
    targetIn: dynamicEvery(op) ?? int(rng, CONFIG.addSubTargetEveryMin, CONFIG.addSubTargetEveryMax),
    tiles: []
  };
  remapTiles(face, size, rng);
  face.target = targetFor(face, rng);
  for (const tile of face.tiles) if (tile) tile.value = randomValue(face, rng);
  ensureSolvable(face, 0, rng);
  return face;
}

function roundLength(rng, faceIndex, correct) {
  if (faceIndex === 1 && correct <= 16) return CONFIG.firstSubtractRound;
  return int(rng, CONFIG.roundMin, CONFIG.roundMax);
}

function cubeHasSpecial(faces) {
  return faces.some(face => face.tiles.some(tile => tile?.special));
}

function nextUnlockedFace(from, available) {
  if (available <= 1) return 0;
  return (from + 1) % available;
}

export class KoobGame {
  constructor({ rng = Math.random, best = 0, zen = false, maxSize = 7 } = {}) {
    this.rng = rng;
    this.best = Number.isFinite(best) ? Math.max(0, Math.floor(best)) : 0;
    this.zen = Boolean(zen);
    this.maxSize = maxSize >= 7 ? 7 : 5;
    this.reset();
  }

  reset() {
    this.correct = 0;
    this.subtractCorrect = 0;
    this.mistakes = 0;
    this.mistakeRun = 0;
    this.adaptNotch = 0;
    this.recoverStreak = 0;
    this.sawtoothLeft = 0;
    this.score = 0;
    this.streak = 0;
    this.longest = 0;
    this.multiplier = 1;
    this.timeLeft = CONFIG.startSeconds;
    this.playSeconds = 0;
    this.warned = false;
    this.lastAvailable = 1;
    this.pendingUnlock = null;
    this.faceIndex = 0;
    this.round = 1;
    this.remaining = roundLength(this.rng, 0, 0);
    this.selected = null;
    this.over = false;
    this.hints = CONFIG.hintsPerRun;
    this.hinted = null;
    this.endReason = null;
    this.bonusCooldownUntil = 0;
    this.bonusMisses = 0;
    this.bonusesCollected = 0;
    this.starLeft = 0;
    this.freezeLeft = 0;
    this.lastCorrectAt = -999;
    this.lateStartedAt = null;
    this.startBest = this.best;
    this.peakRings = 2;
    this.grown = [];
    this.faces = OPERATIONS.map(({ id }) => makeFace(id, rulesFor(id, 1, CONFIG.earlyCap, 0, 0), capFor(id, CONFIG.earlyCap), 5, this.rng));
    this.syncRules();
  }

  get face() { return this.faces[this.faceIndex]; }
  get baseStage() { return stageFromCorrect(this.correct); }
  get stage() {
    let stage = this.baseStage;
    if (this.sawtoothLeft > 0) stage = Math.max(1, stage - 1);
    stage = Math.max(1, stage - this.adaptNotch);
    return stage;
  }
  get rules() { return stageRules(this.stage, this.cap); }
  get cap() { return valueCapAt(this.playSeconds, this.correct, this.lateStartedAt); }
  get operationStage() { return Math.max(1, this.baseStage - this.adaptNotch); }
  get availableFaces() { return unlockedFaces(this.operationStage); }
  get difficulty() { return difficultyAt(this.stage); }
  get boardSize() { return boardSizeForRings(this.peakRings); }
  get center() { return centerOf(this.boardSize); }

  noteLateCap() {
    if (this.lateStartedAt === null && (this.playSeconds >= CONFIG.lateCapAfterSeconds || this.correct >= CONFIG.lateCapAfterCorrect)) {
      this.lateStartedAt = this.playSeconds;
    }
  }

  addTime(seconds) {
    if (this.zen) return 0;
    const before = this.timeLeft;
    this.timeLeft = Math.min(CONFIG.timeCap, this.timeLeft + Math.max(0, seconds));
    return this.timeLeft - before;
  }

  syncRules() {
    this.noteLateCap();
    const rings = ringsFor(this.correct, this.maxSize);
    if (rings > this.peakRings) this.peakRings = rings;
    const size = this.boardSize;
    const cap = this.cap;
    const grown = [];
    for (const face of this.faces) {
      const faceCap = capFor(face.op, cap);
      const rules = rulesFor(face.op, this.stage, faceCap, this.correct, this.adaptNotch, this.subtractCorrect);
      face.rules = rules;
      face.cap = faceCap;
      if (face.size !== size) grown.push(...remapTiles(face, size, this.rng).map(i => ({ face, i })));
      if (!targetFits(face)) {
        face.target = targetFor(face, this.rng, face.target);
        face.targetIn = dynamicEvery(face.op) ?? int(this.rng, CONFIG.addSubTargetEveryMin, CONFIG.addSubTargetEveryMax);
      }
      for (const tile of face.tiles) {
        if (!tile) continue;
        if (face.op === 'multiply' && (tile.value < 2 || tile.value > rules.factorMax)) tile.value = randomValue(face, this.rng);
        else if (tile.value > faceCap || tile.value > rules.tileMax || tile.value < 1) tile.value = randomValue(face, this.rng);
      }
      ensureSolvable(face, this.correct, this.rng);
    }
    this.grown = grown.filter(item => item.face === this.face).map(item => item.i);
    return this.grown;
  }

  noteUnlocks() {
    const count = this.availableFaces;
    if (count > this.lastAvailable) {
      this.pendingUnlock = count - 1;
      this.remaining = Math.min(this.remaining, CONFIG.unlockAppearWithin);
    }
    if (count < this.lastAvailable) this.pendingUnlock = null;
    this.lastAvailable = count;
  }

  retreatIfLocked() {
    if (this.faceIndex < this.availableFaces) return null;
    const previous = this.faceIndex;
    const next = Math.max(0, this.availableFaces - 1);
    this.faceIndex = next;
    this.hinted = null;
    this.remaining = roundLength(this.rng, next, this.correct);
    this.syncRules();
    const reopened = this.reopenFace(next);
    ensureSolvable(this.face, this.correct, this.rng);
    return {
      from: previous,
      to: next,
      newOperation: false,
      reopened,
      bonusIndex: null,
      changes: reopened,
      steps: (next - previous + 4) % 4 || 4
    };
  }

  chooseLockMoves() {
    return this.rng() < lockLongChance(this.difficulty) ? CONFIG.lockMovesLong : CONFIG.lockMovesShort;
  }

  reopenFace(faceIndex) {
    const face = this.faces[faceIndex];
    const reopened = [];
    for (let i = 0; i < face.tiles.length; i++) {
      const tile = face.tiles[i];
      if (tile && tile.lockUntil > 0 && tile.lockUntil <= this.correct) {
        tile.lockUntil = 0;
        tile.special = null;
        tile.value = randomValue(face, this.rng);
        reopened.push(i);
      }
    }
    return reopened;
  }

  maybeSpawnBonus(reopened) {
    if (this.playSeconds < CONFIG.bonusDelaySeconds) return null;
    if (this.correct < this.bonusCooldownUntil) return null;
    if (cubeHasSpecial(this.faces)) return null;
    if (!reopened.length) return null;
    const chance = bonusAttemptChance(this.difficulty, this.bonusMisses);
    if (this.rng() > chance) {
      this.bonusMisses += 1;
      return null;
    }
    const index = pick(this.rng, reopened);
    this.face.tiles[index].special = pick(this.rng, SPECIALS);
    this.bonusMisses = 0;
    return index;
  }

  maybeChangeTarget(face) {
    face.targetIn -= 1;
    if (face.targetIn > 0) return null;
    face.target = targetFor(face, this.rng, face.target);
    face.targetIn = dynamicEvery(face.op) ?? int(this.rng, CONFIG.addSubTargetEveryMin, CONFIG.addSubTargetEveryMax);
    return face.target;
  }

  noteMistakeAdapt() {
    this.mistakeRun += 1;
    this.recoverStreak = 0;
    if (this.mistakeRun >= CONFIG.adaptMistakes) {
      this.adaptNotch = Math.min(2, this.adaptNotch + 1);
      this.mistakeRun = 0;
    }
  }

  noteCleanAdapt() {
    this.mistakeRun = 0;
    this.recoverStreak += 1;
    if (this.adaptNotch > 0 && this.recoverStreak >= CONFIG.adaptRecoverStreak) {
      this.adaptNotch -= 1;
      this.recoverStreak = 0;
    }
  }

  applySpecial(kind) {
    if (!kind) return { kind: null, added: 0, burst: false };
    this.bonusesCollected += 1;
    this.bonusCooldownUntil = this.correct + CONFIG.bonusCooldownMoves;
    if (kind === 'time') return { kind, added: this.addTime(CONFIG.specialTimeSeconds), burst: false };
    if (kind === 'freeze') {
      if (!this.zen) this.freezeLeft = Math.max(this.freezeLeft, CONFIG.freezeSeconds);
      return { kind, added: 0, burst: false };
    }
    if (kind === 'star') {
      this.starLeft = CONFIG.starAnswers;
      return { kind, added: 0, burst: false };
    }
    if (kind === 'burst') {
      const face = this.face;
      for (const tile of face.tiles) {
        if (tile && tile.lockUntil <= this.correct) {
          tile.value = randomValue(face, this.rng);
          tile.special = null;
        }
      }
      if (face.op === 'add') face.target = Math.min(face.rules.targetMax, Math.max(face.rules.targetMin, 12));
      ensureSolvable(face, this.correct, this.rng);
      return { kind, added: 0, burst: true };
    }
    return { kind, added: 0, burst: false };
  }

  choose(index) {
    const face = this.face;
    if (this.over || !Number.isInteger(index) || index < 0 || index >= face.tiles.length || !usable(face.tiles[index], this.correct)) {
      return { type: 'blocked' };
    }
    if (this.selected === index) {
      this.selected = null;
      return { type: 'deselect' };
    }
    if (this.selected === null) {
      this.selected = index;
      return { type: 'select', index };
    }

    const first = this.selected;
    const second = index;
    const a = face.tiles[first].value;
    const b = face.tiles[second].value;
    this.selected = null;
    const result = answer(face.op, a, b);
    const expression = { a, b, op: face.op, target: face.target, result };

    if (result !== face.target) {
      if (orderedOp(face.op) && answer(face.op, b, a) === face.target) {
        return { type: 'swap', indices: [first, second], expression };
      }
      this.mistakes += 1;
      this.streak = 0;
      this.multiplier = 1;
      this.noteMistakeAdapt();
      if (!this.zen) {
        this.timeLeft = Math.max(0, this.timeLeft - CONFIG.mistakePenalty);
        if (this.timeLeft <= 0) {
          this.over = true;
          this.endReason = 'time';
        }
      }
      this.syncRules();
      ensureSolvable(face, this.correct, this.rng);
      const retreat = this.retreatIfLocked();
      this.pruneHint();
      return {
        type: 'wrong',
        turn: retreat,
        indices: [first, second],
        expression,
        penalty: this.zen ? 0 : CONFIG.mistakePenalty,
        over: this.over
      };
    }

    this.hinted = null;
    const n = this.correct;
    const combo = this.playSeconds - this.lastCorrectAt <= CONFIG.comboWindowSeconds;
    this.correct += 1;
    if (face.op === 'subtract') this.subtractCorrect += 1;
    this.streak += 1;
    this.longest = Math.max(this.longest, this.streak);
    this.multiplier = streakMultiplier(this.streak);
    this.remaining -= 1;
    this.noteCleanAdapt();
    if (this.sawtoothLeft > 0) this.sawtoothLeft -= 1;
    this.noteUnlocks();
    this.lastCorrectAt = this.playSeconds;

    const special = face.tiles[first].special || face.tiles[second].special;
    const star = this.starLeft > 0;
    if (star) this.starLeft -= 1;
    const points = pairScore(a, b, {
      multiplier: this.multiplier,
      combo,
      special: Boolean(special),
      star
    });
    this.score += points;
    const record = this.score > this.startBest && this.score >= this.best;
    this.best = Math.max(this.best, this.score);

    let added = this.addTime(timeBonusSeconds(n));
    const milestone = this.correct % CONFIG.milestoneEvery === 0 ? this.correct : 0;
    if (milestone) {
      added += this.addTime(CONFIG.milestoneSeconds);
      this.sawtoothLeft = CONFIG.sawtoothEasyMoves;
    }

    const lockMoves = [this.chooseLockMoves(), this.chooseLockMoves()];
    [first, second].forEach((tileIndex, i) => {
      face.tiles[tileIndex].lockUntil = this.correct + lockMoves[i];
      face.tiles[tileIndex].special = null;
    });

    const specialResult = this.applySpecial(special);
    added += specialResult.added;

    const grown = this.syncRules();
    const reopened = this.reopenFace(this.faceIndex);
    const bonusIndexSpawned = this.maybeSpawnBonus(reopened);
    const newTarget = this.maybeChangeTarget(face);
    const repair = ensureSolvable(face, this.correct, this.rng);

    const event = {
      type: 'correct',
      indices: [first, second],
      expression,
      points,
      combo,
      special,
      bonus: Boolean(special),
      added,
      shownAdded: Math.round(added),
      milestone,
      record,
      newTarget,
      lockMoves,
      changes: [...new Set([...reopened, ...repair, ...grown])],
      reopened,
      grown,
      bonusIndex: bonusIndexSpawned,
      burst: specialResult.burst,
      turn: null,
      over: false,
      size: this.boardSize
    };

    const retreat = this.retreatIfLocked();
    if (retreat) event.turn = retreat;
    else if (this.availableFaces > 1 && this.remaining <= 0) event.turn = this.rotate();
    else if (this.availableFaces <= 1 && this.remaining <= 0) this.remaining = roundLength(this.rng, 0, this.correct);
    else if (!findSolution(this.face, this.correct)) ensureSolvable(this.face, this.correct, this.rng);
    event.over = this.over;
    event.size = this.boardSize;
    return event;
  }

  rotate() {
    const previous = this.faceIndex;
    this.noteUnlocks();
    const count = Math.max(1, this.availableFaces);
    let next;
    let newOperation = false;
    if (this.pendingUnlock !== null && this.pendingUnlock < count) {
      next = this.pendingUnlock;
      newOperation = true;
      this.pendingUnlock = null;
    } else {
      next = nextUnlockedFace(previous, count);
    }
    this.lastAvailable = count;
    this.faceIndex = next;
    this.hinted = null;
    this.round += 1;
    this.remaining = roundLength(this.rng, next, this.correct);
    this.syncRules();
    const reopened = this.reopenFace(next);
    const bonusIndexSpawned = this.maybeSpawnBonus(reopened);
    const face = this.face;
    face.target = targetFor(face, this.rng, face.target);
    face.targetIn = dynamicEvery(face.op) ?? int(this.rng, CONFIG.addSubTargetEveryMin, CONFIG.addSubTargetEveryMax);
    const repair = ensureSolvable(face, this.correct, this.rng);
    return {
      from: previous,
      to: next,
      newOperation,
      reopened,
      bonusIndex: bonusIndexSpawned,
      changes: [...new Set([...reopened, ...repair])],
      steps: count <= 1 ? 0 : ((next - previous + 4) % 4 || 4)
    };
  }

  repair() {
    const changed = ensureSolvable(this.face, this.correct, this.rng);
    this.pruneHint();
    return changed;
  }

  // Drop a hint whose two tiles no longer make the target.
  pruneHint() {
    if (!this.hinted) return;
    const face = this.face;
    const [a, b] = this.hinted.map(i => face.tiles[i]);
    const solves = usable(a, this.correct) && usable(b, this.correct) && answer(face.op, a.value, b.value) === face.target;
    if (!solves) this.hinted = null;
  }

  hint() {
    if (this.over || this.hints <= 0 || this.hinted !== null) return { type: 'blocked' };
    const pair = findSolution(this.face, this.correct, { bonus: true }) || findSolution(this.face, this.correct);
    if (!pair) return { type: 'blocked' };
    this.hints -= 1;
    this.selected = null;
    this.hinted = [pair[0], pair[1]];
    return { type: 'hint', indices: [...this.hinted], remaining: this.hints };
  }

  tick(seconds, { paused = false } = {}) {
    if (this.over || paused || !Number.isFinite(seconds) || seconds <= 0) return null;
    this.playSeconds += seconds;
    this.noteLateCap();
    if (this.zen) return null;
    if (this.freezeLeft > 0) {
      this.freezeLeft = Math.max(0, this.freezeLeft - seconds);
      return this.freezeLeft === 0 ? { type: 'thaw' } : { type: 'frozen' };
    }
    this.timeLeft = Math.max(0, this.timeLeft - seconds);
    if (this.timeLeft <= 0) {
      this.over = true;
      this.endReason = 'time';
      this.selected = null;
      this.hinted = null;
      return { type: 'timeout', over: true };
    }
    if (!this.warned && this.timeLeft <= CONFIG.warnAtSeconds) {
      this.warned = true;
      return { type: 'warn' };
    }
    return null;
  }

  cancel() {
    this.selected = null;
    this.hinted = null;
  }
}
