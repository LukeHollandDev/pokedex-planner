// DexPlan — Pokédex completion planner
const $ = (s) => document.querySelector(s);

const state = {
  species: {},      // national -> species
  dexes: {},        // dex id -> dex
  availability: {}, // national -> {games:[...]}
  gen9: null,       // gen9.json
  caught: new Set(JSON.parse(localStorage.getItem('dexplan-caught') || '[]')),
  encCache: {},     // national -> encounters
};

const GEN9_GAMES = {
  scarlet: 'Scarlet', violet: 'Violet',
  teal_mask_scarlet: 'The Teal Mask (S)', teal_mask_violet: 'The Teal Mask (V)',
  indigo_disk_scarlet: 'The Indigo Disk (S)', indigo_disk_violet: 'The Indigo Disk (V)',
  za: 'Legends: Z-A', hyperspace: 'Mega Dimension', pla: 'Legends: Arceus',
};
const GEN_COLORS = {
  1: '#ee5350', 2: '#f5a623', 3: '#4d90d5', 4: '#90c12c', 5: '#5d68e3',
  6: '#ec8fe6', 7: '#4d90d5', 8: '#c7b78b', 9: '#ee5350',
};

// ---------- persistence ----------
function saveCaught() {
  localStorage.setItem('dexplan-caught', JSON.stringify([...state.caught]));
}

// ---------- data loading ----------
async function loadJSON(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`failed to load ${path}`);
  return r.json();
}

async function initData() {
  const [species, dexes, availability] = await Promise.all([
    loadJSON('data/species.json'),
    loadJSON('data/dexes.json'),
    loadJSON('data/availability.json'),
  ]);
  state.species = species;
  state.dexes = dexes;
  state.availability = availability;
  try { state.gen9 = await loadJSON('data/gen9.json'); } catch { state.gen9 = null; }
}

// ---------- game / dex selectors ----------
function allGames() {
  const games = new Set();
  for (const a of Object.values(state.availability))
    for (const g of a.games || []) games.add(g);
  if (state.gen9) {
    for (const key of Object.keys(GEN9_GAMES)) games.add(GEN9_GAMES[key]);
    for (const nat of state.gen9.dex_members?.hisui || []) games.add('Legends: Arceus');
  }
  return [...games].sort();
}

function obtainableIn(nat, game) {
  const a = state.availability[nat];
  if (a?.games?.includes(game)) return true;
  if (!state.gen9) return false;
  const loc = state.gen9.locations?.[nat];
  if (!loc) return false;
  const g = game.toLowerCase();
  if (g === 'scarlet' && (loc.scarlet || loc.teal_mask_scarlet || loc.indigo_disk_scarlet)) return true;
  if (g === 'violet' && (loc.violet || loc.teal_mask_violet || loc.indigo_disk_violet)) return true;
  if (g.startsWith('the teal mask') && (loc.teal_mask_scarlet || loc.teal_mask_violet)) return true;
  if (g.startsWith('the indigo disk') && (loc.indigo_disk_scarlet || loc.indigo_disk_violet)) return true;
  if (g === 'legends: z-a' && (loc.za || loc.hyperspace)) return true;
  if (g === 'mega dimension' && loc.hyperspace) return true;
  if (g === 'legends: arceus' && state.gen9.dex_members?.hisui?.includes(String(nat))) return true;
  return false;
}

function currentDexEntries() {
  const dexId = $('#sel-dex').value;
  if (dexId === 'national') {
    return Object.keys(state.species).map(Number).sort((a, b) => a - b)
      .map((n) => ({ num: n, n }));
  }
  return state.dexes[dexId]?.entries || [];
}

