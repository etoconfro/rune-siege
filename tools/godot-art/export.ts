/**
 * Перенос рисунков браузерной версии в Godot: поле, мосты, бортик, лес, башни, обелиск.
 * Строит их тем же кодом, что и игра (src/render), и сохраняет в godot/art/*.glb.
 * Запуск: `pnpm godot:art` (поднимает приёмник и подсказывает, что открыть в браузере).
 * Вода, трава, тени облаков и кристаллы башен — шейдеры, они написаны в Godot заново.
 */
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { DEFAULT_ARENA, allTowers, type Side } from "../../src/shared/grid";
import { buildTerrain } from "../../src/render/terrain";
import { landscape } from "../../src/render/scenery";
import { towerModel } from "../../src/render/towerModel";
import { Models } from "../../src/render/models";
import * as fxTextures from "../../src/render/fxTextures";

const RECEIVER = "http://127.0.0.1:8765/";

/** Пачки одинаковых деталей (InstancedMesh) — в обычную сетку: glTF их не понимает. */
function flatten(root: THREE.Object3D) {
  const swaps: [THREE.InstancedMesh, THREE.Mesh][] = [];
  root.traverse((node) => {
    if (!(node instanceof THREE.InstancedMesh)) return;
    const parts: THREE.BufferGeometry[] = [];
    const matrix = new THREE.Matrix4();
    const color = new THREE.Color();
    for (let i = 0; i < node.count; i++) {
      node.getMatrixAt(i, matrix);
      const g = node.geometry.index ? node.geometry.toNonIndexed() : node.geometry.clone();
      for (const name of Object.keys(g.attributes))
        if (!["position", "normal", "uv", "color"].includes(name)) g.deleteAttribute(name);
      g.applyMatrix4(matrix);
      if (node.instanceColor) {
        node.getColorAt(i, color);
        const count = g.getAttribute("position").count;
        const colors = new Float32Array(count * 3);
        const own = g.getAttribute("color");
        for (let v = 0; v < count; v++) {
          const k = own ? [own.getX(v), own.getY(v), own.getZ(v)] : [1, 1, 1];
          colors.set([k[0]! * color.r, k[1]! * color.g, k[2]! * color.b], v * 3);
        }
        g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      }
      parts.push(g);
    }
    const merged = mergeGeometries(parts);
    if (!merged) throw new Error("Не удалось слить детали " + node.name);
    const material = (node.material as THREE.Material).clone();
    if (node.instanceColor) (material as THREE.MeshLambertMaterial).vertexColors = true;
    const mesh = new THREE.Mesh(merged, material);
    mesh.name = node.name;
    swaps.push([node, mesh]);
  });
  for (const [from, to] of swaps) (from.parent!.add(to), from.removeFromParent());
  return root;
}

/** Рисунки холстов без прозрачности — в JPEG: файл в разы меньше. */
function jpegCanvases(root: THREE.Object3D) {
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    for (const m of [node.material].flat() as THREE.MeshLambertMaterial[]) {
      const map = m.map;
      if (map instanceof THREE.CanvasTexture && !m.transparent)
        map.userData.mimeType = "image/jpeg";
    }
  });
}

async function save(name: string, root: THREE.Object3D) {
  jpegCanvases(root);
  const glb = (await new GLTFExporter().parseAsync(root, {
    binary: true,
    onlyVisible: true,
  })) as ArrayBuffer;
  const response = await fetch(RECEIVER + name, { method: "POST", body: glb });
  if (!response.ok) throw new Error("Приёмник не принял " + name);
  return `${name}: ${(glb.byteLength / 1024).toFixed(0)} КБ`;
}

function group(name: string, ...children: THREE.Object3D[]) {
  const g = new THREE.Group();
  g.name = name;
  for (const child of children) g.add(child);
  return g;
}

