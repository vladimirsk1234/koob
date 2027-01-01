import { KoobGame, OPERATIONS, findSolution } from './game.js';
import { CONFIG, maxBoardSizeFor, utcDateKey, dailyNumber, dailySeed, mulberry32 } from './config.js';
import { createEffects } from './effects.js';
import { createAudio } from './audio.js';
import { createAds } from './ads.js';
import { createCubeView } from './cube3d.js';

const $ = id => document.getElementById(id);
const bestKey = 'koob.personalBest.v1';
const zenBestKey = 'koob.zenBest.v1';
const modeKey = 'koob.mode.v1';
const completedKey = 'koob.completed.v1';
const WORDS = ['Add', 'Subtract', 'Multiply', 'Divide'];

function readMode() {
  try {
    const saved = localStorage.getItem(modeKey);
    return saved === 'zen' || saved === 'daily' ? saved : 'timed';
  } catch { return 'timed'; }
}
function saveMode(mode) {
  try { localStorage.setItem(modeKey, mode); } catch {}
}
function dailyBestKey(dateKey = utcDateKey()) { return 'koob.dailyBest.' + dateKey; }
function activeBestKey() {
  const current = readMode();
  if (current === 'zen') return zenBestKey;
  if (current === 'daily') return dailyBestKey();
  return bestKey;
}
function readBest() {
  try { return Number(localStorage.getItem(activeBestKey())) || 0; } catch { return 0; }
}
function saveBest() {
  try { localStorage.setItem(activeBestKey(), String(game.best)); } catch {}
}
function isNewPlayer() {
  try {
    const timed = Number(localStorage.getItem(bestKey)) || 0;
    const zen = Number(localStorage.getItem(zenBestKey)) || 0;
    const daily = Number(localStorage.getItem(dailyBestKey())) || 0;
    const completed = localStorage.getItem(completedKey) === '1';
    return timed <= 0 && zen <= 0 && daily <= 0 && !completed;
  } catch {
    return true;
  }
}
function markCompleted() {
  try { localStorage.setItem(completedKey, '1'); } catch {}
}

const ads = createAds({
  onAdStart() {
    adOpen = true;
    audio.setAdMuted(true);
    lastTick = performance.now();
  },
  onAdEnd() {
    adOpen = false;
    audio.setAdMuted(false);
    lastTick = performance.now();
  }
});

export function showInterstitialAd() {
  return ads.maybeShowAfterLoss();
}
window.showInterstitialAd = showInterstitialAd;

let mode = readMode();
let cubePx = 280;
function screenMaxSize() {
  if (view && (game?.boardSize || 5) === 5) {
    const snap = view.snapshot(displayed);
    const tile = Math.min(snap?.tileW || 0, snap?.tileH || 0);
    if (tile >= CONFIG.minTilePx) return tile * 5 / 7 >= CONFIG.minTilePx ? 7 : 5;
  }
  return maxBoardSizeFor(cubePx);
}
function makeGame() {
  const daily = mode === 'daily';
  return new KoobGame({
    best: readBest(),
    zen: mode === 'zen',
    maxSize: screenMaxSize(),
    rng: daily ? mulberry32(dailySeed(utcDateKey())) : Math.random
  });
}
let game = makeGame();
window.koob = game;
const SPECIAL_MARK = { time: '⏱', freeze: '❄', star: '★', burst: '✹' };

const cube = $('cube');
const tilt = $('tilt');
const perspective = $('perspective');
const shadow = $('cube-shadow');
const gl = $('gl');
let view = null;
const rules = $('rules');
const intro = $('intro');
const end = $('end');
const cover = $('board-cover');
const effect = createEffects($('effects'));
const audio = createAudio();
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let reducedEffects = reduced.matches;
let introPlaying = true;
let clockTimer = 0;
let lastTimerText = '';
let lastTimerScale = -1;
const panels = [...cube.querySelectorAll('[data-face]')];

let displayed = 0;
let angle = 0;
let busy = false;
let epoch = 0;
let timers = [];
let lastTick = performance.now();
let pendingAd = false;
let adOpen = false;
let boardReady = false;
let coachPair = null;
let pendingChoice = null;
let pendingTurn = null;
let veiledSpecial = null;
let tipQueue = [];
let tipOpen = false;
let tipOpenedAt = 0;
let tipReplay = false;
let menuOpen = false;
let busySince = 0;
const tipsKey = 'koob.tips.v1';
const TIPS = {
  subtract: ['Subtract', '−', 'Tap the first number, then the number you take away.'],
  multiply: ['Multiply', '×', 'Tap two tiles whose product is the middle number.'],
  divide: ['Divide', '÷', 'Tap the big number first, then the number you divide by.'],
  lock: ['Resting tiles', '••', 'Used tiles go dark. Each dot is one more correct answer to wait.'],
  time: ['Extra time', '+5', 'A clock tile adds a few seconds when you use it in a pair.'],
  freeze: ['Freeze', '❄', 'A snowflake tile pauses the clock for a few seconds.'],
  star: ['Double star', '★', 'A star tile doubles your next three answers.'],
  burst: ['Burst', '✹', 'A burst tile refreshes the open numbers on this face.'],
  combo: ['Combo', '×2', 'Two correct answers close together score double.'],
  grow: ['Bigger board', '7×7', 'The face grows a ring, and the tiles stay large enough to tap.'],
  milestone: ['Milestone', '×2', 'Every 10 correct answers raises your streak bonus.']
};
let flashTimer = 0;

