// Three.js cube for Koob. Renders only when something changes.
import {
  ACESFilmicToneMapping,
  CanvasTexture,
  BufferAttribute,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Raycaster,
  RingGeometry,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const FACE_COLOR = ['#2f8a57', '#2f6fbf', '#d07a22', '#7a4fb0'];
const TILE_COLOR = ['#f4fff6', '#f3f8ff', '#fff8f1', '#faf6ff'];
const INK = ['#145c34', '#164a86', '#8a4b10', '#4e2d7a'];
const SOCKET = ['#143824', '#12304f', '#5c320e', '#2c1848'];
const SOCKET_INK = '#f4efe6';
const HINT_COLOR = '#ffd75e';
const HINT_PULSE_MS = 2400;
const SPECIAL = { time: '⏱', freeze: '❄', star: '★', burst: '✹' };

const FACE_ROT = [
  [0, 0, 0],
  [0, Math.PI / 2, 0],
  [0, Math.PI, 0],
  [0, -Math.PI / 2, 0]
];

function paintCube(geometry) {
  const normal = geometry.attributes.normal;
  const colors = new Float32Array(normal.count * 3);
  const palette = {
    pz: new Color('#3cb56e'),
    nz: new Color('#e08a32'),
    px: new Color('#3d84d6'),
    nx: new Color('#8d62c4'),
    py: new Color('#f7f1e6'),
    ny: new Color('#e7dccb')
  };
  for (let i = 0; i < normal.count; i++) {
    const x = normal.getX(i);
    const y = normal.getY(i);
    const z = normal.getZ(i);
    const ax = Math.abs(x);
    const ay = Math.abs(y);
    const az = Math.abs(z);
    let color = palette.py;
    if (az >= ax && az >= ay) color = z >= 0 ? palette.pz : palette.nz;
    else if (ax >= ay) color = x >= 0 ? palette.px : palette.nx;
    else color = y >= 0 ? palette.py : palette.ny;
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
}

function lowEnd() {
  const cores = navigator.hardwareConcurrency || 8;
  const mem = navigator.deviceMemory;
  return cores <= 2 || (typeof mem === 'number' && mem <= 2);
}

function easeOutCubic(t) {
  return 1 - (1 - t) ** 3;
}

function easeOutBack(t) {
  const c = 1.70158;
  return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
}

function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
}

function introYaw(t) {
  if (t < 0.84) return -Math.PI * 2 * 1.022 * easeOutCubic(t / 0.84);
  const u = easeOutCubic((t - 0.84) / 0.16);
  return -Math.PI * 2 * 1.022 + Math.PI * 2 * 0.022 * u;
}

export function createCubeView(canvas, options = {}) {
  const reduced = Boolean(options.reduced);
  const quiet = lowEnd();
  let renderer;
  try {
    renderer = new WebGLRenderer({
      canvas,
      antialias: !quiet,
      alpha: true,
      powerPreference: quiet ? 'low-power' : 'high-performance'
    });
  } catch {
    return null;
  }
  if (!renderer.getContext()) return null;

  const pixelCap = quiet ? 1.5 : 2;
  renderer.setPixelRatio(Math.min(pixelCap, window.devicePixelRatio || 1));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = false;
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const camera = new PerspectiveCamera(34, 1, 0.1, 40);
  camera.position.set(0.15, 0.42, 4.35);
  camera.lookAt(0, 0, 0);

  const hemi = new HemisphereLight(0xfff6ea, 0x6d7c90, 0.82);
  const key = new DirectionalLight(0xfff1dc, 1.85);
  key.position.set(2.8, 4.1, 2.6);
  key.castShadow = false;
  const fill = new DirectionalLight(0xd7e4ff, 0.28);
  fill.position.set(-2.8, 0.8, 1.6);
  const rim = new DirectionalLight(0xfff7ea, 0.95);
  rim.position.set(-1.6, 2.2, -2.8);
  scene.add(hemi, key, fill, rim);

  const pmrem = new PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  pmrem.dispose();

  // The eye sits a little right of the cube and looks straight ahead. The front face stays
  // a true rectangle with equal tiles, and only the next face's edge shows the depth.
  const EYE_X = 1.05;
  const EYE_Y = 0;
  // Tiles stand above the face, so the offset eye sees them slightly to the left. This evens
  // out the left and right borders.
  const TILE_SHIFT = 0.025;
  const FIT_MARGIN = 0.055;
  const root = new Group();
  scene.add(root);

  const cubeGeo = new RoundedBoxGeometry(1.72, 1.72, 1.72, quiet ? 3 : 5, 0.10);
  paintCube(cubeGeo);
  const cubeMat = new MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.28,
    metalness: 0.08,
    envMapIntensity: 0.62
  });
  const body = new Mesh(cubeGeo, cubeMat);
  body.castShadow = false;
  body.receiveShadow = false;
  root.add(body);

  const tileGeo = new RoundedBoxGeometry(1, 1, 0.28, 2, 0.16);
  const gemGeo = new CylinderGeometry(0.50, 0.50, 0.24, 32);
  gemGeo.rotateX(Math.PI / 2);
  const GEM_DEPTH = (0.28 * 0.28) / 0.24; // the disc ends up as thick as a tile
  const labelGeo = new PlaneGeometry(1, 1);
  const ringGeo = new RingGeometry(0.50, 0.60, 28);
  const goalRingGeo = new RingGeometry(0.44, 0.49, 36);

  const faces = [];
  for (let f = 0; f < 4; f++) {
    const group = new Group();
    group.rotation.set(FACE_ROT[f][0], FACE_ROT[f][1], FACE_ROT[f][2]);
    root.add(group);
    faces.push({ group, tiles: [], size: 0 });
  }

  const raycaster = new Raycaster();
  const pointer = new Vector2();
  const textures = new Map();
  let boardSize = 5;
  let tilesVisible = false;
  let introHide = true;
  let revealAll = false;
  let shownFace = 0;
  let yaw = 0;
  let raf = 0;
  let running = false;
  let lost = false;
  let firstFrame = null;
  let introClock = 0;
  let lastAnimFrame = 0;
  let disposed = false;
  let anim = null;
  let onPick = options.onPick || (() => {});
  let viewW = 1;
  let viewH = 1;
  let cubePx = 280;
  let stageObserver = null;

  function textureFor(keyName, draw) {
    const hit = textures.get(keyName);
    if (hit) return hit;
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    draw(ctx, size);
    const tex = new CanvasTexture(c);
    tex.colorSpace = SRGBColorSpace;
    tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    tex.needsUpdate = true;
    textures.set(keyName, tex);
    return tex;
  }

  function labelTexture(face, text, ink, sub) {
    const keyName = face + '|' + text + '|' + ink + '|' + (sub || '');
    return textureFor(keyName, (ctx, size) => {
      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const big = String(text).length > 2 ? 124 : 158;
      ctx.font = '800 ' + big + 'px "Avenir Next", "Segoe UI", sans-serif';
      ctx.fillText(String(text), size / 2, sub ? size * 0.46 : size * 0.52);
      if (sub) {
        ctx.font = '800 54px "Avenir Next", "Segoe UI", sans-serif';
        ctx.fillText(sub, size / 2, size * 0.78);
      }
    });
  }

  function goalTexture(face, target) {
    const keyName = 'goal|' + face + '|' + target;
    return textureFor(keyName, (ctx, size) => {
      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = '#fffdf6';
      ctx.strokeStyle = '#7a4a08';
      ctx.lineWidth = 10;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const big = String(target).length > 2 ? 108 : 148;
      ctx.font = '800 ' + big + 'px "Avenir Next", "Segoe UI", sans-serif';
      ctx.strokeText(String(target), size / 2, size * 0.52);
      ctx.fillText(String(target), size / 2, size * 0.52);
    });
  }

  // A resting tile shows one dot per answer left, so it never reads as a number.
  function restTexture(left) {
    return textureFor('rest|' + left, (ctx, size) => {
      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = SOCKET_INK;
      for (let i = 0; i < left; i++) {
        ctx.beginPath();
        ctx.arc(size / 2 + (i - (left - 1) / 2) * 52, size / 2, 15, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  function makeTile(faceIndex) {
    const mat = new MeshStandardMaterial({
      color: new Color(TILE_COLOR[faceIndex]),
      roughness: 0.34,
      metalness: 0.03,
      envMapIntensity: 0.22
    });
    const mesh = new Mesh(tileGeo, mat);
    mesh.castShadow = false;
    const label = new Mesh(labelGeo, new MeshStandardMaterial({
      map: labelTexture(faceIndex, '', INK[faceIndex]),
      transparent: true,
      roughness: 0.6,
      metalness: 0,
      depthWrite: false
    }));
    label.position.z = 0.16;
    label.raycast = () => {};
    const ring = new Mesh(ringGeo, new MeshBasicMaterial({
      color: FACE_COLOR[faceIndex],
      transparent: true,
      opacity: 0,
      side: DoubleSide,
      depthWrite: false
    }));
    ring.position.z = 0.17;
    ring.raycast = () => {};
    mesh.add(label, ring);
    mesh.userData = {
      face: faceIndex,
      index: 0,
      press: 0,
      pressTarget: 0,
      pressVel: 0,
      pop: 1,
      popDelay: 0,
      shake: 0,
      selected: false,
      locked: false,
      rise: 1,
      medallion: false,
      goalPop: 1,
      goalStart: 0,
      goalValue: '',
      goalOp: '',
      label,
      ring
    };
    return mesh;
  }

  function makeMedallion(faceIndex) {
    const mat = new MeshStandardMaterial({
      color: new Color('#d4890c'),
      roughness: 0.32,
      metalness: 0.04,
      envMapIntensity: 0.22,
      emissive: new Color('#b56e08'),
      emissiveIntensity: 0.12
    });
    const mesh = new Mesh(gemGeo, mat);
    mesh.castShadow = false;
    const label = new Mesh(labelGeo, new MeshBasicMaterial({
      map: goalTexture(faceIndex, ''),
      transparent: true,
      depthWrite: false,
      toneMapped: false
    }));
    label.position.z = 0.13;
    label.raycast = () => {};
    const ring = new Mesh(goalRingGeo, new MeshBasicMaterial({
      color: '#ffe08a',
      transparent: true,
      opacity: 0.95,
      side: DoubleSide,
      depthWrite: false
    }));
    ring.position.z = 0.125;
    ring.raycast = () => {};
    mesh.add(label, ring);
    mesh.raycast = () => {};
    mesh.userData = {
      face: faceIndex,
      index: 0,
      press: 0,
      pressTarget: 0,
      pressVel: 0,
      pop: 1,
      popDelay: 0,
      shake: 0,
      selected: false,
      locked: false,
      rise: 1,
      medallion: true,
      goalPop: 1,
      goalStart: 0,
      goalValue: '',
      goalOp: ['+', '−', '×', '÷'][faceIndex],
      label,
      ring
    };
    return mesh;
  }

  function layoutFace(faceIndex, size) {
    const face = faces[faceIndex];
    if (face.size === size && face.tiles.length === size * size) return;
    for (const tile of face.tiles) face.group.remove(tile);
    face.tiles = [];
    face.size = size;
    const span = 1.5;
    const gap = size >= 7 ? 0.016 : 0.024;
    const cell = (span - gap * (size - 1)) / size;
    const origin = -span / 2 + cell / 2;
    const center = Math.floor((size * size) / 2);
    for (let i = 0; i < size * size; i++) {
      const tile = i === center ? makeMedallion(faceIndex) : makeTile(faceIndex);
      const col = i % size;
      const row = Math.floor(i / size);
      tile.position.set(origin + col * (cell + gap) + TILE_SHIFT, -(origin + row * (cell + gap)), 0.91);
      tile.scale.set(cell, cell, 0.28);
      tile.userData.index = i;
      tile.userData.cell = cell;
      tile.userData.baseX = tile.position.x;
      face.group.add(tile);
      face.tiles.push(tile);
    }
  }

  function setLabel(tile, faceIndex, text, ink, sub) {
    const map = labelTexture(faceIndex, text, ink, sub);
    if (tile.userData.label.material.map !== map) {
      tile.userData.label.material.map = map;
      tile.userData.label.material.needsUpdate = true;
    }
  }

  function sync(game, displayed, coachPair, veiledSpecial) {
    boardSize = game.boardSize;
    shownFace = displayed;
    const center = game.center;
    for (let f = 0; f < 4; f++) {
      layoutFace(f, boardSize);
      const data = game.faces[f];
      for (const tile of faces[f].tiles) {
        const i = tile.userData.index;
        const isCenter = i === center;
        const record = data.tiles[i];
        const absent = !isCenter && !record;
        tile.visible = !absent && (revealAll || f === shownFace);
        if (absent) continue;
        const locked = Boolean(record && record.lockUntil > game.correct);
        const selected = f === game.faceIndex && game.selected === i;
        const hinted = !locked && f === game.faceIndex && Boolean(game.hinted?.includes(i));
        const coached = Boolean(coachPair && f === displayed && coachPair.includes(i));
        const showSpecial = Boolean(record && record.special && !locked && record.special !== veiledSpecial);
        let color = TILE_COLOR[f];
        let ink = INK[f];
        let text = '';
        let sub = '';
        if (isCenter) {
          color = '#d4890c';
          text = String(data.target);
          sub = ['+', '−', '×', '÷'][f];
        } else if (locked) {
          color = SOCKET[f];
          ink = SOCKET_INK;
          text = '';
          sub = String(Math.max(0, record.lockUntil - game.correct));
        } else {
          text = String(record.value);
          if (showSpecial) sub = SPECIAL[record.special] || '';
          if (coached) color = '#ffe08a';
          else if (selected) color = '#e7f6ea';
          else if (hinted) color = HINT_COLOR;
        }
        const wasLocked = tile.userData.locked;
        tile.material.color.set(color);
        tile.material.roughness = isCenter ? 0.18 : locked ? 0.92 : selected ? 0.22 : 0.34;
        tile.material.emissive.set(isCenter || selected || coached ? FACE_COLOR[f] : '#000000');
        tile.userData.coached = coached;
        if (hinted && !tile.userData.hinted) tile.userData.hintStart = performance.now();
        tile.userData.hinted = hinted;
        tile.userData.selected = selected && !locked;
        tile.material.emissiveIntensity = isCenter ? 0.22 : coached ? 0.85 : selected ? 0.72 : 0;
        tile.userData.ring.material.opacity = isCenter ? 0.95 : (selected && !locked) || hinted ? 0.95 : 0;
        tile.userData.ring.material.color.set(FACE_COLOR[f]);
        tile.userData.text = locked ? '' : text;
        tile.userData.count = locked ? sub : '';
        if (isCenter) {
          const op = ['+', '−', '×', '÷'][f];
          const nextGoal = String(data.target);
          if (tile.userData.goalValue && tile.userData.goalValue !== nextGoal && !reduced) {
            tile.userData.goalPop = 0;
            tile.userData.goalStart = performance.now();
          }
          tile.userData.goalValue = nextGoal;
          tile.userData.goalOp = op;
          const map = goalTexture(f, nextGoal);
          if (tile.userData.label.material.map !== map) {
            tile.userData.label.material.map = map;
            tile.userData.label.material.needsUpdate = true;
          }
          tile.userData.label.scale.setScalar(1);
          tile.material.color.set('#d4890c');
          tile.material.emissive.set('#b56e08');
          tile.material.emissiveIntensity = 0.12;
          tile.userData.ring.material.opacity = 0.95;
          tile.userData.ring.material.color.set('#ffe08a');
        } else {
          if (locked) {
            const map = restTexture(Number(sub));
            if (tile.userData.label.material.map !== map) {
              tile.userData.label.material.map = map;
              tile.userData.label.material.needsUpdate = true;
            }
          } else {
            setLabel(tile, f, text, ink, '');
          }
          tile.userData.label.scale.setScalar(selected && !locked ? 1.16 : 1);
        }
        if (wasLocked && !locked && !isCenter) {
          tile.userData.rise = 0.15;
          tile.userData.pop = 0.55;
          tile.userData.popStart = performance.now();
        }
        tile.userData.locked = locked;
        tile.userData.center = isCenter;
        if (selected && !locked) tile.userData.pressTarget = 1;
        else if (!tile.userData.held) tile.userData.pressTarget = 0;
        const shown = tilesVisible && !introHide;
        const pop = shown ? tile.userData.pop : 0;
        const press = tile.userData.press;
        const cell = tile.userData.cell;
        const squash = 1 - press * 0.08;
        if (isCenter) {
          const gem = cell * Math.max(0.001, pop);
          tile.scale.set(gem, gem, GEM_DEPTH);
          tile.position.z = 0.91;
          tile.raycast = () => {};
        } else {
          tile.scale.set(cell * Math.max(0.001, pop) * squash * (selected && !locked ? 0.96 : 1), cell * Math.max(0.001, pop) * squash * (selected && !locked ? 0.96 : 1), locked ? 0.08 : 0.28);
          tile.position.z = (locked ? 0.868 : 0.91) - press * 0.028;
          tile.raycast = locked ? () => {} : Mesh.prototype.raycast;
        }
        tile.userData.label.visible = shown && pop > 0.55;
      }
    }
    requestDraw();
  }

  function requestDraw() {
    if (disposed || lost || document.hidden) return;
    if (!raf) raf = requestAnimationFrame(frame);
    if (!drawTimer) {
      drawTimer = setTimeout(() => {
        drawTimer = 0;
        if (!raf) return;
        cancelAnimationFrame(raf);
        raf = 0;
        frame(performance.now());
      }, 32);
    }
  }

  let drawTimer = 0;
  function frame(now) {
    raf = 0;
    if (drawTimer) {
      clearTimeout(drawTimer);
      drawTimer = 0;
    }
    if (disposed || lost || document.hidden) return;
    let moving = false;
    if (anim) moving = anim(now) || moving;
    for (const face of faces) {
      for (const tile of face.tiles) {
        const u = tile.userData;
        const dt = 1 / 60;
        const force = (u.pressTarget - u.press) * 180 - u.pressVel * 16;
        u.pressVel += force * dt;
        u.press += u.pressVel * dt;
        if (Math.abs(u.pressTarget - u.press) > 0.002 || Math.abs(u.pressVel) > 0.01) moving = true;
        else {
          u.press = u.pressTarget;
          u.pressVel = 0;
        }
        if (u.shake > 0) {
          u.shake = Math.max(0, u.shake - dt);
          moving = true;
        }
        if (tilesVisible && !introHide && u.pop < 1) {
          const local = Math.max(0, (now - u.popStart) / 280);
          u.pop = local <= 0 ? 0.6 : Math.min(1, 0.6 + 0.4 * easeOutBack(Math.min(1, local)));
          if (u.pop < 1) moving = true;
          else u.pop = 1;
        }
        if (u.rise < 1) {
          u.rise = Math.min(1, u.rise + dt * 4.4);
          moving = true;
        }
        if (u.coached) {
          tile.material.emissiveIntensity = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(now / 160));
          moving = true;
        }
        // A new hint pulses briefly, then stays lit without redrawing.
        const hintPulse = u.hinted && !u.selected && !reduced && now - u.hintStart < HINT_PULSE_MS;
        if (hintPulse) moving = true;
        if (u.medallion && u.goalPop < 1) {
          const local = Math.min(1, (now - u.goalStart) / 320);
          u.goalPop = local;
          moving = local < 1;
        }
        if (tile.visible) {
          const wobble = u.shake > 0 ? Math.sin(u.shake * 40) * 0.03 : 0;
          const pop = introHide || !tilesVisible ? 0 : u.pop;
          const pulse = u.coached || hintPulse ? 1 + 0.06 * (0.5 + 0.5 * Math.sin(now / 160)) : 1;
          const squash = 1 - u.press * 0.08;
          const rise = u.locked ? 1 : (u.rise || 1);
          const held = u.selected && !u.locked ? 0.96 : 1;
          if (u.medallion) {
            // A new target dips in size, so the disc never reaches over its neighbours.
            const dip = u.goalPop < 1 ? 1 - 0.22 * Math.sin(u.goalPop * Math.PI) : 1;
            const gem = u.cell * Math.max(0.001, pop) * dip;
            tile.scale.set(gem, gem, GEM_DEPTH);
            tile.position.z = 0.91;
            u.ring.visible = true;
          } else {
            tile.scale.set(
              u.cell * Math.max(0.001, pop) * squash * pulse * rise * held,
              u.cell * Math.max(0.001, pop) * squash * pulse * rise * held,
              u.locked ? 0.08 : 0.28
            );
            tile.position.z = (u.locked ? 0.868 : 0.91) - u.press * 0.028;
            u.ring.visible = Boolean(u.selected || u.hinted);
          }
          tile.position.x = tile.userData.baseX + wobble;
          u.label.visible = !introHide && tilesVisible && u.pop > 0.55;
        }
      }
    }
    root.rotation.y = yaw;
    renderer.render(scene, camera);
    if (anim && !introClock) {
      introClock = performance.now();
      lastAnimFrame = introClock;
    }
    if (firstFrame) {
      const ready = firstFrame;
      firstFrame = null;
      ready();
    }
    if (moving || anim) {
      fitCamera();
      requestDraw();
    }
  }

  const fitCorner = new Vector3();
  function projectedCubeBox() {
    root.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const ext = 0.88;
    for (const x of [-ext, ext]) {
      for (const y of [-ext, ext]) {
        for (const z of [-ext, ext]) {
          fitCorner.set(x, y, z);
          root.localToWorld(fitCorner);
          fitCorner.project(camera);
          minX = Math.min(minX, fitCorner.x);
          maxX = Math.max(maxX, fitCorner.x);
          minY = Math.min(minY, fitCorner.y);
          maxY = Math.max(maxY, fitCorner.y);
        }
      }
    }
    return { minX, maxX, minY, maxY };
  }

  function fitCamera() {
    const stage = canvas.parentElement;
    const rect = stage.getBoundingClientRect();
    viewW = Math.max(1, Math.round(rect.width) || stage.clientWidth);
    viewH = Math.max(1, Math.round(rect.height) || stage.clientHeight);
    renderer.setSize(viewW, viewH, false);
    camera.aspect = viewW / Math.max(1, viewH);
    const limit = 1 - FIT_MARGIN * 2;
    camera.clearViewOffset();
    const look = distance => {
      camera.position.set(EYE_X, EYE_Y, distance);
      camera.lookAt(EYE_X, EYE_Y, 0);
      camera.updateProjectionMatrix();
      return projectedCubeBox();
    };
    let lo = 1.1;
    let hi = 18;
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2;
      const box = look(mid);
      if (box.maxX - box.minX <= limit * 2 && box.maxY - box.minY <= limit * 2) hi = mid;
      else lo = mid;
    }
    const box = look(hi);
    // Centre the cube by shifting the picture, not the eye, so the face stays square.
    camera.setViewOffset(viewW, viewH, (box.minX + box.maxX) / 4 * viewW, -(box.minY + box.maxY) / 4 * viewH, viewW, viewH);
  }

  function resize(nextCubePx) {
    cubePx = nextCubePx;
    fitCamera();
    requestDraw();
  }

  if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
    stageObserver = new ResizeObserver(() => {
      fitCamera();
      requestDraw();
    });
    stageObserver.observe(canvas.parentElement);
  }

  function fitReport(displayed) {
    fitCamera();
    const stage = canvas.getBoundingClientRect();
    const box = projectedCubeBox();
    const left = stage.left + (box.minX * 0.5 + 0.5) * stage.width;
    const right = stage.left + (box.maxX * 0.5 + 0.5) * stage.width;
    const top = stage.top + (-box.maxY * 0.5 + 0.5) * stage.height;
    const bottom = stage.top + (-box.minY * 0.5 + 0.5) * stage.height;
    const fill = Math.max((right - left) / stage.width, (bottom - top) / stage.height);
    const marginX = Math.min(left - stage.left, stage.right - right) / stage.width;
    const marginY = Math.min(top - stage.top, stage.bottom - bottom) / stage.height;
    const face = faces[displayed];
    let tilesInside = true;
    if (face) {
      for (const tile of face.tiles) {
        if (!tile.visible || tile.userData.center) continue;
        const hit = project(displayed, tile.userData.index);
        if (!hit) continue;
        const halfW = hit.w / 2;
        const halfH = hit.h / 2;
        if (hit.x - halfW < -1 || hit.y - halfH < -1 || hit.x + halfW > innerWidth + 1 || hit.y + halfH > innerHeight + 1) tilesInside = false;
        if (hit.x < stage.left - 1 || hit.x > stage.right + 1 || hit.y < stage.top - 1 || hit.y > stage.bottom + 1) tilesInside = false;
      }
    }
    const inside = tilesInside
      && left >= -1 && top >= -1 && right <= innerWidth + 1 && bottom <= innerHeight + 1
      && left >= stage.left - 2 && right <= stage.right + 2 && top >= stage.top - 2 && bottom <= stage.bottom + 2;
    return {
      inside,
      fill: +fill.toFixed(3),
      marginX: +marginX.toFixed(3),
      marginY: +marginY.toFixed(3),
      left: Math.round(left),
      right: Math.round(right),
      top: Math.round(top),
      bottom: Math.round(bottom),
      stage: { w: Math.round(stage.width), h: Math.round(stage.height) },
    };
  }

  function playIntro(done, onSpinEnd) {
    if (reduced) {
      introHide = false;
      tilesVisible = true;
      yaw = 0;
      for (const face of faces) for (const tile of face.tiles) tile.userData.pop = 1;
      requestDraw();
      onSpinEnd?.();
      done();
      return;
    }
    introHide = true;
    tilesVisible = false;
    introClock = performance.now();
    lastAnimFrame = introClock;
    const duration = 920;
    anim = () => {
      const nowMs = performance.now();
      if (lastAnimFrame && nowMs - lastAnimFrame > 500) introClock += nowMs - lastAnimFrame;
      lastAnimFrame = nowMs;
      const t = Math.min(1, (nowMs - introClock) / duration);
      yaw = introYaw(t);
      if (t < 1) return true;
      yaw = 0;
      anim = null;
      introHide = false;
      tilesVisible = true;
      const popStart = performance.now();
      for (const face of faces) {
        for (const tile of face.tiles) {
          tile.userData.pop = 0.6;
          tile.userData.popStart = popStart + tile.userData.index * 25;
        }
      }
      const wait = 280 + boardSize * boardSize * 25;
      onSpinEnd?.();
      setTimeout(done, wait);
      return true;
    };
    requestDraw();
  }

  function rotateTo(nextYaw, duration, done) {
    const from = yaw;
    let start = 0;
    const ms = reduced ? Math.min(duration, 160) : duration;
    revealAll = true;
    for (let f = 0; f < 4; f++) {
      for (const tile of faces[f].tiles) {
        if (tile.userData.text) tile.visible = true;
      }
    }
    anim = () => {
      const nowMs = performance.now();
      if (!start) {
        start = nowMs;
        lastAnimFrame = nowMs;
        return true;
      }
      if (nowMs - lastAnimFrame > 500) start += nowMs - lastAnimFrame;
      lastAnimFrame = nowMs;
      const t = Math.min(1, (nowMs - start) / ms);
      const eased = reduced ? t : easeInOut(t);
      const overshoot = reduced ? 0 : Math.sin(t * Math.PI) * -0.045;
      yaw = from + (nextYaw - from) * eased + overshoot;
      camera.position.z += 0;
      if (t < 1) return true;
      yaw = nextYaw;
      anim = null;
      revealAll = false;
      done();
      return false;
    };
    requestDraw();
  }

  function press(face, index, down) {
    const tile = faces[face]?.tiles[index];
    if (!tile || tile.userData.locked || tile.userData.center) return;
    tile.userData.held = down;
    if (down) {
      tile.userData.press = Math.max(tile.userData.press, 0.86);
      tile.userData.pressVel = 0;
      tile.userData.pressTarget = 1;
    } else if (!tile.userData.selected) {
      tile.userData.pressTarget = 0;
    }
    options.onPress?.(face, index, down);
    requestDraw();
  }

  function shake(face, indices) {
    for (const i of indices) {
      const tile = faces[face]?.tiles[i];
      if (tile) tile.userData.shake = 0.24;
    }
    requestDraw();
  }

  function popTiles(face, indices) {
    const start = performance.now();
    for (const i of indices) {
      const tile = faces[face]?.tiles[i];
      if (!tile) continue;
      tile.userData.pop = 0.72;
      tile.userData.popStart = start;
    }
    requestDraw();
  }

  function project(face, index) {
    const tile = faces[face]?.tiles[index];
    if (!tile || !tile.visible) return null;
    const rect = canvas.getBoundingClientRect();
    const cell = tile.userData.cell || 0.2;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const lx of [-0.5, 0.5]) {
      for (const ly of [-0.5, 0.5]) {
        const world = new Vector3(lx, ly, 0.18);
        tile.localToWorld(world);
        world.project(camera);
        const sx = rect.left + (world.x * 0.5 + 0.5) * rect.width;
        const sy = rect.top + (-world.y * 0.5 + 0.5) * rect.height;
        minX = Math.min(minX, sx);
        maxX = Math.max(maxX, sx);
        minY = Math.min(minY, sy);
        maxY = Math.max(maxY, sy);
      }
    }
    const w = Math.max(1, maxX - minX);
    const h = Math.max(1, maxY - minY);
    return { x: (minX + maxX) / 2, y: (minY + maxY) / 2, w, h, left: minX, top: minY };
  }

  function pick(clientX, clientY, displayed) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(faces[displayed].tiles.filter(t => t.visible), false);
    if (hits.length) return hits[0].object.userData.index;
    let best = -1;
    let bestDist = 28;
    for (const tile of faces[displayed].tiles) {
      if (!tile.visible || tile.userData.center || tile.userData.locked) continue;
      const box = project(displayed, tile.userData.index);
      if (!box) continue;
      const dx = clientX - box.x;
      const dy = clientY - box.y;
      const dist = Math.hypot(dx, dy);
      const reach = Math.max(22, box.w * 0.62);
      if (dist < reach && dist < bestDist) {
        bestDist = dist;
        best = tile.userData.index;
      }
    }
    return best;
  }

  function faceScreenWidth(displayed) {
    const face = faces[displayed];
    if (!face) return 0;
    const rect = canvas.getBoundingClientRect();
    const xs = [[-0.86, 0.86, 0.88], [0.86, 0.86, 0.88], [-0.86, -0.86, 0.88], [0.86, -0.86, 0.88]].map(([x, y, z]) => {
      const world = new Vector3(x, y, z);
      face.group.localToWorld(world);
      world.project(camera);
      return rect.left + (world.x * 0.5 + 0.5) * rect.width;
    });
    return Math.max(...xs) - Math.min(...xs);
  }

  function snapshot(displayed) {
    const face = faces[displayed];
    const tile = face?.tiles.find(t => t.visible && !t.userData.center && !t.userData.locked && t.userData.label.visible);
    const goal = face?.tiles.find(t => t.userData.center);
    const box = tile ? project(displayed, tile.userData.index) : null;
    const viewWidth = canvas.getBoundingClientRect().width || viewW;
    const faceWidth = faceScreenWidth(displayed);
    return {
      tileText: tile ? tile.userData.label.material.map?.image && readLabel(tile) : '',
      goal: goal ? readLabel(goal) : '',
      goalKind: goal?.userData.medallion ? 'medallion' : '',
      goalOp: goal?.userData.goalOp || '',
      faceWidthRatio: viewWidth ? faceWidth / viewWidth : 0,
      numberPx: box ? Math.round(box.w * 0.52) : 0,
      tileVisible: Boolean(box && box.w >= 24),
      tileW: box ? Math.round(box.w) : 0,
      tileH: box ? Math.round(box.h) : 0,
      selected: face ? face.tiles.filter(t => t.userData.selected).length : 0,
      locked: face ? face.tiles.filter(t => t.userData.locked).length : 0,
      coached: face ? face.tiles.filter(t => t.userData.coached).length : 0
    };
  }

  function readLabel(tile) {
    return tile.userData.text || '';
  }

  function rememberText(game, displayed) {
    for (let f = 0; f < 4; f++) {
      const data = game.faces[f];
      for (const tile of faces[f].tiles) {
        const i = tile.userData.index;
        if (i === game.center) tile.userData.text = String(data.target);
        else if (data.tiles[i] && data.tiles[i].lockUntil > game.correct) tile.userData.text = '';
        else tile.userData.text = data.tiles[i] ? String(data.tiles[i].value) : '';
      }
    }
    void displayed;
  }

  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    lost = true;
    options.onContextLost?.();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    renderer.setPixelRatio(Math.min(pixelCap, window.devicePixelRatio || 1));
    options.onContextRestored?.();
    requestDraw();
  });

  let downIndex = -1;
  canvas.addEventListener('pointerdown', event => {
    if (event.button && event.button !== 0) return;
    const index = canvas.dataset.face ? pick(event.clientX, event.clientY, Number(canvas.dataset.face)) : -1;
    downIndex = index;
    if (index >= 0) press(Number(canvas.dataset.face), index, true);
  });
  canvas.addEventListener('pointerup', event => {
    const face = Number(canvas.dataset.face || 0);
    if (downIndex >= 0) press(face, downIndex, false);
    const index = pick(event.clientX, event.clientY, face);
    if (index >= 0 && index === downIndex) onPick(index);
    downIndex = -1;
  });
  canvas.addEventListener('pointercancel', () => {
    const face = Number(canvas.dataset.face || 0);
    if (downIndex >= 0) press(face, downIndex, false);
    downIndex = -1;
  });

  return {
    canvas,
    sync(game, displayed, coachPair, veiledSpecial) {
      rememberText(game, displayed);
      canvas.dataset.face = String(displayed);
      sync(game, displayed, coachPair, veiledSpecial);
    },
    resize,
    fitReport,
    playIntro,
    rotateTo,
    setYaw(next) {
      yaw = next;
      requestDraw();
    },
    shake,
    popTiles,
    tileRect: project,
    snapshot,
    hasVisibleTiles(displayed) {
      const snap = snapshot(displayed);
      return Boolean(snap.tileText && snap.goal && snap.tileVisible && tilesVisible && !introHide);
    },
    hideTiles() {
      tilesVisible = false;
      introHide = true;
      requestDraw();
    },
    showTiles() {
      tilesVisible = true;
      introHide = false;
      requestDraw();
    },
    onFirstFrame(fn) {
      firstFrame = fn;
      requestDraw();
    },
    prepare() {
      if (disposed || lost) return;
      renderer.compile(scene, camera);
      renderer.render(scene, camera);
      if (firstFrame) {
        const ready = firstFrame;
        firstFrame = null;
        ready();
      }
    },
    pause() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      if (drawTimer) clearTimeout(drawTimer);
      drawTimer = 0;
    },
    resume() {
      requestDraw();
    },
    get busy() {
      return Boolean(anim);
    },
    dispose() {
      disposed = true;
      stageObserver?.disconnect();
      if (raf) cancelAnimationFrame(raf);
      renderer.dispose();
    }
  };
}
