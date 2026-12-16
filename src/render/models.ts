import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { GriffinActor, setGriffinParts } from "./griffin";
import type { Side } from "../shared/grid";

/** Анимированный боец: модель из файла (Actor) или собранная кодом (GriffinActor). */
export interface Animated {
  readonly body: THREE.Object3D;
  update(delta: number, moving: boolean, readyAt: number, speed?: number): void;
  die(): void;
  updateDeath(delta: number): void;
  dispose(): void;
}

interface UnitModel {
  file: string;
  height: number;
  idle: string;
  walk: string;
  /** Скорость бойца (клеток в секунду), при которой клип ходьбы идёт в обычном темпе. */
  walkSpeed: number;
  attack: string;
  death: string;
}
const units: Record<string, UnitModel> = {
  "stone-golem": {
    file: "stone-golem",
    height: 2.9,
    idle: "CharacterArmature|Idle",
    walk: "CharacterArmature|Walk",
    walkSpeed: 0.75,
    death: "CharacterArmature|Death",
    attack: "CharacterArmature|Punch",
  },
  "rune-guard": {
    file: "knight",
    height: 2.25,
    idle: "Idle",
    walk: "Walking_A",
    walkSpeed: 1,
    death: "Death_A",
    attack: "1H_Melee_Attack_Chop",
  },
  crossbowman: {
    file: "rogue_hooded",
    height: 2.15,
    idle: "2H_Ranged_Aiming",
    walk: "Walking_A",
    walkSpeed: 1,
    death: "Death_A",
    attack: "2H_Ranged_Shoot",
  },
  "rat-pack": {
    file: "rat",
    height: 0.95,
    idle: "RatArmature|Rat_Idle",
    walk: "RatArmature|Rat_Run",
    walkSpeed: 1.8,
    death: "RatArmature|Rat_Death",
    attack: "RatArmature|Rat_Attack",
  },
};
const scenery = {
  obelisk: "buildings/neutral/statue_obelisk",
  tree: "decor/nature/tree_single_A",
  pine: "decor/nature/tree_single_B",
  rock: "decor/nature/rock_single_A",
  hill: "decor/nature/hills_A_trees",
  lily: "decor/nature/waterlily_A",
  ruins: "buildings/neutral/building_destroyed",
  playerFlag: "decor/props/flag_blue",
  enemyFlag: "decor/props/flag_red",
  playerking: "buildings/blue/building_castle_blue",
  enemyking: "buildings/red/building_castle_red",
  playerside: "buildings/blue/building_tower_A_blue",
  enemyside: "buildings/red/building_tower_A_red",
};
export type Prop = keyof typeof scenery;
const hidden = new Set([
  "1H_Sword_Offhand",
  "2H_Sword",
  "Rectangle_Shield",
  "Spike_Shield",
  "Badge_Shield",
  "Knife_Offhand",
  "Knife",
  "Throwable",
  "1H_Crossbow",
]);

// У KayKit жёсткие детали подвешены к костям, собственной анимации у них нет.
// Переносим их в исходную позу скелета, сохраняя вес 100% у родительской кости.
function equipment(mesh: THREE.Mesh, body: THREE.SkinnedMesh, joint: number) {
  const bind = body.bindMatrix
    .clone()
    .invert()
    .multiply(body.skeleton.boneInverses[joint]!.clone().invert())
    .multiply(mesh.matrix);
  const geometry = mesh.geometry.clone().applyMatrix4(bind);
  const count = geometry.getAttribute("position").count;
  const indices = new Uint8Array(count * 4),
    weights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    indices[i * 4] = joint;
    weights[i * 4] = 1;
  }
  geometry.setAttribute("skinIndex", new THREE.BufferAttribute(indices, 4));
  geometry.setAttribute("skinWeight", new THREE.BufferAttribute(weights, 4));
  return geometry;
}

function paintVertices(geometry: THREE.BufferGeometry, color: THREE.Color) {
  const count = geometry.getAttribute("position").count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) color.toArray(colors, 3 * i);
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geometry;
}