function later(fn, ms) {
  const e = epoch;
  const timer = setTimeout(() => {
    timers = timers.filter(t => t !== timer);
    if (e === epoch) fn();
  }, ms);
  timers.push(timer);
}
function stopTimers() {
  epoch += 1;
  timers.forEach(clearTimeout);
  timers = [];
}

let builtSize = 0;
function createPanels() {
  const size = game.boardSize;
  if (builtSize === size && panels[0].children.length === size * size) return;
  builtSize = size;
  document.body.dataset.size = String(size);
  for (const [f, panel] of panels.entries()) {
    panel.replaceChildren();
    panel.setAttribute('aria-label', OPERATIONS[f].title + ' face');
    for (let i = 0; i < size * size; i++) {
      if (i === game.center) {
        const t = document.createElement('div');
        t.className = 'target';
        t.dataset.kind = 'medallion';
        t.dataset.index = i;
        t.style.setProperty('--tile-i', String(i));
        t.innerHTML = '<span class="op"></span><span class="goal"></span>';
        panel.append(t);
        continue;
      }
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tile';
      b.dataset.index = i;
      b.style.setProperty('--tile-i', String(i));
      b.innerHTML = '<span class="num"></span><span class="lock-icon" aria-hidden="true"></span><span class="lock-count" aria-hidden="true"></span><span class="bonus-mark"></span>';
      b.addEventListener('pointerdown', () => {
        if (!b.disabled) b.classList.add('pressed');
      });
      const release = () => b.classList.remove('pressed');
      b.addEventListener('pointerup', release);
      b.addEventListener('pointerleave', release);
      b.addEventListener('click', () => {
        if (!busy && !introPlaying && !menuOpen && f === displayed && f === game.faceIndex) choose(i);
      });
      panel.append(b);
    }
  }
}

