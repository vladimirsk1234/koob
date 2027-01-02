import test from 'node:test';
import assert from 'node:assert/strict';
import { computeLayout, tileMetrics, turnScale, turnWidth } from '../src/layout.js';
import { chartLines, endNote, fastestAnswer } from '../src/recap.js';

const screens = [
  [360, 640], [360, 780], [375, 600], [375, 667], [390, 664], [390, 844], [393, 873], [412, 915], [430, 932], [466, 678],
  [640, 360], [667, 375], [780, 360], [812, 375], [844, 390], [915, 412], [932, 430], [951, 669], [1280, 720], [768, 1024], [1024, 768]
];
const notches = [{}, { top: 47, bottom: 34 }];
const sideNotches = [{}, { left: 47, right: 47, bottom: 21 }];
const names = ['hud', 'timer', 'equation', 'board', 'level', 'hint'];

const apart = (a, b) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;

test('no block of the play screen overlaps another or leaves the safe area', () => {
  for (const [width, height] of screens) {
    for (const safe of height >= width ? notches : sideNotches) {
      const layout = computeLayout({ width, height, safe });
      const label = width + 'x' + height + ' ' + JSON.stringify(safe);
      for (const name of names) {
        const box = layout[name];
        assert.ok(box.x >= (safe.left || 0) && box.y >= (safe.top || 0), label + ' ' + name + ' starts outside');
        assert.ok(box.x + box.w <= width - (safe.right || 0), label + ' ' + name + ' too wide');
        assert.ok(box.y + box.h <= height - (safe.bottom || 0), label + ' ' + name + ' too tall');
      }
      names.forEach((a, i) => names.slice(i + 1).forEach(b => assert.ok(apart(layout[a], layout[b]), label + ': ' + a + ' overlaps ' + b)));
    }
  }
});

test('tiles stay at least 44px and fill the face without spilling', () => {
  for (const [width, height] of screens) {
    for (const safe of height >= width ? notches : sideNotches) {
      const { board } = computeLayout({ width, height, safe });
      const { tile, pad, gap } = tileMetrics(board.face, 5);
      assert.ok(tile >= 44, width + 'x' + height + ' tile ' + tile);
      assert.ok(Math.abs(pad * 2 + tile * 5 + gap * 4 - board.face) < 0.01);
      assert.equal(board.face + board.edge, board.w);
    }
  }
});

test('the run summary compares with the best run', () => {
  assert.equal(endNote(455, 480), '25 points short of your best');
  assert.equal(endNote(500, 480), 'New personal best!');
  assert.equal(endNote(90, 0), 'Your first best score');
  assert.equal(fastestAnswer([[3, 10], [4.4, 25], [9, 40]]).toFixed(1), '1.4');
  assert.equal(fastestAnswer([]), null);
  const lines = chartLines([[10, 50]], [[20, 100]], 300, 96);
  assert.equal(lines.current, '0.0,96.0 150.0,48.0');
  assert.equal(lines.best, '0.0,96.0 300.0,0.0');
});

test('the turning cube never gets wider than its resting face', () => {
  for (const [from, to] of [[0, -360], [0, -90], [-90, -180], [-180, -450]]) {
    let previous = 1;
    for (let angle = from; angle >= to - 10; angle -= 0.5) {
      const scale = turnScale(angle, from, to);
      assert.ok(turnWidth(angle - from) * scale <= 1.0005, from + ' to ' + to + ' at ' + angle);
      assert.ok(scale > 0.75 && scale <= 1);
      assert.ok(Math.abs(scale - previous) < 0.01, 'size jumps at ' + angle);
      previous = scale;
    }
    assert.ok(Math.abs(turnScale(from, from, to) - 1) < 1e-9);
    assert.ok(Math.abs(turnScale(to, from, to) - 1) < 1e-9);
  }
});