// Пока нет анимированного грифона CC0, оставляем цилиндр и два крыла.
// Один общий шаблон на сторону вместо трёх отдельных вызовов на бойца.
export function griffinPlaceholder(color: THREE.Color) {
  const body = paintVertices(new THREE.CylinderGeometry(0.36, 0.36, 0.9, 20), color);
  const wings = [-1, 1].map((sign) => {
    const wing = new THREE.ConeGeometry(0.25, 1, 4)
      .rotateZ(-sign * 1.1)
      .translate(sign * 0.58, 0.25, 0);
    return paintVertices(wing, new THREE.Color(0xffde80));
  });
  const mesh = new THREE.Mesh(
    mergeGeometries([body, ...wings]),
    new THREE.MeshLambertMaterial({ vertexColors: true }),
  );
  mesh.castShadow = true;
  mesh.scale.setScalar(1.6);
  mesh.position.y = 0.72;
  return mesh;
}

function prepare(gltf: GLTF) {
  const root = gltf.scene;
  const parts: THREE.SkinnedMesh[] = [];
  root.traverse((node) => {
    if (hidden.has(node.name)) node.visible = false;
    if (node instanceof THREE.Mesh) node.castShadow = true;
    if (node instanceof THREE.SkinnedMesh) parts.push(node);
  });
  const first = parts[0];
  // У крысы два однотонных материала без карт. Запекаем их цвета один раз.
  if (
    first &&
    first.parent?.name === "Rat" &&
    parts.every((p) => p.material instanceof THREE.MeshStandardMaterial && !p.material.map)
  ) {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true });
    for (const part of parts) {
      const color = (part.material as THREE.MeshStandardMaterial).color;
      paintVertices(part.geometry, color);
      part.material = material;
    }
  }
  // У KayKit шесть частей тела с одинаковой привязкой к одному скелету.
  if (
    first &&
    parts.length > 1 &&
    parts.every(
      (p) =>
        p.material === first.material &&
        p.skeleton === first.skeleton &&
        p.parent === first.parent &&
        p.matrix.equals(first.matrix) &&
        p.bindMatrix.equals(first.bindMatrix),
    )
  ) {
    const pieces = parts.map((p) => p.geometry);
    const gear: THREE.Mesh[] = [];
    root.traverseVisible((node) => {
      if (
        !(node instanceof THREE.Mesh) ||
        node.material !== first.material ||
        !(node.parent instanceof THREE.Bone)
      )
        return;
      const joint = first.skeleton.bones.indexOf(node.parent);
      if (joint < 0) return;
      pieces.push(equipment(node, first, joint));
      gear.push(node);
    });
    const geometry = mergeGeometries(pieces);
    if (geometry) {
      first.geometry = geometry;
      for (const part of [...parts.slice(1), ...gear]) part.removeFromParent();
    }
  }
  return root;
}

interface Character {
  root: THREE.Group;
  clips: Record<"idle" | "walk" | "attack" | "death", THREE.AnimationClip>;
  walkSpeed: number;
}

function character(gltf: GLTF, spec: UnitModel): Character {
  const root = prepare(gltf);

  const find = (name: string) => {
    const clip = THREE.AnimationClip.findByName(gltf.animations, name);
    if (!clip) throw new Error(name);
    return clip;
  };
  const clips = {
    idle: find(spec.idle),
    walk: find(spec.walk),
    attack: find(spec.attack),
    death: find(spec.death),
  };
  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(clips.idle).play();
  mixer.update(0);
  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3();
  root.traverseVisible((node) => {
    if (node instanceof THREE.Mesh) bounds.expandByObject(node, true);
  });
  const scale = spec.height / (bounds.max.y - bounds.min.y);
  root.scale.setScalar(scale);
  root.position.y = -bounds.min.y * scale;
  mixer.stopAllAction();
  return { root, clips, walkSpeed: spec.walkSpeed };
}