function formatTime(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
function formatScore(n) {
  return Math.round(n).toLocaleString('en-US');
}

function setAccent(index) {
  const op = OPERATIONS[index];
  document.documentElement.style.setProperty('--accent', op.color);
  document.documentElement.style.setProperty('--accent-deep', getComputedStyle(panels[index]).getPropertyValue('--digit') || op.color);
}

function renderFaces() {
  createPanels();
  document.body.classList.toggle('zen', game.zen);
  document.body.classList.toggle('frozen', game.freezeLeft > 0);
  document.body.dataset.streak = game.streak >= 15 ? '15' : game.streak >= 10 ? '10' : game.streak >= 5 ? '5' : '0';
  for (const [f, panel] of panels.entries()) {
    const data = game.faces[f];
    const isActive = f === displayed;
    panel.classList.toggle('is-active', isActive);
    panel.setAttribute('aria-hidden', String(!isActive));
  }
  syncAwayFaces(angle);
  for (const [f, panel] of panels.entries()) {
    const data = game.faces[f];
    const isActive = f === displayed;
    for (const child of panel.children) {
      const i = Number(child.dataset.index);
      if (i === game.center) {
        const previous = child.querySelector('.goal').textContent;
        child.querySelector('.op').textContent = OPERATIONS[f].sign;
        child.querySelector('.goal').textContent = data.target;
        child.setAttribute('aria-label', OPERATIONS[f].title + ' target ' + data.target);
        if (previous && previous !== String(data.target) && !reduced.matches) {
          child.classList.remove('goal-pop');
          void child.offsetWidth;
          child.classList.add('goal-pop');
        }
        continue;
      }
      const tile = data.tiles[i];
      child.classList.toggle('absent', !tile);
      if (!tile) {
        child.disabled = true;
        child.tabIndex = -1;
        child.querySelector('.num').textContent = '';
        child.querySelector('.lock-count').textContent = '';
        continue;
      }
      const locked = tile.lockUntil > game.correct;
      const left = Math.max(0, tile.lockUntil - game.correct);
      const selected = f === game.faceIndex && game.selected === i;
      const hinted = f === game.faceIndex && Boolean(game.hinted?.includes(i));
      child.querySelector('.num').textContent = tile.value;
      child.querySelector('.lock-count').textContent = locked ? '•'.repeat(left) : '';
      child.classList.toggle('locked', locked);
      child.classList.toggle('selected', selected && !locked);
      const showSpecial = Boolean(tile.special && !locked && tile.special !== veiledSpecial);
      child.classList.toggle('bonus', showSpecial);
      child.classList.remove('special-time', 'special-freeze', 'special-star', 'special-burst');
      if (showSpecial) child.classList.add('special-' + tile.special);
      child.querySelector('.bonus-mark').textContent = showSpecial ? SPECIAL_MARK[tile.special] : '';
      child.classList.toggle('hinted', hinted && !locked);
      child.classList.toggle('coached', Boolean(coachPair && coachPair.includes(i) && isActive));
      child.disabled = !isActive || busy || tipOpen || locked || game.over;
      child.tabIndex = isActive && !child.disabled ? 0 : -1;
      child.setAttribute('aria-pressed', String(selected));
      child.setAttribute('aria-label', locked ? 'Locked tile, opens in ' + left + ' moves' : tile.value + (tile.special ? ' special ' + tile.special : '') + (hinted ? ' hint' : '') + (selected ? ' selected' : ''));
    }
  }
  view?.sync(game, displayed, coachPair, veiledSpecial);
}

function renderTimer() {
  const text = game.zen ? 'Zen' : formatTime(game.timeLeft);
  if (text !== lastTimerText) {
    $('timer').textContent = text;
    lastTimerText = text;
  }
  const scale = game.zen ? 1 : Math.max(0, Math.min(1, game.timeLeft / CONFIG.timeCap));
  if (Math.abs(scale - lastTimerScale) >= 0.002) {
    $('timer-fill').style.setProperty('--timer-scale', String(scale));
    lastTimerScale = scale;
  }
}

function renderGoalBanner() {
  const banner = $('goal-banner');
  const op = OPERATIONS[displayed].sign;
  const target = String(game.faces[displayed].target);
  const previous = $('goal-banner-n').textContent;
  $('goal-banner-n').textContent = target;
  $('goal-banner-op').textContent = op;
  banner.setAttribute('aria-label', 'Make ' + target + ' with ' + op);
  if (previous && previous !== target && !reduced.matches) {
    banner.classList.remove('goal-pop');
    void banner.offsetWidth;
    banner.classList.add('goal-pop');
  }
}

function renderHUD() {
  $('score').textContent = formatScore(game.score);
  $('best').textContent = formatScore(game.best);
  renderTimer();
  renderGoalBanner();
  document.body.classList.toggle('frozen', game.freezeLeft > 0);
  document.body.classList.toggle('time-low', !game.zen && !game.over && game.timeLeft <= CONFIG.warnAtSeconds);
  audio.setUrgency(game.timeLeft, game.zen);
  $('mode-timed').setAttribute('aria-pressed', String(mode === 'timed'));
  $('mode-zen').setAttribute('aria-pressed', String(mode === 'zen'));
  $('mode-daily').setAttribute('aria-pressed', String(mode === 'daily'));
  $('mode-daily').textContent = 'Daily #' + dailyNumber();
  $('hint-count').textContent = game.hints;
  $('hint').disabled = busy || tipOpen || menuOpen || Boolean(coachPair) || game.over || game.hints === 0 || game.hinted !== null || rules.open || intro.open;
  $('sound-toggle').textContent = audio.soundOn ? 'Sound on' : 'Sound off';
  $('sound-toggle').setAttribute('aria-pressed', String(audio.soundOn));
  $('music-toggle').textContent = audio.musicOn ? 'Music on' : 'Music off';
  $('music-toggle').setAttribute('aria-pressed', String(audio.musicOn));
  $('haptic-toggle').textContent = audio.hapticOn ? 'Vibration on' : 'Vibration off';
  $('haptic-toggle').setAttribute('aria-pressed', String(audio.hapticOn));
}

function syncAwayFaces(yaw) {
  const hide = introPlaying ? -0.82 : -0.15;
  for (const [i, panel] of panels.entries()) {
    const world = (yaw + i * 90) * Math.PI / 180;
    panel.classList.toggle('is-away', Math.cos(world) < hide);
  }
}

function boardRendered() {
  if (view) return view.hasVisibleTiles(displayed);
  const face = panels[displayed];
  if (!face) return false;
  const tile = [...face.querySelectorAll('.tile')].find(node => !node.classList.contains('absent'));
  const goal = face.querySelector('.target .goal');
  if (!tile || !goal || !goal.textContent) return false;
  const rect = tile.getBoundingClientRect();
  return rect.width >= 24 && rect.height >= 24 && getComputedStyle(tile).visibility !== 'hidden';
}

function refreshBoardReady() {
  const ready = boardRendered();
  if (ready && !boardReady) lastTick = performance.now();
  boardReady = ready;
  document.body.classList.toggle('board-missing', !ready);
}

function viewportHeight() {
  return Math.round(window.visualViewport?.height || window.innerHeight);
}

function fitLayout() {
  const stage = $('stage');
  const play = document.querySelector('.play');
  const landscape = window.innerWidth > window.innerHeight;
  if (play && stage) {
    const playW = play.clientWidth || window.innerWidth;
    const playH = play.clientHeight || Math.round(viewportHeight() * 0.62);
    if (landscape) {
      stage.style.width = '';
      stage.style.height = '';
    } else {
      const reserve = 72;
      const stageSize = Math.max(160, Math.floor(Math.min(playW, Math.max(160, playH - reserve))));
      stage.style.width = stageSize + 'px';
      stage.style.height = stageSize + 'px';
    }
  }
  const width = stage.clientWidth || window.innerWidth;
  const height = stage.clientHeight || Math.round(viewportHeight() * 0.52);
  const fitted = Math.max(160, Math.floor(Math.min(width, height) * 0.86));
  cubePx = fitted;
  document.documentElement.style.setProperty('--cube-size', cubePx + 'px');
  if (!view) {
    const face = document.querySelector('.face-add');
    if (face) {
      const rect = face.getBoundingClientRect();
      const box = stage.getBoundingClientRect();
      const overflowX = Math.max(0, box.left + 4 - rect.left, rect.right - (box.right - 4));
      const overflowY = Math.max(0, box.top + 2 - rect.top, rect.bottom - (box.bottom - 2));
      const overflow = Math.max(overflowX, overflowY);
      if (overflow > 1 && cubePx > 160) {
        cubePx = Math.max(160, Math.floor(cubePx - overflow - 2));
        document.documentElement.style.setProperty('--cube-size', cubePx + 'px');
      }
    }
  }
  view?.resize(cubePx);
  if (game && game.correct === 0 && game.boardSize === 5) game.maxSize = screenMaxSize();
}

function render() {
  fitLayout();
  setAccent(displayed);
  renderHUD();
  renderFaces();
  fitLayout();
  refreshBoardReady();
}

function showDelta(text, minus = false) {
  const el = $('time-delta');
  el.textContent = text;
  el.classList.toggle('minus', minus);
  later(() => { if (el.textContent === text) el.textContent = ''; }, 900);
}

function flashOperator(index) {
  const el = $('op-flash');
  $('op-flash-sign').textContent = OPERATIONS[index].sign;
  $('op-flash-word').textContent = WORDS[index];
  el.hidden = false;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => {
    el.classList.remove('show');
    el.hidden = true;
  }, reduced.matches ? 200 : 600);
}

