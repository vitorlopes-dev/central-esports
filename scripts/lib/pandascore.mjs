// Fonte: PandaScore (https://developers.pandascore.co) — plano gratuito "Fixtures".
// Busca partidas ao vivo, próximas e recentes de todos os jogos disponíveis na conta.

import { gameBySlug } from '../../app/js/games.js';

const BASE = 'https://api.pandascore.co';
const PER_PAGE = 100;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const STATUS = {
  not_started: 'upcoming',
  running: 'live',
  finished: 'finished',
  canceled: 'canceled',
  postponed: 'postponed',
};

async function get(path, params, token) {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  });
  if (res.status === 429) throw new Error('PandaScore: limite de requisições atingido (429)');
  if (res.status === 401 || res.status === 403) throw new Error(`PandaScore: token inválido ou sem permissão (${res.status})`);
  if (!res.ok) throw new Error(`PandaScore: HTTP ${res.status} em ${path}`);
  return res.json();
}

// Pagina até acabar, até o limite de páginas ou até `stop(item)` retornar true.
async function paginate(path, params, token, { maxPages = 10, stop } = {}) {
  const all = [];
  for (let page = 1; page <= maxPages; page++) {
    const items = await get(path, { ...params, per_page: PER_PAGE, page }, token);
    if (!Array.isArray(items) || items.length === 0) break;
    let done = false;
    for (const it of items) {
      if (stop && stop(it)) { done = true; break; }
      all.push(it);
    }
    if (done || items.length < PER_PAGE) break;
    await sleep(400); // respeita o limite de 60 req/min do plano gratuito
  }
  return all;
}

function gameFor(videogame) {
  const known = gameBySlug(videogame?.slug);
  if (known) return known.id;
  return String(videogame?.slug || 'outros').toLowerCase();
}

function normalize(m) {
  const opp = (m.opponents || []).map((o) => o.opponent).filter(Boolean);
  const score = (id) => (m.results || []).find((r) => r.team_id === id || r.player_id === id)?.score;
  const teams = opp.map((t) => ({
    name: t.name || 'TBD',
    acronym: t.acronym || null,
    logo: t.image_url || null,
    score: score(t.id) ?? null,
    winner: m.winner_id != null && m.winner_id === t.id,
  }));
  while (teams.length < 2) teams.push({ name: 'A definir', acronym: null, logo: null, score: null, winner: false });

  const streams = (m.streams_list || [])
    .filter((s) => s.raw_url)
    .map((s) => ({ url: s.raw_url, lang: s.language || null, official: !!s.official, main: !!s.main }))
    .sort((a, b) => (b.main - a.main) || (b.official - a.official));

  const league = m.league?.name || '';
  const serie = m.serie?.full_name || m.serie?.name || '';
  const tournamentName = [league, serie].filter(Boolean).join(' ').trim() || m.tournament?.name || 'Campeonato';

  return {
    id: `ps-${m.id}`,
    game: gameFor(m.videogame),
    gameName: m.videogame?.name || null,
    status: STATUS[m.status] || 'upcoming',
    begin: m.begin_at || m.scheduled_at || null,
    tournament: tournamentName,
    league,
    leagueLogo: m.league?.image_url || null,
    stage: m.tournament?.name || null,
    bestOf: m.number_of_games || null,
    teams,
    streams,
    source: 'pandascore',
  };
}

export async function collectPandaScore({ token, now = new Date(), daysAhead = 14, daysBack = 3 }) {
  if (!token) throw new Error('PANDASCORE_TOKEN não configurado');
  const ahead = new Date(now.getTime() + daysAhead * 864e5);
  const back = new Date(now.getTime() - daysBack * 864e5);
  const running = await get('/matches/running', { per_page: PER_PAGE }, token);
  await sleep(400);
  const upcoming = await paginate('/matches/upcoming', { sort: 'begin_at' }, token, {
    maxPages: 15,
    stop: (m) => (m.begin_at || m.scheduled_at) && new Date(m.begin_at || m.scheduled_at) > ahead,
  });
  await sleep(400);
  const past = await paginate('/matches/past', { sort: '-begin_at' }, token, {
    maxPages: 8,
    stop: (m) => (m.begin_at || m.scheduled_at) && new Date(m.begin_at || m.scheduled_at) < back,
  });

  const byId = new Map();
  for (const m of [...past, ...upcoming, ...running]) byId.set(m.id, m); // "running" tem prioridade
  const matches = [...byId.values()].map(normalize).filter((m) => m.begin);
  return { matches };
}
