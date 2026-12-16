import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Side } from "../shared/grid";

/**
 * Башни строятся кодом: каменная кладка, зубцы, черепичная крыша цвета стороны, флаги.
 * Деталей ровно столько, чтобы башня читалась с телефона и не рябила.
 * Три материала на башню (камень, черепица, отделка), части каждого слиты в один меш.
 */

const TEAM: Record<Side, { roof: number; trim: number; cloth: number }> = {
  player: { roof: 0x2f7fe8, trim: 0x1f3f86, cloth: 0x2a6fd6 },
  enemy: { roof: 0xe2413a, trim: 0x7e2430, cloth: 0xc9312e },
};
const STONE = 0xe4dccb;
const STONE_DARK = 0xa9a294;
const GOLD = 0xffc95a;
const WOOD = 0x7a4a2c;
const DARK = 0x3a2c38;

function canvas(size: number, paint: (g: CanvasRenderingContext2D, s: number) => void) {
  const el = document.createElement("canvas");
  el.width = el.height = size;
  paint(el.getContext("2d")!, size);
  const map = new THREE.CanvasTexture(el);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  return map;
}

/** Мелкое случайное число без Math.random в логике: только для узора текстуры. */
function noise(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

let stoneMap: THREE.Texture | undefined;
/** Кладка: светлые камни разной ширины, тёмные швы, лёгкие сколы и мох снизу. */
function stoneTexture() {
  return (stoneMap ??= canvas(256, (g, s) => {
    const rand = noise(7);
    g.fillStyle = "#6f6a63";
    g.fillRect(0, 0, s, s);
    const rows = 8;
    const h = s / rows;
    for (let r = 0; r < rows; r++) {
      let x = r % 2 ? -h * 0.8 : 0;
      while (x < s) {
        const w = h * (1.2 + rand() * 0.9);
        const tone = 214 + Math.floor(rand() * 34);
        g.fillStyle = `rgb(${tone},${tone - 4},${tone - 12})`;
        const gap = 3;
        g.beginPath();
        g.roundRect(x + gap, r * h + gap, w - gap * 2, h - gap * 2, 5);
        g.fill();
        // Светлая грань сверху и тень снизу: камень выглядит выпуклым.
        g.fillStyle = "rgba(255,255,255,0.35)";
        g.fillRect(x + gap + 3, r * h + gap + 1, w - gap * 2 - 6, 3);
        g.fillStyle = "rgba(60,50,40,0.25)";
        g.fillRect(x + gap + 2, r * h + h - gap - 5, w - gap * 2 - 4, 4);
        // Повторяем камень по краю, чтобы текстура сходилась по кругу.
        if (x + w > s) {
          g.fillStyle = `rgb(${tone},${tone - 4},${tone - 12})`;
          g.beginPath();
          g.roundRect(x - s + gap, r * h + gap, w - gap * 2, h - gap * 2, 5);
          g.fill();
        }
        x += w;
      }
    }
    for (let i = 0; i < 70; i++) {
      g.fillStyle = `rgba(90,80,70,${0.08 + rand() * 0.12})`;
      g.beginPath();
      g.arc(rand() * s, rand() * s, 1 + rand() * 3, 0, Math.PI * 2);
      g.fill();
    }
  }));
}

let roofMap: THREE.Texture | undefined;
/** Черепица: ряды полукруглых плиток со светлой кромкой. Белая: цвет даёт вершина. */
function roofTexture() {
  return (roofMap ??= canvas(256, (g, s) => {
    g.fillStyle = "#8d8d8d";
    g.fillRect(0, 0, s, s);
    const rows = 4;
    const h = s / rows;
    const cols = 5;
    const w = s / cols;
    for (let r = rows; r >= -1; r--) {
      for (let c = -1; c <= cols; c++) {
        const x = c * w + (r % 2 ? w / 2 : 0);
        const y = r * h;
        const grad = g.createLinearGradient(0, y, 0, y + h * 1.25);
        grad.addColorStop(0, "#ffffff");
        grad.addColorStop(0.75, "#d9d9d9");
        grad.addColorStop(1, "#9c9c9c");
        g.fillStyle = grad;
        g.beginPath();
        g.moveTo(x + 2, y);
        g.lineTo(x + 2, y + h * 0.7);
        g.quadraticCurveTo(x + w / 2, y + h * 1.35, x + w - 2, y + h * 0.7);
        g.lineTo(x + w - 2, y);
        g.closePath();
        g.fill();
        g.strokeStyle = "rgba(40,40,60,0.45)";
        g.lineWidth = 2.5;
        g.stroke();
      }
    }
  }));
}

/** Части одного материала копятся и потом сливаются в один меш. */
class Parts {
  readonly list: THREE.BufferGeometry[] = [];
  add(geometry: THREE.BufferGeometry, color: number, uv?: [number, number]) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const count = g.getAttribute("position").count;
    const colors = new Float32Array(count * 3);
    const c = new THREE.Color(color);
    for (let i = 0; i < count; i++) c.toArray(colors, 3 * i);
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    if (!g.getAttribute("uv"))
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    if (uv) {
      const attr = g.getAttribute("uv") as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++)
        attr.setXY(i, attr.getX(i) * uv[0], attr.getY(i) * uv[1]);
    }
    this.list.push(g);
  }
  mesh(material: THREE.Material) {
    const mesh = new THREE.Mesh(mergeGeometries(this.list)!, material);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}

