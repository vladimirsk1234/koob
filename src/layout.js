// One-screen layout for the whole play screen. Pure numbers in, rectangles out,
// so "nothing overlaps and everything fits" can be checked for any phone.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const rect = (x, y, w, h) => ({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) });

// The cube face plus the visible edge of the neighbouring face.
function boardRect(x, y, side) {
  const box = rect(x, y, side, side);
  box.edge = clamp(Math.round(box.w * 0.04), 8, 18);
  box.face = box.w - box.edge;
  return box;
}

export function tileMetrics(face, grid) {
  const pad = Math.max(6, Math.round(face * 0.032));
  const gap = grid >= 7 ? 4 : Math.max(5, Math.round(face * 0.02));
  const tile = Math.floor((face - pad * 2 - gap * (grid - 1)) / grid);
  return { pad: (face - tile * grid - gap * (grid - 1)) / 2, gap, tile };
}

function rowHeights(short) {
  return short
    ? { hud: 44, timer: 16, equation: 46, level: 30, hint: 44 }
    : { hud: 52, timer: 18, equation: 60, level: 34, hint: 52 };
}

function portrait(area) {
  const short = area.h < 700;
  const h = rowHeights(short);
  const padX = clamp(area.w * 0.045, 10, 24);
  const padY = short ? 8 : 12;
  const gap = short ? 8 : 12;
  const column = Math.min(area.w - padX * 2, 520);
  const fixed = h.hud + h.timer + h.equation + h.level + h.hint;
  const side = Math.floor(Math.max(160, Math.min(column, area.h - fixed - gap * 5 - padY * 2)));
  let spare = Math.max(0, area.h - padY * 2 - fixed - gap * 5 - side);
  // Give spare height to the gaps first, then split what is left above and below the play group.
  const grow = [0.5, 1, 1, 0.8, 1.2].map(weight => gap + Math.min(30, spare * weight / 6));
  spare -= grow.reduce((sum, g) => sum + g - gap, 0);
  const x = area.x + (area.w - column) / 2;
  let y = area.y + padY;
  const hud = rect(x, y, column, h.hud);
  y += h.hud + grow[0];
  const timer = rect(x, y, column, h.timer);
  y += h.timer + grow[1] + spare * 0.4;
  const equation = rect(x, y, column, h.equation);
  y += h.equation + grow[2];
  const board = boardRect(area.x + (area.w - side) / 2, y, side);
  y += side + grow[3];
  const level = rect(x, y, column, h.level);
  y += h.level + grow[4];
  const hint = rect(x, y, column, h.hint);
  return { orientation: 'portrait', hud, timer, equation, board, level, hint };
}

function landscape(area) {
  const short = area.h < 520;
  const h = rowHeights(short);
  const padX = clamp(area.w * 0.022, 10, 28);
  const padY = short ? 8 : 16;
  const columnMin = area.w < 600 ? 216 : 244;
  const side = Math.floor(Math.max(160, Math.min(area.h - padY * 2, area.w - padX * 3 - columnMin, 760)));
  const column = Math.floor(clamp(area.w - padX * 3 - side, 200, 380));
  const x = area.x + (area.w - side - padX - column) / 2;
  const height = Math.min(Math.max(side, h.hud + h.timer + h.equation + h.level + h.hint + 32), area.h - padY * 2);
  const top = area.y + (area.h - height) / 2;
  const fixed = h.hud + h.timer + h.equation + h.level + h.hint;
  const gap = Math.max(4, Math.min(34, (height - fixed) / 4));
  const spare = Math.max(0, height - fixed - gap * 4);
  const cx = x + side + padX;
  let y = top;
  const hud = rect(cx, y, column, h.hud);
  y += h.hud + gap;
  const timer = rect(cx, y, column, h.timer);
  y += h.timer + gap + spare / 2;
  const equation = rect(cx, y, column, h.equation);
  y += h.equation + gap;
  const level = rect(cx, y, column, h.level);
  y += h.level + gap + spare / 2;
  const hint = rect(cx, y, column, h.hint);
  const board = boardRect(x, area.y + (area.h - side) / 2, side);
  return { orientation: 'landscape', hud, timer, equation, board, level, hint };
}

export function computeLayout({ width, height, safe = {} }) {
  const { top = 0, right = 0, bottom = 0, left = 0 } = safe;
  const area = { x: left, y: top, w: width - left - right, h: height - top - bottom };
  return area.w > area.h ? landscape(area) : portrait(area);
}