function celebrate(milestone) {
  const el = $('celebration');
  $('celebration-kicker').textContent = milestone + ' correct';
  $('celebration-mult').textContent = '×' + game.multiplier;
  el.hidden = false;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  later(() => { el.classList.remove('show'); el.hidden = true; }, reduced.matches ? 400 : CONFIG.milestoneMs);
}

function midpoint(el) {
  if (view && el && el.dataset && el.dataset.index) {
    const box = view.tileRect(displayed, Number(el.dataset.index));
    if (box) return { x: box.x, y: box.y };
  }
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function animateLock(panel, indices) {
  indices.forEach(i => panel.children[i].classList.add('flash'));
  later(() => {
    indices.forEach(i => {
      const el = panel.children[i];
      el.classList.remove('flash');
      el.classList.add('locking');
    });
  }, reduced.matches ? 40 : CONFIG.lockFlashMs);
}

function animateReopen(panel, indices, bonusIndex) {
  indices.forEach((i, n) => {
    later(() => {
      const el = panel.children[i];
      el.classList.remove('locking', 'flash');
      el.classList.add(i === bonusIndex ? 'bonus-appear' : 'reopen');
      later(() => el.classList.remove('reopen', 'bonus-appear'), 560);
    }, reduced.matches ? 0 : n * CONFIG.reopenStaggerMs);
  });
}

function readTips() {
  try { return new Set(JSON.parse(localStorage.getItem(tipsKey) || '[]')); } catch { return new Set(); }
}
function writeTips(seen) {
  try { localStorage.setItem(tipsKey, JSON.stringify([...seen])); } catch {}
}
function tipSeen(id) { return readTips().has(id); }
function markTip(id) {
  const seen = readTips();
  seen.add(id);
  writeTips(seen);
}

function placeCoachHand(step) {
  const hand = $('coach-hand');
  const pair = coachPair;
  if (!pair) return;
  const index = pair[step % 2];
  const box = view?.tileRect(displayed, index);
  if (box) {
    hand.style.left = box.left + box.w * 0.45 + 'px';
    hand.style.top = box.top + box.h * 0.35 + 'px';
    return;
  }
  const tile = panels[displayed].children[index];
  if (!tile) return;
  const rect = tile.getBoundingClientRect();
  hand.style.left = rect.left + rect.width * 0.45 + 'px';
  hand.style.top = rect.top + rect.height * 0.35 + 'px';
}

function loopCoachHand(step = 0) {
  if (!coachPair) return;
  placeCoachHand(step);
  later(() => loopCoachHand(step + 1), 780);
}

function startCoach() {
  const pair = findSolution(game.face, game.correct);
  if (!pair || !isNewPlayer()) return;
  coachPair = pair;
  $('coach').hidden = false;
  $('coach-hand').removeAttribute('hidden');
  $('coach-caption').textContent = 'Tap the two glowing tiles that make ' + game.face.target + '.';
  renderFaces();
  renderHUD();
  loopCoachHand(0);
  ads.gameplayStop();
}

function finishCoach() {
  coachPair = null;
  $('coach').hidden = true;
  $('coach-hand').setAttribute('hidden', '');
  lastTick = performance.now();
  ads.gameplayStart();
}

function showNextTip() {
  if (tipOpen || !tipQueue.length) return;
  const id = tipQueue.shift();
  const tip = TIPS[id];
  if (!tip) return showNextTip();
  tipOpen = true;
  tipOpenedAt = performance.now();
  $('tip-title').textContent = tip[0];
  $('tip-art').textContent = tip[1];
  $('tip-copy').textContent = tip[2];
  ads.gameplayStop();
  renderFaces();
  if (!$('tip').open) $('tip').showModal();
}

function queueTip(id) {
  if (!TIPS[id] || tipQueue.includes(id)) return;
  if (!tipReplay && tipSeen(id)) return;
  tipQueue.push(id);
  later(() => showNextTip(), 280);
}

function closeTip() {
  if (tipOpen && performance.now() - tipOpenedAt < 420) return;
  const id = Object.keys(TIPS).find(key => TIPS[key][0] === $('tip-title').textContent);
  if (id) markTip(id);
  if ($('tip').open) $('tip').close();
  tipOpen = false;
  lastTick = performance.now();
  if (veiledSpecial && id === veiledSpecial) {
    veiledSpecial = null;
    render();
  }
  if (tipQueue.length) showNextTip();
  else {
    tipReplay = false;
    if (!coachPair && !game.over && !rules.open && !intro.open) ads.gameplayStart();
  }
  if (!tipOpen && pendingChoice !== null) {
    const next = pendingChoice;
    pendingChoice = null;
    choose(next);
  }
  if (!tipOpen && pendingTurn) {
    const move = pendingTurn;
    pendingTurn = null;
    turn(move);
  }
  render();
}

function inputBlocked() {
  return busy || introPlaying || tipOpen || tipQueue.length > 0 || menuOpen || Boolean(coachPair) || rules.open || intro.open || end.open || game.over;
}

function setBusy(on) {
  busy = Boolean(on);
  busySince = busy ? performance.now() : 0;
}

function choose(index) {
  audio.unlock();
  if (tipOpen || tipQueue.length || busy || introPlaying || menuOpen) return;
  if (coachPair && index !== coachPair[0] && index !== coachPair[1]) {
    $('coach-caption').textContent = 'Tap the two glowing tiles.';
    return;
  }
  const panel = panels[displayed];
  if (coachPair && game.selected !== null && !tipSeen('lock')) {
    pendingChoice = index;
    queueTip('lock');
    return;
  }
  const event = game.choose(index);
  if (event.type === 'blocked') return;
  if (event.type === 'select') {
    audio.select();
    renderFaces();
    renderHUD();
    $('equation').textContent = '';
    return;
  }
  if (event.type === 'deselect') {
    audio.tap();
    renderFaces();
    return;
  }

  const els = event.indices.map(i => panel.children[i]);
  const { a, b, result } = event.expression;
  const sign = OPERATIONS[displayed].sign;
  const expr = a + ' ' + sign + ' ' + b + ' = ' + (Number.isFinite(result) ? result : '—');
  $('equation').textContent = expr;
  $('equation').classList.toggle('wrong', event.type === 'wrong' || event.type === 'swap');

  if (event.type === 'swap') {
    audio.tap();
    els.forEach(el => el.classList.add('shake'));
    view?.shake(displayed, event.indices);
    later(() => els.forEach(el => el.classList.remove('shake')), 240);
    $('equation').textContent = 'Swap the order';
    render();
    return;
  }

  if (event.type === 'wrong') {
    audio.wrong();
    shakeScreen();
    els.forEach(el => el.classList.add('shake'));
    view?.shake(displayed, event.indices);
    later(() => els.forEach(el => el.classList.remove('shake')), 240);
    if (event.penalty) showDelta('−' + event.penalty + ' s', true);
    saveBest();
    render();
    if (event.turn) {
      setBusy(true);
      renderFaces();
      later(() => beginTurn(event.turn), reduced.matches ? 80 : CONFIG.rotateDelayMs);
    } else if (event.over) {
      setBusy(true);
      later(showEnd, 420);
    }
    return;
  }

  audio.correct(game.streak);
  saveBest();
  if (event.size !== builtSize) render();
  const live = panels[displayed];
  els.forEach(el => el.classList.add('pop'));
  view?.popTiles(displayed, event.indices);
  const burstAt = midpoint(live.children[event.indices[1]] || live.children[game.center]);
  effect.burst(burstAt, getComputedStyle(document.documentElement).getPropertyValue('--accent') || '#e0b15a');
  later(() => els.forEach(el => el.classList.remove('pop')), 320);
  if (!game.zen) showDelta('+' + event.shownAdded + ' s');
  if (event.grown?.length) {
    event.grown.forEach(i => live.children[i]?.classList.add('grow'));
    later(() => event.grown.forEach(i => live.children[i]?.classList.remove('grow')), CONFIG.growPopMs);
  }
  animateLock(live, event.indices);
  if (event.reopened?.length) animateReopen(live, event.reopened, event.bonusIndex);
  flyLoot(live, event);
  if (coachPair) finishCoach();
  if (event.combo) showPop('Combo ×2');
  if (game.correct === 1) queueTip('combo');
  if (game.correct === CONFIG.ring3At - 1 && game.maxSize >= 7) queueTip('grow');
  if ((game.correct + 1) % CONFIG.milestoneEvery === 0) queueTip('milestone');
  if (event.bonusIndex !== null && event.bonusIndex !== undefined) {
    const spawned = game.face.tiles[event.bonusIndex]?.special;
    if (spawned && !tipSeen(spawned)) {
      veiledSpecial = spawned;
      queueTip(spawned);
    }
  }
  if (event.special) {
    effect.fireworks(midpoint(live.children[game.center]));
    audio.bonus();
    showPop(specialLabel(event.special));
  }
  if (event.record) {
    effect.celebrate('best');
    effect.fireworks(midpoint($('score')));
  }
  if (event.bonusIndex !== null) {
    later(() => {
      const tile = live.children[event.bonusIndex];
      if (tile) effect.sparks(midpoint(tile));
      audio.bonus();
    }, reduced.matches ? 0 : 280);
  }
  if (event.milestone) {
    celebrate(event.milestone);
    effect.confetti();
    effect.fireworks(midpoint(live.children[game.center]));
  }
  if (game.streak === 5 || game.streak === 10 || game.streak === 15) audio.correct(game.streak + 2);
  render();
  if (event.turn) {
    setBusy(true);
    renderFaces();
    later(() => beginTurn(event.turn), reduced.matches ? 80 : CONFIG.rotateDelayMs);
  }
}

function beginTurn(move) {
  if (move.newOperation) {
    const id = OPERATIONS[move.to].id;
    if (!tipSeen(id)) {
      pendingTurn = move;
      queueTip(id);
      return;
    }
  }
  turn(move);
}

function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
}
function easeOutCubic(t) {
  return 1 - (1 - t) ** 3;
}
function introAngle(t) {
  if (t < 0.84) return -368 * easeOutCubic(t / 0.84);
  return -368 + 8 * easeOutCubic((t - 0.84) / 0.16);
}

