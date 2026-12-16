import * as THREE from "three";
import { SeededRandom } from "../sim/core";
import { cellToWorld, type ArenaConfig, type TowerSlot } from "../shared/grid";

/**
 * Земля, река, мосты и каменный бортик арены. Только внешний вид: правила проходимости
 * и размещения живут в сетке, здесь их нет. Узор поля рисуется один раз на холсте.
 */

/** Повторяемый шум для декора: поле выглядит одинаково в каждом матче. */
export function decorRandom(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const smooth = (a: number, b: number, x: number) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Пикселей холста на одну клетку поля. */
const PX = 96;
/** Множитель мелких деталей рисунка: они задуманы для 64 пикселей на клетку. */
const K = PX / 64;
/** Уровень воды и глубина русла. */
export const WATER_LEVEL = -0.2;
const RIVER_DEPTH = -0.5;

export interface RiverShape {
  /** Середина реки по оси z мира. */
  center: number;
  /** Половина ширины реки по сетке. */
  half: number;
  /** Пролёты мостов: левый и правый край по x. */
  bridges: { x0: number; x1: number }[];
}

export function riverShape(cfg: ArenaConfig): RiverShape {
  const zs = cfg.riverRows.map((row) => cellToWorld({ col: 0, row }, cfg).z);
  const top = Math.min(...zs) - cfg.cellSize / 2,
    bottom = Math.max(...zs) + cfg.cellSize / 2;
  const cols = [...cfg.bridgeCols].sort((a, b) => a - b);
  const bridges: RiverShape["bridges"] = [];
  for (const col of cols) {
    const x = cellToWorld({ col, row: 0 }, cfg).x;
    const last = bridges[bridges.length - 1];
    if (last && Math.abs(last.x1 - (x - cfg.cellSize / 2)) < 1e-6) last.x1 = x + cfg.cellSize / 2;
    else bridges.push({ x0: x - cfg.cellSize / 2, x1: x + cfg.cellSize / 2 });
  }
  return { center: (top + bottom) / 2, half: (bottom - top) / 2, bridges };
}

/** Высота земли: русло с пологими берегами. Остальное поле ровное. */
export function groundHeight(z: number, river: RiverShape) {
  const d = Math.abs(z - river.center);
  return RIVER_DEPTH * (1 - smooth(river.half - 0.3, river.half + 0.12, d));
}

/** Плоскость земли с руслом. Высота зависит только от z, поэтому по x хватает пары сегментов. */
function heightfield(
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  river: RiverShape,
  uv: (x: number, z: number) => [number, number],
  tint?: (z: number, height: number) => THREE.Color,
) {
  const segZ = Math.max(1, Math.ceil((z1 - z0) / 0.125));
  const geometry = new THREE.PlaneGeometry(x1 - x0, z1 - z0, 1, segZ).rotateX(-Math.PI / 2);
  geometry.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const pos = geometry.getAttribute("position");
  const uvs = geometry.getAttribute("uv");
  const colors = tint ? new Float32Array(pos.count * 3) : undefined;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i);
    const y = groundHeight(z, river);
    pos.setY(i, y);
    uvs.setXY(i, ...uv(x, z));
    if (colors && tint) tint(z, y).toArray(colors, i * 3);
  }
  if (colors) geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

// ---------- Рисунок поля ----------

