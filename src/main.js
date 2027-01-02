import { KoobGame, OPERATIONS, findSolution } from './game.js';
import { CONFIG, maxBoardSizeFor, utcDateKey, dailyNumber, dailySeed, mulberry32 } from './config.js';
import { createEffects } from './effects.js';
import { createAudio } from './audio.js';
import { createAds } from './ads.js';
import { computeLayout, tileMetrics } from './layout.js';
import { SPECIAL_ICONS } from './icons.js';
import { STAGE_NAMES, chartLines, endNote, fastestAnswer, readRun } from './recap.js';

const $ = id => document.getElementById(id);
const bestKey = 'koob.personalBest.v1';
const zenBestKey = 'koob.zenBest.v1';
const modeKey = 'koob.mode.v1';
const completedKey = 'koob.completed.v1';
const stageKey = 'koob.stageReached.v1';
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
const root = document.documentElement;
let layout = null;
function screenMaxSize() {
  const face = layout?.board.face || 320;
  return tileMetrics(face, 7).tile >= CONFIG.minTilePx ? 7 : 5;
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

const cube = $('cube');
const perspective = $('perspective');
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
let runLine = [];
let noteOverride = '';
let eqFlash = null;
let eqTimer = 0;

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
  lock: ['Resting tiles', '••', 'Used tiles rest. Each dot is one more correct answer to wait.'],
  time: ['Extra time', '+5', 'A clock tile adds a few seconds when you use it in a pair.'],
  freeze: ['Freeze', '❄', 'A snowflake tile pauses the clock for a few seconds.'],
  star: ['Double star', '★', 'A star tile doubles your next three answers.'],
  burst: ['Burst', '✹', 'A burst tile refreshes the open numbers on this face.'],
  combo: ['Combo', '×2', 'Two correct answers close together score double.'],
  grow: ['Bigger board', '7×7', 'The face grows a ring, and the tiles stay large enough to tap.'],
  milestone: ['Milestone', '×2', 'Every 10 correct answers raises your streak bonus.']
};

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
        t.innerHTML = '<span class="goal"></span>';
        panel.append(t);
        continue;
      }
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tile';
      b.dataset.index = i;
      b.style.setProperty('--tile-i', String(i));
      b.innerHTML = '<span class="num"></span><span class="lock-count" aria-hidden="true"></span><span class="bonus-mark"></span>';
      b.addEventListener('pointerdown', () => {
        audio.unlock();
        if (b.disabled) return;
        b.classList.add('pressed');
        audio.press();
        if (game.selected !== null && game.selected !== i && f === game.faceIndex) {
          effect.pairLine(midpoint(panel.children[game.selected]), midpoint(b), tone());
        }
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

function tone() {
  return getComputedStyle(root).getPropertyValue('--tone').trim() || '#1e8a5c';
}

function setAccent(index) {
  root.dataset.op = OPERATIONS[index].id;
  const next = OPERATIONS[(index + 1) % Math.max(2, game.availableFaces)].id;
  const short = { add: 'add', subtract: 'sub', multiply: 'mul', divide: 'div' }[next];
  root.style.setProperty('--next-tone', 'var(--' + short + ')');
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
        child.querySelector('.goal').textContent = data.target;
        child.classList.toggle('wide', String(data.target).length > 2);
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
      child.classList.toggle('wide', String(tile.value).length > 2);
      child.querySelector('.lock-count').textContent = locked ? '•'.repeat(left) : '';
      child.classList.toggle('locked', locked);
      child.classList.toggle('selected', selected && !locked);
      const showSpecial = Boolean(tile.special && !locked && tile.special !== veiledSpecial);
      child.classList.toggle('bonus', showSpecial);
      child.classList.remove('special-time', 'special-freeze', 'special-star', 'special-burst');
      if (showSpecial) child.classList.add('special-' + tile.special);
      const mark = child.querySelector('.bonus-mark');
      const kind = showSpecial ? tile.special : '';
      if (mark.dataset.kind !== kind) {
        mark.dataset.kind = kind;
        mark.innerHTML = kind ? SPECIAL_ICONS[kind] : '';
      }
      child.classList.toggle('hinted', hinted && !locked);
      child.classList.toggle('coached', Boolean(coachPair && coachPair.includes(i) && isActive));
      child.disabled = !isActive || busy || tipOpen || locked || game.over;
      child.tabIndex = isActive && !child.disabled ? 0 : -1;
      child.setAttribute('aria-pressed', String(selected));
      child.setAttribute('aria-label', locked ? 'Locked tile, opens in ' + left + ' moves' : tile.value + (tile.special ? ' special ' + tile.special : '') + (hinted ? ' hint' : '') + (selected ? ' selected' : ''));
    }
  }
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

function renderEquation() {
  const box = $('equation');
  const face = game.faces[displayed];
  const flash = eqFlash && eqFlash.face === displayed ? eqFlash : null;
  const picked = displayed === game.faceIndex && game.selected !== null ? face.tiles[game.selected]?.value : '';
  const a = flash ? flash.a : picked;
  const b = flash ? flash.b : '';
  const target = String(flash ? flash.target : face.target);
  const sign = OPERATIONS[displayed].sign;
  for (const kind of ['right', 'wrong', 'swap']) box.classList.toggle(kind, flash?.kind === kind);
  $('eq-a').textContent = a ?? '';
  $('eq-b').textContent = b;
  $('eq-a').classList.toggle('filled', a !== '');
  $('eq-b').classList.toggle('filled', b !== '');
  $('eq-op').textContent = sign;
  $('eq-equals').textContent = flash?.kind === 'wrong' ? '≠' : '=';
  $('eq-message').hidden = flash?.kind !== 'swap';
  $('eq-message').textContent = flash?.kind === 'swap' ? 'Swap the order' : '';
  const goal = $('eq-target');
  const previous = goal.textContent;
  goal.textContent = target;
  box.setAttribute('aria-label', (a === '' ? 'blank' : a) + ' ' + sign + ' ' + (b === '' ? 'blank' : b) + (flash?.kind === 'wrong' ? ' does not equal ' : ' equals ') + target);
  if (previous && previous !== target && !reduced.matches) {
    goal.classList.remove('goal-pop');
    void goal.offsetWidth;
    goal.classList.add('goal-pop');
  }
}

function clearEquation() {
  clearTimeout(eqTimer);
  eqFlash = null;
}

function showEquation(flash, ms) {
  clearEquation();
  eqFlash = flash;
  eqTimer = setTimeout(() => {
    eqFlash = null;
    renderEquation();
  }, ms);
}

function scoreNote() {
  if (noteOverride) return noteOverride;
  if (mode === 'daily') return 'Daily #' + dailyNumber();
  if (game.startBest <= 0) return game.zen ? 'Zen' : 'first run';
  const short = game.startBest - game.score;
  if (short > 0) return formatScore(short) + ' to your best';
  return short === 0 ? 'level with your best' : 'new best!';
}

function flashNote(text) {
  noteOverride = text;
  $('score-note').textContent = text;
  later(() => {
    if (noteOverride !== text) return;
    noteOverride = '';
    $('score-note').textContent = scoreNote();
  }, 1200);
}

const LEVEL_STARTS = [0, CONFIG.stage2At, CONFIG.stage3At, CONFIG.stage4At, CONFIG.stage5At];
const LEVEL_NEXT = ['Next: minus', 'Next: times', 'Next: × to 9', 'Next: divide', ''];

function renderLevel() {
  const stage = game.baseStage;
  const what = ['sums to ' + game.faces[0].rules.targetMax, '+ and −', '× up to 5', '× up to 9', '+ − × ÷'][stage - 1];
  const from = LEVEL_STARTS[stage - 1];
  const to = LEVEL_STARTS[stage];
  $('level-name').textContent = 'Level ' + stage + ' · ' + what;
  $('level-next').textContent = LEVEL_NEXT[stage - 1];
  $('level-fill').style.width = (to ? Math.round((game.correct - from) / (to - from) * 100) : 100) + '%';
}

function renderHUD() {
  $('score').textContent = formatScore(game.score);
  $('best').textContent = game.best > 0 ? formatScore(game.best) : '—';
  $('score-note').textContent = scoreNote();
  renderTimer();
  renderEquation();
  renderLevel();
  document.body.classList.toggle('coaching', Boolean(coachPair));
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

function safeInsets() {
  const style = getComputedStyle($('safe-probe'));
  const px = value => Number.parseFloat(value) || 0;
  return { top: px(style.paddingTop), right: px(style.paddingRight), bottom: px(style.paddingBottom), left: px(style.paddingLeft) };
}

function place(node, box) {
  node.style.left = box.x + 'px';
  node.style.top = box.y + 'px';
  node.style.width = box.w + 'px';
  node.style.height = box.h + 'px';
}

function fitLayout() {
  const width = Math.round(window.visualViewport?.width || window.innerWidth || 390);
  const height = viewportHeight();
  layout = computeLayout({ width, height, safe: safeInsets() });
  if (game && game.correct === 0 && game.boardSize === 5) game.maxSize = screenMaxSize();
  const { hud, timer, equation, board, level, hint } = layout;
  document.body.dataset.orientation = layout.orientation;
  place(document.querySelector('.hud'), hud);
  place(document.querySelector('.timer-block'), timer);
  place($('equation'), equation);
  place($('stage'), board);
  place(document.querySelector('.level'), level);
  place($('coach'), level);
  place(document.querySelector('.hint-slot'), hint);
  const grid = game?.boardSize || 5;
  const tiles = tileMetrics(board.face, grid);
  const vars = {
    '--face': board.face, '--edge': board.edge, '--half': board.face / 2,
    '--tile': tiles.tile, '--gap': tiles.gap, '--pad': tiles.pad,
    '--eq-h': equation.h, '--eq-box': Math.min(Math.round(equation.h * 1.35), Math.floor((equation.w - 76) / 3)),
    '--eq-font': Math.round(equation.h * 0.46),
    '--menu-x': hud.x, '--menu-y': Math.max(6, Math.min(hud.y + hud.h + 4, height - 336))
  };
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value + 'px');
  root.style.setProperty('--grid', grid);
  document.body.classList.add('laid-out');
}

function render() {
  fitLayout();
  setAccent(displayed);
  renderHUD();
  renderFaces();
  refreshBoardReady();
}

function showDelta(text, minus = false) {
  const el = $('time-delta');
  el.textContent = text;
  el.classList.toggle('minus', minus);
  later(() => { if (el.textContent === text) el.textContent = ''; }, 900);
}

function flashOperator() {
  const sign = $('eq-op');
  if (reduced.matches) return;
  sign.animate?.([{ transform: 'scale(2)' }, { transform: 'scale(1)' }], { duration: 500, easing: 'ease-out' });
}

function celebrate(milestone) {
  flashNote(milestone + ' correct · ×' + game.multiplier);
}

function midpoint(el) {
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
  const tile = panels[displayed].children[index];
  if (!tile) return;
  const rect = tile.getBoundingClientRect();
  hand.style.left = rect.left + rect.width * 0.55 + 'px';
  hand.style.top = rect.top + rect.height * 0.6 + 'px';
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
  if (SPECIAL_ICONS[id]) $('tip-art').innerHTML = SPECIAL_ICONS[id];
  else $('tip-art').textContent = tip[1];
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
    clearEquation();
    renderFaces();
    renderHUD();
    return;
  }
  if (event.type === 'deselect') {
    audio.tap();
    renderFaces();
    renderEquation();
    return;
  }

  const els = event.indices.map(i => panel.children[i]);
  const { a, b, target } = event.expression;
  const kind = event.type === 'correct' ? 'right' : event.type;
  showEquation({ face: displayed, a, b, target, kind }, kind === 'right' ? 700 : 1100);

  if (event.type === 'swap') {
    audio.tap();
    els.forEach(el => el.classList.add('shake'));
    later(() => els.forEach(el => el.classList.remove('shake')), 240);
    render();
    return;
  }

  if (event.type === 'wrong') {
    audio.wrong();
    shakeScreen();
    els.forEach(el => el.classList.add('shake'));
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
  runLine.push([Math.round(game.playSeconds * 10) / 10, game.score]);
  if (event.size !== builtSize) render();
  const live = panels[displayed];
  els.forEach(el => el.classList.add('pop'));
  const burstAt = midpoint(live.children[event.indices[1]] || live.children[game.center]);
  effect.burst(burstAt, tone());
  later(() => els.forEach(el => el.classList.remove('pop')), 320);
  if (!game.zen) showDelta('+' + event.shownAdded + ' s');
  if (event.grown?.length) {
    event.grown.forEach(i => live.children[i]?.classList.add('grow'));
    later(() => event.grown.forEach(i => live.children[i]?.classList.remove('grow')), CONFIG.growPopMs);
  }
  animateLock(live, event.indices);
  if (event.reopened?.length) animateReopen(live, event.reopened, event.bonusIndex);
  if (coachPair) finishCoach();
  if (event.combo) flashNote('Combo ×2');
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
    flashNote(specialLabel(event.special));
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

function setYaw(degrees) {
  cube.classList.remove('resting');
  cube.style.transform = 'translateZ(calc(var(--half) * -1)) rotateY(' + degrees + 'deg)';
}

// At rest the front face is plain 2D, so numbers stay sharp and taps land exactly.
function restCube() {
  cube.classList.add('resting');
  cube.style.transform = '';
  perspective.style.transform = '';
}

function finishLoadIntro() {
  if (!document.body.classList.contains('intro-spin')) return;
  introPlaying = false;
  angle = 0;
  restCube();
  syncAwayFaces(0);
  document.body.classList.remove('intro-spin');
  document.body.classList.add('tiles-in');
  const tiles = game.boardSize * game.boardSize;
  const popMs = reduced.matches ? 0 : 280 + tiles * 25;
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
    setYaw(current);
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
  clearEquation();
  document.body.classList.add('turning');

  const finishTurn = () => {
    angle = to;
    restCube();
    document.body.classList.remove('turning');
    outgoing.classList.remove('is-outgoing');
    displayed = move.to;
    setBusy(false);
    audio.settle();
    render();
    flashOperator();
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

  function frame(now) {
    const t = Math.min(1, (now - start) / duration);
    const eased = reduced.matches ? t : easeInOut(t);
    const overshoot = reduced.matches ? 0 : Math.sin(Math.min(1, t) * Math.PI) * -2.5;
    const current = from + (to - from) * eased + overshoot;
    setYaw(current);
    syncAwayFaces(current);
    const pull = reduced.matches ? 1 : 1 - (1 - CONFIG.cameraPullScale) * Math.sin(t * Math.PI);
    perspective.style.transform = 'scale(' + pull + ')';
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
  const runKey = activeBestKey() + '.run';
  let best = [];
  let reached = 1;
  try {
    best = readRun(localStorage, runKey);
    reached = Number(localStorage.getItem(stageKey)) || 1;
    if (record) localStorage.setItem(runKey, JSON.stringify(runLine));
    if (game.baseStage > reached) localStorage.setItem(stageKey, String(game.baseStage));
  } catch {}
  countUp($('end-score'), game.score);
  $('end-note').textContent = endNote(game.score, game.startBest);
  const lines = chartLines(runLine, best, 300, 96);
  $('end-line').setAttribute('points', lines.current);
  $('end-line-best').setAttribute('points', lines.best);
  $('end-legend').textContent = best.length ? 'grey = best run, green = this run' : 'green = this run';
  $('end-level').textContent = game.baseStage;
  countUp($('end-streak'), game.longest);
  const fastest = fastestAnswer(runLine);
  $('end-fastest').textContent = fastest === null ? '—' : fastest.toFixed(1) + ' s';
  $('end-new').textContent = game.baseStage > reached ? 'New: you reached ' + STAGE_NAMES[game.baseStage] : '';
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
  restCube();
  introPlaying = false;
  document.body.classList.remove('intro-spin', 'tiles-in', 'turning');
  runLine = [];
  noteOverride = '';
  clearEquation();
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
    renderEquation();
  }
});

function lockPageGestures() {
  const block = event => {
    if (event.target.closest('dialog, .menu-panel')) return;
    event.preventDefault();
  };
  document.addEventListener('gesturestart', block, { passive: false });
  document.addEventListener('touchmove', block, { passive: false });
}

fitLayout();
game = makeGame();
window.koob = game;
createPanels();
render();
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
    render();
  }, 40);
}
addEventListener('resize', scheduleLayout);
addEventListener('orientationchange', scheduleLayout);
window.visualViewport?.addEventListener('resize', scheduleLayout);
document.fonts?.ready?.then(render);
requestAnimationFrame(render);
document.addEventListener('visibilitychange', () => {
  lastTick = performance.now();
  if (document.hidden) {
    stopClock();
    effect.pause();
    audio.sleep();
    audio.setMusicPaused(true);
  } else {
    startClock();
    if (!adOpen) audio.setAdMuted(false);
    if (!game.over && !menuOpen) audio.setMusicPaused(false);
  }
});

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

if (reducedEffects) enableReducedEffects();