function finishLoadIntro() {
  if (!document.body.classList.contains('intro-spin')) return;
  introPlaying = false;
  angle = 0;
  cube.style.transform = 'rotateY(0deg)';
  syncAwayFaces(0);
  document.body.classList.remove('intro-spin');
  document.body.classList.add('tiles-in');
  const tiles = game.boardSize * game.boardSize;
  const popMs = view || reduced.matches ? 0 : 280 + tiles * 25;
  later(() => {
    document.body.classList.remove('tiles-in');
    if (isNewPlayer()) startCoach();
    else ads.gameplayStart();
    startClock();
    fitLayout();
    watchFrameRate();
    if (!reduced.matches && !reducedEffects) effect.celebrate('start');
  }, popMs);
}

function playLoadIntro() {
  introPlaying = true;
  document.body.classList.add('intro-spin');
  document.body.classList.remove('tiles-in');
  if (view) {
    view.playIntro(() => finishLoadIntro());
    return;
  }
  if (reduced.matches) {
    finishLoadIntro();
    return;
  }
  const duration = 900;
  const start = performance.now();
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    finishLoadIntro();
  };
  const fallback = setTimeout(finish, duration + 180);
  function frame(now) {
    if (done) return;
    const t = Math.min(1, (now - start) / duration);
    const current = introAngle(t);
    cube.style.transform = 'rotateY(' + current + 'deg)';
    syncAwayFaces(current);
    if (t < 1) requestAnimationFrame(frame);
    else {
      clearTimeout(fallback);
      finish();
    }
  }
  requestAnimationFrame(frame);
}