// ---------- tracker grid ----------
function renderGrid() {
  const grid = $('#grid');
  const q = $('#inp-search').value.trim().toLowerCase();
  const missingOnly = $('#chk-missing').checked;
  const obtainableOnly = $('#chk-obtainable').checked;
  const game = $('#sel-game').value;

  let entries = currentDexEntries();
  if (obtainableOnly && game) {
    entries = entries.filter((e) => obtainableIn(e.n, game));
  } else if (obtainableOnly) {
    // no game selected: keep only species obtainable anywhere in gen 9 or with enc data
    entries = entries.filter((e) => state.availability[e.n]?.games?.length || state.gen9?.locations?.[e.n]);
  }
  if (missingOnly) entries = entries.filter((e) => !state.caught.has(e.n));
  if (q) {
    entries = entries.filter((e) => {
      const s = state.species[e.n];
      return s && (s.name.toLowerCase().includes(q) || String(e.n) === q || String(e.num) === q);
    });
  }

  const frag = document.createDocumentFragment();
  for (const e of entries) {
    const s = state.species[e.n];
    if (!s) continue;
    const card = document.createElement('div');
    card.className = 'card' + (state.caught.has(e.n) ? ' caught' : '');
    const badge = s.legendary || s.mythical ? '<span class="badge">★</span>' : '';
    card.innerHTML = `${badge}
      <img src="${s.icon}" alt="" loading="lazy">
      <div class="num">#${String(e.n).padStart(4, '0')}${e.num !== e.n ? ' · ' + e.num : ''}</div>
      <div class="name">${s.name}</div>
      <div class="type-chips">${s.types.map((t) => `<span class="type-chip t-${t}">${t}</span>`).join('')}</div>`;
    card.addEventListener('click', () => openDetail(e.n));
    frag.appendChild(card);
  }
  grid.innerHTML = '';
  grid.appendChild(frag);
  updateProgress();
}

function updateProgress() {
  const entries = currentDexEntries();
  const caught = entries.filter((e) => state.caught.has(e.n)).length;
  const pct = entries.length ? (caught / entries.length) * 100 : 0;
  $('#progress-fill').style.width = pct + '%';
  $('#progress-text').textContent = `${caught} / ${entries.length} caught (${pct.toFixed(1)}%)`;
}

// ---------- detail modal ----------
async function getEncounters(nat) {
  if (state.encCache[nat]) return state.encCache[nat];
  try {
    state.encCache[nat] = await loadJSON(`data/enc/${nat}.json`);
  } catch {
    state.encCache[nat] = null;
  }
  return state.encCache[nat];
}

function locSection(title, loc, extraClass = '') {
  if (!loc) return '';
  const areas = (loc.areas || []).map((a) =>
    `<li>${a.name}${a.note ? ` <span class="loc-meta">(${a.note})</span>` : ''}</li>`).join('');
  const fixed = (loc.fixed || []).map((a) => `<li>${a.name} <span class="loc-meta">(fixed encounter)</span></li>`).join('');
  const raids = (loc.raids || []).length ? `<div class="loc-meta">Tera raids: ${loc.raids.join(', ')}</div>` : '';
  const notes = (loc.notes || []).map((n) => `<div class="loc-meta">${n}</div>`).join('');
  if (!areas && !fixed && !raids && !notes) return '';
  return `<div class="loc-game ${extraClass}"><h4>${title}</h4>
    <ul class="loc-list">${areas}${fixed}</ul>${raids}${notes}</div>`;
}

