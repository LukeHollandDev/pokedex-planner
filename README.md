# DexPlan

A Pokédex completion planner: track your living dex across every Pokémon game,
find out **where to catch what and in which game**, and generate the **perfect
box layout** for your storage.

**Live:** https://lukehollanddev.github.io/pokedex-planner/

## Features

- **Tracker** — check off Pokémon per game or per regional Pokédex (35 dexes,
  National included). Filter by "obtainable in game" to focus on what your
  cartridge can actually give you. Progress saved locally in your browser,
  with JSON export/import.
- **Acquisition guide** — every Pokémon's detail page shows where to find it:
  wild encounter tables for Gen 1–8 games (location, method, levels,
  conditions) and structured Gen 9 locations for Scarlet/Violet, both DLCs,
  Legends: Z-A and the Mega Dimension DLC — including fixed encounters,
  Tera raid star levels, version notes and spawn biomes.
- **Box Planner** — turn your caught set (or a full target dex) into a
  box-by-box layout: sortable by National number, evolution family or type,
  color-coded by debut generation, with printable output and CSV export.

## Data

| Source | Used for |
|---|---|
| [cristobalmitchell/pokedex](https://github.com/cristobalmitchell/pokedex) | species, forms, evolutions, Gen 1–8 wild encounters (117k rows), regional dex numbers |
| [PokéAPI sprites](https://github.com/PokeAPI/sprites) | artwork (hotlinked) |
| [Serebii](https://www.serebii.net) | Gen 9 location sections, scraped politely (~0.7s/page, cached) |

Pokémon and all related names are trademarks of Nintendo, Game Freak and
Creatures Inc. This is an unofficial fan project.

## Development

The site is a zero-build static app (`web/`). Data is produced by the pipeline
in `pipeline/`:

```sh
python3 pipeline/build_species.py     # species/dexes/games from CSVs
python3 pipeline/build_encounters.py  # per-species encounter files
python3 pipeline/scrape_gen9.py       # Serebii Gen 9 scraper (cached, resumable)
sh pipeline/assemble.sh               # copy data into web/data/
cd web && python3 -m http.server      # local preview
```

Raw downloads live in `data/raw/` (gitignored); built data in `data/out/`
and `web/data/` is committed so Pages needs no build step.

Deploy: push to `main`; GitHub Actions uploads `web/` to Pages.