function turn(move) {
  const steps = move.steps || 1;
  const from = angle;
  const to = angle - steps * 90;
  const duration = reduced.matches ? CONFIG.rotationReducedMs : CONFIG.rotationMs;
  const start = performance.now();
  const outgoing = panels[displayed];
  outgoing.classList.add('is-outgoing');
  audio.whoosh();
  setBusy(true);

  const finishTurn = () => {
    angle = to;
    cube.style.transform = 'rotateY(' + angle + 'deg)';
    perspective.style.transform = 'scale(1)';
    if (shadow) shadow.style.transform = 'translateX(6%)';
    outgoing.classList.remove('is-outgoing');
    displayed = move.to;
    setBusy(false);
    audio.settle();
    $('equation').textContent = '';
    render();
    flashOperator(displayed);
    if (move.reopened?.length) animateReopen(panels[displayed], move.reopened, move.bonusIndex);
    if (move.bonusIndex !== null && move.bonusIndex !== undefined) {
      const spawned = game.face.tiles[move.bonusIndex]?.special;
      if (spawned && !tipSeen(spawned)) {
        veiledSpecial = spawned;
        queueTip(spawned);
      }
      later(() => {
        const tile = panels[displayed].children[move.bonusIndex];
        if (tile) effect.sparks(midpoint(tile));
      }, 280);
    }
    if (game.over) showEnd();
  };

  if (view) {
    view.rotateTo(to * Math.PI / 180, duration, finishTurn);
    return;
  }

  function frame(now) {
    const t = Math.min(1, (now - start) / duration);
    const eased = reduced.matches ? t : easeInOut(t);
    const overshoot = reduced.matches ? 0 : Math.sin(Math.min(1, t) * Math.PI) * -2.5;
    const current = from + (to - from) * eased + overshoot;
    cube.style.transform = 'rotateY(' + current + 'deg)';
    syncAwayFaces(current);
    const pull = reduced.matches ? 1 : 1 - (1 - CONFIG.cameraPullScale) * Math.sin(t * Math.PI);
    perspective.style.transform = 'scale(' + pull + ')';
    if (shadow) shadow.style.transform = 'translateX(' + (6 + Math.sin(t * Math.PI) * 8) + '%) scaleX(' + (1 + Math.sin(t * Math.PI) * 0.18) + ')';
    if (t < 1) {
      requestAnimationFrame(frame);
      return;
    }
    finishTurn();
  }
  requestAnimationFrame(frame);
}

