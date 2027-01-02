# KOOB

A calm arithmetic puzzle on a turning cube. Version 0.7.1 keeps the turning cube inside the screen. The screen is new since 0.7.0: one equation row shows the target and fills as you tap, the front face is flat with equal tiles, the neighbouring faces show as two coloured edges, and a level strip, light and dark themes, and an end-of-run comparison with your best run are drawn in the same style. The cube is plain HTML and CSS (no WebGL), with one embedded font (Inter, SIL Open Font License, `src/fonts/OFL.txt`). `src/layout.js` places every block for portrait and landscape, and `tests/screen.test.mjs` checks that nothing overlaps and tiles stay at least 44 px on common screen sizes. Timed play starts at 2:00. Early numbers stay at 99 or less, multiplication and division targets stay at 50, and the board grows as a player gets stronger. Nothing redraws while the player is idle.

## Run locally

Node.js 20+ is sufficient. Run `npm ci` once for the build tool. No API keys or build framework are needed.

```bash
git clone https://github.com/leonriskin/koob.git
cd koob
npm run dev
```

Open http://127.0.0.1:4174 in your browser.

```bash
npm test       # rule tests, plus a WebKit and Chromium phone matrix
npm run build  # writes release/koob-html5 and release/koob-html5.zip
```

The root is also directly compatible with GitHub Pages (main branch, repository root). Use relative asset paths. For each release, update the package version and the `?v=` query strings on the stylesheet and modules.

## How to play

- The first stage is addition only, on a 5×5 face. The first 15 targets stay at 16 or less, then the cap rises by 1 after each correct answer. Subtraction joins at 15 correct answers. Its first 15 answers also keep tiles and targets at 16 or less, then that cap rises by 1. The cube then alternates only between plus and minus.
- Multiplication unlocks after about 30 correct answers, and division much later. Time alone never unlocks them. Two mistakes in a row can lock multiplication and division again.
- The board grows from 5×5 to 7×7. Phones never use a 9×9 face. If a 7×7 tile would be smaller than 44 px, the board stays 5×5. Early values stay at 99 or below; after a long run the cap can rise slowly toward 150.
- Tap two tiles that make the center target. The middle tile and the equation above the cube show the number to make. Subtraction and division use tap order. The first tile stays pressed with a bright ring; the second press draws a short arc between the pair.
- Timed mode uses one clock. Zen mode has no clock. Daily Cube uses one shared deal for the UTC date, with its own best score. Bigger pairs, combos, and special tiles score more. A solved pair bursts, then the tile rests with one dot per correct answer still to wait. It comes back when it reopens. The game-over card can be shared.
- Three short intro slides play automatically only for a new player, when this device has no saved score and no finished game. Skip starts immediately. After that, games start directly. The menu button at the top left holds New game, How to play, sound, music, vibration, and mode. Hint stays under the cube.

## Architecture

| Path | Responsibility |
| --- | --- |
| `src/config.js` | All tunable numbers, including kid stages and the timer. |
| `src/game.js` | Pure arithmetic, timer, locks, board growth, scoring. |
| `src/main.js` | Input, cube motion, HUD, intro slides, persistence. |
| `src/layout.js` | Screen layout and tile sizes as pure functions. |
| `src/recap.js` | End-of-run comparison with the best run. |
| `src/icons.js` | Bonus tile icons. |
| `src/audio.js` | Click sounds, separate music loop, and haptic routing. |
| `src/haptics.js` | `navigator.vibrate` and the iOS switch fallback. |
| `src/koob.js` | Bundled browser build of the game. |
| `src/ads.js` | Interstitial providers, frequency caps, portal and native hooks. |
| `src/style.css` | Light and dark themes, CSS cube, dialogs, intro cartoons. |
| `scripts/simulate.mjs` | Run-length simulation for the timer tune. |

## Ads

Interstitials play only between runs, after a loss. They are skipped during the first 3 minutes of a session and shown no more often than every 2 finished runs. The timer and audio pause while an ad is on screen.

The game picks one provider:

1. Native bridge, when `window.KoobNative.showInterstitial` exists, or when a WebView host is present (`ReactNativeWebView` or `webkit.messageHandlers.koob`).
2. CrazyGames SDK v3, only when `window.CrazyGames.SDK` is already on the page. The game does not download the SDK itself.
3. No-op everywhere else.

### Native wrapper (Capacitor or Expo WebView)

No native code ships in this repo. The wrapper should:

- Expose `window.KoobNative.showInterstitial(request)` and return a Promise that resolves when the ad closes, or reject when it cannot be shown.
- Also accept `postMessage` JSON from the page: `{ "source": "koob", "type": "showInterstitial", "childDirected": true, "underAgeOfConsent": true, "nonPersonalized": true, "maxAdContentRating": "G" }`.
- Tell the page what happened by calling `window.koobOnNativeAd(...)` or posting a message `{ "source": "koob-native", "type": "interstitialStarted" | "interstitialFinished" | "interstitialError" }`.
- Load AdMob interstitials only. Before the first request, set child-directed treatment, tag for users under the age of consent, non-personalized ads, and a maximum ad content rating of G. The audience is children 8+, so COPPA and Google Play Families rules apply. Do not request personalized ads, and do not send an advertising ID.
- Keep the WebView from navigating away. Pause is handled by the game when the ad starts.

`npm run build` produces a folder with `index.html` at the root, relative paths only, and no CDN requests. That folder is the HTML5 upload for portals and the asset bundle for the later native wrapper.

## License

No license has been selected yet. All rights reserved by the repository owner.
