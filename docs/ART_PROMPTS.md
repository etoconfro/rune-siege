# Промпты для картинок и моделей

Что владельцу стоит сгенерировать, чтобы игра выглядела цельнее. Стиль должен совпадать
с уже готовыми обложками карт (`public/cards/*.webp`): яркое мультяшное 3D, мягкий свет,
сочные цвета. **Не упоминай в промптах названия других игр** — арт должен быть своим.

Общий хвост для всех 2D-промптов (добавляй в конец):

> stylized cartoon 3D render, vibrant saturated colors, soft studio lighting, smooth shapes,
> chunky proportions, high detail, mobile game art, original fantasy design, no text, no watermark

## 1. Нужно сейчас

### Обложка экрана победы — `public/ui/victory.webp` (1024×576)

> Triumphant medieval fantasy scene: a blue-roofed stone castle tower with a golden crown
> floating above it, golden rays of light, blue banners waving, confetti of golden sparks,
> green meadow and river in the background, heroic celebratory mood, centered composition

### Обложка экрана поражения — `public/ui/defeat.webp` (1024×576)

> A crumbled blue-roofed stone castle tower in ruins with smoke rising, a broken blue banner
> on the ground, a red banner standing victorious in the background, dusky orange sky,
> melancholic but still cartoon-friendly mood, centered composition

### Логотип RUNE SIEGE — `public/ui/logo.webp` (1024×400, прозрачный фон)

> Game logo with the words "RUNE SIEGE" in bold chunky fantasy letters, carved gold metal
> with glowing purple runes etched into the letters, a small stone tower silhouette and a
> crossed sword between the words, transparent background, front view

(Буквы генераторы часто путают — если надпись кривая, попроси вариант без текста:
эмблему с башней и рунами, а надпись оставим шрифтом.)

### Иконка игры — `public/icon.png` (512×512)

> App icon: a glowing purple rune stone embedded in a golden shield, a tiny blue-roofed tower
> behind it, rounded square composition, bold readable silhouette at small size

## 2. 3D-модели (если пользуешься Meshy, Tripo или Hunyuan3D)

Бесплатных анимированных моделей грифона с лицензией CC0 мы не нашли. Генератор 3D
справится. Требования ко всем моделям:

- формат **GLB**, до 10 000 треугольников, одна текстура до 1024×1024;
- риг (скелет) и анимации: **idle, walk (или fly), attack, death**;
- модель смотрит вперёд, стоит на земле, без подставки.

### Грифон (летающий боец)

> Cartoon low-poly griffin, eagle head with big expressive eyes and golden beak, white and
> tan feathers, lion body and tail, large spread feathered wings, chunky cute proportions,
> stylized game character, T-pose with wings spread, clean topology, hand-painted texture

### Каменный голем

> Cartoon low-poly stone golem, massive boulder body with moss patches, huge rock fists,
> small head with two glowing blue rune eyes, glowing blue rune carvings on the chest,
> chunky cute proportions, stylized game character, A-pose, clean topology, hand-painted texture

Готовые файлы положи в `public/models/units/` (`griffin.glb`, `stone-golem.glb`) и
напиши Claude — он подключит анимации и подгонит размер.

## 3. Позже (когда появятся меню и новые карты)

- Фон главного меню (1920×1080): «panoramic view of a fantasy valley with two rival castles,
  blue and red, separated by a river with wooden bridges, morning light».
- Обложки новых карт — в том же стиле, что и существующие, 320×320, `public/cards/<id>.webp`.
