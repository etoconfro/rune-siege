# Авторы моделей

Все модели — CC0 (общественное достояние). Указывать авторов не обязательно, но мы указываем.

| Папка / файл                                                                                        | Источник                                                                                                             | Автор                                                        | Лицензия |
| --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | -------- |
| `units/knight.glb`, `units/rogue_hooded.glb`, `units/mage.glb` (мантия перекрашена в огненные тона) | [KayKit Character Pack: Adventurers 1.0](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0) | Kay Lousberg, [kaylousberg.com](https://www.kaylousberg.com) | CC0      |
| Башни и руины в `buildings/`, `decor/`                                                              | [KayKit Medieval Hexagon Pack 1.0](https://github.com/KayKit-Game-Assets/KayKit-Medieval-Hexagon-Pack-1.0)           | Kay Lousberg, [kaylousberg.com](https://www.kaylousberg.com) | CC0      |
| `units/rat.glb`                                                                                     | [Rat на poly.pizza](https://poly.pizza/m/iltq5bVNaV)                                                                 | Quaternius, [quaternius.com](https://quaternius.com)         | CC0      |
| `units/stone-golem.glb`                                                                             | [Ultimate Monsters — Yeti](https://poly.pizza/m/ceRHrn8HHE)                                                          | Quaternius (анимации), RUNE SIEGE (геометрия)                | CC0      |
| `buildings/neutral/statue_obelisk.glb`                                                              | [Nature Kit 2.1](https://kenney.nl/assets/nature-kit)                                                                | Kenney                                                       | CC0      |

Тексты лицензий лежат рядом в `LICENSE-KayKit-*.txt`, `LICENSE-Quaternius-Monsters.txt` и `LICENSE-Kenney-Nature.txt`.

## Что для чего

- `knight.glb` — Рунный страж. 76 анимаций (`Idle`, `Walking_A`, `Running_A`,
  `1H_Melee_Attack_Chop`, `Death_A` и др.). Лишние щиты и мечи скрываются по имени узла.
- `rogue_hooded.glb` — Арбалетчик. Оружие — узел `2H_Crossbow` или `1H_Crossbow`,
  анимации `2H_Ranged_Aiming`, `2H_Ranged_Shoot`.
- `rat.glb` — Крысиная свора. Анимации `RatArmature|Rat_Walk`, `Rat_Run`, `Rat_Attack`, `Rat_Death`.
- `buildings/blue` — сторона игрока, `buildings/red` — противник.
  `building_tower_A_*` / `building_tower_B_*` — боковые башни, `building_castle_*` — главная,
  `building_tower_base_*` — основание, `neutral/building_destroyed` — руины.
- `decor/nature` — деревья, скалы, холмы, облака, кувшинки для реки.
  `decor/props` — бочки, ящики, флаги (`flag_blue`, `flag_red`), мишень.
- `stone-golem.glb` — Каменный голем. Новая геометрия с цветами вершин. Скелет и движения
  адаптированы из [Ultimate Monsters](https://quaternius.com/packs/ultimatemonsters.html).
  Из Yeti взяты `CharacterArmature|Idle`, `CharacterArmature|Walk`, `CharacterArmature|Punch`
  и `CharacterArmature|Death`. Длина шага и опора стоп подогнаны под голема.
- `statue_obelisk.glb` — Рунный обелиск. [Копия из набора с лицензией](https://github.com/jonathaneeckhout/pirate-zombies/tree/f68d6d2724a63773bf9fee93898238b0ed205659/assets/Nature%20Kit%20%282.1%29).
  В игре у основания цвет команды, на лицевой грани золотая метка.

- `griffin.glb` — Грифон. Своя модель проекта, сделана в Blender (Claude, 2026-12-16).
  Исходник: `tools/blender/griffin.blend`, коллекция `GameExport`. Три сетки с цветами в
  вершинах: `griffin_body`, `griffin_wing_inner`, `griffin_wing_outer`. Анимация — кодом.

## Бойцы Godot

- `godot/render/sculpt.gd` и `rat_model.gd` — оригинальные объёмные модели и движения крыс, крылья и попона грифона, новая геометрия голема. RUNE SIEGE, CC0.
- У голема сохранены скелет и четыре анимации из `units/stone-golem.glb` (Quaternius, CC0). Тело грифона взято из собственной модели `units/griffin.glb` (RUNE SIEGE, CC0). Браузерная версия использует прежние модели.

## Рунный обелиск Godot

- `godot/art/obelisk.glb` — своя модель проекта (Claude, 2026-12-17), RUNE SIEGE, CC0.
  Строится скриптом `tools/blender/obelisk.py` (исходник `tools/blender/obelisk.blend`).

## Шрифт

- **Rubik** (The Rubik Project Authors) — SIL Open Font License 1.1, Google Fonts.
  Файл и лицензия: `godot/ui/fonts/Rubik.ttf`, `godot/ui/fonts/OFL.txt`.
