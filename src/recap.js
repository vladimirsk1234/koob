// The end-of-run summary: this run against the best one. Pure helpers only.

export const STAGE_NAMES = { 2: 'subtraction', 3: 'multiplication', 4: 'bigger times tables', 5: 'division' };

export function fastestAnswer(line) {
  let fastest = Infinity;
  let previous = 0;
  for (const [seconds] of line) {
    fastest = Math.min(fastest, seconds - previous);
    previous = seconds;
  }
  return Number.isFinite(fastest) ? fastest : null;
}

export function endNote(score, startBest) {
  if (score > 0 && startBest <= 0) return 'Your first best score';
  if (score > startBest) return 'New personal best!';
  if (startBest <= 0) return 'Find a pair to get on the board';
  if (score === startBest) return 'You matched your best';
  const short = startBest - score;
  return short.toLocaleString('en-US') + (short === 1 ? ' point' : ' points') + ' short of your best';
}

// SVG polyline points for both runs on one shared scale. Each line starts at zero.
export function chartLines(current, best, width, height) {
  const runs = [current, best || []];
  const maxT = Math.max(1, ...runs.flatMap(line => line.map(p => p[0])));
  const maxS = Math.max(1, ...runs.flatMap(line => line.map(p => p[1])));
  const points = line => line.length
    ? [[0, 0], ...line].map(([t, s]) => (t / maxT * width).toFixed(1) + ',' + (height - s / maxS * height).toFixed(1)).join(' ')
    : '';
  return { current: points(current), best: points(best || []) };
}

export function readRun(storage, key) {
  try {
    const line = JSON.parse(storage.getItem(key) || '[]');
    return Array.isArray(line) ? line.filter(p => Array.isArray(p) && p.every(Number.isFinite)) : [];
  } catch {
    return [];
  }
}
