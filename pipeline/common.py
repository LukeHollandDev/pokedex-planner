"""Shared helpers for the pokedex-planner pipeline."""
import hashlib
import os
import re
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'data', 'raw')
OUT = os.path.join(ROOT, 'data', 'out')
CACHE = os.path.join(RAW, 'serebii_cache')

USER_AGENT = ('pokedex-planner/0.1 (personal project; '
              '+https://github.com/LukeHollandDev/pokedex-planner) python-urllib')

os.makedirs(CACHE, exist_ok=True)
os.makedirs(OUT, exist_ok=True)


def fetch(url, cache_key=None, delay=0.8, retries=3):
    """Fetch a URL with a polite delay, caching results on disk."""
    if cache_key:
        path = os.path.join(CACHE, cache_key)
        if os.path.exists(path):
            with open(path, encoding='utf-8', errors='replace') as f:
                return f.read()
    time.sleep(delay)
    req = urllib.request.Request(url, headers={'User-Agent': USER_AGENT,
                                               'Accept': 'text/html'})
    for attempt in range(retries):
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                data = resp.read().decode('windows-1252', errors='replace')
            if '404 Error' in data[:2000]:
                raise RuntimeError(f'404 for {url}')
            break
        except Exception as e:
            if attempt == retries - 1:
                raise
            time.sleep(2 * (attempt + 1))
    if cache_key:
        with open(os.path.join(CACHE, cache_key), 'w', encoding='utf-8') as f:
            f.write(data)
    return data


def html_to_text(html):
    """Strip tags and unescape entities."""
    import html as h
    html = re.sub(r'<br\s*/?>', ' | ', html)
    text = re.sub(r'<[^>]+>', ' ', html)
    text = h.unescape(text)
    text = text.replace('\u00a0', ' ')
    return re.sub(r'\s+', ' ', text).strip()


def norm_name(name):
    """Normalize a Pokemon name for matching across sources."""
    n = name.lower()
    n = n.replace('\u2019', "'").replace('\u00a0', ' ')
    n = re.sub(r"['\u00af`^.:\-–\s]", '', n)
    n = n.replace('♀', 'f').replace('♂', 'm')
    return n


def sprite_url(national):
    return (f'https://raw.githubusercontent.com/PokeAPI/sprites/master/'
            f'sprites/pokemon/other/official-artwork/{national}.png')


def icon_url(national):
    return (f'https://raw.githubusercontent.com/PokeAPI/sprites/master/'
            f'sprites/pokemon/{national}.png')


def slug_for(url_path):
    m = re.search(r'/pokedex-sv/([a-z0-9-]+)/?$', url_path)
    return m.group(1) if m else None