function countUp(el, value) {
  const target = Math.round(value);
  if (reduced.matches) {
    el.textContent = formatScore(target);
    return;
  }
  const start = performance.now();
  const dur = 700;
  function frame(now) {
    const t = Math.min(1, (now - start) / dur);
    el.textContent = formatScore(Math.round(target * t));
    if (t < 1) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

function showEnd() {
  const record = game.score > 0 && game.score > game.startBest;
  markCompleted();
  saveBest();
  countUp($('end-score'), game.score);
  $('end-best').textContent = formatScore(game.best);
  countUp($('end-streak'), game.longest);
  countUp($('end-bonus'), game.bonusesCollected);
  $('end-note').textContent = record ? 'New personal best.' : '';
  end.classList.toggle('record', record);
  if (record) {
    effect.celebrate('record');
    ads.happyTime();
  }
  audio.gameOver(record);
  pendingAd = true;
  ads.noteLoss();
  ads.gameplayStop();
  stopClock();
  end.showModal();
}

function hideBoard(hide) {
  document.body.classList.toggle('rules-open', hide);
  cover.hidden = !hide;
}

function openRules() {
  ads.gameplayStop();
  hideBoard(true);
  rules.showModal();
}
function closeRules() {
  rules.close();
  hideBoard(false);
  if (!game.over && !intro.open) ads.gameplayStart();
}

async function reset() {
  fitLayout();
  if (pendingAd) {
    pendingAd = false;
    await ads.maybeShowAfterLoss();
  }
  stopTimers();
  effect.clear();
  if (end.open) end.close();
  if (rules.open) rules.close();
  hideBoard(false);
  game = makeGame();
  window.koob = game;
  builtSize = 0;
  displayed = 0;
  angle = 0;
  setBusy(false);
  coachPair = null;
  closeMenu();
  pendingChoice = null;
  pendingTurn = null;
  veiledSpecial = null;
  tipQueue = [];
  tipOpen = false;
  tipOpenedAt = 0;
  tipReplay = false;
  $('coach').hidden = true;
  $('coach-hand').setAttribute('hidden', '');
  if ($('tip').open) $('tip').close();
  cube.style.transform = 'rotateY(0deg)';
  perspective.style.transform = 'scale(1)';
  introPlaying = false;
  document.body.classList.remove('intro-spin', 'tiles-in');
  view?.setYaw(0);
  view?.showTiles();
  $('equation').textContent = '';
  $('time-delta').textContent = '';
  lastTick = performance.now();
  render();
  startClock();
  audio.setMusicPaused(false);
  if (!intro.open && !rules.open && !end.open) ads.gameplayStart();
}

function clockPaused() {
  return inputBlocked() || adOpen || !boardReady || document.hidden;
}

function stopClock() {
  clearTimeout(clockTimer);
  clockTimer = 0;
}

function startClock() {
  if (clockTimer || document.hidden || game.over) return;
  lastTick = performance.now();
  clockTimer = setTimeout(clockTick, 100);
}

function clockTick() {
  clockTimer = 0;
  const now = performance.now();
  const dt = (now - lastTick) / 1000;
  lastTick = now;
  refreshBoardReady();
  const paused = clockPaused();
  const event = game.tick(dt, { paused });
  if (busy && busySince && now - busySince > 2800) {
    setBusy(false);
    if (pendingTurn && !tipOpen) {
      const move = pendingTurn;
      pendingTurn = null;
      beginTurn(move);
    } else render();
  }
  if (pendingTurn && !tipOpen && !busy) {
    const move = pendingTurn;
    pendingTurn = null;
    beginTurn(move);
  }
  if (!game.over && !findSolution(game.face, game.correct)) {
    game.repair();
    renderFaces();
  }
  if (!paused) renderTimer();
  if (event?.type === 'warn') audio.warn();
  if (event?.type === 'timeout') {
    setBusy(true);
    render();
    showEnd();
    stopClock();
    return;
  }
  if (!document.hidden && !game.over) clockTimer = setTimeout(clockTick, 100);
}

function enableReducedEffects() {
  reducedEffects = true;
  document.body.classList.add('reduced-effects');
  effect.setQuiet(true);
}

function watchFrameRate() {
  if (reducedEffects) {
    enableReducedEffects();
    return;
  }
  let frames = 0;
  const started = performance.now();
  function sample(now) {
    frames += 1;
    if (now - started < 1600) {
      requestAnimationFrame(sample);
      return;
    }
    if (frames / ((now - started) / 1000) < 40) enableReducedEffects();
  }
  requestAnimationFrame(sample);
}

$('hint').addEventListener('click', () => {
  audio.unlock();
  if (busy || tipOpen || coachPair || menuOpen || rules.open || end.open || intro.open) return;
  const event = game.hint();
  if (event.type !== 'hint') return;
  audio.tap();
  render();
});
$('again').addEventListener('click', reset);
$('close-rules').addEventListener('click', closeRules);

let slide = 0;
function showSlide(index) {
  slide = Math.max(0, Math.min(2, index));
  for (const node of intro.querySelectorAll('.slide')) node.hidden = Number(node.dataset.slide) !== slide;
  [...$('intro-dots').children].forEach((dot, i) => dot.classList.toggle('on', i === slide));
  $('intro-next').textContent = slide === 2 ? 'Let’s play' : 'Next';
}
function openIntro() {
  showSlide(0);
  hideBoard(true);
  ads.gameplayStop();
  if (!intro.open) intro.showModal();
}
function finishIntro() {
  if (intro.open) intro.close();
  hideBoard(false);
  lastTick = performance.now();
  ads.gameplayStart();
}
async function startNewGame() {
  await reset();
  if (isNewPlayer()) startCoach();
}
$('show-intro').addEventListener('click', () => {
  rules.close();
  openIntro();
});
$('replay-tips').addEventListener('click', () => {
  writeTips(new Set());
  rules.close();
  hideBoard(false);
  tipReplay = true;
  for (const id of Object.keys(TIPS)) queueTip(id);
});
$('tip-ok').addEventListener('click', closeTip);
$('tip').addEventListener('cancel', e => {
  e.preventDefault();
  closeTip();
});
$('intro-next').addEventListener('click', () => {
  if (slide < 2) showSlide(slide + 1);
  else finishIntro();
});
$('skip-intro').addEventListener('click', finishIntro);
intro.addEventListener('cancel', e => {
  e.preventDefault();
  finishIntro();
});

function setMode(next) {
  closeMenu();
  if (next === mode) return;
  mode = next;
  saveMode(mode);
  startNewGame();
}
$('mode-timed').addEventListener('click', () => setMode('timed'));
$('mode-zen').addEventListener('click', () => setMode('zen'));
$('mode-daily').addEventListener('click', () => setMode('daily'));

function shareText() {
  const daily = mode === 'daily' ? ' · Daily #' + dailyNumber() : '';
  return 'KOOB 🧊 ' + formatScore(game.score) + ' pts · streak ' + game.longest + daily + '\n' + location.origin + location.pathname;
}
$('share').addEventListener('click', async () => {
  const text = shareText();
  try {
    if (navigator.share) {
      await navigator.share({ title: 'KOOB', text });
      return;
    }
  } catch (error) {
    if (error && error.name === 'AbortError') return;
  }
  try {
    await navigator.clipboard.writeText(text);
    $('share').textContent = 'Copied';
    later(() => { $('share').textContent = 'Share'; }, 1200);
  } catch {
    $('share').textContent = 'Copy failed';
  }
});
rules.addEventListener('close', () => hideBoard(false));
end.addEventListener('cancel', e => e.preventDefault());
function openMenu() {
  menuOpen = true;
  $('menu').hidden = false;
  $('menu-button').setAttribute('aria-expanded', 'true');
  audio.setMusicPaused(true);
  ads.gameplayStop();
}
function closeMenu() {
  if (!menuOpen && $('menu').hidden) return;
  menuOpen = false;
  $('menu').hidden = true;
  $('menu-button').setAttribute('aria-expanded', 'false');
  lastTick = performance.now();
  if (!game.over) audio.setMusicPaused(false);
  if (!coachPair && !tipOpen && !game.over && !rules.open && !intro.open) ads.gameplayStart();
}
$('menu-button').addEventListener('click', () => { if (menuOpen) closeMenu(); else openMenu(); });
$('menu-backdrop').addEventListener('click', closeMenu);
$('new-game').addEventListener('click', () => { closeMenu(); startNewGame(); });
$('help').addEventListener('click', () => { closeMenu(); openRules(); });
$('sound-toggle').addEventListener('click', () => { audio.setSound(!audio.soundOn); renderHUD(); });
$('music-toggle').addEventListener('click', () => { audio.setMusic(!audio.musicOn); renderHUD(); });
$('haptic-toggle').addEventListener('click', () => { audio.setHaptic(!audio.hapticOn); renderHUD(); });
addEventListener('keydown', e => {
  if (e.key === 'Escape' && menuOpen) {
    closeMenu();
    return;
  }
  if (e.key === 'Escape' && !rules.open && !end.open && !intro.open && !busy) {
    game.cancel();
    renderFaces();
  }
});

function lockPageGestures() {
  const block = event => {
    if (event.target.closest('dialog')) return;
    event.preventDefault();
  };
  document.addEventListener('gesturestart', block, { passive: false });
  document.addEventListener('touchmove', block, { passive: false });
}

fitLayout();
game = makeGame();
window.koob = game;
createPanels();
view = createCubeView(gl, {
  reduced: reduced.matches,
  onPress(face, index, down) {
    audio.unlock();
    if (!down) return;
    audio.press();
    if (game.selected !== null && game.selected !== index) {
      const a = view?.tileRect(face, game.selected);
      const b = view?.tileRect(face, index);
      if (a && b) effect.pairLine(a, b, getComputedStyle(document.documentElement).getPropertyValue('--accent') || '#2f8a57');
    }
  },
  onPick(index) {
    if (!busy && !introPlaying && !menuOpen && displayed === game.faceIndex) choose(index);
  },
  onContextLost() {
    document.body.classList.add('css-cube');
    document.body.classList.remove('webgl');
  },
  onContextRestored() {
    document.body.classList.remove('css-cube');
    document.body.classList.add('webgl');
  }
});
if (view) {
  window.koobView = view;
  view.resize(cubePx);
  view.onFirstFrame(() => {
    document.body.classList.add('webgl');
    document.body.classList.remove('css-cube');
  });
} else {
  document.body.classList.add('css-cube');
}
render();
view?.prepare();
lockPageGestures();
ads.gameplayStop();
playLoadIntro();
ads.init().then(() => {
  if (!coachPair && !intro.open && !game.over) ads.gameplayStart();
});
let resizeTimer = 0;
function scheduleLayout() {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    fitLayout();
    render();
  }, 40);
}
addEventListener('resize', scheduleLayout);
addEventListener('orientationchange', scheduleLayout);
window.visualViewport?.addEventListener('resize', scheduleLayout);
document.fonts?.ready?.then(() => { fitLayout(); render(); });
requestAnimationFrame(() => { fitLayout(); render(); });
document.addEventListener('visibilitychange', () => {
  lastTick = performance.now();
  if (document.hidden) {
    stopClock();
    effect.pause();
    view?.pause();
    audio.sleep();
    audio.setMusicPaused(true);
  } else {
    startClock();
    view?.resume();
    if (!adOpen) audio.setAdMuted(false);
    if (!game.over && !menuOpen) audio.setMusicPaused(false);
  }
});

