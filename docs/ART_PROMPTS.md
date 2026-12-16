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

## 4. Единый набор бойцов (главный шаг к качеству)

Сейчас бойцы взяты из трёх разных бесплатных наборов, и это заметно. Цель — пять бойцов,
нарисованных «одной рукой» в стиле обложек карт: крупная голова (примерно треть роста),
короткие ноги, толстые руки, яркие цвета, простой читаемый силуэт.

### Как делать (по шагам)

1. **Картинка-образец.** В генераторе картинок загрузи обложку карты бойца из
   `public/cards/` как образец и попроси «лист персонажа»: тот же герой целиком, в полный
   рост, спереди, в A-позе, на белом фоне. Промпты ниже.
2. **3D по картинке.** В Meshy или Tripo выбери «Image to 3D», загрузи лист персонажа.
   Настройки: low-poly / до 10 000 треугольников, текстура 1024, стиль «cartoon» или
   «hand-painted», если есть.
3. **Скелет и анимации.**
   - Люди (страж, арбалетчик): в Meshy или Tripo включи авто-риг, либо загрузи модель
     в Mixamo (бесплатно) и возьми анимации Idle, Walking, Sword Slash / Shooting Arrow,
     Dying. Выгрузи с галочкой «In Place».
   - Голем, крыса, грифон: авто-риг в Meshy/Tripo (для четвероногих и крылатых там есть
     свои шаблоны). Нужны idle, walk (у грифона fly), attack, death.
4. **Выгрузка:** формат **GLB**, модель смотрит вперёд, стоит ногами на земле.
5. Пришли мне файлы — я подключу их в игру, подгоню рост, скорость шагов и удар.

Синие и красные цвета команд я добавляю сам (кольцо под ногами, полоски), поэтому
делай каждого бойца **в одной версии**, без командных цветов на броне — или в
нейтральных: серебро, кожа, золото.

### Общий хвост для листов персонажей

> full body character sheet, front view, A-pose, standing on flat ground, plain white
> background, stylized cartoon 3D render, chunky proportions with oversized head and hands,
> short legs, bold readable silhouette, smooth hand-painted textures, vibrant saturated
> colors, soft studio lighting, original fantasy design, no text, no watermark

### Рунный страж (ближний бой) — образец `public/cards/rune-guard.webp`

> Brave young knight with a big friendly face and confident grin, rounded steel helmet with
> an open face, short blue-grey plume, polished silver plate armor with gold trim, a glowing
> purple rune engraved on the chest plate, round wooden shield with a metal rim, short
> broad sword

### Арбалетчик (дальний бой) — образец `public/cards/crossbowman.webp`

> Nimble young ranger with a hooded green cloak, freckles and sharp determined eyes, leather
> vest with straps and pouches, a heavy wooden crossbow with brass fittings held in both
> hands, quiver of bolts on the back, soft leather boots

### Каменный голем (тяжёлый) — образец `public/cards/stone-golem.webp`

> Massive friendly-looking stone golem made of rounded mossy boulders, huge rock fists
> bigger than its head, small head sunk between the shoulders, two glowing cyan rune eyes,
> glowing cyan rune carvings on the chest, short thick legs

### Крысиная свора (рой) — образец `public/cards/rat-pack.webp`

> Mischievous cartoon rat standing on hind legs, oversized head with big round ears and
> buck teeth, cheeky grin, scruffy brown fur, a tiny leather scrap armor and a red bandana,
> long pink tail, small claws

### Грифон (летающий) — образец `public/cards/griffin.webp`

> Proud cartoon griffin, white eagle head with big expressive eyes and a golden beak, tan
> lion body with a tufted tail, large spread feathered wings in white and gold, chunky cute
> proportions, wings spread in a T-pose for rigging

Важно: делай всех пятерых в **одном** генераторе и с одним и тем же хвостом промпта —
тогда пропорции, свет и текстуры совпадут.

## Обложки карт: единый кадр

Старые обложки скомпонованы по-разному: голем и грифон срезаны краем, крысы сбились вверх,
головы наклонены. Карта в руке выше квадрата, игра срезает ~9% слева и справа, а низ
закрывает самоцвет стоимости. Поэтому у всех обложек одни правила кадра.

Генерировать квадрат 1024×1024, затем уменьшить до 320×320 и сохранить как
`public/cards/<id>.webp`. Сначала общие правила, потом строка персонажа.

**Общие правила:**

> Square 1:1 card portrait, perfectly centered composition, character facing the viewer in a
> slight 3/4 turn, head upright and level (not tilted), eyes at about 40% from the top. Bust
> framing from mid-chest up. The whole character including weapons, wings and ears fits inside
> the central 75% of the width with clear empty margin on the left and right; nothing touches
> or is cut by the edges. The bottom 20% of the image is only background (it will be covered
> by a cost gem). Simple smooth radial-gradient background, lighter behind the head, darker at
> the corners, no scenery. Stylized cartoon 3D render, vibrant saturated colors, soft studio
> lighting, chunky proportions, thick clean silhouette, high detail, mobile game card art,
> original fantasy design, no text, no frame, no watermark.

- **rune-guard:** A young cheerful knight with brown hair and a confident smile, steel helmet
  with a blue plume, blue tabard with a small golden rune star on the chest, round shield held
  low at his side, sword hilt over the shoulder. Background deep royal blue.
- **crossbowman:** A young red-haired ranger woman with green eyes and a sly smile, green
  hood, blue scarf, brown leather armor, a small wooden crossbow held upright beside her face.
  Background warm maroon to violet.
- **stone-golem:** A massive friendly-menacing stone golem made of chunky blue-grey blocks
  with moss on the head and shoulders, glowing cyan eyes, both huge fists raised in front of
  the chest and fully visible inside the frame. Head and shoulders centered, the whole head
  visible. Background dark slate blue.
- **rat-pack:** A pack of four mischievous cartoon rats grouped tightly together in the
  center: one big brown rat in front with buck teeth and a grin, three smaller rats peeking
  from behind its shoulders (one with goggles, one with a red bandana). All four faces fully
  visible, the group centered vertically. Background teal.
- **griffin:** A proud griffin with a white eagle head, golden beak and amber eyes, brown
  feathered wings folded close to the body so both wings stay inside the frame, small blue
  saddle cloth with gold trim. Background sky blue.
- **rune-obelisk:** A short stone obelisk with a glowing golden rune crystal in its center,
  blue and gold base, purple magic swirls around it, standing straight and perfectly vertical
  in the center. Background deep purple.
- **fire-rune:** A blazing cartoon fireball with a glowing yellow-white core and orange-red
  flames, short smoke trail going up-right, the fireball centered and fully inside the frame.
  Background deep red.
