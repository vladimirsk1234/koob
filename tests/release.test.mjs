import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('HTML and every browser runtime module use the same asset version', async () => {
  const read = p => readFile(new URL('../' + p, import.meta.url), 'utf8');
  const { version } = JSON.parse(await read('package.json'));
  const html = await read('index.html');
  const main = await read('src/main.js');
  assert.ok(html.includes('KOOB v' + version));
  for (const path of ['style.css', 'koob.js']) assert.ok(html.includes('./src/' + path + '?v=' + version + '"'));
  const bundle = await read('src/koob.js');
  assert.ok(bundle.length > 1000);
  assert.ok(main.includes("from './layout.js'"));
  const css = await read('src/style.css');
  for (const weight of [600, 700, 800]) {
    const font = 'fonts/inter-latin-' + weight + '-normal.woff2';
    assert.ok(css.includes('./' + font));
    assert.ok((await readFile(new URL('../src/' + font, import.meta.url))).length > 1000);
  }
  assert.ok(html.includes('user-scalable=no'));
  assert.equal(html.includes('https://'), false);
});

test('reactor, lives, and burnout language are gone from the playable shell', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const css = await readFile(new URL('../src/style.css', import.meta.url), 'utf8');
  const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  for (const text of [html, css, main]) {
    assert.equal(/reactor|burnout|OFFLINE|overheat/i.test(text), false);
  }
  assert.ok(html.includes('show-intro'));
  assert.ok(html.includes('How to play'));
  assert.ok(html.includes('id="menu-button"'));
  assert.ok(html.includes('id="menu"'));
  assert.equal(html.includes('class="dock"'), false);
  assert.ok(html.includes('id="timer">2:00'));
  assert.ok(html.includes('Watch the slides'));
  assert.ok(html.includes('id="coach"'));
  assert.ok(html.includes('id="replay-tips"'));
  assert.ok(html.includes('Got it'));
  assert.ok(html.includes('id="mode-zen"'));
  assert.ok(html.includes('data-slide="2"'));
  assert.ok(html.includes('id="skip-intro"'));
  assert.ok(html.includes('id="mode-daily"'));
  assert.ok(html.includes('id="music-toggle"'));
  assert.ok(html.includes('id="equation"'));
  assert.equal(html.includes('id="goal-banner"'), false);
  assert.ok(html.includes('id="haptic-switch"'));
  assert.ok(html.includes('id="share"'));
  assert.ok(main.includes('navigator.share'));
  assert.ok(main.includes('isNewPlayer()'));
  assert.ok(main.includes('if (isNewPlayer()) startCoach()'));
  assert.ok(main.includes("$('again').addEventListener('click', reset)"));
  assert.ok(main.includes('showInterstitialAd'));
  assert.ok(main.includes('setTimeout(clockTick, 100)'));
  assert.ok(main.includes('playLoadIntro'));
  assert.ok(main.includes("classList.add('laid-out')"));
  assert.equal(main.includes('requestAnimationFrame(tick)'), false);
  assert.equal(html.includes('See the four colors'), false);
  assert.equal(html.includes('cube-shadow'), false);
});
