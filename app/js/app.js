import { GAMES, DEFAULT_ENABLED, gameById } from './games.js';

/* =====================================================================
   Configuração
   ===================================================================== */
const TZ = 'America/Sao_Paulo';
const DATA_URL = 'data/matches.json';
const PREFS_KEY = 'central-esports:prefs';
const REFRESH_MS = 5 * 60e3;     // busca dados novos a cada 5 min
const TICK_MS = 60e3;            // atualiza "em 20 min", "há 5 min"...
const STALE_MS = 2 * 3600e3;     // avisa se a coleta parar por mais de 2 h
const SOURCE_NAMES = { pandascore: 'PandaScore', liquipedia: 'Liquipedia' };

const $ = (s, r = document) => r.querySelector(s);

/* =====================================================================
   Datas — tudo no horário de Brasília
   ===================================================================== */
const fKey = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const fHour = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const fWeekShort = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, weekday: 'short' });
const fDayMonth = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, day: 'numeric', month: 'short' });
const fLong = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
const fFull = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, weekday: 'long', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const fStamp = new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

const dayKey = (d) => fKey.format(new Date(d));
const keyDate = (k) => new Date(`${k}T12:00:00-03:00`);
const addDays = (k, n) => dayKey(keyDate(k).getTime() + n * 864e5);
const today = () => dayKey(Date.now());
const clean = (s) => s.replace('.', '').replace(' de ', ' ');

function relDay(k) {
  const t = today();
  return { [t]: 'Hoje', [addDays(t, 1)]: 'Amanhã', [addDays(t, -1)]: 'Ontem' }[k] || null;
}
function dayName(k) {
  const rel = relDay(k);
  const long = fLong.format(keyDate(k));
  return rel ? `${rel}, ${long.split(', ').slice(1).join(', ')}` : long.charAt(0).toUpperCase() + long.slice(1);
}
function shortWhen(iso) {
  const k = dayKey(iso);
  const rel = relDay(k);
  return `${rel || clean(fDayMonth.format(new Date(iso)))} ${fHour.format(new Date(iso))}`;
}
function rel(ms) {
  const min = Math.round(Math.abs(ms) / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  if (h < 24) return m && h < 4 ? `${h} h ${m} min` : `${h} h`;
  const d = Math.round(h / 24);
  return `${d} dia${d > 1 ? 's' : ''}`;
}

/* =====================================================================
   Utilidades
   ===================================================================== */
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (id) => `<svg aria-hidden="true"><use href="#i-${id}"/></svg>`;
const isTbd = (name) => !name || /^(tbd|a definir|tba)$/i.test(name.trim());
const initials = (t) => esc((t.acronym || t.name || '?').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 3).toUpperCase() || '?');

function gameInfo(id, fallbackName) {
  return gameById(id) || { id, name: fallbackName || id, short: (fallbackName || id).slice(0, 4).toUpperCase(), color: '#8b93a7' };
}
const gicon = (g, cls = '') => `<span class="gicon ${cls}" style="--c:${g.color}" title="${esc(g.name)}">${esc(g.short)}</span>`;

const logo = (src, t, cls = 'logo') => src
  ? `<img class="${cls}" src="${esc(src)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-ph="${initials(t)}">`
  : `<span class="${cls} ph" aria-hidden="true">${initials(t)}</span>`;

const GROUP_LIVE = ['live'];
const GROUP_UPCOMING = ['upcoming', 'postponed', 'pending'];
const GROUP_DONE = ['finished', 'canceled'];

/* =====================================================================
   Estado
   ===================================================================== */
function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY));
    if (p && Array.isArray(p.games)) return { games: p.games, favs: Array.isArray(p.favs) ? p.favs : [] };
  } catch { /* preferências corrompidas: volta ao padrão */ }
  return { games: [...DEFAULT_ENABLED], favs: [] };
}
const savePrefs = () => localStorage.setItem(PREFS_KEY, JSON.stringify(state.prefs));

const state = {
  data: null,
  loadError: null,
  offline: false,
  prefs: loadPrefs(),
  ui: {
    game: 'all', day: today(), status: 'all',
    q: '', tournament: '', team: '', favsOnly: false,
    open: new Set(), collapsed: new Set(),
  },
};

const isFav = (name) => state.prefs.favs.includes(norm(name));
const matchFav = (m) => m.teams.some((t) => isFav(t.name));

function allGames() {
  const map = new Map(GAMES.map((g) => [g.id, g]));
  for (const m of state.data?.matches || []) if (!map.has(m.game)) map.set(m.game, gameInfo(m.game, m.gameName));
  return [...map.values()];
}
const enabledGames = () => allGames().filter((g) => state.prefs.games.includes(g.id));

/* =====================================================================
   Filtros
   ===================================================================== */