// Keep a tiny unused import honest for tests that inspect the module graph.
function specialLabel(kind) {
  if (kind === 'time') return '+5 s';
  if (kind === 'freeze') return 'Freeze';
  if (kind === 'star') return 'Double ×3';
  if (kind === 'burst') return 'Burst';
  return '';
}

function shakeScreen() {
  if (reduced.matches || reducedEffects) return;
  document.body.classList.remove('shake');
  void document.body.offsetWidth;
  document.body.classList.add('shake');
  later(() => document.body.classList.remove('shake'), 180);
}

addEventListener('pointerdown', () => audio.unlock(), { once: true, passive: true });

function showPop(text) {
  const el = $('combo-pop');
  el.textContent = text;
  el.hidden = false;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  later(() => { el.classList.remove('show'); el.hidden = true; }, 900);
}

function flyLoot(panel, event) {
  if (reduced.matches || reducedEffects) return;
  const from = midpoint(panel.children[event.indices[1]] || panel.children[game.center]);
  const bits = [['+' + event.points, $('score')]];
  if (!game.zen && event.shownAdded) bits.push(['+' + event.shownAdded + 's', $('timer')]);
  for (const [text, destEl] of bits) {
    const fly = document.createElement('span');
    fly.className = 'floater';
    fly.textContent = text;
    fly.style.left = from.x + 'px';
    fly.style.top = from.y + 'px';
    document.body.append(fly);
    const dest = destEl.getBoundingClientRect();
    requestAnimationFrame(() => {
      fly.style.transform = 'translate(' + (dest.left - from.x) + 'px,' + (dest.top - from.y) + 'px) scale(0.8)';
      fly.style.opacity = '0';
    });
    later(() => fly.remove(), 800);
  }
}
if (reducedEffects) enableReducedEffects();

void findSolution;
void tilt;
