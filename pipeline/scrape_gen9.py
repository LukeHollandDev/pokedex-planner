#!/usr/bin/env python3
"""Scrape Serebii for Gen 9 location data.

Sources:
  - Regional dex listing pages  -> slug + national number per species
    (Paldea, Kitakami, Blueberry, Hisui, Z-A available list)
  - /pokedex-sv/<slug>/ pages   -> structured "Locations" section covering
    Scarlet, Violet, Teal Mask, Indigo Disk, Legends: Z-A, Mega Dimension.

Output: out/gen9.json
"""
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import RAW, OUT, fetch, html_to_text

LIST_PAGES = {
    'paldea': 'https://www.serebii.net/scarletviolet/paldeapokedex.shtml',
    'kitakami': 'https://www.serebii.net/scarletviolet/kitakamipokedex.shtml',
    'blueberry': 'https://www.serebii.net/scarletviolet/blueberrypokedex.shtml',
    'hisui': 'https://www.serebii.net/legendsarceus/hisuipokedex.shtml',
    'za': 'https://www.serebii.net/legendsz-a/availablepokemon.shtml',
}

ROW_RE = re.compile(
    r'#(\d{3}).*?/pokedex-(s(?:v|wsh))/([a-z0-9-]+)/.*?'
    r'<img src="[^"]*/(?:small/|icon/)?(\d{3})(?:-([a-z0-9]+))?\.png',
    re.S)

CONTAINERS = {
    'The Teal Mask': 'teal_mask',
    'The Indigo Disk': 'indigo_disk',
    'Legends: Z-A Mega Dimension': 'hyperspace',
    'Legends: Z-A': 'za',
    'Legends: Arceus': 'pla',
}
# longest first so "Legends: Z-A Mega Dimension" wins over "Legends: Z-A"
LABELS = sorted(list(CONTAINERS.keys()) + ['Scarlet', 'Violet',
                                           'Wild Spawn Biomes'],
                key=len, reverse=True)
REGIONS = ('Paldea', 'Kitakami', 'Blueberry', 'Lumiose', 'Hyperspace')


def parse_listing(html):
    out = []
    for m in ROW_RE.finditer(html):
        dex_num, site, slug, national, suffix = m.groups()
        out.append((int(dex_num), site, slug, int(national), suffix))
    return out


def find_labels(text):
    """Single pass: find all section labels, longest-match-first."""
    positions = []
    i = 0
    while i < len(text):
        for label in LABELS:
            if text.startswith(label, i):
                positions.append((i, label))
                i += len(label)
                break
        else:
            i += 1
    return positions


def split_sections(text):
    stop = text.find('Flavor Text')
    if stop > 0:
        text = text[:stop]
    positions = find_labels(text)
    sections = {}
    container = None
    for idx, (pos, label) in enumerate(positions):
        end = positions[idx + 1][0] if idx + 1 < len(positions) else len(text)
        content = text[pos + len(label):end].strip(' |,')
        if label in CONTAINERS:
            container = CONTAINERS[label]
            sections.setdefault(container, {'areas': [], 'fixed': [],
                                            'raids': [], 'notes': []})
            if content:
                parsed = parse_content(content)
                for k in parsed:
                    sections[container][k].extend(parsed[k])
        elif label in ('Scarlet', 'Violet'):
            base = CONTAINERS.get(container, '') if container else ''
            # top-level sections come before any container; container sub-labels
            key = f'{container}_{label.lower()}' if container else label.lower()
            sections[key] = content
        elif label == 'Wild Spawn Biomes':
            # region name may precede the label
            region = ''
            before = text[max(0, pos - 15):pos]
            for r in REGIONS:
                if before.rstrip().endswith(r):
                    region = r.lower()
            key = f'biomes_{region}' if region else 'biomes'
            sections[key] = content
    return sections


def clean_tail(s):
    """Strip trailing junk tokens (Details/Map/region names) until stable."""
    prev = None
    while prev != s:
        prev = s
        s = re.sub(r'\s+(Details|Map|Paldea|Kitakami|Blueberry)$', '', s.strip())
    return s.strip()


