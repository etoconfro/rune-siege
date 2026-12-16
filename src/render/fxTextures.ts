import * as THREE from "three";

/**
 * Текстуры эффектов, нарисованные в коде: ничего не скачиваем.
 * Все белые — цвет каждой частице задаёт пул (огонь, искры, пыль, дым).
 */

function canvas(size: number, draw: (g: CanvasRenderingContext2D, c: number) => void) {
  const el = document.createElement("canvas");
  el.width = el.height = size;
  draw(el.getContext("2d")!, size / 2);
  const texture = new THREE.CanvasTexture(el);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Свечение: плотное ядро, мягкий ореол и четыре тонких луча-«звёздочки». */
export function glowTexture() {
  return canvas(128, (g, c) => {
    const halo = g.createRadialGradient(c, c, 0, c, c, c);
    halo.addColorStop(0, "rgba(255,255,255,1)");
    halo.addColorStop(0.18, "rgba(255,255,255,0.95)");
    halo.addColorStop(0.32, "rgba(255,255,255,0.45)");
    halo.addColorStop(0.6, "rgba(255,255,255,0.12)");
    halo.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = halo;
    g.fillRect(0, 0, c * 2, c * 2);
    // Лучи: узкие ромбы, тающие к концам.
    g.globalCompositeOperation = "lighter";
    for (const [angle, length, width] of [
      [0, 0.95, 0.07],
      [Math.PI / 2, 0.95, 0.07],
      [Math.PI / 4, 0.55, 0.05],
      [-Math.PI / 4, 0.55, 0.05],
    ] as const) {
      g.save();
      g.translate(c, c);
      g.rotate(angle);
      const ray = g.createLinearGradient(-c * length, 0, c * length, 0);
      ray.addColorStop(0, "rgba(255,255,255,0)");
      ray.addColorStop(0.5, "rgba(255,255,255,0.7)");
      ray.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = ray;
      g.beginPath();
      g.moveTo(-c * length, 0);
      g.lineTo(0, -c * width);
      g.lineTo(c * length, 0);
      g.lineTo(0, c * width);
      g.closePath();
      g.fill();
      g.restore();
    }
  });
}

/**
 * Клуб дыма: несколько пересекающихся кругов с чёткой кромкой, светлой макушкой
 * и тенью снизу — мультяшное облачко, а не размытое пятно.
 */
export function puffTexture() {
  return canvas(128, (g, c) => {
    const blobs: [number, number, number][] = [
      [0, 0.08, 0.5],
      [-0.42, 0.22, 0.36],
      [0.42, 0.2, 0.38],
      [-0.2, -0.3, 0.4],
      [0.24, -0.28, 0.36],
    ];
    const r = c * 0.82;
    const path = new Path2D();
    for (const [x, y, s] of blobs) {
      path.moveTo(c + x * r + s * r, c + y * r);
      path.arc(c + x * r, c + y * r, s * r, 0, Math.PI * 2);
    }
    // Основа — светлая, книзу темнее: облако освещено сверху.
    const body = g.createLinearGradient(0, c - r, 0, c + r);
    body.addColorStop(0, "#ffffff");
    body.addColorStop(0.55, "#e6e6e6");
    body.addColorStop(1, "#a8a8a8");
    g.fillStyle = body;
    g.fill(path);
    // Блики на верхних шарах.
    g.save();
    g.clip(path);
    g.fillStyle = "rgba(255,255,255,0.9)";
    for (const [x, y, s] of blobs) {
      g.beginPath();
      g.arc(c + (x - s * 0.25) * r, c + (y - s * 0.35) * r, s * r * 0.45, 0, Math.PI * 2);
      g.fill();
    }
    // Тёмная кромка снизу.
    g.strokeStyle = "rgba(90,90,90,0.55)";
    g.lineWidth = 5;
    g.translate(0, 3);
    g.stroke(path);
    g.restore();
  });
}

/** Неровный край сажи и вдавленный след с подсвеченной нижней кромкой. */
export function markTexture(foot: boolean) {
  return canvas(128, (g, c) => {
    g.translate(c, c);
    g.scale(c, c);
    if (foot) {
      g.fillStyle = "#e5c588";
      g.beginPath();
      g.roundRect(-0.65, -0.75, 1.3, 1.64, 0.35);
      g.fill();
      g.fillStyle = "#392416";
      g.beginPath();
      g.roundRect(-0.65, -0.84, 1.3, 1.6, 0.35);
      g.fill();
      g.fillStyle = "#755133";
      g.fillRect(-0.55, -0.38, 1.1, 0.13);
      return;
    }
    // Мультяшная подпалина: мягкое коричневое пятно и лучи-«звёздочка», без чёрной дыры.
    const smoke = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    smoke.addColorStop(0, "#4a2c1cb0");
    smoke.addColorStop(0.5, "#5a352080");
    smoke.addColorStop(1, "#6b402000");
    g.fillStyle = smoke;
    g.fillRect(-1, -1, 2, 2);
    for (let i = 0; i < 9; i++) {
      g.rotate((Math.PI * 2) / 9 + 0.21 * Math.sin(i * 4.1));
      g.fillStyle = "#3d22146b";
      g.beginPath();
      g.moveTo(0.2, -0.07);
      g.quadraticCurveTo(0.62, 0, 0.2, 0.07);
      g.fill();
    }
  });
}

/** Яркая кромка ударной волны и рваные языки жара позади неё. */
export function blastTexture() {
  return canvas(512, (g, c) => {
    g.translate(c, c);
    const heat = g.createRadialGradient(0, 0, 0, 0, 0, c);
    heat.addColorStop(0.4, "#ff450000");
    heat.addColorStop(0.82, "#ff570090");
    heat.addColorStop(0.9, "#ff9900e0");
    heat.addColorStop(0.925, "#fff9ac");
    heat.addColorStop(0.95, "#ffb125cf");
    heat.addColorStop(1, "#ff650000");
    g.fillStyle = heat;
    g.fillRect(-c, -c, 2 * c, 2 * c);
    g.fillStyle = "#ffdb6080";
    for (let i = 0; i < 47; i++) {
      g.rotate(2.4);
      g.beginPath();
      g.moveTo(0.91 * c, -6);
      g.lineTo(c * (0.64 + 0.16 * Math.sin(i * 7)), -10);
      g.lineTo(0.91 * c, 7);
      g.fill();
    }
  });
}

/** Мягкий круглый ореол без лучей — вокруг магических зарядов. */
export function haloTexture() {
  return canvas(64, (g, c) => {
    const halo = g.createRadialGradient(c, c, 0, c, c, c);
    halo.addColorStop(0, "rgba(255,255,255,1)");
    halo.addColorStop(0.35, "rgba(255,255,255,0.55)");
    halo.addColorStop(0.7, "rgba(255,255,255,0.15)");
    halo.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = halo;
    g.fillRect(0, 0, c * 2, c * 2);
  });
}

/**
 * Хвост кометы: голова сверху (v = 1), хвост тает вниз. Поперёк — мягкий край и яркая
 * середина, к хвосту сужается.
 */
export function tailTexture() {
  return canvas(128, (g, c) => {
    const size = c * 2;
    const image = g.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      const along = 1 - y / (size - 1); // 1 у головы, 0 у кончика хвоста
      const width = 0.25 + 0.75 * along;
      for (let x = 0; x < size; x++) {
        const across = Math.abs(x / (size - 1) - 0.5) * 2; // 0 в центре, 1 по краям
        const edge = Math.max(0, 1 - across / width);
        const a = Math.min(1, edge * 1.4) * along ** 0.9;
        const i = (y * size + x) * 4;
        image.data[i] = image.data[i + 1] = image.data[i + 2] = 255;
        image.data[i + 3] = Math.round(a * 255);
      }
    }
    g.putImageData(image, 0, 0);
  });
}