/** Сетки грифона из Blender по именам: тело, плечо и кончик крыла. */
export function griffinParts(gltf: GLTF) {
  const geometry = (name: string) => {
    const mesh = gltf.scene.getObjectByName(name);
    if (!(mesh instanceof THREE.Mesh)) throw new Error("В griffin.glb нет " + name);
    return mesh.geometry as THREE.BufferGeometry;
  };
  return {
    body: geometry("griffin_body"),
    inner: geometry("griffin_wing_inner"),
    outer: geometry("griffin_wing_outer"),
  };
}

export class Models {
  private readonly characters = new Map<string, Character>();
  private readonly objects = new Map<string, THREE.Group>();

  async load() {
    const loader = new GLTFLoader();
    const load = async (path: string, save: (g: GLTF) => void) => {
      try {
        save(await loader.loadAsync(import.meta.env.BASE_URL + "models/" + path));
      } catch (error) {
        console.warn("Модель недоступна", path, error);
      }
    };
    await Promise.all([
      load("units/griffin.glb", (g) => setGriffinParts(griffinParts(g))),
      ...Object.entries(units).map(([id, spec]) =>
        load("units/" + spec.file + ".glb", (g) => this.characters.set(id, character(g, spec))),
      ),
      ...Object.entries(scenery).map(([id, path]) =>
        load(path + (id === "obelisk" ? ".glb" : ".gltf"), (g) => this.objects.set(id, prepare(g))),
      ),
    ]);
  }

  actor(id: string, side: Side = "player"): Animated | undefined {
    if (id === "griffin") return new GriffinActor(side);
    const model = this.characters.get(id);
    return model && new Actor(model);
  }

  prop(id: Prop, width: number, maxHeight = Infinity) {
    const source = this.objects.get(id);
    if (!source) return;
    const object = source.clone();
    const box = new THREE.Box3().setFromObject(object);
    const size = box.getSize(new THREE.Vector3());
    const scale = width / Math.max(size.x, size.z);
    object.scale.set(scale, Math.min(scale, maxHeight / size.y), scale);
    object.position
      .copy(box.getCenter(new THREE.Vector3()))
      .setY(box.min.y)
      .multiply(object.scale)
      .negate();
    const group = new THREE.Group();
    group.add(object);
    return group;
  }
}

export class Actor implements Animated {
  readonly body: THREE.Object3D;
  private readonly mixer: THREE.AnimationMixer;
  private current?: THREE.AnimationAction;
  private readyAt = 0;
  private attacking = false;
  constructor(private readonly model: Character) {
    this.body = clone(model.root);
    this.mixer = new THREE.AnimationMixer(this.body);
  }

  private play(name: keyof Character["clips"], duration?: number) {
    const action = this.mixer.clipAction(this.model.clips[name]);
    if (action === this.current && !duration) return;
    this.current?.fadeOut(0.09);
    action.reset();
    if (duration) {
      action.setLoop(THREE.LoopOnce, 1).setDuration(duration);
      action.clampWhenFinished = true;
    }
    if (this.current) action.fadeIn(0.09);
    this.current = action.play();
  }

  /** speed — скорость бойца в клетках в секунду: под неё подстраивается темп шагов. */
  update(delta: number, moving: boolean, readyAt: number, speed = this.model.walkSpeed) {
    if (readyAt > this.readyAt) {
      this.readyAt = readyAt;
      this.attacking = true;
      this.play("attack", Math.min(0.65, this.model.clips.attack.duration));
    } else if (moving || !this.attacking || !this.current?.isRunning()) {
      this.attacking = false;
      this.play(moving ? "walk" : "idle");
    }
    if (this.current === this.mixer.clipAction(this.model.clips.walk))
      this.current.timeScale = THREE.MathUtils.clamp(speed / this.model.walkSpeed, 0.5, 2);
    this.mixer.update(delta);
  }

  die() {
    this.play("death", 0.9);
  }
  updateDeath(delta: number) {
    this.mixer.update(delta);
  }
  dispose() {
    this.mixer.stopAllAction();
    this.body.traverse((node) => {
      if (node instanceof THREE.SkinnedMesh) node.skeleton.dispose();
    });
  }
}