// Jogos ativados (e o jogo escolhido na navegação, se houver).
function scope({ ignoreGame = false } = {}) {
  const enabled = new Set(state.prefs.games);
  const g = state.ui.game;
  return (state.data?.matches || []).filter((m) => enabled.has(m.game) && (ignoreGame || g === 'all' || m.game === g));
}
// Busca, campeonato, equipe e favoritas.
function refine(list) {
  const { q, tournament, team, favsOnly } = state.ui;
  const nq = norm(q), nt = norm(team);
  return list.filter((m) => {
    if (tournament && m.tournament !== tournament) return false;
    if (nt && !m.teams.some((t) => norm(t.name) === nt)) return false;
    if (favsOnly && !matchFav(m)) return false;
    if (nq && !(norm(m.tournament).includes(nq) || m.teams.some((t) => norm(t.name).includes(nq) || norm(t.acronym) === nq))) return false;
    return true;
  });
}
const byDay = (list, day) => (day === 'all' ? list : list.filter((m) => dayKey(m.begin) === day));
function byStatus(list, st) {
  if (st === 'live') return list.filter((m) => GROUP_LIVE.includes(m.status));
  if (st === 'upcoming') return list.filter((m) => GROUP_UPCOMING.includes(m.status));
  if (st === 'finished') return list.filter((m) => GROUP_DONE.includes(m.status));
  return list;
}

/* =====================================================================
   Dados
   ===================================================================== */
