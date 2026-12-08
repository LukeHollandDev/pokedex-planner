#!/usr/bin/env python3
"""Build species.json, dexes.json and games.json from the raw CSVs."""
import csv
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import RAW, OUT, sprite_url, icon_url


GENS = {'I': 1, 'II': 2, 'III': 3, 'IV': 4, 'V': 5, 'VI': 6, 'VII': 7, 'VIII': 8, 'IX': 9}


def main():
    # ---- species (pokemon.csv is UTF-16, tab separated) ----
    species = {}
    with open(os.path.join(RAW, 'pokemon.csv'), encoding='utf-16') as f:
        for row in csv.DictReader(f, delimiter='\t'):
            n = int(row['national_number'])
            species[n] = {
                'n': n,
                'name': row['english_name'],
                'gen': GENS.get(row['gen'].strip(), 0),
                'types': [t for t in [row['primary_type'], row['secondary_type']] if t],
                'legendary': row['is_legendary'] == '1',
                'mythical': row['is_mythical'] == '1',
                'color': row['color'],
                'height': row['height_m'],
                'weight': row['weight_kg'],
                'capture_rate': row['capture_rate'],
                'stats': {
                    'hp': int(row['hp']), 'atk': int(row['attack']),
                    'def': int(row['defense']), 'spa': int(row['sp_attack']),
                    'spd': int(row['sp_defense']), 'spe': int(row['speed']),
                },
                'sprite': sprite_url(n),
                'icon': icon_url(n),
            }

    # ---- forms ----
    forms = {}
    with open(os.path.join(RAW, 'pokemon_forms.csv')) as f:
        for row in csv.DictReader(f):
            cat = row['form_category']
            if cat == 'default' and row['is_default_form'] == '1':
                continue
            n = int(row['national_number'])
            forms.setdefault(n, []).append({
                'name': row['display_name'],
                'category': cat,
                'types': [t for t in [row['primary_type'], row['secondary_type']] if t],
                'region': row['region'] or None,
            })
    for n, fl in forms.items():
        species[n]['forms'] = fl

    # ---- evolutions ----
    evo_out = {}
    with open(os.path.join(RAW, 'evolutions.csv')) as f:
        for row in csv.DictReader(f):
            if row['from_national_number'] and row['to_national_number']:
                frm, to = int(row['from_national_number']), int(row['to_national_number'])
                cond = row['condition'] or row['trigger']
                if row['games']:
                    cond = f"{cond}"
                evo_out.setdefault(frm, []).append({'to': to, 'how': cond})
                evo_out.setdefault(to, []).append({'from': frm, 'how': cond})
    for n, el in evo_out.items():
        species[n]['evo'] = el

    with open(os.path.join(OUT, 'species.json'), 'w') as f:
        json.dump(species, f, separators=(',', ':'))

    # ---- dexes ----
    dexes = {}
    with open(os.path.join(RAW, 'pokedex_numbers.csv')) as f:
        for row in csv.DictReader(f):
            d = dexes.setdefault(row['pokedex_identifier'],
                                 {'name': row['pokedex_identifier'].replace('-', ' ').title(),
                                  'region': row['region'], 'entries': []})
            d['entries'].append({'num': int(row['number']),
                                 'n': int(row['national_number'])})
    for d in dexes.values():
        d['entries'].sort(key=lambda e: e['num'])
    with open(os.path.join(OUT, 'dexes.json'), 'w') as f:
        json.dump(dexes, f, separators=(',', ':'))

    # ---- games (from version_groups lookup) ----
    games = []
    with open(os.path.join(RAW, 'version_groups.csv')) as f:
        for row in csv.DictReader(f):
            games.append({'id': row['version_group'],
                          'name': row['version_group'],
                          'display': row['games'],
                          'gen': row['generation']})
    with open(os.path.join(OUT, 'games.json'), 'w') as f:
        json.dump(games, f, separators=(',', ':'))

    print(f'species: {len(species)}, dexes: {len(dexes)}, games: {len(games)}')


if __name__ == '__main__':
    main()