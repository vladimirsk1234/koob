import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KoobGame,
  answer,
  findSolution,
  listSolutions,
  distinctPairCount,
  unlockedFaces,
  CONFIG,
  timeBonusSeconds,
  streakMultiplier,
  stageFromCorrect,
  valueCapAt,
  ringsFor,
  gentleTargetMax,
  gentleSubtractMax
} from '../src/game.js';
import { maxBoardSizeFor, pairScore, dailySeed, mulberry32, utcDateKey } from '../src/config.js';

function rng(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function solve(g) {
  const pair = findSolution(g.face, g.correct);
  assert.ok(pair, 'every active face has a solution');
  assert.equal(g.choose(pair[0]).type, 'select');
  return g.choose(pair[1]);
}

function wrongPair(g) {
  for (let i = 0; i < g.face.tiles.length; i++) for (let j = 0; j < g.face.tiles.length; j++) {
    const a = g.face.tiles[i], b = g.face.tiles[j];
    if (i !== j && a && b && a.lockUntil <= g.correct && b.lockUntil <= g.correct && answer(g.face.op, a.value, b.value) !== g.face.target) {
      if ((g.face.op === 'subtract' || g.face.op === 'divide') && answer(g.face.op, b.value, a.value) === g.face.target) continue;
      return [i, j];
    }
  }
  return null;
}

function assertCap(g, cap) {
  for (const face of g.faces) {
    assert.ok(face.target >= 1 && face.target <= cap);
    for (const tile of face.tiles) if (tile) assert.ok(tile.value >= 1 && tile.value <= cap);
  }
}

test('exact arithmetic and order matter', () => {
  assert.equal(answer('add', 7, 5), 12);
  assert.equal(answer('subtract', 9, 7), 2);
  assert.equal(answer('multiply', 5, 5), 25);
  assert.equal(answer('divide', 12, 3), 4);
});

test('kid stages, caps, rings, and phone board limits live in config', () => {
  assert.equal(CONFIG.version, '0.7.1');
  assert.equal(CONFIG.mulDivTargetEvery, 1);
  assert.equal(CONFIG.mulDivTargetCap, 50);
  assert.equal(CONFIG.earlyCap, 99);
  assert.equal(CONFIG.lateCapMax, 150);
  assert.equal(stageFromCorrect(0), 1);
  assert.equal(stageFromCorrect(15), 2);
  assert.equal(stageFromCorrect(30), 3);
  assert.equal(stageFromCorrect(70), 5);
  assert.equal(unlockedFaces(1), 1);
  assert.equal(unlockedFaces(5), 4);
  assert.equal(ringsFor(0, 7), 2);
  assert.equal(ringsFor(30, 7), 3);
  assert.equal(ringsFor(70, 7), 3);
  assert.equal(ringsFor(70, 5), 2);
  assert.equal(valueCapAt(60, 10, null), 99);
  assert.equal(valueCapAt(480, 20, 480), 99);
  assert.equal(valueCapAt(600, 20, 480), 119);
  assert.equal(valueCapAt(900, 100, 480), 150);
  assert.equal(maxBoardSizeFor(360), 7);
  assert.equal(maxBoardSizeFor(280), 5);
  assert.equal(streakMultiplier(10), 2);
  assert.ok(timeBonusSeconds(0) > timeBonusSeconds(40));
});

test('a new run starts at 2:00 on a 5 by 5 addition face with several pairs and kid numbers', () => {
  const g = new KoobGame({ rng: rng(1), maxSize: 7 });
  assert.equal(CONFIG.startSeconds, 120);
  assert.equal(g.timeLeft, 120);
  assert.equal(g.face.op, 'add');
  assert.equal(g.boardSize, 5);
  assert.equal(g.face.tiles.filter(Boolean).length, 24);
  assert.ok(g.face.target >= 10 && g.face.target <= 16);
  assert.ok(distinctPairCount(g.face, 0) >= 2);
  assertCap(g, 99);
  assert.equal(g.choose(g.center).type, 'blocked');
});

test('the board grows to 7 by 7 on phones, and stays 5 by 5 when tiles would be too small', () => {
  const phone = new KoobGame({ rng: rng(2), maxSize: 7 });
  while (phone.correct < 30) {
    phone.over = false;
    phone.timeLeft = 90;
    solve(phone);
  }
  assert.equal(phone.boardSize, 7);
  assert.equal(phone.face.tiles.filter(Boolean).length, 48);
  assert.ok(listSolutions(phone.face, phone.correct).length >= 1);
  while (phone.correct < 70) {
    phone.over = false;
    phone.timeLeft = 90;
    solve(phone);
  }
  assert.equal(phone.boardSize, 7);

  const narrow = new KoobGame({ rng: rng(2), maxSize: 5 });
  while (narrow.correct < 70) {
    narrow.over = false;
    narrow.timeLeft = 90;
    solve(narrow);
  }
  assert.equal(narrow.boardSize, 5);
  assert.equal(narrow.faces[0].tiles.filter(Boolean).length, 24);
});

test('addition targets stay at 16 for the first 15 correct answers, then rise by 1', () => {
  assert.equal(gentleTargetMax(0), 16);
  assert.equal(gentleTargetMax(14), 16);
  assert.equal(gentleTargetMax(15), 17);
  assert.equal(gentleTargetMax(16), 18);
  assert.equal(gentleTargetMax(20), 22);
  assert.equal(gentleTargetMax(16, 1), 14);
  const g = new KoobGame({ rng: rng(11), maxSize: 7 });
  assert.ok(g.face.target <= 16);
  while (g.correct < 15) {
    g.over = false;
    g.timeLeft = 90;
    if (g.face.op === 'add' || g.face.op === 'subtract') assert.ok(g.face.target <= 16);
    solve(g);
  }
  assert.ok(g.faces[0].rules.targetMax <= 17);
  while (g.correct < 20) {
    g.over = false;
    g.timeLeft = 90;
    const cap = gentleTargetMax(g.correct);
    if (g.face.op === 'add') assert.ok(g.face.target <= cap);
    solve(g);
  }
});

test('subtraction starts at 16 for the first 15 subtraction answers, then rises by 1', () => {
  assert.equal(gentleSubtractMax(0), 16);
  assert.equal(gentleSubtractMax(14), 16);
  assert.equal(gentleSubtractMax(15), 17);
  assert.equal(gentleSubtractMax(16), 18);
  assert.equal(gentleSubtractMax(20), 22);
  assert.equal(gentleSubtractMax(16, 1), 14);
  const g = new KoobGame({ rng: rng(21), maxSize: 7 });
  while (g.availableFaces < 2) {
    g.over = false;
    g.timeLeft = 90;
    solve(g);
  }
  g.faceIndex = 1;
  g.syncRules();
  assert.equal(g.face.op, 'subtract');
  assert.equal(g.subtractCorrect, 0);
  const assertEasySubtract = () => {
    const cap = gentleSubtractMax(g.subtractCorrect);
    assert.ok(g.faces[1].target <= cap, 'subtract target ' + g.faces[1].target + ' > ' + cap);
    assert.ok(g.faces[1].rules.tileMax <= cap);
    assert.ok(g.faces[1].rules.targetMax <= cap);
    for (const tile of g.faces[1].tiles) if (tile) assert.ok(tile.value <= cap, 'minuend ' + tile.value + ' > ' + cap);
  };
  assertEasySubtract();
  while (g.subtractCorrect < 15) {
    g.over = false;
    g.timeLeft = 90;
    if (g.face.op !== 'subtract') g.rotate();
    assert.equal(g.face.op, 'subtract');
    assertEasySubtract();
    solve(g);
  }
  assert.equal(g.subtractCorrect, 15);
  assert.equal(gentleSubtractMax(g.subtractCorrect), 17);
  g.syncRules();
  assert.ok(g.faces[1].rules.tileMax <= 17);
  assert.ok(g.faces[1].rules.targetMax <= 17);
  while (g.subtractCorrect < 20) {
    g.over = false;
    g.timeLeft = 90;
    if (g.face.op !== 'subtract') g.rotate();
    const cap = gentleSubtractMax(g.subtractCorrect);
    assert.ok(g.faces[1].target <= cap);
    for (const tile of g.faces[1].tiles) if (tile) assert.ok(tile.value <= cap);
    solve(g);
  }
});

test('early boards keep at least two distinct pairs and later boards stay solvable', () => {
  for (let seed = 1; seed <= 24; seed++) {
    const g = new KoobGame({ rng: rng(seed), maxSize: 7 });
    for (let i = 0; i < 40; i++) {
      g.over = false;
      g.timeLeft = 90;
      const pairs = distinctPairCount(g.face, g.correct);
      const free = g.face.tiles.filter(tile => tile && tile.lockUntil <= g.correct).length;
      assert.ok(free >= 2, 'seed ' + seed + ' locked every tile at ' + g.correct);
      if (g.correct < 15) assert.ok(pairs >= 2, 'seed ' + seed + ' early pairs ' + pairs);
      else assert.ok(pairs >= 1, 'seed ' + seed + ' late pairs ' + pairs);
      solve(g);
    }
  }
});

test('multiply and divide change the target after every correct answer and stay at 50', () => {
  const g = new KoobGame({ rng: rng(12), maxSize: 7 });
  while (g.correct < 36 || g.face.op !== 'multiply') {
    g.over = false;
    g.timeLeft = 90;
    if (g.face.op !== 'multiply' && g.availableFaces < 3) {
      solve(g);
      continue;
    }
    if (g.face.op !== 'multiply') {
      g.rotate();
      continue;
    }
    break;
  }
  assert.equal(g.face.op, 'multiply');
  const before = g.face.target;
  assert.ok(before <= 50);
  solve(g);
  if (g.face.op === 'multiply') assert.notEqual(g.face.target, before);
  g.lateStartedAt = 0;
  g.playSeconds = 900;
  g.correct = Math.max(g.correct, 100);
  g.syncRules();
  assert.ok(g.faces[2].cap <= 99);
  assert.ok(g.faces[2].rules.productMax <= 50);
  assert.ok(g.faces[3].rules.dividendMax <= 99);
  assert.ok(g.faces[2].target <= 50);
  while (g.correct < 80 || g.face.op !== 'divide') {
    g.over = false;
    g.timeLeft = 90;
    if (g.face.op !== 'divide' && g.availableFaces < 4) {
      solve(g);
      continue;
    }
    if (g.face.op !== 'divide') {
      g.rotate();
      continue;
    }
    break;
  }
  assert.equal(g.face.op, 'divide');
  const divideBefore = g.face.target;
  assert.ok(divideBefore <= 50);
  solve(g);
  if (g.face.op === 'divide') assert.notEqual(g.face.target, divideBefore);
  assert.ok(g.faces[3].target <= 50);
});

test('early play stays on plus and minus, and time never unlocks multiply or divide', () => {
  const g = new KoobGame({ rng: rng(3), maxSize: 7 });
  const seen = new Set(['add']);
  g.playSeconds = 180;
  g.tick(1);
  assert.equal(g.availableFaces, 1);
  for (let i = 0; i < 80; i++) {
    g.over = false;
    g.timeLeft = 90;
    g.playSeconds = Math.max(g.playSeconds, 180);
    if (g.correct < 15) {
      assert.equal(g.availableFaces, 1);
      assert.equal(g.face.op, 'add');
    }
    if (g.correct < 30) {
      assert.ok(g.availableFaces <= 2);
      assert.ok(g.face.op === 'add' || g.face.op === 'subtract');
      assert.notEqual(g.face.op, 'multiply');
      assert.notEqual(g.face.op, 'divide');
    }
    if (g.correct < 70) assert.notEqual(g.face.op, 'divide');
    seen.add(g.face.op);
    assertCap(g, 99);
    const event = solve(g);
    if (g.correct >= 15 && g.correct < 30 && event.turn) {
      assert.ok(event.turn.to === 0 || event.turn.to === 1);
    }
  }
  assert.ok(seen.has('subtract') && seen.has('multiply') && seen.has('divide'));
  g.playSeconds = 480;
  g.noteLateCap();
  g.playSeconds = 600;
  g.syncRules();
  assert.equal(g.cap, 119);
});

test('two mistakes ease difficulty and a clean streak restores it', () => {
  const g = new KoobGame({ rng: rng(6), maxSize: 7 });
  while (g.correct < 16) {
    g.over = false;
    g.timeLeft = 90;
    solve(g);
  }
  for (let n = 0; n < 2; n++) {
    const bad = wrongPair(g);
    g.choose(bad[0]);
    assert.equal(g.choose(bad[1]).type, 'wrong');
  }
  assert.ok(g.adaptNotch >= 1);
  const eased = g.adaptNotch;
  const climber = new KoobGame({ rng: rng(9), maxSize: 7 });
  while (climber.correct < 32) {
    climber.over = false;
    climber.timeLeft = 90;
    solve(climber);
  }
  assert.ok(climber.availableFaces >= 3);
  climber.faceIndex = 2;
  for (let n = 0; n < 2; n++) {
    const bad = wrongPair(climber);
    climber.choose(bad[0]);
    climber.choose(bad[1]);
  }
  assert.ok(climber.availableFaces <= 2);
  assert.ok(climber.face.op === 'add' || climber.face.op === 'subtract');
  for (let n = 0; n < CONFIG.adaptRecoverStreak; n++) {
    g.over = false;
    g.timeLeft = 90;
    solve(g);
  }
  assert.ok(g.adaptNotch < eased);
});

test('special tiles are unique, and time, freeze, star, and burst change the run', () => {
  const g = new KoobGame({ rng: () => 0, maxSize: 7 });
  g.playSeconds = 50;
  let spawned = null;
  for (let i = 0; i < 16 && spawned === null; i++) {
    g.over = false;
    g.timeLeft = 100;
    const event = solve(g);
    if (event.bonusIndex !== null) spawned = event.bonusIndex;
  }
  assert.notEqual(spawned, null);
  const facesWith = g.faces.filter(face => face.tiles.some(tile => tile?.special));
  assert.equal(facesWith.length, 1);
  assert.equal(facesWith[0].tiles.filter(tile => tile?.special).length, 1);

  const timed = new KoobGame({ rng: rng(4), maxSize: 7 });
  const pair = findSolution(timed.face, 0);
  timed.face.tiles[pair[0]].special = 'time';
  timed.timeLeft = 80;
  timed.choose(pair[0]);
  const timedEvent = timed.choose(pair[1]);
  assert.equal(timedEvent.special, 'time');
  assert.ok(timed.timeLeft > 80);

  const frozen = new KoobGame({ rng: rng(4), maxSize: 7 });
  const fp = findSolution(frozen.face, 0);
  frozen.face.tiles[fp[0]].special = 'freeze';
  frozen.choose(fp[0]);
  frozen.choose(fp[1]);
  const before = frozen.timeLeft;
  frozen.tick(2);
  assert.equal(frozen.timeLeft, before);
  assert.ok(frozen.freezeLeft > 0);

  const star = new KoobGame({ rng: rng(4), maxSize: 7 });
  const sp = findSolution(star.face, 0);
  star.face.tiles[sp[0]].special = 'star';
  star.choose(sp[0]);
  star.choose(sp[1]);
  assert.equal(star.starLeft, 3);
  star.playSeconds += 4;
  const next = solve(star);
  assert.equal(next.combo, false);
  const larger = Math.max(next.expression.a, next.expression.b);
  assert.equal(next.points, pairScore(next.expression.a, next.expression.b, { multiplier: star.multiplier, star: true }));
  assert.ok(larger >= 1);

  const burst = new KoobGame({ rng: rng(4), maxSize: 7 });
  const bp = findSolution(burst.face, 0);
  burst.face.tiles[bp[0]].special = 'burst';
  burst.choose(bp[0]);
  const burstEvent = burst.choose(bp[1]);
  assert.equal(burstEvent.burst, true);
  assert.ok(findSolution(burst.face, burst.correct));
});

test('bigger pairs, combos, and special tiles score more', () => {
  const small = pairScore(2, 3, { multiplier: 1 });
  const big = pairScore(8, 9, { multiplier: 1 });
  assert.ok(big > small);
  assert.ok(pairScore(8, 9, { combo: true }) > big);
  assert.ok(pairScore(8, 9, { special: true }) > big);
  const a = new KoobGame({ rng: mulberry32(dailySeed('2026-12-31')), maxSize: 7 });
  const b = new KoobGame({ rng: mulberry32(dailySeed('2026-12-31')), maxSize: 7 });
  assert.equal(utcDateKey(new Date('2026-12-31T15:00:00Z')), '2026-12-31');
  assert.deepEqual(a.face.tiles.map(tile => tile && tile.value), b.face.tiles.map(tile => tile && tile.value));
  assert.equal(a.face.target, b.face.target);
  for (let i = 0; i < 8; i++) {
    const pairA = findSolution(a.face, a.correct);
    const pairB = findSolution(b.face, b.correct);
    assert.deepEqual(pairA, pairB);
    a.choose(pairA[0]); a.choose(pairA[1]);
    b.choose(pairB[0]); b.choose(pairB[1]);
  }
  assert.equal(a.score, b.score);
});

test('a second correct pair within three seconds is a combo', () => {
  const g = new KoobGame({ rng: rng(8), maxSize: 7 });
  g.playSeconds = 10;
  const first = solve(g);
  assert.equal(first.combo, false);
  g.playSeconds = 12;
  const second = solve(g);
  assert.equal(second.combo, true);
  assert.ok(second.points >= 20);
});

test('zen ignores the clock, and timed mistakes still end a run', () => {
  const zen = new KoobGame({ rng: rng(5), zen: true, maxSize: 7 });
  assert.equal(zen.tick(40), null);
  assert.equal(zen.over, false);
  const timed = new KoobGame({ rng: rng(5), best: 12, maxSize: 7 });
  timed.timeLeft = 2;
  const bad = wrongPair(timed);
  timed.choose(bad[0]);
  assert.equal(timed.choose(bad[1]).over, true);
});

test('locked tiles count down and seeded runs stay solvable', () => {
  const g = new KoobGame({ rng: () => 0.2, maxSize: 7 });
  const pair = findSolution(g.face, 0);
  solve(g);
  assert.ok(g.face.tiles[pair[0]].lockUntil - g.correct === 2 || g.face.tiles[pair[0]].lockUntil - g.correct === 3);
  for (let seed = 1; seed <= 20; seed++) {
    const run = new KoobGame({ rng: rng(seed), maxSize: 7 });
    for (let i = 0; i < 36; i++) {
      run.over = false;
      run.timeLeft = 90;
      assert.ok(findSolution(run.face, run.correct));
      solve(run);
    }
  }
});

test('a hint marks both tiles of a pair and stays until they are answered', () => {
  const g = new KoobGame({ rng: rng(7) });
  const event = g.hint();
  assert.equal(event.type, 'hint');
  const [first, second] = g.hinted;
  assert.equal(answer(g.face.op, g.face.tiles[first].value, g.face.tiles[second].value), g.face.target);
  assert.equal(g.hints, CONFIG.hintsPerRun - 1);

  const other = g.face.tiles.findIndex((tile, i) => tile && i !== first && i !== second);
  g.choose(other);
  g.choose(other);
  assert.deepEqual(g.hinted, [first, second], 'another tile keeps the hint');
  assert.equal(g.hint().type, 'blocked', 'a second press does not spend another hint');
  assert.equal(g.hints, CONFIG.hintsPerRun - 1);

  const wrong = g.face.tiles.findIndex((tile, i) => tile && i !== first && i !== second
    && answer(g.face.op, g.face.tiles[other].value, tile.value) !== g.face.target && i !== other);
  g.choose(other);
  assert.equal(g.choose(wrong).type, 'wrong');
  assert.deepEqual(g.hinted, [first, second], 'a wrong answer keeps the hint');

  g.choose(first);
  assert.equal(g.choose(second).type, 'correct');
  assert.equal(g.hinted, null);
});
