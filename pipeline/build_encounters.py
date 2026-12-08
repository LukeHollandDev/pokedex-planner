#!/usr/bin/env python3
"""Build per-species encounter files for Gen 1-8 games from encounters.csv.

Output:
  out/enc/<national>.json  -> {"<Game>": [ {loc, area, method, min, max, cond}, ... ]}
  out/availability.json    -> {"<national>": {"games": ["Red", ...]}}
"""
import csv
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import RAW, OUT

ENC_DIR = os.path.join(OUT, 'enc')


def main():
    os.makedirs(ENC_DIR, exist_ok=True)
    # game display names as they appear in encounters.csv
    per_species = {}
    seen = set()
    with open(os.path.join(RAW, 'encounters.csv')) as f:
        for row in csv.DictReader(f):
            n = int(row['national_number'])
            game = row['game']
            key = (n, game, row['location'], row['area'], row['method'],
                   row['min_level'], row['max_level'], row['conditions'])
            if key in seen:
                continue
            seen.add(key)
            entry = {'loc': row['location']}
            if row['area']:
                entry['area'] = row['area']
            if row['method']:
                entry['method'] = row['method']
            if row['min_level'] or row['max_level']:
                entry['lv'] = ([int(row['min_level'])] if row['min_level'] == row['max_level']
                               else [int(x) for x in [row['min_level'], row['max_level']] if x])
            if row['conditions']:
                entry['cond'] = row['conditions']
            if row['rarity']:
                entry['r'] = int(row['rarity'])
            per_species.setdefault(n, {}).setdefault(game, []).append(entry)

    availability = {}
    for n, games in per_species.items():
        availability[str(n)] = {'games': sorted(games.keys())}
        with open(os.path.join(ENC_DIR, f'{n}.json'), 'w') as f:
            json.dump(games, f, separators=(',', ':'))

    with open(os.path.join(OUT, 'availability.json'), 'w') as f:
        json.dump(availability, f, separators=(',', ':'))

    total = sum(len(v) for g in per_species.values() for v in g.values())
    print(f'species with encounters: {len(per_species)}, rows kept: {total}')


if __name__ == '__main__':
    main()