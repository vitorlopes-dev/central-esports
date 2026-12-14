import { GAMES, DEFAULT_ENABLED, gameById } from './games.js';

// ---------------------------------------------------------------------------
// Configuração
// ---------------------------------------------------------------------------
const TZ = 'America/Sao_Paulo';
const DATA_URL = 'data/matches.json';
const PREFS_KEY = 'central-esports:prefs';
const REFRESH_MS = 5 * 60 * 1000;   // busca dados novos a cada 5 min
const TICK_MS = 60 * 1000;          // atualiza "em 20 min", "há 5 min" etc.
const STALE_MS = 2 * 3600 * 1000;   // avisa se a coleta parar por mais de 2 h
const SOURCE_NAMES = { pandascore: 'PandaScore', liquipedia: 'Liquipedia' };

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// ---------------------------------------------------------------------------
// Datas — tudo exibido no horário de Brasília
// ---------------------------------------------------------------------------
const fmtKey = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const fmtHour = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const fmtDayLong = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
const fmtDateTime = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

const dayKey = (d) => fmtKey.format(new Date(d));
const keyToDate = (key) => new Date(`${key}T12:00:00-03:00`);
const addDays = (key, n) => dayKey(keyToDate(key).getTime() + n * 864e5);

function dayLabel(key) {
  const today = dayKey(Date.now());
  const rel = { [today]: 'Hoje', [addDays(today, 1)]: 'Amanhã', [addDays(today, -1)]: 'Ontem' }[key];
  const long = fmtDayLong.format(keyToDate(key));
  return { title: rel || long.split(',')[0], sub: rel ? long : long.split(',').slice(1).join(',').trim() };
}

function relTime(ms) {
  const abs = Math.abs(ms);
  const min = Math.round(abs / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h < 24) return m && h < 6 ? `${h} h ${m} min` : `${h} h`;
  const d = Math.round(h / 24);
  return `${d} dia${d > 1 ? 's' : ''}`;
}

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// ---------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------
function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY));
    if (p && Array.isArray(p.games)) return { view: 'today', favs: [], ...p };
  } catch { /* preferências corrompidas: volta ao padrão */ }
  return { games: [...DEFAULT_ENABLED], favs: [], view: 'today' };
}
const savePrefs = () => localStorage.setItem(PREFS_KEY, JSON.stringify(state.prefs));

const state = {
  data: null,
  offline: false,
  loadError: null,
  prefs: loadPrefs(),
  filters: { games: new Set(), date: '', tournament: '', team: '', favsOnly: false },
};

// Informações de um jogo (do catálogo, ou genéricas para jogos novos vindos da fonte).
function gameInfo(id, fallbackName) {
  const g = gameById(id);
  if (g) return g;
  const name = fallbackName || id;
  return { id, name, short: name.slice(0, 4).toUpperCase(), color: '#8b93a7' };
}

function allGames() {
  const seen = new Map(GAMES.map((g) => [g.id, g]));
  for (const m of state.data?.matches || []) if (!seen.has(m.game)) seen.set(m.game, gameInfo(m.game, m.gameName));
  return [...seen.values()];
}

const isFav = (team) => state.prefs.favs.includes(norm(team.name));
const matchIsFav = (m) => m.teams.some(isFav);

