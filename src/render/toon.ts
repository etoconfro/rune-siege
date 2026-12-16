import * as THREE from "three";

/**
 * Мультяшный вид моделей: светлый ободок по краю силуэта и тёмная обводка.
 * Ничего не знает о правилах игры — только меняет, как рисуются материалы.
 */

/** Светлый ободок по краю силуэта, сильнее сверху — будто фигуру подсвечивает небо. */
export function addRim(material: THREE.Material, strength = 0.55) {
  if (material.userData.rim) return material;
  if (
    !(material instanceof THREE.MeshLambertMaterial) &&
    !(material instanceof THREE.MeshStandardMaterial) &&
    !(material instanceof THREE.MeshPhongMaterial)
  )
    return material;
  material.userData.rim = strength;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.rimStrength = { value: strength };
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", "uniform float rimStrength;\nvoid main() {")
      .replace(
        "#include <opaque_fragment>",
        `{
          vec3 viewDir = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
          float edge = 1.0 - clamp(dot(normal, viewDir), 0.0, 1.0);
          float rim = smoothstep(0.55, 0.85, edge) * (0.45 + 0.55 * clamp(normal.y + 0.4, 0.0, 1.0));
          float luma = dot(outgoingLight,vec3(0.213,0.715,0.072));
          outgoingLight = max(vec3(0.),mix(vec3(luma),outgoingLight,1.09));
          outgoingLight += vec3(1.0, 0.95, 0.85) * rim * rimStrength;
        }
        #include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => "rim";
  material.needsUpdate = true;
  return material;
}

/** Нормали, сглаженные по совпадающим вершинам, чтобы обводка не рвалась на острых углах. */
const smoothCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
export function outlineGeometry(source: THREE.BufferGeometry) {
  const cached = smoothCache.get(source);
  if (cached) return cached;
  const geometry = source.clone();
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const smooth = new Float32Array(position.count * 3);
  if (normal) {
    const sums = new Map<string, THREE.Vector3>();
    const key = (i: number) =>
      `${position.getX(i).toFixed(4)},${position.getY(i).toFixed(4)},${position.getZ(i).toFixed(4)}`;
    for (let i = 0; i < position.count; i++) {
      const k = key(i);
      const sum = sums.get(k) ?? new THREE.Vector3();
      sum.x += normal.getX(i);
      sum.y += normal.getY(i);
      sum.z += normal.getZ(i);
      sums.set(k, sum);
    }
    const v = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      v.copy(sums.get(key(i))!);
      if (v.lengthSq() < 1e-8) v.set(normal.getX(i), normal.getY(i), normal.getZ(i));
      v.normalize();
      smooth.set([v.x, v.y, v.z], i * 3);
    }
  }
  geometry.setAttribute("outlineNormal", new THREE.BufferAttribute(smooth, 3));
  smoothCache.set(source, geometry);
  return geometry;
}

let outlineMaterial: THREE.ShaderMaterial | undefined;
/** Обводка «вывернутой оболочкой»: задние грани чуть раздуты и залиты тёмным цветом. */
export function outlineMaterialFor() {
  outlineMaterial ??= new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { thickness: { value: 0.028 }, color: { value: new THREE.Color(0x1c130e) } },
    vertexShader: `
      #include <common>
      #include <skinning_pars_vertex>
      attribute vec3 outlineNormal;
      uniform float thickness;
      void main() {
        vec3 objectNormal = outlineNormal;
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
        vec3 n = normalize(normalMatrix * objectNormal);
        mvPosition.xyz += n * thickness;
        gl_Position = projectionMatrix * mvPosition;
      }`,
    fragmentShader: `
      uniform vec3 color;
      void main() {
        gl_FragColor = vec4(color, 1.0);
      }`,
  });
  return outlineMaterial;
}

/**
 * Добавляет обводку ко всем сеткам модели и ободок к их материалам.
 * Тонкие плоские детали (крылья грифона) помечены `userData.noOutline`: у них нет «изнанки».
 * Прозрачные тоже пропускаем. Двусторонние материалы обводим: у стража и арбалетчика
 * такие, хотя модели замкнутые.
 */
export function toonify(root: THREE.Object3D) {
  const meshes: THREE.Mesh[] = [];
  root.traverse((node) => {
    if (node instanceof THREE.Mesh && !node.userData.outline && !node.userData.toon)
      meshes.push(node);
  });
  for (const mesh of meshes) {
    mesh.userData.toon = true;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of materials) addRim(m);
    if (mesh.userData.noOutline || materials.some((m) => m.transparent)) continue;
    if (!mesh.geometry.getAttribute("normal")) continue;
    const geometry = outlineGeometry(mesh.geometry);
    let shell: THREE.Mesh;
    if (mesh instanceof THREE.SkinnedMesh) {
      const skinned = new THREE.SkinnedMesh(geometry, outlineMaterialFor());
      skinned.bindMode = mesh.bindMode;
      skinned.bind(mesh.skeleton, mesh.bindMatrix);
      shell = skinned;
    } else shell = new THREE.Mesh(geometry, outlineMaterialFor());
    shell.userData.outline = true;
    shell.frustumCulled = mesh.frustumCulled;
    shell.castShadow = shell.receiveShadow = false;
    mesh.add(shell);
  }
  return root;
}