async function openDetail(nat) {
  const s = state.species[nat];
  if (!s) return;
  const enc = await getEncounters(nat);
  const g9 = state.gen9?.locations?.[nat];

  // evolution chain
  let evoHtml = '';
  if (s.evo?.length) {
    const steps = [];
    const from = s.evo.filter((e) => e.from).map((e) => state.species[e.from]?.name).filter(Boolean);
    const to = s.evo.filter((e) => e.to).map((e) => {
      const t = state.species[e.to];
      const how = e.how ? ` <span class="evo-arrow">→ ${e.how}</span>` : '';
      return t ? `<span class="evo-step">${t.name}${how}</span>` : '';
    });
    evoHtml = `<div class="detail-section"><h3>Evolution</h3><div class="evo-row">
      ${from.map((f) => `<span class="evo-step">${f}</span><span class="evo-arrow">→</span>`).join('')}
      <span class="evo-step" style="border:1px solid var(--accent)">${s.name}</span>
      ${to.join('')}</div></div>`;
  }

  // forms
  let formsHtml = '';
  if (s.forms?.length) {
    formsHtml = `<div class="detail-section"><h3>Forms</h3><div class="evo-row">${
      s.forms.map((f) => `<span class="evo-step">${f.name}${f.region ? ` <span class="loc-meta">(${f.region})</span>` : ''}</span>`).join('')
    }</div></div>`;
  }

  // gen 9 locations
  let g9Html = '';
  if (g9) {
    const parts = [];
    for (const [key, title] of Object.entries(GEN9_GAMES)) {
      if (key === 'pla' && !state.gen9.dex_members?.hisui?.includes(String(nat))) continue;
      const sec = locSection(title, g9[key]);
      if (sec) parts.push(sec);
    }
    const biomes = Object.entries(g9).filter(([k]) => k.startsWith('biomes'))
      .map(([k, v]) => `<div class="loc-meta">Spawn biome (${k.replace('biomes_', '') || 'paldea'}): ${v}</div>`).join('');
    if (parts.length) {
      g9Html = `<div class="detail-section"><h3>Where to find it — Gen 9</h3>${parts.join('')}${biomes}</div>`;
    }
  }

  // gen 1-8 encounters
  let encHtml = '';
  if (enc) {
    const games = Object.keys(enc).sort();
    const blocks = games.slice(0, 40).map((g) => {
      const rows = enc[g].slice(0, 12).map((e) => {
        const lv = e.lv ? ` <span class="loc-meta">Lv. ${Array.isArray(e.lv) ? e.lv.join('–') : e.lv}</span>` : '';
        const m = e.method ? ` <span class="loc-meta">· ${e.method}</span>` : '';
        const c = e.cond ? ` <span class="loc-meta">· ${e.cond}</span>` : '';
        return `<li>${e.loc}${e.area ? `, ${e.area}` : ''}${lv}${m}${c}</li>`;
      }).join('');
      const more = enc[g].length > 12 ? `<div class="loc-meta">…and ${enc[g].length - 12} more spots</div>` : '';
      return `<div class="loc-game"><h4>${g}</h4><ul class="loc-list">${rows}</ul>${more}</div>`;
    }).join('');
    encHtml = `<div class="detail-section"><h3>Where to find it — earlier games</h3>${blocks || '<div class="loc-meta">No wild encounter data.</div>'}</div>`;
  }

  const caught = state.caught.has(nat);
  const slug = state.gen9?.slugs?.[nat];
  const site = state.gen9?.sites?.[nat] || 'sv';
  const serebii = slug ? `https://www.serebii.net/pokedex-${site}/${slug}/` : `https://www.serebii.net/pokemon/${s.name.toLowerCase().replace(/[^a-z0-9]+/g, '')}/`;
  const bulbapedia = `https://bulbapedia.bulbagarden.net/wiki/${encodeURIComponent(s.name.replace(/ /g, '_'))}_(Pok%C3%A9mon)`;

  $('#modal-body').innerHTML = `
    <div class="detail-head">
      <img src="${s.sprite}" alt="${s.name}">
      <div>
        <h2>${s.name}</h2>
        <div class="sub">#${String(nat).padStart(4, '0')} · Gen ${s.gen}
          ${s.legendary ? ' · Legendary' : ''}${s.mythical ? ' · Mythical' : ''}</div>
        <div class="type-chips" style="justify-content:flex-start;margin-top:6px">
          ${s.types.map((t) => `<span class="type-chip t-${t}">${t}</span>`).join('')}</div>
        <div class="stat-row" style="margin-top:8px">
          <span>HP <b>${s.stats.hp}</b></span><span>Atk <b>${s.stats.atk}</b></span>
          <span>Def <b>${s.stats.def}</b></span><span>SpA <b>${s.stats.spa}</b></span>
          <span>SpD <b>${s.stats.spd}</b></span><span>Spe <b>${s.stats.spe}</b></span>
        </div>
        <button class="caught-toggle ${caught ? 'on' : ''}" data-nat="${nat}">
          ${caught ? '✓ Caught' : 'Mark as caught'}</button>
      </div>
    </div>
    ${evoHtml}${formsHtml}${g9Html}${encHtml}
    <div class="detail-section links"><h3>More info</h3>
      <a href="${serebii}" target="_blank" rel="noopener">Serebii</a>
      <a href="${bulbapedia}" target="_blank" rel="noopener">Bulbapedia</a>
    </div>`;

  $('#modal').hidden = false;
  $('#modal-body').querySelector('.caught-toggle').addEventListener('click', (ev) => {
    const n = Number(ev.target.dataset.nat);
    if (state.caught.has(n)) state.caught.delete(n); else state.caught.add(n);
    saveCaught();
    ev.target.classList.toggle('on');
    ev.target.textContent = state.caught.has(n) ? '✓ Caught' : 'Mark as caught';
    renderGrid();
  });
}