async function loadData({ manual = false } = {}) {
  document.querySelectorAll('[data-action="refresh"]').forEach((b) => b.classList.add('spinning'));
  try {
    const res = await fetch(DATA_URL, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.data = await res.json();
    state.loadError = null;
    if (manual) toast('Dados atualizados');
  } catch (err) {
    state.loadError = err;
    if (manual) toast('Não foi possível atualizar agora');
  } finally {
    state.offline = !navigator.onLine;
    document.querySelectorAll('[data-action="refresh"]').forEach((b) => b.classList.remove('spinning'));
    render();
  }
}

/* =====================================================================
   Renderização — barra lateral
   ===================================================================== */
function renderGameNav() {
  const base = byStatus(byDay(refine(scope({ ignoreGame: true })), state.ui.day), state.ui.status);
  const count = (id) => base.filter((m) => id === 'all' || m.game === id).length;
  const live = (id) => (state.data?.matches || []).filter((m) => m.status === 'live' && (id === 'all' ? state.prefs.games.includes(m.game) : m.game === id)).length;
  const games = enabledGames();

  const item = (id, label, ic, color) => {
    const l = live(id);
    return `<li><button class="nav-item" data-action="game" data-game="${esc(id)}" aria-current="${state.ui.game === id}" style="--c:${color}">
      ${ic}<span class="label">${esc(label)}</span>
      ${l ? `<span class="live-n" title="${l} ao vivo">${l}</span>` : ''}
      <span class="count">${count(id)}</span></button></li>`;
  };
  $('#game-nav').innerHTML =
    item('all', 'Todos os jogos', `<span class="gicon all">${icon('grid')}</span>`, 'var(--accent)') +
    games.map((g) => item(g.id, g.name, gicon(g), g.color)).join('');

  // Chips equivalentes para telas menores.
  const chip = (id, label, ic, color) =>
    `<button class="chip" data-action="game" data-game="${esc(id)}" aria-current="${state.ui.game === id}" style="--c:${color}">${ic}${esc(label)}</button>`;
  $('#game-chips').innerHTML =
    chip('all', 'Todos', `<span class="gicon all">${icon('grid')}</span>`, 'var(--accent)') +
    games.map((g) => chip(g.id, g.short === g.name ? g.name : g.short, gicon(g), g.color)).join('');
}

function nextMatchOf(name) {
  const k = norm(name);
  const now = Date.now();
  return scope({ ignoreGame: true })
    .filter((m) => m.teams.some((t) => norm(t.name) === k) && (m.status === 'live' || (GROUP_UPCOMING.includes(m.status) && new Date(m.begin) > now - 3 * 3600e3)))
    .sort((a, b) => (b.status === 'live') - (a.status === 'live') || new Date(a.begin) - new Date(b.begin))[0];
}

function renderFavNav() {
  const favs = state.prefs.favs;
  const names = teamNames();
  if (!favs.length) {
    $('#fav-nav').innerHTML = `<li class="side-empty">Abra uma partida e toque em <b>Favoritar</b> para acompanhar suas equipes aqui.</li>`;
    return;
  }
  $('#fav-nav').innerHTML = favs.map((f) => {
    const name = names.get(f) || f;
    const nx = nextMatchOf(name);
    const t = nx?.teams.find((x) => norm(x.name) === f) || { name };
    const when = !nx ? '—' : nx.status === 'live' ? 'AO VIVO' : shortWhen(nx.begin);
    return `<li><button class="fav-item" data-action="team" data-team="${esc(name)}" aria-current="${norm(state.ui.team) === f}" title="Ver partidas de ${esc(name)}">
      ${logo(t.logo, t)}<span class="name">${esc(name)}</span><span class="next ${nx?.status === 'live' ? 'live' : ''}">${esc(when)}</span></button></li>`;
  }).join('');
}

function teamNames() {
  const map = new Map();
  for (const m of state.data?.matches || []) for (const t of m.teams) if (!isTbd(t.name)) map.set(norm(t.name), t.name);
  return map;
}

/* =====================================================================
   Renderização — controles
   ===================================================================== */
function renderDays() {
  const list = refine(scope());
  const t = today();
  const counts = new Map(), lives = new Set();
  for (const m of list) {
    const k = dayKey(m.begin);
    counts.set(k, (counts.get(k) || 0) + 1);
    if (m.status === 'live') lives.add(k);
  }
  const keys = [...counts.keys()].sort();
  const first = keys[0] && keys[0] < t ? keys[0] : addDays(t, -1);
  const lastData = keys.at(-1) || t;
  const last = lastData > addDays(t, 6) ? lastData : addDays(t, 6);
  const days = [];
  for (let k = first; k <= last && days.length < 30; k = addDays(k, 1)) days.push(k);
  if (state.ui.day !== 'all' && !days.includes(state.ui.day)) { days.push(state.ui.day); days.sort(); }

  const btn = (k, d1, d2, n, live) => `
    <button class="day-btn ${n ? '' : 'none'}" role="tab" data-action="day" data-day="${k}" aria-selected="${state.ui.day === k}">
      <span class="d1">${esc(d1)}${live ? '<i class="live-mark" title="Ao vivo"></i>' : ''}</span>
      <span class="d2">${esc(d2)}</span>
      <span class="d3">${n ? `${n} jogo${n > 1 ? 's' : ''}` : 'sem jogos'}</span>
    </button>`;
  $('#days').innerHTML =
    btn('all', 'Todos', 'Agenda', list.length, lives.size > 0) +
    days.map((k) => btn(k, relDay(k) || clean(fWeekShort.format(keyDate(k))), clean(fDayMonth.format(keyDate(k))), counts.get(k) || 0, lives.has(k))).join('');
}

// Centraliza o dia escolhido na faixa (rola só a faixa, nunca a página).
function scrollDayIntoView(smooth = true) {
  const box = $('#days');
  const sel = $('#days [aria-selected="true"]');
  if (!sel) return;
  box.scrollTo({ left: sel.offsetLeft - box.clientWidth / 2 + sel.clientWidth / 2, behavior: smooth ? 'smooth' : 'auto' });
}

function renderTabs() {
  const list = byDay(refine(scope()), state.ui.day);
  const tabs = [
    ['all', 'Todas', list.length],
    ['live', 'Ao vivo', byStatus(list, 'live').length],
    ['upcoming', 'Próximas', byStatus(list, 'upcoming').length],
    ['finished', 'Encerradas', byStatus(list, 'finished').length],
  ];
  $('#status-tabs').innerHTML = tabs.map(([id, label, n]) =>
    `<button class="tab ${id === 'live' ? 'live' : ''}" role="tab" data-action="status" data-status="${id}" aria-selected="${state.ui.status === id}">
      ${id === 'live' && n ? '<span class="live-dot"></span>' : ''}${label}${id === 'live' && !n ? '' : `<span class="n">${n}</span>`}</button>`).join('');

  const chips = [];
  if (state.ui.tournament) chips.push(['tournament', `Campeonato: ${state.ui.tournament}`]);
  if (state.ui.team) chips.push(['team', `Equipe: ${state.ui.team}`]);
  $('#active-filters').innerHTML = chips.map(([k, label]) =>
    `<span class="fchip" title="${esc(label)}"><span>${esc(label)}</span><button data-action="clear-filter" data-filter="${k}" aria-label="Remover filtro">${icon('x')}</button></span>`).join('');
  $('#favs-only').setAttribute('aria-pressed', String(state.ui.favsOnly));

  // Sugestões da busca: equipes e campeonatos dos jogos ativos.
  const sugg = new Set();
  for (const m of scope()) { sugg.add(m.tournament); for (const t of m.teams) if (!isTbd(t.name)) sugg.add(t.name); }
  $('#suggest').innerHTML = [...sugg].sort((a, b) => a.localeCompare(b, 'pt-BR')).slice(0, 500).map((s) => `<option value="${esc(s)}">`).join('');
}

/* =====================================================================
   Renderização — lista
   ===================================================================== */
function timeCell(m) {
  const hh = `<span class="hh">${fHour.format(new Date(m.begin))}</span>`;
  if (m.status === 'live') return `${hh}<span class="live-badge">AO VIVO</span>`;
  const st = {
    finished: ['Encerrada', 'done'], canceled: ['Cancelada', 'warn'],
    postponed: ['Adiada', 'warn'], pending: ['Sem resultado', 'warn'],
  }[m.status];
  if (st) return `${hh}<span class="st ${st[1]}">${st[0]}</span>`;
  const diff = new Date(m.begin) - Date.now();
  if (diff <= 0) return `${hh}<span class="st warn">A iniciar</span>`;
  if (diff < 24 * 3600e3) return `${hh}<span class="st ${diff < 3 * 3600e3 ? 'soon' : ''}">em ${rel(diff)}</span>`;
  return hh;
}

function teamLine(t, m) {
  const done = m.status === 'finished';
  const hasWinner = m.teams.some((x) => x.winner);
  const showScore = (m.status === 'live' || done) && t.score != null;
  const cls = ['team', isTbd(t.name) && 'tbd', done && t.winner && 'win', done && hasWinner && !t.winner && 'lose'].filter(Boolean).join(' ');
  return `<div class="${cls}">${logo(t.logo, t)}
    <span class="nm"><span>${esc(isTbd(t.name) ? 'A definir' : t.name)}</span>${isFav(t.name) ? icon('star') : ''}</span>
    <span class="sc">${showScore ? esc(t.score) : ''}</span></div>`;
}

function platform(url) {
  try {
    const h = new URL(url).hostname.replace(/^www\./, '');
    if (h.includes('twitch')) return 'Twitch';
    if (h.includes('youtube') || h.includes('youtu.be')) return 'YouTube';
    if (h.includes('kick.com')) return 'Kick';
    if (h.includes('afreeca') || h.includes('sooplive')) return 'SOOP';
    if (h.includes('liquipedia')) return 'Liquipedia';
    return h.split('.').slice(-2).join('.');
  } catch { return 'Link'; }
}
function sortStreams(list) {
  const score = (s) => (s.main ? 4 : 0) + (s.official ? 2 : 0) + (/^pt/i.test(s.lang || '') ? 1 : 0);
  return [...(list || [])].sort((a, b) => score(b) - score(a));
}
const streamText = (s) => (s.label && /vod/i.test(s.label) ? `VOD · ${platform(s.url)}` : platform(s.url));

function details(m) {
  const g = gameInfo(m.game, m.gameName);
  const streams = sortStreams(m.streams);
  const [a, b] = m.teams;
  const favBtn = (t) => isTbd(t.name) ? '' :
    `<button class="mini ${isFav(t.name) ? 'on' : ''}" data-action="fav" data-team="${esc(t.name)}">${icon(isFav(t.name) ? 'star' : 'star-o')}${isFav(t.name) ? 'Favorita' : 'Favoritar'} ${esc(t.name)}</button>`;
  return `<div class="details">
    <div>
      <h4>Onde assistir</h4>
      ${streams.length ? `<div class="streams">${streams.slice(0, 10).map((s) =>
        `<a class="stream" href="${esc(s.url)}" target="_blank" rel="noopener">${icon('play')}${esc(streamText(s))}${s.lang ? `<span class="lang">${esc(s.lang.slice(0, 2).toUpperCase())}</span>` : ''}</a>`).join('')}</div>`
        : '<p class="hint">Nenhuma transmissão informada pela fonte.</p>'}
      <div class="detail-actions">${favBtn(a)}${favBtn(b)}</div>
    </div>
    <div>
      <h4>Informações</h4>
      <dl class="dl">
        <dt>Jogo</dt><dd>${esc(g.name)}</dd>
        <dt>Campeonato</dt><dd>${esc(m.tournament)}</dd>
        ${m.stage && !m.tournament.includes(m.stage) ? `<dt>Fase</dt><dd>${esc(m.stage)}</dd>` : ''}
        ${m.bestOf ? `<dt>Formato</dt><dd>Melhor de ${esc(m.bestOf)}</dd>` : ''}
        <dt>Data</dt><dd>${esc(fFull.format(new Date(m.begin)))}</dd>
      </dl>
      <div class="detail-actions">
        <button class="mini" data-action="tournament" data-tournament="${esc(m.tournament)}">Ver só este campeonato</button>
        ${m.url ? `<a class="mini" href="${esc(m.url)}" target="_blank" rel="noopener">${icon('link')}Página do torneio</a>` : ''}
      </div>
    </div>
  </div>`;
}

function rowHtml(m) {
  const open = state.ui.open.has(m.id);
  const cls = ['row', m.status === 'live' && 'live', matchFav(m) && 'fav', m.status === 'canceled' && 'dim', open && 'open'].filter(Boolean).join(' ');
  const s = sortStreams(m.streams)[0];
  const watch = s && !['canceled'].includes(m.status) && m.status !== 'finished'
    ? `<a class="watch" href="${esc(s.url)}" target="_blank" rel="noopener" title="Assistir em ${esc(platform(s.url))}">${icon('play')}${esc(platform(s.url))}</a>` : '';
  return `<div class="${cls}" id="m-${esc(m.id)}">
    <div class="row-main" data-action="toggle" data-id="${esc(m.id)}" role="button" tabindex="0" aria-expanded="${open}">
      <div class="time">${timeCell(m)}</div>
      <div class="teams">${teamLine(m.teams[0], m)}${teamLine(m.teams[1], m)}</div>
      <div class="side">${m.bestOf ? `<span class="bo" title="Melhor de ${m.bestOf}">MD${m.bestOf}</span>` : ''}${watch}${icon('chev').replace('<svg', '<svg class="chev"')}</div>
    </div>
    ${open ? details(m) : ''}
  </div>`;
}

function groupsOf(list, desc) {
  const map = new Map();
  for (const m of list) {
    const k = `${m.game}|${m.tournament}`;
    if (!map.has(k)) map.set(k, { key: k, game: m.game, gameName: m.gameName, tournament: m.tournament, logo: m.leagueLogo, items: [] });
    map.get(k).items.push(m);
  }
  const time = (m) => new Date(m.begin).getTime();
  const groups = [...map.values()];
  for (const g of groups) {
    g.items.sort((a, b) => (desc ? time(b) - time(a) : time(a) - time(b)));
    g.live = g.items.filter((m) => m.status === 'live').length;
    g.fav = g.items.some(matchFav);
    g.first = time(g.items[0]);
    g.logo = g.logo || g.items.find((m) => m.leagueLogo)?.leagueLogo;
  }
  return groups.sort((a, b) => (b.live > 0) - (a.live > 0) || b.fav - a.fav || (desc ? b.first - a.first : a.first - b.first));
}

function groupHtml(g, dayPrefix = '') {
  const info = gameInfo(g.game, g.gameName);
  const key = dayPrefix + g.key;
  const collapsed = state.ui.collapsed.has(key);
  return `<section class="group ${collapsed ? 'collapsed' : ''}">
    <div class="group-head">
      ${gicon(info, 'sm')}
      ${g.logo ? `<img class="lg" src="${esc(g.logo)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-ph="">` : ''}
      <div class="group-title"><b title="${esc(g.tournament)}">${esc(g.tournament)}</b><span class="gname">${esc(info.name)}</span></div>
      ${g.live ? `<span class="live-n">${g.live} ao vivo</span>` : ''}
      <span class="count">${g.items.length} partida${g.items.length > 1 ? 's' : ''}</span>
      ${state.ui.tournament ? '' : `<button class="g-filter" data-action="tournament" data-tournament="${esc(g.tournament)}" title="Mostrar só este campeonato">Filtrar</button>`}
      <button class="icon-btn" style="width:28px;height:28px;border:0;background:none" data-action="collapse" data-key="${esc(key)}" aria-label="${collapsed ? 'Expandir' : 'Recolher'}" aria-expanded="${!collapsed}">${icon('chev').replace('<svg', '<svg class="chev"')}</button>
    </div>
    <div class="rows">${g.items.map(rowHtml).join('')}</div>
  </section>`;
}

function renderList() {
  const el = $('#list');
  if (!state.data) {
    el.innerHTML = state.loadError
      ? `<div class="empty"><strong>Não foi possível carregar as partidas</strong>
         <span>${location.protocol === 'file:' ? 'Abra o app pelo endereço do GitHub Pages.' : 'Verifique sua conexão e tente novamente.'}</span>
         <button class="btn" data-action="refresh">Tentar de novo</button></div>`
      : '<div class="skel"></div>'.repeat(6);
    return;
  }
  if (!state.prefs.games.length) {
    el.innerHTML = `<div class="empty"><strong>Nenhum jogo selecionado</strong><span>Escolha os jogos que você acompanha.</span>
      <button class="btn btn-accent" data-action="settings">Escolher jogos</button></div>`;
    return;
  }

  const refined = refine(scope());
  const list = byStatus(byDay(refined, state.ui.day), state.ui.status);
  const desc = state.ui.status === 'finished';

  if (!list.length) {
    const filtered = state.ui.q || state.ui.tournament || state.ui.team || state.ui.favsOnly || state.ui.game !== 'all';
    // Sugere o próximo dia que tem partidas.
    const t = today();
    const next = byStatus(refined, state.ui.status).map((m) => dayKey(m.begin)).filter((k) => k > (state.ui.day === 'all' ? t : state.ui.day)).sort()[0];
    const title = { live: 'Nenhuma partida ao vivo agora', finished: 'Nenhum resultado neste dia', upcoming: 'Nenhuma partida por vir neste dia' }[state.ui.status] || 'Nenhuma partida neste dia';
    el.innerHTML = `<div class="empty"><strong>${title}</strong>
      <span>${filtered ? 'Os filtros ativos podem estar escondendo partidas.' : 'Escolha outro dia na barra acima.'}</span>
      <div class="btn-row">
        ${next ? `<button class="btn btn-accent" data-action="day" data-day="${next}">Ir para ${esc(dayName(next))}</button>` : ''}
        ${filtered ? '<button class="btn" data-action="clear-all">Limpar filtros</button>' : ''}
      </div></div>`;
    return;
  }

  if (state.ui.day === 'all') {
    const byD = new Map();
    for (const m of list) { const k = dayKey(m.begin); if (!byD.has(k)) byD.set(k, []); byD.get(k).push(m); }
    const keys = [...byD.keys()].sort();
    if (desc) keys.reverse();
    el.innerHTML = keys.map((k) => `<h2 class="day-head">${esc(dayName(k))}<small>${byD.get(k).length} partida${byD.get(k).length > 1 ? 's' : ''}</small></h2>` +
      groupsOf(byD.get(k), desc).map((g) => groupHtml(g, k + '|')).join('')).join('');
  } else {
    el.innerHTML = groupsOf(list, desc).map((g) => groupHtml(g)).join('');
  }
}

/* =====================================================================
   Renderização — coluna direita
   ===================================================================== */
function miniHtml(m) {
  const g = gameInfo(m.game, m.gameName);
  const live = m.status === 'live';
  const team = (t) => `<div class="mm-team">${logo(t.logo, t)}<span>${esc(isTbd(t.name) ? 'A definir' : t.name)}</span><b>${live && t.score != null ? esc(t.score) : ''}</b></div>`;
  return `<button class="mini-match" data-action="goto" data-id="${esc(m.id)}" style="--c:${g.color}">
    <div class="mm-top">${gicon(g, 'sm')}<span>${esc(m.tournament)}</span><span class="when ${live ? 'live' : ''}">${live ? 'AO VIVO' : esc(shortWhen(m.begin))}</span></div>
    ${team(m.teams[0])}${team(m.teams[1])}</button>`;
}

function renderRail() {
  if (getComputedStyle($('.rail')).display === 'none') return;
  const base = scope({ ignoreGame: true });
  const live = base.filter((m) => m.status === 'live').sort((a, b) => matchFav(b) - matchFav(a) || new Date(a.begin) - new Date(b.begin));
  $('#rail-live').innerHTML = live.length
    ? live.slice(0, 6).map(miniHtml).join('') + (live.length > 6 ? `<button class="side-link" data-action="show-live">Ver todas as ${live.length} ao vivo</button>` : '')
    : '<div class="rail-empty">Nenhuma partida ao vivo nos seus jogos agora.</div>';

  const now = Date.now();
  const favs = base.filter((m) => matchFav(m) && GROUP_UPCOMING.includes(m.status) && new Date(m.begin) > now - 3600e3)
    .sort((a, b) => new Date(a.begin) - new Date(b.begin)).slice(0, 5);
  $('#rail-favs').innerHTML = favs.length ? favs.map(miniHtml).join('')
    : `<div class="rail-empty">${state.prefs.favs.length ? 'Suas equipes favoritas não têm partidas agendadas nos próximos dias.' : 'Favorite equipes para ver aqui as próximas partidas delas.'}</div>`;
}

/* =====================================================================
   Renderização — estado geral
   ===================================================================== */
function renderStatus() {
  const d = state.data;
  const up = $('#updated');
  let msg = '';
  if (d?.generatedAt) {
    const age = Date.now() - new Date(d.generatedAt);
    const failing = Object.entries(d.sources || {}).filter(([, s]) => !s.ok).map(([k]) => SOURCE_NAMES[k] || k);
    up.textContent = `Atualizado há ${rel(age)}`;
    up.title = `Última coleta: ${fStamp.format(new Date(d.generatedAt))}`;
    up.style.setProperty('--dot', age > STALE_MS || failing.length ? 'var(--gold)' : 'var(--win)');
    if (d.demo) msg = 'Dados de exemplo: a coleta automática ainda não rodou.';
    else if (age > STALE_MS) msg = `Os dados não são atualizados há ${rel(age)}. Verifique a aba "Actions" do repositório no GitHub.`;
    else if (failing.length) msg = `Fonte com problema na última coleta: ${failing.join(', ')}. Mostrando os últimos dados obtidos dela.`;
  }
  if (state.offline) msg = 'Sem conexão — mostrando os últimos dados salvos.';
  $('#banner').textContent = msg;
  $('#banner').hidden = !msg;
}

function render() {
  renderStatus();
  renderGameNav();
  renderFavNav();
  renderDays();
  renderTabs();
  renderList();
  renderRail();
}

/* =====================================================================
   Configurações
   ===================================================================== */
function renderSettings() {
  const counts = (state.data?.matches || []).reduce((a, m) => ((a[m.game] = (a[m.game] || 0) + 1), a), {});
  $('#games-list').innerHTML = allGames().map((g) => `
    <label class="game-opt" style="--c:${g.color}">${gicon(g)}<span>${esc(g.name)}<br><span class="n">${counts[g.id] || 0} partidas</span></span>
      <input type="checkbox" data-game-toggle="${esc(g.id)}" ${state.prefs.games.includes(g.id) ? 'checked' : ''}></label>`).join('');

  const names = teamNames();
  $('#favs-list').innerHTML = state.prefs.favs.length
    ? state.prefs.favs.map((f) => `<span class="fav-pill">${icon('star')}${esc(names.get(f) || f)}
        <button data-action="fav" data-team="${esc(names.get(f) || f)}" aria-label="Remover">${icon('x')}</button></span>`).join('')
    : '<span class="hint">Nenhuma equipe favorita ainda.</span>';

  const sources = state.data?.sources || {};
  $('#sources').innerHTML = Object.keys(sources).length
    ? Object.entries(sources).map(([k, s]) => `<div class="source"><div><strong>${esc(SOURCE_NAMES[k] || k)}</strong>
        <small>${s.updatedAt ? `Último sucesso: ${esc(fStamp.format(new Date(s.updatedAt)))}` : 'Ainda sem dados'}</small>
        ${s.error ? `<small>${esc(s.error)}</small>` : ''}</div>
        <span class="st ${s.ok ? 'ok' : 'err'}">${s.ok ? `OK · ${s.count} partidas` : 'Falhou'}</span></div>`).join('')
    : '<span class="hint">Sem informações de coleta.</span>';
}

function openSettings() { renderSettings(); $('#settings').showModal(); }

function toggleFav(name) {
  const k = norm(name);
  const favs = new Set(state.prefs.favs);
  if (favs.has(k)) { favs.delete(k); toast(`${name} removida das favoritas`); }
  else { favs.add(k); toast(`${name} adicionada às favoritas`); }
  state.prefs.favs = [...favs];
  savePrefs();
  render();
  if ($('#settings').open) renderSettings();
}

function exportPrefs() {
  const blob = new Blob([JSON.stringify({ app: 'central-esports', version: 2, exportedAt: new Date().toISOString(), prefs: state.prefs }, null, 2)], { type: 'application/json' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `central-esports-preferencias-${today()}.json` });
  document.body.append(a); a.click();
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
    };
    savePrefs();
    state.ui.game = 'all';
    render(); renderSettings();
    toast('Preferências restauradas');
  } catch {
    toast('Arquivo inválido: use um arquivo exportado por este app');
  }
}

/* =====================================================================
   Interação
   ===================================================================== */
let toastTimer;
function toast(text) {
  $('.toast')?.remove();
  const t = Object.assign(document.createElement('div'), { className: 'toast', role: 'status', textContent: text });
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), 2400);
}

function setDay(day) {
  state.ui.day = day;
  render();
  scrollDayIntoView();
}

function gotoMatch(id) {
  const m = state.data?.matches.find((x) => x.id === id);
  if (!m) return;
  Object.assign(state.ui, { game: 'all', status: 'all', q: '', tournament: '', team: '', favsOnly: false, day: dayKey(m.begin) });
  $('#q').value = '';
  state.ui.open.add(id);
  render();
  scrollDayIntoView();
  requestAnimationFrame(() => document.getElementById(`m-${id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
}

const ACTIONS = {
  game: (b) => { state.ui.game = b.dataset.game; render(); },
  day: (b) => setDay(b.dataset.day),
  status: (b) => { state.ui.status = b.dataset.status; render(); },
  toggle: (b) => { const id = b.dataset.id; state.ui.open.has(id) ? state.ui.open.delete(id) : state.ui.open.add(id); renderList(); },
  collapse: (b) => { const k = b.dataset.key; state.ui.collapsed.has(k) ? state.ui.collapsed.delete(k) : state.ui.collapsed.add(k); renderList(); },
  tournament: (b) => { state.ui.tournament = b.dataset.tournament; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); },
  team: (b) => {
    const t = b.dataset.team;
    state.ui.team = norm(state.ui.team) === norm(t) ? '' : t;
    if (state.ui.team) state.ui.day = 'all';
    render(); scrollDayIntoView();
  },
  fav: (b) => toggleFav(b.dataset.team),
  'clear-filter': (b) => { state.ui[b.dataset.filter] = ''; render(); },
  'clear-all': () => {
    Object.assign(state.ui, { game: 'all', q: '', tournament: '', team: '', favsOnly: false });
    $('#q').value = '';
    render();
  },
  goto: (b) => gotoMatch(b.dataset.id),
  'show-live': () => { Object.assign(state.ui, { status: 'live', day: 'all', game: 'all' }); render(); scrollDayIntoView(); },
  refresh: () => loadData({ manual: true }),
  settings: () => openSettings(),
  'close-settings': () => $('#settings').close(),
  export: () => exportPrefs(),
  calendar: () => {
    const input = $('#date-input');
    input.value = state.ui.day === 'all' ? today() : state.ui.day;
    try { input.showPicker(); } catch { input.focus(); input.click(); }
  },
};

function bindEvents() {
  document.addEventListener('click', (e) => {
    if (e.target.closest('a[href]')) return; // links abrem normalmente
    const b = e.target.closest('[data-action]');
    if (!b) return;
    e.preventDefault();
    ACTIONS[b.dataset.action]?.(b);
  });
  // Teclado nas linhas de partida (Enter/Espaço abre detalhes).
  document.addEventListener('keydown', (e) => {
    const row = e.target.closest?.('.row-main');
    if (row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); ACTIONS.toggle(row); }
  });

  // Logos que não carregam viram iniciais.
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || !img.dataset || img.dataset.ph === undefined) return;
    if (!img.dataset.ph) { img.remove(); return; }
    const span = document.createElement('span');
    span.className = `${img.className} ph`;
    span.textContent = img.dataset.ph;
    img.replaceWith(span);
  }, true);

  let debounce;
  $('#q').addEventListener('input', (e) => {
    clearTimeout(debounce);
    debounce = setTimeout(() => { state.ui.q = e.target.value; render(); }, 140);
  });
  $('#favs-only').addEventListener('click', () => { state.ui.favsOnly = !state.ui.favsOnly; render(); });
  $('#date-input').addEventListener('change', (e) => { if (e.target.value) setDay(e.target.value); });

  $('#settings').addEventListener('click', (e) => { if (e.target.id === 'settings') e.target.close(); });
  $('#settings').addEventListener('change', (e) => {
    const id = e.target.dataset?.gameToggle;
    if (!id) return;
    const set = new Set(state.prefs.games);
    e.target.checked ? set.add(id) : set.delete(id);
    state.prefs.games = allGames().map((g) => g.id).filter((x) => set.has(x));
    if (!set.has(state.ui.game)) state.ui.game = 'all';
    savePrefs(); render(); renderSettings();
  });
  $('#file-import').addEventListener('change', (e) => { if (e.target.files[0]) importPrefs(e.target.files[0]); e.target.value = ''; });

  document.addEventListener('keydown', (e) => {
    const typing = e.target.closest?.('input, select, textarea');
    if (e.key === 'Escape' && e.target.id === 'q') { e.target.value = ''; state.ui.q = ''; render(); return; }
    if (typing || $('#settings').open || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '/') { e.preventDefault(); $('#q').focus(); }
    else if (e.key.toLowerCase() === 'r') loadData({ manual: true });
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const btns = [...document.querySelectorAll('#days .day-btn')];
      const i = btns.findIndex((b) => b.getAttribute('aria-selected') === 'true');
      const next = btns[i + (e.key === 'ArrowRight' ? 1 : -1)];
      if (next) setDay(next.dataset.day);
    }
  });

  window.addEventListener('online', () => loadData());
  window.addEventListener('offline', () => { state.offline = true; renderStatus(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loadData(); });
  let lastWide = innerWidth > 1380;
  window.addEventListener('resize', () => { const w = innerWidth > 1380; if (w !== lastWide) { lastWide = w; renderRail(); } });

  // Instalar como aplicativo (Edge/Chrome).
  let installEvt;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; $('#btn-install').hidden = false; });
  window.addEventListener('appinstalled', () => { $('#btn-install').hidden = true; });
  $('#btn-install').addEventListener('click', async () => {
    if (!installEvt) return;
    installEvt.prompt();
    await installEvt.userChoice;
    installEvt = null;
    $('#btn-install').hidden = true;
  });
}

/* =====================================================================
   Início
   ===================================================================== */
bindEvents();
render();
loadData().then(() => scrollDayIntoView(false));
setInterval(() => loadData(), REFRESH_MS);
setInterval(() => {
  if (!state.data) return;
  renderStatus(); renderFavNav(); renderDays(); renderList(); renderRail();
}, TICK_MS);

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => { /* funciona sem cache offline */ });
}