function paintArena(cfg: ArenaConfig, river: RiverShape, towers: readonly TowerSlot[]) {
  const hw = (cfg.width * cfg.cellSize) / 2,
    hh = (cfg.height * cfg.cellSize) / 2;
  const S = PX / cfg.cellSize;
  const canvas = document.createElement("canvas");
  canvas.width = cfg.width * PX;
  canvas.height = cfg.height * PX;
  const g = canvas.getContext("2d")!;
  const X = (x: number) => (x + hw) * S,
    Y = (z: number) => (z + hh) * S;
  const rand = decorRandom(7);

  // Трава в мультяшном духе: сочный ровный тон, полосы «стриженого газона»,
  // крупные мягкие пятна и редкие рисованные кустики вместо тысяч травинок.
  g.fillStyle = "#72c052";
  g.fillRect(0, 0, canvas.width, canvas.height);
  // Сетки на траве нет: клетки видны только при перетаскивании карты.
  for (let row = 0; row < cfg.height; row += 2) {
    g.fillStyle = (row / 2) % 2 ? "rgba(255,255,190,0.07)" : "rgba(0,50,0,0.05)";
    g.fillRect(0, row * PX, canvas.width, 2 * PX);
  }
  for (let i = 0; i < 90; i++) {
    const x = rand() * canvas.width,
      y = rand() * canvas.height,
      r = (1.2 + rand() * 2.4) * PX;
    const light = rand() < 0.55;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, light ? "rgba(170,225,110,0.22)" : "rgba(45,120,45,0.16)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  // Кустик: три-пять толстых закруглённых травинок веером, темнее или светлее газона.
  g.lineCap = "round";
  const tufts = ["#4f9d3a", "#5aa844", "#8fd166", "#9bdb72"];
  for (let i = 0; i < 900 * K * K; i++) {
    const x = rand() * canvas.width,
      y = rand() * canvas.height;
    const color = tufts[Math.floor(rand() * tufts.length)]!;
    const blades = 3 + Math.floor(rand() * 3);
    const len = (5 + rand() * 4) * K;
    g.strokeStyle = color;
    g.lineWidth = 2.2 * K;
    g.globalAlpha = 0.75;
    for (let b = 0; b < blades; b++) {
      const angle = -Math.PI / 2 + (b / (blades - 1) - 0.5) * 1.3;
      const l = len * (b === Math.floor(blades / 2) ? 1 : 0.75);
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(
        x + Math.cos(angle) * l * 0.3,
        y + Math.sin(angle) * l * 0.6,
        x + Math.cos(angle) * l,
        y + Math.sin(angle) * l,
      );
      g.stroke();
    }
  }
  g.globalAlpha = 1;
  for (let i = 0; i < 140; i++) {
    const x = rand() * canvas.width,
      y = rand() * canvas.height;
    g.fillStyle = ["#fff7d6", "#ffe066", "#f7b6d8", "#cfe3ff"][Math.floor(rand() * 4)]!;
    for (let k = 0; k < 3; k++) {
      g.beginPath();
      g.arc(
        x + (rand() - 0.5) * 10 * K,
        y + (rand() - 0.5) * 10 * K,
        (1.6 + rand() * 1.2) * K,
        0,
        7,
      );
      g.fill();
    }
  }

  // Тропы от мостов к башням и от боковых башен к главной.
  const path = (points: [number, number][], width: number) => {
    const samples: [number, number][] = [];
    for (let i = 0; i < points.length - 1; i++) {
      const [ax, az] = points[i]!,
        [bx, bz] = points[i + 1]!;
      const steps = Math.ceil((Math.hypot(bx - ax, bz - az) * S) / (4 * K));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        samples.push([X(ax + (bx - ax) * t), Y(az + (bz - az) * t)]);
      }
    }
    const layer = (color: string, radius: number, jitter: number) => {
      g.fillStyle = color;
      for (const [x, y] of samples) {
        g.beginPath();
        g.arc(
          x + (rand() - 0.5) * jitter,
          y + (rand() - 0.5) * jitter,
          radius * (0.85 + rand() * 0.3),
          0,
          7,
        );
        g.fill();
      }
    };
    layer("rgba(70,100,40,0.35)", (width / 2 + 0.12) * S, 10);
    layer("#b8894f", (width / 2) * S, 8);
    layer("#e0bd7c", (width / 2 - 0.12) * S, 6);
    for (const [x, y] of samples) {
      if (rand() > 0.22) continue;
      const r = width * 0.42 * S;
      g.fillStyle = rand() < 0.5 ? "rgba(120,90,55,0.55)" : "rgba(235,215,170,0.6)";
      g.beginPath();
      g.ellipse(
        x + (rand() - 0.5) * r * 2,
        y + (rand() - 0.5) * r * 2,
        (1.5 + rand() * 2.5) * K,
        (1 + rand() * 1.6) * K,
        rand() * 3,
        0,
        7,
      );
      g.fill();
    }
  };
  /** Камешки вдоль края тропы: светлые с тенью, как бордюр. */
  const edgeStones = (points: [number, number][], width: number) => {
    for (let i = 0; i < points.length - 1; i++) {
      const [ax, az] = points[i]!,
        [bx, bz] = points[i + 1]!;
      const len = Math.hypot(bx - ax, bz - az);
      const nx = -(bz - az) / len,
        nz = (bx - ax) / len;
      for (let d = 0; d < len; d += 0.32 + rand() * 0.25) {
        const t = d / len;
        for (const side of [-1, 1]) {
          if (rand() < 0.35) continue;
          const off = side * (width / 2 + 0.02 + (rand() - 0.5) * 0.08);
          const x = X(ax + (bx - ax) * t + nx * off),
            y = Y(az + (bz - az) * t + nz * off);
          const rx = (0.07 + rand() * 0.06) * S,
            ry = rx * (0.6 + rand() * 0.3),
            rot = rand() * 3;
          g.fillStyle = "rgba(60,50,35,0.35)";
          g.beginPath();
          g.ellipse(x + 0.02 * S, y + 0.025 * S, rx, ry, rot, 0, 7);
          g.fill();
          const tone = 170 + Math.floor(rand() * 50);
          g.fillStyle = `rgb(${tone},${tone - 6},${tone - 22})`;
          g.beginPath();
          g.ellipse(x, y, rx, ry, rot, 0, 7);
          g.fill();
          g.fillStyle = "rgba(255,255,240,0.45)";
          g.beginPath();
          g.ellipse(x - rx * 0.25, y - ry * 0.3, rx * 0.45, ry * 0.35, rot, 0, 7);
          g.fill();
        }
      }
    }
  };
  const center = (slot: TowerSlot) => {
    const a = cellToWorld({ col: slot.area.col, row: slot.area.row }, cfg);
    const b = cellToWorld(
      { col: slot.area.col + slot.area.width - 1, row: slot.area.row + slot.area.height - 1 },
      cfg,
    );
    return [(a.x + b.x) / 2, (a.z + b.z) / 2] as [number, number];
  };
  for (const tower of towers) {
    if (tower.kind !== "side") continue;
    const [tx, tz] = center(tower);
    const sign = Math.sign(tz - river.center);
    const bridge = river.bridges.reduce((best, b) =>
      Math.abs((b.x0 + b.x1) / 2 - tx) < Math.abs((best.x0 + best.x1) / 2 - tx) ? b : best,
    );
    const bx = (bridge.x0 + bridge.x1) / 2;
    const near = river.center + sign * (river.half + 0.3);
    const lane: [number, number][] = [
      [bx, near],
      [bx, near + sign * 2.5],
      [(bx + tx) / 2, (near + tz) / 2 + sign * 1.5],
      [tx, tz],
    ];
    path(lane, 1.25);
    edgeStones(lane, 1.25);
    const king = towers.find((t) => t.kind === "king" && t.side === tower.side);
    if (king) {
      const [kx, kz] = center(king);
      const road: [number, number][] = [
        [tx, tz],
        [tx * 0.55 + kx * 0.45, tz * 0.4 + kz * 0.6],
        [kx, kz],
      ];
      path(road, 1.05);
      edgeStones(road, 1.05);
    }
  }

  // Берега реки: песок, мокрая полоса и тёмное дно.
  const bank = river.half + 0.8;
  const top = Y(river.center - bank),
    bottom = Y(river.center + bank);
  const grad = g.createLinearGradient(0, top, 0, bottom);
  const stops: [number, string][] = [
    [0, "rgba(215,195,140,0)"],
    [0.08, "rgba(215,195,140,0.95)"],
    [0.24, "#c8b07c"],
    [0.32, "#5d6c4f"],
    [0.4, "#2f4a46"],
    [0.6, "#2f4a46"],
    [0.68, "#5d6c4f"],
    [0.76, "#c8b07c"],
    [0.92, "rgba(215,195,140,0.95)"],
    [1, "rgba(215,195,140,0)"],
  ];
  for (const [at, color] of stops) grad.addColorStop(at, color);
  g.fillStyle = grad;
  g.fillRect(0, top, canvas.width, bottom - top);
  for (let i = 0; i < 900 * K; i++) {
    const x = rand() * canvas.width,
      y = top + rand() * (bottom - top);
    g.fillStyle = rand() < 0.5 ? "rgba(140,120,90,0.5)" : "rgba(240,225,190,0.5)";
    g.beginPath();
    g.ellipse(x, y, (1.5 + rand() * 3) * K, (1 + rand() * 2) * K, rand() * 3, 0, 7);
    g.fill();
  }

  // Четыре широкие плиты с едва заметным швом.
  for (const tower of towers) {
    const [x, z] = center(tower);
    const size = tower.area.width * PX * 0.96;
    const half = size / 2;
    g.save();
    g.translate(X(x), Y(z));
    g.fillStyle = "#afa690";
    g.beginPath();
    g.roundRect(-half, -half, size, size, PX * 0.48);
    g.fill();
    g.clip();
    // Площадка из плит: ряды разной длины, светлая кромка сверху и тень снизу.
    const rows = tower.area.width * 2;
    const h = size / rows;
    for (let r = 0; r < rows; r++) {
      let x = -half - (r % 2 ? h * 0.6 : 0);
      while (x < half) {
        const w = h * (1.1 + rand() * 0.9);
        const tone = 186 + Math.floor(rand() * 26);
        const y = -half + r * h;
        g.fillStyle = `rgb(${tone},${tone - 7},${tone - 26})`;
        g.beginPath();
        g.roundRect(x + 2 * K, y + 2 * K, w - 4 * K, h - 4 * K, 4 * K);
        g.fill();
        g.fillStyle = "rgba(255,250,230,0.35)";
        g.fillRect(x + 4 * K, y + 3 * K, w - 8 * K, 2 * K);
        g.fillStyle = "rgba(70,60,45,0.22)";
        g.fillRect(x + 4 * K, y + h - 6 * K, w - 8 * K, 3 * K);
        x += w;
      }
    }
    g.restore();
    // Тёмная кромка вокруг площадки.
    g.save();
    g.translate(X(x), Y(z));
    g.strokeStyle = "rgba(70,62,48,0.55)";
    g.lineWidth = 4 * K;
    g.beginPath();
    g.roundRect(-half, -half, size, size, PX * 0.48);
    g.stroke();
    g.restore();
  }

  // Тень у бортика по краям поля.
  const edge = 0.7 * S;
  const shade = (x0: number, y0: number, x1: number, y1: number, w: number, h: number) => {
    const s = g.createLinearGradient(x0, y0, x1, y1);
    s.addColorStop(0, "rgba(20,40,15,0.4)");
    s.addColorStop(1, "rgba(20,40,15,0)");
    g.fillStyle = s;
    g.fillRect(Math.min(x0, x1), Math.min(y0, y1), w, h);
  };
  shade(0, 0, edge, 0, edge, canvas.height);
  shade(canvas.width, 0, canvas.width - edge, 0, edge, canvas.height);
  shade(0, 0, 0, edge, canvas.width, edge);
  shade(0, canvas.height, 0, canvas.height - edge, canvas.width, edge);
  return canvas;
}