// ---------- box planner ----------
function familyOrder(nat) {
  // crude family grouping: walk evolution links to find chain head
  const s = state.species[nat];
  if (!s?.evo) return nat;
  const froms = s.evo.filter((e) => e.from).map((e) => e.from);
  if (froms.length) return familyOrder(froms[0]);
  return nat;
}

function plannerList() {
  const src = $('#plan-source').value;
  let nats;
  if (src === 'caught') {
    nats = [...state.caught].map(Number);
  } else {
    const dexId = $('#plan-dex').value;
    nats = dexId === 'national'
      ? Object.keys(state.species).map(Number)
      : (state.dexes[dexId]?.entries || []).map((e) => e.n);
  }
  const sort = $('#plan-sort').value;
  if (sort === 'national') nats.sort((a, b) => a - b);
  else if (sort === 'family') {
    nats.sort((a, b) => {
      const fa = familyOrder(a), fb = familyOrder(b);
      return fa !== fb ? fa - fb : a - b;
    });
  } else {
    nats.sort((a, b) => {
      const ta = state.species[a]?.types?.[0] || '', tb = state.species[b]?.types?.[0] || '';
      return ta !== tb ? ta.localeCompare(tb) : a - b;
    });
  }
  return nats;
}

function renderPlanner() {
  const nats = plannerList();
  const size = Number($('#plan-size').value);
  const showNums = $('#plan-print-check').checked;
  const boxesEl = $('#boxes');
  boxesEl.innerHTML = '';

  const boxCount = Math.max(1, Math.ceil(nats.length / size));
  for (let b = 0; b < boxCount; b++) {
    const slice = nats.slice(b * size, (b + 1) * size);
    const first = state.species[slice[0]]?.n, last = state.species[slice[slice.length - 1]]?.n;
    const box = document.createElement('div');
    box.className = 'box';
    const label = slice.length
      ? `Box ${b + 1} <span class="box-count">#${String(first).padStart(4, '0')}–#${String(last).padStart(4, '0')} · ${slice.length}/${size}</span>`
      : `Box ${b + 1} <span class="box-count">empty</span>`;
    let slots = '';
    for (let i = 0; i < size; i++) {
      const nat = slice[i];
      if (nat === undefined) {
        slots += `<div class="slot empty">${showNums ? i + 1 : ''}</div>`;
        continue;
      }
      const s = state.species[nat];
      const color = GEN_COLORS[s.gen] || '#888';
      slots += `<div class="slot">
        ${showNums ? `<span class="slot-num">${b * size + i + 1}</span>` : ''}
        <span class="origin" style="background:${color}" title="Gen ${s.gen}"></span>
        <img src="${s.icon}" alt="" loading="lazy">
        <div class="slot-name">${s.name}</div>
      </div>`;
    }
    box.innerHTML = `<h3>${label}</h3><div class="box-grid">${slots}</div>`;
    boxesEl.appendChild(box);
  }

  // legend: origin gens present
  const gens = [...new Set(nats.map((n) => state.species[n]?.gen).filter(Boolean))].sort();
  $('#planner-legend').innerHTML = gens.map((g) =>
    `<span class="legend-item"><span class="legend-swatch" style="background:${GEN_COLORS[g]}"></span>Gen ${g} debut</span>`).join('')
    + `<span class="legend-item" style="margin-left:auto">${nats.length} Pokémon · ${boxCount} boxes</span>`;
}

