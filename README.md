# Old Dragon 2: SRD

The Old Dragon 2nd Edition system for Gravewright VTT, built from the game's System Reference Document. **0.1.0 Alpha**.

[Português brasileiro](README.pt-BR.md) · [Download ZIP](https://github.com/Gravewright/old-dragon-2a-srd/releases/tag/v0.1.0) · [Release notes](docs/releases/0.1.0.md) · [Report an issue](https://github.com/Gravewright/old-dragon-2a-srd/issues)

One package brings character, monster and item sheets, the SRD compendiums, character creation, combat order and the rolls of the game.

This is compatible material. It is neither official nor endorsed by Old Dragon Editora. It carries no Old Dragon logo and no image, description or setting text from the books.

## Requirements

| Component | Version |
| --- | --- |
| [Gravewright VTT](https://github.com/Gravewright/gravewright/releases) | **0.6.0 or newer** |
| [Translator](https://github.com/Gravewright/translator), for an interface in Portuguese or Spanish | **0.1.8 or newer** |

The interface is in English, Portuguese and Spanish. The rules data is in Portuguese, the language of the SRD.

## Install

1. Download the ZIP from the [release](https://github.com/Gravewright/old-dragon-2a-srd/releases/tag/v0.1.0) and check its SHA-256.
2. The host owner opens **Systems → Install system → Install from ZIP**.
3. Create a table with **Old Dragon 2: SRD**.
4. For Portuguese or Spanish, turn on Translator in the table. Each user chooses the language in **Settings → Preferences**.

## Content

| Compendium | Records |
| --- | --- |
| Races, classes and specializations | 6, 4 and 16 |
| Weapons and ammunition, armor, gear | 28, 7 and 65 |
| Magic items | 105 |
| Spells | 151 |
| Monsters and people | 202 and 55 |

The SRD goes up to level 10, and so do the classes.

## Characters

- **Create character** goes through attributes, race, class, specialization, choices, spells and equipment. The attribute styles of the SRD and typed values are available.
- **Level up** opens when the XP is enough. It rolls the hit die once and shows what the level brings.
- **Settings → Preferences → Old Dragon 2: SRD** has one checkbox for the SRD, one for each installed content module and one for the table's own compendiums. Every marked book is used together in creation, level up and search.
- Favorites come first on the main tab. **Edit mode** shows fields and adjustments. **Read**, in the **⋮** menu of a line, shows the full rule.
- **New day** gives back hit points, daily uses and memorized spells.

## Money and travel

- Merchants, chests and drops of the table change the character sheet. Prices are those of the SRD. Magic items have no price there, so the GM sets it.
- Travel starts with movement 9 per day and the terrain costs of table 6.12 of the SRD. The GM changes them in the map, for a group with another movement, a trail or a road.

## Combat

- **Initiative:** 1d20 under Dexterity or Wisdom, whichever is higher. Whoever succeeds acts before the monsters, and whoever fails acts after them.
- **Attacks and damage:** difficulty, critical hits, fumbles, sneak attack and ammunition. The GM sees the result against the target's AC.
- **Saves:** the damage window rolls JPD, JPC or JPS for each target and halves the damage when the rule says so.
- **Areas:** a spell with a radius is aimed on the map by mouse, touch or keyboard, and whoever is inside comes marked in the damage window.
- **0 hit points:** the character agonizes and tests at the end of each round. The skull appears on the token only when the character dies.
- Traps, Stealth and Pick pockets start as rolls for the GM. The VTT also shows a private roll to whoever made it, so the GM makes it from the character's sheet to keep the result secret.

## Development

```sh
node --test tests/*.test.mjs
python3 scripts/build.py
python3 scripts/validate_package.py
```

`scripts/import_srd.py` rebuilds the compendiums from the chapters of the SRD in Markdown. The browser tests in `tests/e2e` need a Gravewright checkout and Playwright; `review_server.py` serves a disposable table for them.

## License

The code is under MIT. The rules data is under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), with no added restriction. See [LICENSE.md](LICENSE.md) and [NOTICE.md](NOTICE.md).

> Old Dragon 2ª Edição © 2023 da Old Dragon Editora está licenciado sob CC BY-SA 4.0 e é uma criação de Antonio Sá Neto, Dan Ramos e Fabiano Neme baseado nos originais de Gary Gygax e Dave Arneson.