/** Бесшовная текстура травы вокруг арены. */
function paintMeadow() {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d")!;
  const rand = decorRandom(31);
  g.fillStyle = "#64ad4a";
  g.fillRect(0, 0, size, size);
  const wrap = (draw: (x: number, y: number) => void, x: number, y: number) => {
    for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) draw(x + dx, y + dy);
  };
  for (let i = 0; i < 70; i++) {
    const x = rand() * size,
      y = rand() * size,
      r = 30 + rand() * 90;
    const light = rand() < 0.5;
    wrap(
      (px, py) => {
        const grad = g.createRadialGradient(px, py, 0, px, py, r);
        grad.addColorStop(0, light ? "rgba(150,200,100,0.22)" : "rgba(30,80,35,0.22)");
        grad.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = grad;
        g.fillRect(px - r, py - r, 2 * r, 2 * r);
      },
      x,
      y,
    );
  }
  g.lineCap = "round";
  for (let i = 0; i < 1400; i++) {
    const x = rand() * size,
      y = rand() * size;
    const len = 4 + rand() * 5,
      angle = -Math.PI / 2 + (rand() - 0.5) * 1.1;
    g.strokeStyle = ["#4d913a", "#7cc05c", "#58a043", "#8fd06a"][Math.floor(rand() * 4)]!;
    g.globalAlpha = 0.4 + rand() * 0.3;
    g.lineWidth = 2;
    wrap(
      (px, py) => {
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(px + Math.cos(angle) * len, py + Math.sin(angle) * len);
        g.stroke();
      },
      x,
      y,
    );
  }
  g.globalAlpha = 1;
  return canvas;
}