// ---------------------------------------------------------------------------
// Dados
// ---------------------------------------------------------------------------
async function loadData({ manual = false } = {}) {
  const btn = $('#btn-refresh');
  btn.classList.add('spinning');
  try {
    const res = await fetch(DATA_URL, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.data = await res.json();
    state.offline = !navigator.onLine;
    state.loadError = null;
    if (manual) toast('Dados atualizados');
  } catch (err) {
    state.loadError = err;
    state.offline = !navigator.onLine;
    if (manual) toast('Não foi possível atualizar agora');
  } finally {
    btn.classList.remove('spinning');
    render();
  }
}

// ---------------------------------------------------------------------------
// Filtros
// ---------------------------------------------------------------------------
function baseMatches() {
  const enabled = new Set(state.prefs.games);
  const selected = state.filters.games;
  return (state.data?.matches || []).filter((m) => enabled.has(m.game) && (selected.size === 0 || selected.has(m.game)));
}

function applyFilters(list) {
  const { tournament, team, favsOnly } = state.filters;
  const q = norm(team);
  return list.filter((m) => {
    if (tournament && m.tournament !== tournament) return false;
    if (favsOnly && !matchIsFav(m)) return false;
    if (q && !m.teams.some((t) => norm(t.name).includes(q) || norm(t.acronym).includes(q))) return false;
    return true;
  });
}

function applyView(list) {
  const today = dayKey(Date.now());
  const { date } = state.filters;
  const byTimeAsc = (a, b) => new Date(a.begin) - new Date(b.begin);
  const byTimeDesc = (a, b) => new Date(b.begin) - new Date(a.begin);

  if (date) return list.filter((m) => dayKey(m.begin) === date).sort(byTimeAsc);

  switch (state.prefs.view) {
    case 'live': return list.filter((m) => m.status === 'live').sort(byTimeAsc);
    case 'today': return list.filter((m) => dayKey(m.begin) === today).sort(byTimeAsc);
    case 'tomorrow': return list.filter((m) => dayKey(m.begin) === addDays(today, 1)).sort(byTimeAsc);
    case 'week': {
      const end = addDays(today, 6);
      return list
        .filter((m) => { const k = dayKey(m.begin); return k >= today && k <= end && m.status !== 'finished'; })
        .sort(byTimeAsc);
    }
    case 'results': return list.filter((m) => ['finished', 'canceled'].includes(m.status)).sort(byTimeDesc);
    default: return list.sort(byTimeAsc);
  }
}

// ---------------------------------------------------------------------------
// Renderização
// ---------------------------------------------------------------------------
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'style') node.style.cssText = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) node.append(c instanceof Node ? c : String(c));
  return node;
}

