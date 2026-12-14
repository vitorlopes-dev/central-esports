// Fonte: Liquipedia (https://liquipedia.net) — usada para jogos que a PandaScore não cobre (ex.: Deadlock).
// Regras de uso da API: User-Agent identificado, gzip, e no máximo 1 requisição "parse" a cada 30 s.
// Conteúdo da Liquipedia: licença CC-BY-SA 3.0 — o app exibe a atribuição.

const BASE = 'https://liquipedia.net';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function decode(s) {
  return String(s || '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}
const text = (html) => decode(String(html || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const abs = (url) => (!url ? null : url.startsWith('http') ? url : url.startsWith('//') ? 'https:' + url : BASE + url);

function pick(html, re) {
  const m = html.match(re);
  return m ? m[1] : null;
}

function hash(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

function parseOpponent(html) {
  const name =
    text(pick(html, /<div class="team-name">([\s\S]*?)<\/div>/)) ||
    text(pick(html, /<span class="name[^"]*"[^>]*>([\s\S]*?)<\/span>/)) ||
    'A definir';
  const acronym = text(pick(html, /<div class="team-shortname">([\s\S]*?)<\/div>/)) || null;
  // Prefere o logo da versão escura (o app usa tema escuro).
  const dark = pick(html, /team-template-darkmode"[\s\S]*?<img[^>]*src="([^"]+)"/);
  const any = pick(html, /<img[^>]*src="([^"]+)"/);
  const rawScore = text(pick(html, /opponent-score">([\s\S]*?)<\/div>/));
  const score = rawScore === '' ? null : /^\d+$/.test(rawScore) ? Number(rawScore) : rawScore;
  return {
    name,
    acronym,
    logo: abs(decode(dark || any)),
    score,
  };
}

// Converte o HTML da página "Liquipedia:Matches" em partidas normalizadas.
export function parseMatchTicker(html, { game, wiki, now = new Date() }) {
  const recentAt = html.indexOf('data-match-ticker-type="recent"');
  const marker = 'class="match-ticker-card"';
  const parts = [];
  let i = html.indexOf(marker);
  while (i !== -1) {
    const next = html.indexOf(marker, i + marker.length);
    parts.push({ at: i, html: html.slice(i, next === -1 ? undefined : next) });
    i = next;
  }

  const matches = [];
  for (const { at, html: card } of parts) {
    const ts = Number(pick(card, /data-match-timestamp="(\d+)"/));
    if (!ts) continue;
    const begin = new Date(ts * 1000);
    const finished = /data-finished="finished"/.test(card) || (recentAt !== -1 && at > recentAt);

    const header = text(pick(card, /__header">[\s\S]*?<\/span><\/span>\s*<div>([\s\S]*?)<\/div>/) ||
                        pick(card, /&#95;&#95;header">[\s\S]*?<\/span><\/span>\s*<div>([\s\S]*?)<\/div>/));
    const bo = header.match(/Bo(\d+)/i);
    const stage = header.replace(/\s*-?\s*Bo\d+\s*$/i, '').trim() || null;

    // O split com grupo de captura preserva a classe "winner" de cada oponente.
    const pieces = card.split(/<div class="match-ticker-card(?:&#95;&#95;|__)opponent( winner)?">/);
    const teams = [];
    for (let k = 1; k + 1 < pieces.length && teams.length < 2; k += 2) {
      teams.push({ ...parseOpponent(pieces[k + 1]), winner: pieces[k] === ' winner' });
    }
    while (teams.length < 2) teams.push({ name: 'A definir', acronym: null, logo: null, score: null, winner: false });

    const tournament = text(pick(card, /match-ticker-card-tournament-name">([\s\S]*?)<\/span>/)) || 'Torneio';
    const tournamentHref = pick(card, /match-ticker-card-tournament-name"><a href="([^"]+)"/);
    const leagueLogo = pick(card, /league-icon-small-image darkmode">[\s\S]*?<img[^>]*src="([^"]+)"/) ||
                       pick(card, /league-icon-small-image[^"]*">[\s\S]*?<img[^>]*src="([^"]+)"/);

    const linksHtml = pick(card, /<div class="match-info-links">([\s\S]*)$/) || '';
    const streams = [];
    for (const m of linksHtml.matchAll(/<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
      const label = pick(m[2], /title="([^"]+)"/) || text(m[2]);
      if (/vod/i.test(label) && !finished) continue;
      streams.push({ url: abs(decode(m[1])), label: decode(label), lang: null, official: true, main: streams.length === 0 });
    }

    let status = finished ? 'finished' : 'upcoming';
    // Liquipedia mantém a partida em "upcoming" enquanto acontece: se já começou, está ao vivo.
    // Se passou de 6 h sem resultado, a partida provavelmente atrasou ou o resultado ainda não foi lançado.
    if (!finished && begin <= now) status = now - begin < 6 * 3600e3 ? 'live' : 'pending';

    matches.push({
      id: `lp-${wiki}-${hash(ts + '|' + teams.map((t) => t.name).join('|') + '|' + tournament)}`,
      game,
      gameName: null,
      status,
      begin: begin.toISOString(),
      tournament,
      league: tournament,
      leagueLogo: abs(decode(leagueLogo)),
      stage,
      bestOf: bo ? Number(bo[1]) : null,
      teams,
      streams,
      url: abs(decode(tournamentHref)),
      source: 'liquipedia',
    });
  }
  return matches;
}

export async function collectLiquipedia({ wikis, userAgent, now = new Date() }) {
  const all = [];
  for (let k = 0; k < wikis.length; k++) {
    const { wiki, game } = wikis[k];
    if (k > 0) await sleep(31_000); // limite de 1 "parse" a cada 30 s
    const url = `${BASE}/${wiki}/api.php?action=parse&page=Liquipedia:Matches&format=json&prop=text&formatversion=2`;
    const res = await fetch(url, { headers: { 'User-Agent': userAgent, 'Accept-Encoding': 'gzip' } });
    if (!res.ok) throw new Error(`Liquipedia (${wiki}): HTTP ${res.status}`);
    const json = await res.json();
    const html = json?.parse?.text;
    if (!html) throw new Error(`Liquipedia (${wiki}): resposta sem conteúdo`);
    all.push(...parseMatchTicker(html, { game, wiki, now }));
  }
  return { matches: all };
}