// ---------- Вода ----------

const waterVertex = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const waterFragment = /* glsl */ `
  uniform float time;
  uniform float center;
  uniform float halfWidth;
  uniform vec3 deep;
  uniform vec3 shallow;
  uniform vec3 foam;
  varying vec3 vWorld;
  void main() {
    vec2 p = vWorld.xz;
    float d = abs(p.y - center) / halfWidth;
    vec3 col = mix(deep, shallow, smoothstep(0.15, 1.0, d));
    // Мягкая рябь по течению (слева направо).
    float a = sin(p.x * 1.6 - time * 1.1 + sin(p.y * 3.0 + time * 0.7) * 0.9);
    float b = sin(p.x * 3.1 - time * 1.9 + p.y * 4.3);
    col += 0.05 * a * b;
    float streak = sin(p.x * 2.3 - time * 1.5 + sin(p.y * 4.0 + p.x * 0.6) * 1.6) * 0.5 + 0.5;
    col = mix(col, vec3(0.8, 0.95, 1.0), smoothstep(0.955, 1.0, streak) * 0.3 * (1.0 - d * 0.6));
    // Редкие блики солнца.
    float glint = sin(p.x * 9.0 + time * 0.8) * sin(p.y * 13.0 - time * 1.3 + p.x * 2.0);
    col += vec3(0.5) * smoothstep(0.93, 1.0, glint) * (1.0 - d);
    // Пена у берегов.
    float wave = sin(p.x * 5.0 + time * 2.0) * sin(p.x * 2.1 - time * 1.2 + p.y * 7.0);
    float edge = smoothstep(0.72 + 0.06 * wave, 0.96, d);
    col = mix(col, foam, edge * 0.85);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// ---------- Сборка ----------

export interface Terrain {
  river: RiverShape;
  update(seconds: number): void;
}

export function buildTerrain(
  scene: THREE.Scene,
  cfg: ArenaConfig,
  towers: readonly TowerSlot[],
  anisotropy: number,
): Terrain {
  const river = riverShape(cfg);
  const hw = (cfg.width * cfg.cellSize) / 2,
    hh = (cfg.height * cfg.cellSize) / 2;

  // Поле арены: рисунок на холсте, русло реки — смещением вершин.
  const arenaMap = new THREE.CanvasTexture(paintArena(cfg, river, towers));
  arenaMap.colorSpace = THREE.SRGBColorSpace;
  arenaMap.anisotropy = anisotropy;
  const arena = new THREE.Mesh(
    heightfield(-hw, hw, -hh, hh, river, (x, z) => [(x + hw) / (2 * hw), 1 - (z + hh) / (2 * hh)]),
    new THREE.MeshLambertMaterial({ map: arenaMap }),
  );
  arena.receiveShadow = true;
  scene.add(arena);

  // Луга вокруг арены: та же форма русла, повторяющаяся трава, у реки песок.
  const meadowMap = new THREE.CanvasTexture(paintMeadow());
  meadowMap.colorSpace = THREE.SRGBColorSpace;
  meadowMap.wrapS = meadowMap.wrapT = THREE.RepeatWrapping;
  meadowMap.anisotropy = anisotropy;
  const meadow = new THREE.MeshLambertMaterial({ map: meadowMap, vertexColors: true });
  const sand = new THREE.Color(1.75, 1.25, 1.1),
    bed = new THREE.Color(0.55, 0.7, 0.75),
    plain = new THREE.Color(1, 1, 1);
  const tint = (z: number, y: number) => {
    const d = Math.abs(z - river.center);
    const shore = 1 - smooth(river.half + 0.1, river.half + 0.6, d);
    return plain
      .clone()
      .lerp(sand, shore)
      .lerp(bed, smooth(-0.15, RIVER_DEPTH, y));
  };
  const uv = (x: number, z: number): [number, number] => [x / 8, -z / 8];
  const far = 70;
  for (const [x0, x1, z0, z1] of [
    [-far, -hw, -far, far],
    [hw, far, -far, far],
    [-hw, hw, -far, -hh],
    [-hw, hw, hh, far],
  ] as const) {
    const mesh = new THREE.Mesh(heightfield(x0, x1, z0, z1, river, uv, tint), meadow);
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

  // Вода: одна плоскость через всю карту, рябь и пена в шейдере.
  const waterline = (() => {
    let d = river.half;
    while (d > 0 && groundHeight(river.center + d, river) > WATER_LEVEL) d -= 0.01;
    return d;
  })();
  const uniforms = {
    time: { value: 0 },
    center: { value: river.center },
    halfWidth: { value: waterline },
    deep: { value: new THREE.Color(0x1d6f9a) },
    shallow: { value: new THREE.Color(0x3fb4d2) },
    foam: { value: new THREE.Color(0xe9fbff) },
  };
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(2 * far, 2 * (waterline + 0.15)).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: waterVertex,
      fragmentShader: waterFragment,
    }),
  );
  water.position.set(0, WATER_LEVEL, river.center);
  scene.add(water);

  grass(scene, hw, hh, river, uniforms.time);
  bridges(scene, river);
  border(scene, cfg, river);
  const clouds = cloudShadows(scene, anisotropy);

  return {
    river,
    update(seconds) {
      uniforms.time.value = seconds;
      // Тени облаков медленно плывут по полю.
      clouds.offset.set(seconds * 0.006, seconds * 0.0025);
    },
  };
}

/** Мягкие пятна теней от облаков: бесшовная текстура на плоскости над землёй. */
function cloudShadows(scene: THREE.Scene, anisotropy: number) {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d")!;
  const rand = decorRandom(97);
  for (let i = 0; i < 9; i++) {
    const cx = rand() * size,
      cy = rand() * size;
    for (let k = 0; k < 6; k++) {
      const x = cx + (rand() - 0.5) * 120,
        y = cy + (rand() - 0.5) * 70,
        r = 40 + rand() * 60;
      for (const dx of [-size, 0, size])
        for (const dy of [-size, 0, size]) {
          const grad = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
          grad.addColorStop(0, "rgba(255,255,255,0.5)");
          grad.addColorStop(1, "rgba(255,255,255,0)");
          g.fillStyle = grad;
          g.fillRect(x + dx - r, y + dy - r, 2 * r, 2 * r);
        }
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 3);
  map.anisotropy = anisotropy;
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(140, 140).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map,
      color: 0x0b1a10,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    }),
  );
  plane.position.y = 0.05;
  plane.renderOrder = 1;
  scene.add(plane);
  return map;
}

/** Деревянные мосты: настил из досок, балки, столбики и перила, каменные опоры. */
function bridges(scene: THREE.Scene, river: RiverShape) {
  const rand = decorRandom(11);
  const box = new THREE.BoxGeometry();
  const wood = new THREE.MeshLambertMaterial();
  const stone = new THREE.MeshLambertMaterial();
  const length = 2 * (river.half + 0.4);
  const planks = 12;
  const woodParts: [THREE.Matrix4, THREE.Color][] = [];
  const stoneParts: [THREE.Matrix4, THREE.Color][] = [];
  const at = (x: number, y: number, z: number, sx: number, sy: number, sz: number, rz = 0) =>
    new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rz)),
      new THREE.Vector3(sx, sy, sz),
    );
  for (const { x0, x1 } of river.bridges) {
    const bx = (x0 + x1) / 2,
      width = x1 - x0 + 0.2;
    const step = length / planks;
    for (let i = 0; i < planks; i++) {
      const z = river.center - length / 2 + step * (i + 0.5);
      const arch = Math.cos((Math.PI / 2) * ((z - river.center) / (length / 2)));
      const tone = 0.8 + rand() * 0.25;
      woodParts.push([
        at(
          bx + (rand() - 0.5) * 0.08,
          -0.01 + 0.05 * arch,
          z,
          width,
          0.09,
          step - 0.04,
          (rand() - 0.5) * 0.03,
        ),
        new THREE.Color(0xa86a3a).multiplyScalar(tone),
      ]);
    }
    for (const side of [-1, 1]) {
      const x = bx + side * (width / 2 + 0.06);
      woodParts.push([
        at(x, 0.0, river.center, 0.16, 0.18, length + 0.1),
        new THREE.Color(0x7a4a28),
      ]);
      for (const k of [-1, 0, 1]) {
        const z = river.center + k * (length / 2 - 0.12);
        woodParts.push([at(x, 0.3, z, 0.17, 0.6, 0.17), new THREE.Color(0x6e4224)]);
      }
      woodParts.push([
        at(x, 0.56, river.center, 0.1, 0.1, length - 0.1),
        new THREE.Color(0x8a5630),
      ]);
      for (const end of [-1, 1]) {
        const z = river.center + end * (length / 2 + 0.05);
        stoneParts.push([
          at(x, 0.02, z, 0.42, 0.34, 0.46),
          new THREE.Color(0x9a958a).multiplyScalar(0.9 + rand() * 0.15),
        ]);
      }
    }
  }
  for (const [material, parts] of [
    [wood, woodParts],
    [stone, stoneParts],
  ] as const) {
    const mesh = new THREE.InstancedMesh(box, material, parts.length);
    parts.forEach(([matrix, color], i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color);
    });
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  }
}

/** Низкий каменный бортик вокруг поля. Река проходит под ним. */
function border(scene: THREE.Scene, cfg: ArenaConfig, river: RiverShape) {
  const rand = decorRandom(23);
  const hw = (cfg.width * cfg.cellSize) / 2,
    hh = (cfg.height * cfg.cellSize) / 2;
  const thick = 0.34;
  const parts: [THREE.Matrix4, THREE.Color][] = [];
  const block = (x: number, z: number, sx: number, sz: number, tall = 0) => {
    const h = 0.3 + rand() * 0.08 + tall;
    parts.push([
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, h / 2 - 0.04, z),
        new THREE.Quaternion(),
        new THREE.Vector3(sx, h, sz),
      ),
      new THREE.Color(0xa49d8f).multiplyScalar(0.82 + rand() * 0.22),
    ]);
  };
  const gap = river.half + 0.25;
  for (const side of [-1, 1]) {
    const x = side * (hw + thick / 2);
    for (let z = -hh; z < hh - 1e-6;) {
      const len = Math.min(0.7 + rand() * 0.5, hh - z);
      const mid = z + len / 2;
      if (Math.abs(mid - river.center) > gap) block(x, mid, thick, len - 0.05);
      z += len;
    }
  }
  for (const end of [-1, 1]) {
    const z = end * (hh + thick / 2);
    for (let x = -hw - thick; x < hw + thick - 1e-6;) {
      const len = Math.min(0.7 + rand() * 0.5, hw + thick - x);
      block(x + len / 2, z, len - 0.05, thick);
      x += len;
    }
  }
  // Угловые столбы чуть выше.
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) block(sx * (hw + thick / 2), sz * (hh + thick / 2), 0.55, 0.55, 0.3);
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(),
    new THREE.MeshLambertMaterial(),
    parts.length,
  );
  parts.forEach(([matrix, color], i) => {
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, color);
  });
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
}

/** Небольшие пучки травы. Один буфер, ветер двигает только кончики. */
function grass(
  scene: THREE.Scene,
  hw: number,
  hh: number,
  river: RiverShape,
  time: { value: number },
) {
  const random = new SeededRandom(476);
  const positions: number[] = [];
  for (let i = 0; i < 380; i++) {
    const x = (random.next() * 2 - 1) * (hw - 0.2);
    const z = (random.next() * 2 - 1) * (hh - 0.2);
    if (Math.abs(z - river.center) < river.half + 0.8 || Math.abs(z) > hh * 0.55) continue;
    if (river.bridges.some((b) => x > b.x0 - 0.32 && x < b.x1 + 0.32)) continue;
    for (let j = -1; j <= 1; j++) {
      const base = x + j * 0.055;
      positions.push(
        base - 0.05,
        0,
        z,
        base + 0.05,
        0,
        z,
        base + j * 0.09,
        0.14 + random.next() * 0.17,
        z - 0.08,
      );
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  const material = new THREE.ShaderMaterial({
    uniforms: { time },
    vertexShader: `
      uniform float time;
      varying float light;
      void main(){
        vec3 p=position;
        p.x += p.y * 0.42 * sin(2.7*time + p.x*1.6+p.z);
        light = min(1.,p.y*3.6);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying float light;
      void main() {
        gl_FragColor=vec4(mix(vec3(0.25,0.51,0.17),vec3(0.71,0.88,0.29),light),1.);
      }`,
  });
  scene.add(new THREE.Mesh(geometry, material));
}