/** Шар в нижней трети, языки направлены против полёта. */
export function fireTexture() {
  return canvas(256, (g) => {
    g.lineJoin = "round";
    const flame = new Path2D(
      "M128 245 C65 245 37 182 70 122 Q76 142 91 147 C68 91 122 80 95 10 Q162 55 149 114 Q173 104 177 71 C179 121 205 134 199 182 Q190 244 128 245Z",
    );
    g.lineWidth = 13;
    g.strokeStyle = "#641a10";
    g.stroke(flame);
    const fire = g.createLinearGradient(0, 50, 0, 244);
    fire.addColorStop(0, "#f63b0b");
    fire.addColorStop(0.66, "#ff9414");
    fire.addColorStop(1, "#ec480a");
    g.fillStyle = fire;
    g.fill(flame);
    g.fillStyle = "#ffdf32";
    g.fill(
      new Path2D(
        "M128 232 C84 230 73 186 99 158 L109 172 Q103 141 133 99 Q127 142 151 155 L164 134 C199 208 160 232 128 232Z",
      ),
    );
    g.fillStyle = "#fffde3";
    g.beginPath();
    g.arc(128, 189, 34, 0, Math.PI * 2);
    g.fill();
  });
}

/** Белые завитки на бирюзовой струе, начало у головы снаряда. */
export function windTexture() {
  return canvas(256, (g) => {
    const fade = g.createLinearGradient(0, 0, 0, 256);
    fade.addColorStop(0, "#00cabf");
    fade.addColorStop(0.62, "#00e7d9b0");
    fade.addColorStop(1, "#00c9e000");
    g.fillStyle = fade;
    g.fill(new Path2D("M42 0 Q4 72 158 152 Q193 177 90 256 Q261 197 203 116 Q151 65 219 0Z"));
    g.lineCap = "round";
    g.strokeStyle = "#f7ffff";
    g.lineWidth = 11;
    g.stroke(
      new Path2D(
        "M34 23 C-12 104 239 88 215 38 C199 17 158 43 189 52 M219 71 C219 132 57 100 60 167 C61 206 149 181 124 154 Q102 140 95 158",
      ),
    );
    g.lineWidth = 6;
    g.stroke(new Path2D("M26 79 C57 130 254 131 190 206 Q171 226 137 238"));
  });
}
