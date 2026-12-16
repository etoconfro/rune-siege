import * as THREE from "three";

// Граница всегда на радиусе 1. Запас по краям плоскости нужен для ореола.
const plane = new THREE.PlaneGeometry(2.5, 2.5).rotateX(-Math.PI / 2);
export function circle(color: number, target = false) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      tint: { value: new THREE.Color(color) },
      strength: { value: 1 },
      target: { value: target },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      varying vec2 local;
      void main() {
        local = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec2 local;
      uniform vec3 tint;
      uniform float strength;
      uniform bool target;
      void main() {
        float r = length(local);
        float pixel = (r - 1.) / max(fwidth(r), 0.0001);
        float core = 1. - smoothstep(.35, 1.15, abs(pixel));
        float glow = exp(-abs(pixel) * .52);
        float fill = (target ? .32 : .1 + .11 * r * r) * (1. - smoothstep(-1., 0., pixel));
        vec3 color = mix(tint, vec3(1.), core * (target ? .05 : .59));
        gl_FragColor = vec4(color, strength * min(1., fill + .6 * glow + .77 * core));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(plane, material);
  mesh.renderOrder = target ? 6 : 4;
  return mesh;
}

/** Подсветка следует за целями даже при неподвижном пальце. */
export class Range {
  readonly mesh = circle(0xff570d);
  private readonly marks: ReturnType<typeof circle>[] = [];
  private readonly mark = circle(0xff1724, true);
  private count = 0;

  constructor(private readonly scene: THREE.Scene) {
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  show(pos: THREE.Vector3, radius: number, friendlyColor?: number) {
    this.mesh.material.uniforms.tint!.value.set(friendlyColor ?? 0xff570d);
    this.mark.material.uniforms.strength!.value = friendlyColor === undefined ? 1 : 0.6;
    this.mesh.position.copy(pos).setY(0.05);
    this.mesh.scale.setScalar(radius);
    this.mesh.visible = true;
  }

  begin(now: number, calm: boolean) {
    for (let i = 0; i < this.count; i++) this.marks[i]!.visible = false;
    this.count = 0;
    this.mesh.material.uniforms.strength!.value = calm ? 1 : 0.91 + 0.09 * Math.sin(now / 190);
  }

  highlight(pos: THREE.Vector3, size: number) {
    if (this.count === this.marks.length) {
      const mesh = this.mark.clone();
      this.marks.push(mesh);
      this.scene.add(mesh);
    }
    const mesh = this.marks[this.count++]!;
    mesh.visible = true;
    mesh.position.copy(pos).setY(0.08);
    mesh.scale.setScalar(size);
  }
}
