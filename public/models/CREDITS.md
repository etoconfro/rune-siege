# Авторы моделей

Все модели — CC0 (общественное достояние). Указывать авторов не обязательно, но мы указываем.

| Папка / файл                                 | Источник                                                                                                             | Автор                                                        | Лицензия |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | -------- |
| `units/knight.glb`, `units/rogue_hooded.glb` | [KayKit Character Pack: Adventurers 1.0](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0) | Kay Lousberg, [kaylousberg.com](https://www.kaylousberg.com) | CC0      |
| Башни и руины в `buildings/`, `decor/`       | [KayKit Medieval Hexagon Pack 1.0](https://github.com/KayKit-Game-Assets/KayKit-Medieval-Hexagon-Pack-1.0)           | Kay Lousberg, [kaylousberg.com](https://www.kaylousberg.com) | CC0      |
| `units/rat.glb`                              | [Rat на poly.pizza](https://poly.pizza/m/iltq5bVNaV)                                                                 | Quaternius, [quaternius.com](https://quaternius.com)         | CC0      |
| `units/stone-golem.glb`                      | [Stan - The Golem](https://shyr.itch.io/stan-the-golem)                                                              | Shyr                                                         | CC0      |
| `buildings/neutral/statue_obelisk.glb`       | [Nature Kit 2.1](https://kenney.nl/assets/nature-kit)                                                                | Kenney                                                       | CC0      |

Тексты лицензий лежат рядом в `LICENSE-KayKit-*.txt`, `LICENSE-Shyr-Stan.txt` и `LICENSE-Kenney-Nature.txt`.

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
- `stone-golem.glb` — Каменный голем. [Исходная копия FBX](https://github.com/koliruslik/RollForHonor/blob/3b1f06a59e99a6986eacb439f2693af301a6a23f/godot/ThirdParty/Stan/Stan.fbx).
  При переводе в GLB объединили части тела и уменьшили текстуры до общего атласа.
  Оставили `Idle`, `Walk`, `Earthquake` (атака), `Death`, поправили высоту над землёй.
- `statue_obelisk.glb` — Рунный обелиск. [Копия из набора с лицензией](https://github.com/jonathaneeckhout/pirate-zombies/tree/f68d6d2724a63773bf9fee93898238b0ed205659/assets/Nature%20Kit%20%282.1%29).
  В игре у основания цвет команды, на лицевой грани золотая метка.

Для грифона пока нет подходящей анимированной модели CC0.