export async function run() {
  const report: string[] = [];
  const cfg = DEFAULT_ARENA;
  const models = new Models();
  await models.load();

  // Поле: земля с рисунком, луга, мосты, бортик. Вода и трава в шейдерах — убираем.
  const field = new THREE.Scene();
  buildTerrain(field, cfg, allTowers(cfg), 8);
  for (const node of [...field.children])
    if (node instanceof THREE.Mesh && node.material instanceof THREE.ShaderMaterial)
      node.removeFromParent();
  const clouds = field.children.find(
    (n) => n instanceof THREE.Mesh && (n.material as THREE.Material).transparent,
  ) as THREE.Mesh | undefined;
  clouds?.removeFromParent();
  field.children.forEach((n, i) => (n.name ||= "part" + i));
  report.push(await save("field.glb", flatten(group("field", ...field.children))));
  // Пятна облаков — отдельно: в Godot они плывут в шейдере.
  if (clouds) {
    clouds.name = "clouds";
    report.push(await save("clouds.glb", group("clouds", clouds)));
  }

  // Лес, камни и кувшинки вокруг поля: каждая деталь один раз и список мест
  // (godot/art/landscape.json), в Godot — MultiMesh, как пачки InstancedMesh здесь.
  const land = new THREE.Scene();
  landscape(land, models, cfg);
  const places: Record<string, { shadow: boolean; matrices: number[] }> = {};
  const singles = land.children.map((node, i) => {
    const batch = node as THREE.InstancedMesh;
    const name = "batch" + i;
    const matrices: number[] = [];
    const m = new THREE.Matrix4();
    for (let k = 0; k < batch.count; k++) {
      batch.getMatrixAt(k, m);
      matrices.push(...m.elements);
    }
    places[name] = { shadow: batch.castShadow, matrices };
    const single = new THREE.Mesh(batch.geometry, batch.material);
    single.name = name;
    return single;
  });
  report.push(await save("landscape.glb", group("landscape", ...singles)));
  await fetch(RECEIVER + "landscape.json", { method: "POST", body: JSON.stringify(places) });
  report.push("landscape.json");

  // Башни обеих сторон, главная и боковая.
  const towers: THREE.Object3D[] = [];
  for (const side of ["player", "enemy"] as Side[])
    for (const king of [true, false]) {
      const t = towerModel(side, king);
      t.name = `tower_${side}_${king ? "king" : "side"}`;
      towers.push(t);
    }
  report.push(await save("towers.glb", group("towers", ...towers)));

  // Обелиск цвета стороны с золотой руной, как ArenaView.obelisk.
  const obelisks: THREE.Object3D[] = [];
  const sideColor: Record<Side, number> = { player: 0x205aff, enemy: 0xff3420 };
  for (const side of ["player", "enemy"] as Side[]) {
    const model = models.prop("obelisk", 1.55, 3.05)!;
    const paint = new THREE.MeshLambertMaterial({ color: sideColor[side], name: "side" });
    model.traverse((node) => {
      if (node instanceof THREE.Mesh && node.material.name === "stoneDark") node.material = paint;
    });
    const rune = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.47),
      new THREE.MeshBasicMaterial({ color: 0xffde80, name: "rune" }),
    );
    rune.scale.set(0.48, 0.81, 0.42);
    rune.position.set(0, 1.96, 0.35);
    model.add(rune);
    model.name = "obelisk_" + side;
    obelisks.push(model);
  }
  // Развалины под ширину площадки башни, как в ArenaView.
  const ruins = [...new Set(allTowers(cfg).map((t) => t.area.width))].map((w) => {
    const r = models.prop("ruins", w * 0.98, 0.78)!;
    r.name = "ruins_" + w;
    return r;
  });
  report.push(await save("props.glb", group("props", ...obelisks, ...ruins)));

  // Текстуры эффектов (свечение, дым, огонь, вспышка, кольцо) — в godot/art/fx/.
  const textures: Record<string, THREE.Texture> = {
    glow: fxTextures.glowTexture(),
    puff: fxTextures.puffTexture(),
    blast: fxTextures.blastTexture(),
    halo: fxTextures.haloTexture(),
    tail: fxTextures.tailTexture(),
    fire: fxTextures.fireTexture(),
    wind: fxTextures.windTexture(),
    mark: fxTextures.markTexture(false),
  };
  for (const [name, texture] of Object.entries(textures)) {
    const png = await new Promise<Blob>((ok) =>
      (texture.image as HTMLCanvasElement).toBlob((b) => ok(b!), "image/png"),
    );
    await fetch(RECEIVER + "fx-" + name + ".png", { method: "POST", body: png });
    report.push("fx-" + name + ".png");
  }
  return report.join("\n");
}
