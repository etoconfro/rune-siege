import * as THREE from "three";
import type { Side } from "../shared/grid";

/** Круглое пятно с мягким краем (альфа в текстуре). */
function blobTexture() {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d")!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  // Плотная середина и мягкий, но короткий край — тень «прилипает» к земле.
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.6, "rgba(255,255,255,0.85)");
  grad.addColorStop(0.82, "rgba(255,255,255,0.35)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

/**
 * Полоска здоровья — «таблетка» со скруглёнными краями, рисуется шейдером: тёмная рамка,
 * тёмная дорожка, заливка цвета стороны с бликом сверху и светлый след недавнего урона.
 * Все полоски — один вызов отрисовки.
 */
function barMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      attribute vec3 barInfo; // доля HP, доля следа, ширина / высота
      varying vec2 vUv;
      varying vec3 vInfo;
      varying vec3 vColor;
      void main() {
        vUv = uv;
        vInfo = barInfo;
        vColor = instanceColor;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vInfo;
      varying vec3 vColor;
      float pill(vec2 p, float aspect, float inset) {
        float r = 0.5 - inset;
        vec2 q = abs(p) - vec2(aspect * 0.5 - 0.5, 0.0);
        return length(max(q, 0.0)) - r;
      }
      void main() {
        float aspect = vInfo.z;
        vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);
        float outer = pill(p, aspect, 0.0);
        float aa = fwidth(outer) * 0.8;
        float alpha = 1.0 - smoothstep(-aa, aa, outer);
        if (alpha <= 0.0) discard;
        float border = 0.2;
        float inner = pill(p, aspect, border);
        // Доля по ширине внутри рамки.
        float x = (vUv.x * aspect - border) / (aspect - 2.0 * border);
        vec3 track = vec3(0.10, 0.11, 0.15);
        vec3 color = track;
        if (x <= vInfo.x) {
          float shade = 0.72 + 0.5 * smoothstep(0.0, 1.0, vUv.y);
          color = vColor * shade;
          // Блик в верхней трети.
          color += vec3(0.35) * smoothstep(0.62, 0.7, vUv.y) * (1.0 - smoothstep(0.74, 0.8, vUv.y));
        } else if (x <= vInfo.y) {
          color = vec3(1.0, 0.94, 0.78);
        }
        vec3 rim = vec3(0.07, 0.05, 0.04);
        float inside = 1.0 - smoothstep(-aa, aa, inner);
        gl_FragColor = vec4(mix(rim, color, inside), alpha * 0.96);
      }`,
  });
}

/** Таймер появления: кольцо на земле заполняется по часовой стрелке. */
function timerMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute float progress;
      varying vec2 vUv;
      varying float vProgress;
      varying vec3 vColor;
      void main() {
        vUv = uv;
        vProgress = progress;
        vColor = instanceColor;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      varying float vProgress;
      varying vec3 vColor;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float aa = fwidth(r);
        float band = smoothstep(0.7 - aa, 0.7 + aa, r) * (1.0 - smoothstep(1.0 - aa, 1.0, r));
        float disc = 1.0 - smoothstep(0.7 - aa, 0.7 + aa, r);
        // Угол от «12 часов» по часовой стрелке, 0…1. На земле верх экрана — это -z.
        float angle = fract(atan(p.x, p.y) / 6.2831853 + 1.0);
        float filled = step(angle, vProgress);
        vec3 color = mix(vec3(0.08), mix(vColor, vec3(1.0, 0.93, 0.7), 0.35), filled);
        float alpha = band * mix(0.45, 0.95, filled) + disc * 0.16;
        if (alpha <= 0.0) discard;
        gl_FragColor = vec4(mix(vColor * 0.6, color, band), alpha);
      }`,
  });
}

// Полоски и кольца не зависят от поворота и масштаба персонажа.
export class Indicators {
  private readonly matrix = new THREE.Object3D();
  private bars: THREE.InstancedMesh;
  private rings: THREE.InstancedMesh;
  private shadows: THREE.InstancedMesh;
  private readonly timers: THREE.InstancedMesh;
  private readonly progress = new THREE.InstancedBufferAttribute(new Float32Array(64), 1);
  private readonly outline = new THREE.Color(0x101724);
  private readonly hp = { player: new THREE.Color(0x4fb2ff), enemy: new THREE.Color(0xff5243) };
  private readonly colors = { player: new THREE.Color(0x2a6dff), enemy: new THREE.Color(0xff3a2a) };
  private readonly dark = new THREE.Color(0xffffff);
  private readonly faint = new THREE.Color(0x777777);

