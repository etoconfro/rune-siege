import * as THREE from "three";
import { simToWorld } from "../shared/grid";
import type { Effects } from "./effects";
import type { Indicators } from "./indicators";
import { type Models } from "./models";
import { towerModel } from "./towerModel";
import { Recoil, deathScale, tumble } from "./motion";

/** Только для pnpm dev. У показа свои модели, к состоянию матча доступа нет. */
export function installPreview(
  scene: THREE.Scene,
  models: Models,
  fx: Effects,
  color: number,
  crystalHeight: number,
  unitSize: number,
) {
  const center = new THREE.Vector3().copy(simToWorld({ x: 0, y: 4.5 }));
  const top = center.clone().setY(crystalHeight);
  const stage = new THREE.Group();
  const golem = models.actor("stone-golem");
  const tower = towerModel("enemy", false);
  const rubble = models.prop("ruins", 2.94, 0.78);
  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.46),
    new THREE.MeshBasicMaterial({ color }),
  );
  crystal.position.copy(top);
  if (tower) tower.position.copy(center);
  if (rubble) rubble.position.copy(center);
  if (golem) {
    golem.body.position.copy(center);
    golem.body.scale.multiplyScalar(unitSize);
    golem.body.position.z += 1.55;
    golem.body.rotation.y = Math.PI;
  }
  for (const obj of [golem?.body, tower, crystal, rubble]) if (obj) stage.add(obj);
  const rest = new Recoil();
  const guards = [-1, 1].map((sign) => {
    const actor = models.actor("rune-guard", "enemy");
    const root = new THREE.Group(),
      pose = new THREE.Group();
    if (actor) pose.add(actor.body);
    root.add(pose);
    stage.add(root);
    return { actor, root, pose, sign, r: new Recoil() };
  });
  stage.visible = false;
  scene.add(stage);
  let key = "",
    start = 0,
    struck = false,
    attack = 0;
  window.addEventListener("keydown", (event) => {
    if (
      event.repeat ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      !["1", "2", "3", "4"].includes(event.key)
    )
      return;
    key = event.key;
    start = performance.now();
    struck = false;
    stage.visible = true;
    if (golem) golem.body.visible = key === "2";
    if (key === "2") attack++;
    if (tower) tower.visible = key === "3";
    crystal.visible = key === "3";
    if (rubble) rubble.visible = false;
    for (const { root, actor, sign, r } of guards) {
      Object.assign(r, rest);
      root.visible = key !== "3" && (key !== "4" || sign === 1);
      actor?.update(0, false, 0);
    }
  });

  return (now: number, dt: number, indicators: Indicators) => {
    if (!stage.visible) return;
    const age = now - start;
    const death = key === "4",
      fire = key === "1";
    const elapsed = age - (key === "2" ? 280 : 420);
    const impact = !struck && elapsed >= 0;
    if (impact) {
      struck = true;
      if (fire) {
        fx.explosion(center, 2.5, now);
        fx.scorch(center, 2.5, now);
      } else if (key === "2") fx.slam(center.clone().setY(1.05));
      else if (key === "3") {
        if (tower) tower.visible = false;
        crystal.visible = false;
        if (rubble) rubble.visible = true;
        fx.collapse(center, top, color, false, 3, now);
      }
    }
    if (key === "2" && golem) {
      golem.update(dt, false, attack);
      indicators.shadow(golem.body.position, 1.18 * unitSize, false);
    }
    for (const { actor, root, pose, sign, r } of guards) {
      if (!root.visible) continue;
      const dx = death ? 0 : sign * 1.45;
      if (impact) {
        if (death) {
          fx.sparks(root.position, 0xffefad);
          r.kick(now, 1, -0.3, 0.3, false);
          r.die(now, 0, 1, fx.calm);
          actor?.die();
        } else if (fire) r.blast(now, dx, -0.4, "rune-guard", fx.calm);
      }
      if (death && struck) actor?.updateDeath(dt);
      else actor?.update(dt, false, 0);
      const landed = r.update(now);
      root.position.set(center.x + dx + r.x, r.lift, center.z - 0.4 + r.z);
      pose.rotation.set(0, 0, 0);
      pose.position.set(0, 0, 0);
      if (r.tilt) tumble(pose, r, 0, false);
      if (landed) fx.dust(root.position, 9, 1.25);
      const scale = death ? deathScale(elapsed) : 1;
      root.scale.setScalar(scale * unitSize);
      indicators.shadow(root.position, (0.74 * unitSize * scale) / (1 + r.lift * 0.35), false);
      if (!scale) {
        fx.soul(root.position, "enemy");
        fx.puff(root.position, 8);
        root.visible = false;
      }
    }
    if (elapsed > (key === "3" ? 5500 : death ? 2300 : 1900)) stage.visible = false;
  };
}