/** Восьмигранный цилиндр, гранью к камере. */
function prism(bottom: number, top: number, height: number, y: number, sides = 8) {
  return new THREE.CylinderGeometry(
    top,
    bottom,
    height,
    sides,
    1,
    false,
    Math.PI / sides,
  ).translate(0, y + height / 2, 0);
}

/** UV-масштаб камня: один камень ~0,32 единицы в ширину и ~0,2 в высоту. */
const brick = (radius: number, height: number): [number, number] => [
  Math.max(1, Math.round((2 * Math.PI * radius) / 2.6)),
  height / 1.6,
];

interface Builder {
  stone: Parts;
  roof: Parts;
  trim: Parts;
  side: Side;
}

/** Башенка: кладка, пояс, навес-машикули, зубцы и конусная крыша. Возвращает высоту верха. */
function turret(
  b: Builder,
  x: number,
  z: number,
  y: number,
  radius: number,
  height: number,
  roof: number,
) {
  const team = TEAM[b.side];
  const at = (g: THREE.BufferGeometry) => g.translate(x, 0, z);
  b.stone.add(at(prism(radius * 1.04, radius * 0.96, height, y)), STONE, brick(radius, height));
  // Тёмный каменный пояс посередине.
  b.stone.add(
    at(prism(radius * 1.03, radius * 1.03, 0.12, y + height * 0.45)),
    STONE_DARK,
    brick(radius, 0.12),
  );
  const top = y + height;
  // Навес под зубцами шире стены — так у башни появляется «шапка».
  b.stone.add(at(prism(radius * 0.98, radius * 1.18, 0.2, top)), STONE, brick(radius * 1.18, 0.2));
  b.trim.add(at(prism(radius * 1.2, radius * 1.2, 0.07, top + 0.2)), team.trim);
  const ring = radius * 1.12;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const merlon = new THREE.BoxGeometry(radius * 0.36, 0.15, 0.18)
      .rotateY(-a)
      .translate(Math.sin(a) * ring, top + 0.41, Math.cos(a) * ring);
    b.trim.add(at(merlon), 0xa39883);
  }
  // Крыша: конус с черепицей, золотой обод и шпиль.
  // Пол площадки за зубцами — видно сверху между зубцами и крышей.
  b.trim.add(at(prism(radius * 1.1, radius * 1.1, 0.04, top + 0.23)), 0xb9ad98);
  const base = top + 0.27;
  const r = radius * 0.78;
  b.trim.add(at(prism(r * 1.06, r * 1.06, 0.1, base - 0.04)), GOLD);
  b.roof.add(at(prism(r * 1.12, 0.04, roof * 1.25, base + 0.06, 8)), team.roof, [1, 0.6]);
  b.trim.add(
    at(new THREE.SphereGeometry(0.09, 8, 6).translate(0, base + roof * 1.25 + 0.08, 0)),
    GOLD,
  );
  return base + roof * 1.25;
}

/** Висящее знамя с золотой полосой и ромбом-руной. */
function banner(b: Builder, x: number, y: number, z: number, w: number, h: number) {
  const team = TEAM[b.side];
  b.trim.add(new THREE.BoxGeometry(w + 0.12, 0.06, 0.06).translate(x, y, z + 0.02), WOOD);
  const cloth = new THREE.BufferGeometry();
  // Полотнище с вырезом-«ласточкиным хвостом» снизу.
  const v = [
    [-w / 2, 0],
    [w / 2, 0],
    [w / 2, -h],
    [0, -h * 0.78],
    [-w / 2, -h],
  ];
  const pos: number[] = [];
  const tri = (a: number, c: number, d: number) =>
    [a, c, d].forEach((i) => {
      const [px, py] = v[i]!;
      pos.push(x + px!, y + py!, z);
    });
  tri(0, 4, 3);
  tri(0, 3, 1);
  tri(1, 3, 2);
  cloth.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  cloth.computeVertexNormals();
  b.trim.add(cloth, team.cloth);
  b.trim.add(new THREE.BoxGeometry(w, 0.05, 0.01).translate(x, y - h * 0.18, z + 0.01), GOLD);
  const rune = new THREE.OctahedronGeometry(w * 0.2, 0)
    .scale(1, 1.3, 0.15)
    .translate(x, y - h * 0.45, z + 0.02);
  b.trim.add(rune, GOLD);
}