  constructor(
    private readonly scene: THREE.Scene,
    private camera: THREE.Camera,
  ) {
    this.bars = this.makeBars(128);
    this.bars.renderOrder = 8;
    this.rings = new THREE.InstancedMesh(
      new THREE.RingGeometry(0.72, 1, 32),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85 }),
      64,
    );
    // Мягкое пятно тени под бойцом: связывает его с землёй даже вне солнечной тени.
    this.shadows = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        map: blobTexture(),
        transparent: true,
        depthWrite: false,
        color: 0x000000,
        opacity: 0.5,
      }),
      64,
    );
    this.shadows.renderOrder = 1;
    this.attach(this.bars);
    this.attach(this.rings);
    this.attach(this.shadows);
    const timerShape = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.progress.setUsage(THREE.DynamicDrawUsage);
    timerShape.setAttribute("progress", this.progress);
    this.timers = new THREE.InstancedMesh(timerShape, timerMaterial(), 64);
    this.timers.setColorAt(0, this.colors.player);
    this.timers.renderOrder = 3;
    this.attach(this.timers);
  }

  /** Таймер появления бойца: progress от 0 до 1. */
  timer(pos: THREE.Vector3, radius: number, progress: number, side: Side) {
    if (this.timers.count >= 64) return;
    const m = this.matrix;
    m.rotation.set(0, 0, 0);
    m.position.set(pos.x, 0.06, pos.z);
    m.scale.setScalar(radius);
    this.progress.setX(this.timers.count, progress);
    this.add(this.timers, this.colors[side]);
  }

  private attach(mesh: THREE.InstancedMesh) {
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(mesh);
  }

  private readonly barMaterial = barMaterial();
  private barInfo!: THREE.InstancedBufferAttribute;
  private makeBars(count: number) {
    const geometry = new THREE.PlaneGeometry();
    this.barInfo = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
    this.barInfo.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("barInfo", this.barInfo);
    const mesh = new THREE.InstancedMesh(geometry, this.barMaterial, count);
    mesh.setColorAt(0, this.outline);
    mesh.renderOrder = 8;
    return mesh;
  }

  private reserve(mesh: THREE.InstancedMesh, required: number) {
    if (required <= mesh.instanceMatrix.count) return mesh;
    if (mesh === this.bars) {
      const next = this.makeBars(required * 2);
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.dispose();
      this.attach(next);
      return next;
    }
    const next = new THREE.InstancedMesh(mesh.geometry, mesh.material, required * 2);
    next.renderOrder = mesh.renderOrder;
    next.renderOrder = mesh.renderOrder;
    mesh.removeFromParent();
    mesh.dispose();
    this.attach(next);
    return next;
  }

  begin(units: number, structures: number) {
    this.rings = this.reserve(this.rings, units);
    this.shadows = this.reserve(this.shadows, units);
    this.bars = this.reserve(this.bars, units + structures);
    this.bars.count = this.rings.count = this.shadows.count = this.timers.count = 0;
  }
  private add(mesh: THREE.InstancedMesh, color: THREE.Color) {
    this.matrix.updateMatrix();
    mesh.setMatrixAt(mesh.count, this.matrix.matrix);
    mesh.setColorAt(mesh.count++, color);
  }
  health(
    pos: THREE.Vector3,
    ratio: number,
    height: number,
    width: number,
    side: Side,
    lag = ratio,
  ) {
    const m = this.matrix;
    m.quaternion.copy(this.camera.quaternion);
    m.position.copy(pos);
    m.position.y += height;
    const tall = width > 2 ? 0.34 : 0.27;
    m.scale.set(width, tall, 1);
    this.barInfo.setXYZ(this.bars.count, ratio, Math.max(ratio, lag), width / tall);
    this.add(this.bars, this.hp[side]);
  }
  shadow(pos: THREE.Vector3, radius: number, air: boolean) {
    const m = this.matrix;
    m.rotation.set(0, 0, 0);
    m.position.set(pos.x + radius * 0.12, 0.03, pos.z - radius * 0.08);
    m.scale.set(radius * 1.12, 1, radius * 0.92);
    this.add(this.shadows, air ? this.faint : this.dark);
  }
  ring(pos: THREE.Vector3, side: Side, radius: number) {
    const m = this.matrix;
    m.rotation.set(-Math.PI / 2, 0, 0);
    m.position.copy(pos);
    m.position.y = 0.027;
    m.scale.setScalar(radius);
    this.add(this.rings, this.colors[side]);
  }
  finish() {
    this.barInfo.needsUpdate = true;
    this.progress.needsUpdate = true;
    for (const mesh of [this.bars, this.rings, this.shadows, this.timers]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}