function logo(src, fallbackText, cls = 'logo') {
  const ph = () => el('span', { class: `${cls} ph`, 'aria-hidden': 'true' }, (fallbackText || '?').slice(0, 3).toUpperCase());
  if (!src) return ph();
  const img = el('img', { class: cls, src, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', width: 30, height: 30 });
  img.addEventListener('error', () => (fallbackText ? img.replaceWith(ph()) : img.remove()), { once: true });
  return img;
}

const STATUS_LABEL = { live: 'AO VIVO', finished: 'Encerrada', canceled: 'Cancelada', postponed: 'Adiada', pending: 'Aguardando resultado' };

function badgeFor(m) {
  if (STATUS_LABEL[m.status]) return { text: STATUS_LABEL[m.status], cls: m.status };
  const diff = new Date(m.begin) - Date.now();
  if (diff <= 0) return { text: 'Começando', cls: 'pending' };
  if (diff < 24 * 3600e3) return { text: `em ${relTime(diff)}`, cls: '' };
  return null;
}

function platformOf(url) {
  try {
    const h = new URL(url).hostname.replace(/^www\./, '');
    if (h.includes('twitch')) return 'Twitch';
    if (h.includes('youtube') || h.includes('youtu.be')) return 'YouTube';
    if (h.includes('kick.com')) return 'Kick';
    if (h.includes('liquipedia')) return 'Liquipedia';
    if (h.includes('afreeca') || h.includes('sooplive')) return 'SOOP';
    return h.split('.').slice(-2).join('.');
  } catch { return 'Link'; }
}

function streamLabel(s) {
  const lang = s.lang ? ` · ${s.lang.toUpperCase().slice(0, 2)}` : '';
  if (s.label && /vod/i.test(s.label)) return `VOD · ${platformOf(s.url)}`;
  return `${platformOf(s.url)}${lang}`;
}

// Ordem: transmissão principal/oficial primeiro, depois as em português.
function sortStreams(streams) {
  const score = (s) => (s.main ? 4 : 0) + (s.official ? 2 : 0) + (/^pt/i.test(s.lang || '') ? 1 : 0);
  return [...streams].sort((a, b) => score(b) - score(a));
}

function teamNode(t, side, m) {
  const fav = isFav(t);
  const done = m.status === 'finished';
  const cls = ['team', side === 'right' && 'right', done && t.winner && 'winner', done && m.teams.some((x) => x.winner) && !t.winner && 'loser']
    .filter(Boolean).join(' ');
  const canFav = t.name && !/^(tbd|a definir)$/i.test(t.name);
  return el('div', { class: cls, title: t.name },
    logo(t.logo, t.acronym || t.name),
    el('span', { class: 'name' }, t.name),
    canFav && el('button', {
      class: `fav-btn${fav ? ' on' : ''}`,
      title: fav ? 'Remover das favoritas' : 'Adicionar às favoritas',
      'aria-label': fav ? `Remover ${t.name} das favoritas` : `Favoritar ${t.name}`,
      onclick: (e) => { e.stopPropagation(); toggleFav(t.name); },
    }, fav ? '★' : '☆'),
  );
}

function matchNode(m) {
  const g = gameInfo(m.game, m.gameName);
  const node = $('#tpl-match').content.firstElementChild.cloneNode(true);
  node.style.setProperty('--c', g.color);
  if (m.status === 'live') node.classList.add('is-live');
  if (matchIsFav(m)) node.classList.add('is-fav');
  if (m.status === 'canceled') node.classList.add('is-dim');

  $('.m-hour', node).textContent = fmtHour.format(new Date(m.begin));
  const b = badgeFor(m);
  const badge = $('.badge', node);
  if (b) { badge.textContent = b.text; badge.className = `badge ${b.cls}`; } else badge.remove();

  const tag = $('.game-tag', node);
  tag.textContent = g.short;
  tag.title = g.name;

  const tour = $('.m-tournament', node);
  if (m.leagueLogo) tour.append(logo(m.leagueLogo, '', 'lg'));
  tour.append(m.tournament + (m.stage && !m.tournament.includes(m.stage) ? ` · ${m.stage}` : ''));
  tour.title = tour.textContent;

  const [a, z] = m.teams;
  const hasScore = a.score != null || z.score != null;
  const middle = hasScore && m.status !== 'upcoming'
    ? el('span', { class: 'score' },
        el('b', { class: a.winner ? 'w' : '' }, a.score ?? 0),
        el('span', { class: 'vs' }, ':'),
        el('b', { class: z.winner ? 'w' : '' }, z.score ?? 0))
    : el('span', { class: 'score' }, el('span', { class: 'vs' }, 'VS'));
  $('.m-teams', node).append(teamNode(a, 'left', m), middle, teamNode(z, 'right', m));

  const actions = $('.m-actions', node);
  const streams = sortStreams(m.streams || []);
  if (streams.length && m.status !== 'canceled') {
    const [first, ...rest] = streams;
    actions.append(el('a', { class: 'stream primary', href: first.url, target: '_blank', rel: 'noopener' }, '▶ ', streamLabel(first)));
    if (rest.length) {
      actions.append(el('details', { class: 'more-streams' },
        el('summary', {}, `+${rest.length} transmiss${rest.length > 1 ? 'ões' : 'ão'}`),
        rest.slice(0, 8).map((s) => el('a', { class: 'stream', href: s.url, target: '_blank', rel: 'noopener' }, streamLabel(s)))));
    }
  } else if (m.url) {
    actions.append(el('a', { class: 'stream', href: m.url, target: '_blank', rel: 'noopener' }, 'Detalhes'));
  }
  if (m.bestOf) actions.append(el('span', { class: 'bo', title: `Melhor de ${m.bestOf}` }, `MD${m.bestOf}`));
  return node;
}

function renderList() {
  const list = $('#list');
  list.replaceChildren();

  if (!state.data) {
    if (state.loadError) {
      const fileMode = location.protocol === 'file:';
      list.append(el('div', { class: 'empty' },
        el('strong', {}, 'Não foi possível carregar as partidas'),
        el('span', {}, fileMode
          ? 'O app precisa ser aberto pelo endereço do GitHub Pages (ou com "npm run serve" para testes locais).'
          : 'Verifique sua conexão e tente novamente.')));
    } else {
      list.append(...Array.from({ length: 5 }, () => el('div', { class: 'skeleton' })));
    }
    return;
  }

  if (state.prefs.games.length === 0) {
    list.append(el('div', { class: 'empty' },
      el('strong', {}, 'Nenhum jogo selecionado'),
      el('span', {}, 'Abra as configurações e escolha os jogos que você acompanha.'),
      el('button', { class: 'btn', onclick: openSettings }, 'Escolher jogos')));
    return;
  }

  const matches = applyView(applyFilters(baseMatches()));
  if (matches.length === 0) {
    const msg = {
      live: 'Nenhuma partida ao vivo agora.',
      today: 'Nenhuma partida hoje com esses filtros.',
      tomorrow: 'Nenhuma partida amanhã com esses filtros.',
      results: 'Nenhum resultado recente com esses filtros.',
    }[state.filters.date ? '' : state.prefs.view] || 'Nenhuma partida encontrada com esses filtros.';
    list.append(el('div', { class: 'empty' }, el('strong', {}, msg),
      el('span', {}, 'Experimente outro período, outro jogo ou limpe os filtros.')));
    return;
  }

  const groups = new Map();
  for (const m of matches) {
    const k = dayKey(m.begin);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(m);
  }
  for (const [k, ms] of groups) {
    const { title, sub } = dayLabel(k);
    list.append(el('section', { class: 'day' },
      el('h2', { class: 'day-title' }, title, el('small', {}, `${sub} · ${ms.length} partida${ms.length > 1 ? 's' : ''}`)),
      el('div', { class: 'day-list' }, ms.map(matchNode))));
  }
}

function renderChips() {
  const wrap = $('#game-chips');
  const all = state.data?.matches || [];
  const counts = all.reduce((acc, m) => ((acc[m.game] = (acc[m.game] || 0) + 1), acc), {});
  const enabled = allGames().filter((g) => state.prefs.games.includes(g.id));
  const sel = state.filters.games;

  const chip = (label, pressed, onclick, color, n) =>
    el('button', { class: 'chip', 'aria-pressed': String(pressed), style: color ? `--c:${color}` : null, onclick },
      color && el('span', { class: 'dot' }), label, n != null && el('span', { class: 'n' }, n));

  wrap.replaceChildren(
    chip('Todos', sel.size === 0, () => { sel.clear(); render(); }),
    ...enabled.map((g) => chip(g.name, sel.has(g.id), () => {
      sel.has(g.id) ? sel.delete(g.id) : sel.add(g.id);
      if (sel.size === enabled.length) sel.clear();
      render();
    }, g.color, counts[g.id] || 0)),
  );
}

function renderToolbar() {
  const { filters, prefs } = state;
  for (const b of $$('#views button')) {
    b.setAttribute('aria-selected', String(!filters.date && b.dataset.view === prefs.view));
  }
  const live = baseMatches().filter((m) => m.status === 'live').length;
  $('#live-count').textContent = live || '';

  // Campeonatos disponíveis para os jogos visíveis.
  const sel = $('#f-tournament');
  const tours = new Map();
  for (const m of baseMatches()) tours.set(m.tournament, gameInfo(m.game, m.gameName).short);
  const sorted = [...tours.entries()].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'));
  if (filters.tournament && !tours.has(filters.tournament)) filters.tournament = '';
  sel.replaceChildren(el('option', { value: '' }, 'Todos os campeonatos'),
    ...sorted.map(([t, g]) => el('option', { value: t }, `${t} (${g})`)));
  sel.value = filters.tournament;

  // Sugestões de equipes para a busca.
  const teams = new Set();
  for (const m of baseMatches()) for (const t of m.teams) if (!/^(tbd|a definir)$/i.test(t.name)) teams.add(t.name);
  $('#team-list').replaceChildren(...[...teams].sort().slice(0, 400).map((t) => el('option', { value: t })));

  $('#f-date').value = filters.date;
  $('#f-favs').setAttribute('aria-pressed', String(filters.favsOnly));
  $('#f-clear').hidden = !(filters.date || filters.tournament || filters.team || filters.favsOnly || filters.games.size);
}

function renderStatus() {
  const up = $('#updated');
  const banner = $('#banner');
  const d = state.data;
  let msg = '';

  if (d?.generatedAt) {
    const age = Date.now() - new Date(d.generatedAt);
    up.textContent = `Atualizado há ${relTime(age)}`;
    up.title = `Última coleta: ${fmtDateTime.format(new Date(d.generatedAt))}`;
    const failing = Object.entries(d.sources || {}).filter(([, s]) => !s.ok).map(([k]) => SOURCE_NAMES[k] || k);
    up.style.setProperty('--dot', age > STALE_MS ? 'var(--warn)' : failing.length ? 'var(--warn)' : 'var(--ok)');

    if (d.demo) msg = 'Dados de exemplo: a coleta automática ainda não rodou. Siga o guia de instalação para ativar os dados reais.';
    else if (age > STALE_MS) msg = `Os dados não são atualizados há ${relTime(age)}. Verifique a aba "Actions" do repositório no GitHub.`;
    else if (failing.length) msg = `Fonte com problema na última coleta: ${failing.join(', ')}. Mostrando os últimos dados obtidos dela.`;
  } else {
    up.textContent = '';
  }
  if (state.offline) msg = 'Sem conexão — mostrando os últimos dados salvos.';
  banner.textContent = msg;
  banner.hidden = !msg;
}

function render() {
  renderStatus();
  renderChips();
  renderToolbar();
  renderList();
}

// ---------------------------------------------------------------------------
// Configurações
// ---------------------------------------------------------------------------
function renderSettings() {
  const counts = (state.data?.matches || []).reduce((acc, m) => ((acc[m.game] = (acc[m.game] || 0) + 1), acc), {});
  $('#games-list').replaceChildren(...allGames().map((g) =>
    el('label', { class: 'game-opt', style: `--c:${g.color}` },
      el('input', {
        type: 'checkbox', checked: state.prefs.games.includes(g.id),
        onchange: (e) => {
          const set = new Set(state.prefs.games);
          e.target.checked ? set.add(g.id) : set.delete(g.id);
          state.prefs.games = allGames().map((x) => x.id).filter((id) => set.has(id));
          state.filters.games.delete(g.id);
          savePrefs(); render();
        },
      }),
      el('span', { class: 'dot' }), g.name, el('span', { class: 'n' }, counts[g.id] || 0))));

  const favs = $('#favs-list');
  const names = new Map();
  for (const m of state.data?.matches || []) for (const t of m.teams) names.set(norm(t.name), t.name);
  favs.replaceChildren(...(state.prefs.favs.length
    ? state.prefs.favs.map((f) => el('span', { class: 'fav-pill' }, '★ ', names.get(f) || f,
        el('button', { 'aria-label': 'Remover', title: 'Remover', onclick: () => { toggleFav(f); renderSettings(); } }, '✕')))
    : [el('span', { class: 'hint' }, 'Nenhuma equipe favorita ainda.')]));

  const srcNames = SOURCE_NAMES;
  const sources = state.data?.sources || {};
  $('#sources').replaceChildren(...(Object.keys(sources).length
    ? Object.entries(sources).map(([k, s]) => el('div', { class: 'source' },
        el('div', {}, el('strong', {}, srcNames[k] || k),
          el('small', {}, s.updatedAt ? `Último sucesso: ${fmtDateTime.format(new Date(s.updatedAt))}` : 'Ainda sem dados'),
          s.error && el('small', {}, s.error)),
        el('div', { class: `st ${s.ok ? 'ok' : 'err'}` }, s.ok ? `OK · ${s.count}` : 'Falhou')))
    : [el('span', { class: 'hint' }, 'Sem informações de coleta.')]));
}

function openSettings() {
  renderSettings();
  $('#settings').showModal();
}

function toggleFav(name) {
  const k = norm(name);
  const favs = new Set(state.prefs.favs);
  favs.has(k) ? favs.delete(k) : favs.add(k);
  state.prefs.favs = [...favs];
  savePrefs();
  render();
}

function exportPrefs() {
  const blob = new Blob([JSON.stringify({ app: 'central-esports', version: 1, exportedAt: new Date().toISOString(), prefs: state.prefs }, null, 2)],
    { type: 'application/json' });
  const a = el('a', { href: URL.createObjectURL(blob), download: `central-esports-preferencias-${dayKey(Date.now())}.json` });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

async function importPrefs(file) {
  try {
    const json = JSON.parse(await file.text());
    const p = json?.prefs;
    if (json?.app !== 'central-esports' || !p || !Array.isArray(p.games)) throw new Error('formato');
    state.prefs = {
      games: p.games.filter((x) => typeof x === 'string'),
      favs: Array.isArray(p.favs) ? p.favs.filter((x) => typeof x === 'string').map(norm) : [],
      view: typeof p.view === 'string' ? p.view : 'today',
    };
    savePrefs();
    state.filters.games.clear();
    render(); renderSettings();
    toast('Preferências restauradas');
  } catch {
    toast('Arquivo inválido: use um arquivo exportado por este app');
  }
}

// ---------------------------------------------------------------------------
// Utilidades de interface
// ---------------------------------------------------------------------------
let toastTimer;
function toast(text) {
  $('.toast')?.remove();
  const t = el('div', { class: 'toast', role: 'status' }, text);
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), 2600);
}

function bindEvents() {
  $('#views').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-view]');
    if (!b) return;
    state.prefs.view = b.dataset.view;
    state.filters.date = '';
    savePrefs();
    render();
  });
  $('#f-date').addEventListener('change', (e) => { state.filters.date = e.target.value; render(); });
  $('#f-tournament').addEventListener('change', (e) => { state.filters.tournament = e.target.value; render(); });
  let debounce;
  $('#f-team').addEventListener('input', (e) => {
    clearTimeout(debounce);
    debounce = setTimeout(() => { state.filters.team = e.target.value; renderList(); renderToolbar(); }, 150);
  });
  $('#f-favs').addEventListener('click', () => { state.filters.favsOnly = !state.filters.favsOnly; render(); });
  $('#f-clear').addEventListener('click', () => {
    Object.assign(state.filters, { date: '', tournament: '', team: '', favsOnly: false });
    state.filters.games.clear();
    $('#f-team').value = '';
    render();
  });

  $('#btn-refresh').addEventListener('click', () => loadData({ manual: true }));
  $('#btn-settings').addEventListener('click', openSettings);
  $('#settings').addEventListener('click', (e) => { if (e.target.id === 'settings') e.target.close(); }); // clique fora fecha
  $('#btn-export').addEventListener('click', exportPrefs);
  $('#file-import').addEventListener('change', (e) => { if (e.target.files[0]) importPrefs(e.target.files[0]); e.target.value = ''; });

  window.addEventListener('online', () => loadData());
  window.addEventListener('offline', () => { state.offline = true; renderStatus(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loadData(); });

  // Botão "Instalar app" (Edge/Chrome).
  let installEvt;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; $('#btn-install').hidden = false; });
  $('#btn-install').addEventListener('click', async () => {
    if (!installEvt) return;
    installEvt.prompt();
    await installEvt.userChoice;
    installEvt = null;
    $('#btn-install').hidden = true;
  });

  // Atalhos: "/" busca equipe, "r" atualiza.
  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, select, textarea, dialog')) return;
    if (e.key === '/') { e.preventDefault(); $('#f-team').focus(); }
    if (e.key === 'r' && !e.ctrlKey && !e.metaKey) loadData({ manual: true });
  });
}

// ---------------------------------------------------------------------------
// Início
// ---------------------------------------------------------------------------
bindEvents();
render();
loadData();
setInterval(() => loadData(), REFRESH_MS);
setInterval(() => { if (state.data) { renderStatus(); renderList(); } }, TICK_MS);

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => { /* app funciona sem cache offline */ });
}