/** Ворота: тёмный арочный проём, деревянные створки с оковкой, каменная арка. */
function gate(b: Builder, z: number, w: number, h: number) {
  b.trim.add(
    new THREE.BoxGeometry(w + 0.16, h + 0.08, 0.1).translate(0, h / 2 + 0.3, z),
    STONE_DARK,
  );
  b.trim.add(
    new THREE.CylinderGeometry(w / 2 + 0.08, w / 2 + 0.08, 0.1, 14, 1, false, -Math.PI / 2, Math.PI)
      .rotateX(Math.PI / 2)
      .translate(0, h + 0.3, z),
    STONE_DARK,
  );
  b.trim.add(new THREE.BoxGeometry(w, h, 0.1).translate(0, h / 2 + 0.3, z + 0.03), WOOD);
  b.trim.add(
    new THREE.CylinderGeometry(w / 2, w / 2, 0.1, 14, 1, false, -Math.PI / 2, Math.PI)
      .rotateX(Math.PI / 2)
      .translate(0, h + 0.3, z + 0.03),
    WOOD,
  );
  for (const y of [0.25, 0.65])
    b.trim.add(new THREE.BoxGeometry(w, 0.05, 0.04).translate(0, 0.3 + h * y, z + 0.09), DARK);
  b.trim.add(
    new THREE.BoxGeometry(0.03, h * 1.2, 0.04).translate(0, 0.3 + h * 0.6, z + 0.09),
    DARK,
  );
}

/** Узкое окно-бойница со светом изнутри. */
function slit(b: Builder, angle: number, radius: number, y: number) {
  const x = Math.sin(angle) * radius,
    z = Math.cos(angle) * radius;
  b.trim.add(new THREE.BoxGeometry(0.13, 0.32, 0.06).rotateY(angle).translate(x, y, z), DARK);
  b.trim.add(
    new THREE.BoxGeometry(0.07, 0.24, 0.07).rotateY(angle).translate(x, y - 0.01, z),
    0xffc46b,
  );
}

function materials(): [THREE.Material, THREE.Material, THREE.Material] {
  return [
    new THREE.MeshLambertMaterial({ map: stoneTexture(), vertexColors: true }),
    new THREE.MeshLambertMaterial({ map: roofTexture(), vertexColors: true, flatShading: true }),
    new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
  ];
}

/** Башня стороны: боковая или главный замок. Верх крыши — под парящим кристаллом. */
export function towerModel(side: Side, king: boolean): THREE.Group {
  const b: Builder = { stone: new Parts(), roof: new Parts(), trim: new Parts(), side };
  // Ступенчатое восьмигранное основание.
  b.stone.add(prism(1.5, 1.42, 0.18, 0), STONE_DARK, brick(1.5, 0.18));
  b.stone.add(prism(1.3, 1.24, 0.14, 0.18), STONE, brick(1.3, 0.14));
  if (!king) {
    turret(b, 0, 0, 0.32, 0.95, 1.9, 0.85);
    gate(b, 0.93, 0.44, 0.5);
    slit(b, Math.PI / 4, 0.98, 1.65);
    slit(b, -Math.PI / 4, 0.98, 1.65);
    banner(b, -0.46, 1.95, 0.92, 0.3, 0.7);
    banner(b, 0.46, 1.95, 0.92, 0.3, 0.7);
  } else {
    // Замок: широкая стена-кольцо, высокая центральная башня и две башенки по бокам спереди.
    b.stone.add(prism(1.32, 1.28, 0.9, 0.32), STONE, brick(1.32, 0.9));
    b.trim.add(prism(1.34, 1.34, 0.06, 1.22), TEAM[side].trim);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      if (Math.cos(a) > 0.6) continue; // спереди ворота, зубцов нет
      b.trim.add(
        new THREE.BoxGeometry(0.3, 0.24, 0.14)
          .rotateY(-a)
          .translate(Math.sin(a) * 1.26, 1.4, Math.cos(a) * 1.26),
        STONE,
      );
    }
    turret(b, 0, -0.1, 1.22, 0.78, 1.25, 0.72);
    for (const x of [-0.92, 0.92]) turret(b, x, 0.62, 0.32, 0.4, 1.55, 0.7);
    gate(b, 1.24, 0.58, 0.62);
    slit(b, 0, 0.82, 1.95);
    banner(b, -0.4, 2.12, 0.66, 0.28, 0.55);
    banner(b, 0.4, 2.12, 0.66, 0.28, 0.55);
  }
  const [stone, roof, trim] = materials();
  const group = new THREE.Group();
  group.add(b.stone.mesh(stone), b.roof.mesh(roof), b.trim.mesh(trim));
  group.scale.setScalar(king ? 1.26 : 1);
  return group;
}