def parse_content(raw):
    result = {'areas': [], 'fixed': [], 'raids': [], 'notes': []}
    for star in re.findall(r'(\d+) Star Raid Battles?', raw):
        result['raids'].append(f'{star}-Star')
    chunks, depth, cur = [], 0, ''
    i = 0
    while i < len(raw):
        ch = raw[i]
        if ch == '(':
            depth += 1
        elif ch == ')':
            depth -= 1
        elif depth == 0 and (ch == ',' or ch == '|'):
            chunks.append(cur.strip())
            cur = ''
            i += 1
            continue
        cur += ch
        i += 1
    if cur.strip():
        chunks.append(cur.strip())

    mode = 'areas'
    for chunk in chunks:
        c = chunk.strip(' |')
        if not c:
            continue
        low = c.lower()
        if low in ('map', 'details') or re.match(r'^\d+ star raid battles', low):
            continue
        if low.startswith('tera raid battles'):
            mode = 'raids'
            continue
        if low.startswith('fixed'):
            mode = 'fixed'
            c = c[5:].strip(' :')
            if not c:
                continue
        if low in ('trade from', 'gift from'):
            result['notes'].append(f'{c.strip().title()} the other version')
            continue
        if low.startswith('trade from') or low.startswith('gift from') \
                or 'titan' in low or 'stakes' in low or low.startswith('special'):
            result['notes'].append(clean_tail(c))
            continue
        m = re.match(r'^(.*?)(\([^)]*\))?\s*$', c)
        name = (m.group(1) or '').strip() if m else c
        note = m.group(2) if m else ''
        if not name:
            continue
        # trailing junk from <br>-less markup
        name = clean_tail(name)
        if not name:
            continue
        entry = {'name': name}
        if note:
            entry['note'] = note.strip('()')
        result[mode].append(entry)
    return result


def parse_locations_page(html):
    i = html.find('Locations')
    if i < 0:
        return None
    j = html.find('<h2', i + 5)
    seg = html[i:j if j > 0 else i + 20000]
    text = html_to_text(seg)
    text = text.replace('Locations - In-Depth Details', '', 1).strip()
    sections = split_sections(text)
    out = {}
    for key, val in sections.items():
        if key.startswith('biomes'):
            out[key] = clean_tail(val)
        elif isinstance(val, dict):
            # container placeholder with no parsed sub-content
            if val['areas'] or val['fixed'] or val['raids'] or val['notes']:
                out[key] = val
        else:
            out[key] = parse_content(val)
    return out


def main():
    slugs = {}    # national -> slug
    sites = {}    # national -> 'sv' | 'swsh'
    dex_members = {name: [] for name in LIST_PAGES}
    for name, url in LIST_PAGES.items():
        html = fetch(url, cache_key=f'list_{name}.html', delay=1.0)
        rows = parse_listing(html)
        for dex_num, site, slug, national, suffix in rows:
            dex_members[name].append(national)
            nat = str(national)
            if nat not in slugs or (site == 'sv' and sites.get(nat) != 'sv'):
                slugs[nat] = slug
                sites[nat] = site
        print(f'{name}: {len(rows)} entries')

    locations = {}
    todo = {}
    for nat, slug in slugs.items():
        todo.setdefault((sites.get(nat, 'sv'), slug), nat)
    print(f'scraping {len(todo)} species pages...')
    for i, ((site, slug), nat) in enumerate(sorted(todo.items(), key=lambda x: x[1])):
        url = f'https://www.serebii.net/pokedex-{site}/{slug}/'
        try:
            html = fetch(url, cache_key=f'{site}_{slug}.html', delay=0.7)
        except Exception as e:
            print(f'  FAIL {slug}: {e}')
            continue
        locs = parse_locations_page(html)
        if locs is None:
            print(f'  no locations section: {slug}')
            continue
        locations[nat] = locs
        if (i + 1) % 100 == 0:
            print(f'  {i + 1}/{len(todo)}')

    out = {
        'slugs': slugs,
        'sites': sites,
        'dex_members': {k: sorted(set(str(x) for x in v)) for k, v in dex_members.items()},
        'locations': locations,
    }
    with open(os.path.join(OUT, 'gen9.json'), 'w') as f:
        json.dump(out, f, separators=(',', ':'))
    print(f'done: {len(locations)} species with location data')


if __name__ == '__main__':
    main()