function exportCSV() {
  const nats = plannerList();
  const size = Number($('#plan-size').value);
  let csv = 'box,slot,national,name,types,gen\n';
  nats.forEach((nat, i) => {
    const s = state.species[nat];
    csv += `${Math.floor(i / size) + 1},${(i % size) + 1},${nat},"${s.name}","${s.types.join('/')}",${s.gen}\n`;
  });
  const blob = new Blob([csv], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'dexplan-boxes.csv';
  a.click();
}

// ---------- export / import ----------
function exportState() {
  const blob = new Blob([JSON.stringify({ caught: [...state.caught] }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'dexplan-progress.json';
  a.click();
}

function importState(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (Array.isArray(data.caught)) {
        state.caught = new Set(data.caught.map(Number));
        saveCaught();
        renderGrid();
      }
    } catch { alert('Invalid progress file'); }
  };
  reader.readAsText(file);
}

// ---------- wiring ----------
function setupSelectors() {
  const games = ['', ...allGames()];
  $('#sel-game').innerHTML = games.map((g) =>
    `<option value="${g}">${g || '— any game —'}</option>`).join('');
  const dexIds = Object.keys(state.dexes).sort();
  const opts = ['<option value="national">National Pokédex</option>']
    .concat(dexIds.map((d) => `<option value="${d}">${state.dexes[d].name}</option>`));
  $('#sel-dex').innerHTML = opts.join('');
  $('#plan-dex').innerHTML = opts.join('');
}

function init() {
  // tabs
  $('#tab-tracker').addEventListener('click', () => switchTab('tracker'));
  $('#tab-planner').addEventListener('click', () => switchTab('planner'));

  $('#inp-search').addEventListener('input', renderGrid);
  $('#chk-missing').addEventListener('change', renderGrid);
  $('#chk-obtainable').addEventListener('change', renderGrid);
  $('#sel-game').addEventListener('change', renderGrid);
  $('#sel-dex').addEventListener('change', renderGrid);

  $('#plan-source').addEventListener('change', (e) => {
    $('#plan-dex-group').hidden = e.target.value !== 'target';
    renderPlanner();
  });
  for (const id of ['#plan-dex', '#plan-sort', '#plan-size', '#plan-print-check']) {
    $(id).addEventListener('change', renderPlanner);
  }
  $('#btn-csv').addEventListener('click', exportCSV);
  $('#btn-print').addEventListener('click', () => window.print());
  $('#btn-export').addEventListener('click', exportState);
  $('#btn-import').addEventListener('click', () => $('#import-file').click());
  $('#import-file').addEventListener('change', (e) => e.target.files[0] && importState(e.target.files[0]));

  $('#modal-close').addEventListener('click', () => $('#modal').hidden = true);
  $('.modal-backdrop').addEventListener('click', () => $('#modal').hidden = true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#modal').hidden = true; });
}

function switchTab(tab) {
  $('#tab-tracker').classList.toggle('active', tab === 'tracker');
  $('#tab-planner').classList.toggle('active', tab === 'planner');
  $('#view-tracker').hidden = tab !== 'tracker';
  $('#view-planner').hidden = tab !== 'planner';
  if (tab === 'planner') renderPlanner();
}

initData().then(() => {
  setupSelectors();
  init();
  renderGrid();
}).catch((e) => {
  document.body.innerHTML = `<p style="padding:40px">Failed to load data: ${e.message}</p>`;
});