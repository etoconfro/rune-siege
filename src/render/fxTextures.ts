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
