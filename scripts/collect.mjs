// Coletor: junta as fontes num único arquivo app/data/matches.json.
// Roda no GitHub Actions a cada 30 min (ou localmente: `node scripts/collect.mjs`).
//
// Variáveis de ambiente:
//   PANDASCORE_TOKEN    token da PandaScore (obrigatório para CS2, LoL, Valorant etc.)
//   PREVIOUS_DATA_URL   (opcional) URL do matches.json publicado, usado se uma fonte falhar
//   GITHUB_REPOSITORY   (automático no Actions) usado para montar a URL acima e o User-Agent

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GAMES } from '../app/js/games.js';
import { collectPandaScore } from './lib/pandascore.mjs';
import { collectLiquipedia } from './lib/liquipedia.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'app/data/matches.json');
const DAYS_AHEAD = 14;
const DAYS_BACK = 3;

const repo = process.env.GITHUB_REPOSITORY || '';
const [owner, name] = repo.split('/');
const previousUrl =
  process.env.PREVIOUS_DATA_URL || (owner && name ? `https://${owner.toLowerCase()}.github.io/${name}/data/matches.json` : null);
const userAgent = `CentralEsports/1.0 (uso pessoal, nao comercial; ${repo ? 'https://github.com/' + repo : 'local'})`;

async function loadPrevious() {
  if (previousUrl) {
    try {
      const res = await fetch(previousUrl, { cache: 'no-store' });
      if (res.ok) return await res.json();
    } catch { /* primeira execução ou site fora do ar */ }
  }
  try {
    const local = JSON.parse(await readFile(OUT, 'utf8'));
    if (!local.demo) return local;
  } catch { /* sem arquivo local */ }
  return null;
}

async function run(label, fn) {
  const started = Date.now();
  try {
    const { matches } = await fn();
    console.log(`✔ ${label}: ${matches.length} partidas (${Date.now() - started} ms)`);
    return { ok: true, matches, error: null };
  } catch (err) {
    console.warn(`✖ ${label}: ${err.message}`);
    return { ok: false, matches: [], error: err.message };
  }
}

const now = new Date();
const previous = await loadPrevious();
const prevSource = (src) => (previous?.matches || []).filter((m) => m.source === src);
const prevStatus = (src) => previous?.sources?.[src] || {};

const liquipediaWikis = GAMES.filter((g) => g.liquipedia).map((g) => ({ wiki: g.liquipedia, game: g.id }));

const [ps, lp] = await Promise.all([
  run('PandaScore', () =>
    collectPandaScore({ token: process.env.PANDASCORE_TOKEN, now, daysAhead: DAYS_AHEAD, daysBack: DAYS_BACK })),
  run('Liquipedia', () => collectLiquipedia({ wikis: liquipediaWikis, userAgent, now })),
]);

// Se uma fonte falhar, reaproveita os dados dela da última coleta bem-sucedida.
const sources = {};
const pick = (key, result) => {
  sources[key] = {
    ok: result.ok,
    error: result.error,
    updatedAt: result.ok ? now.toISOString() : prevStatus(key).updatedAt || null,
    count: 0,
  };
  return result.ok ? result.matches : prevSource(key);
};
let psMatches = pick('pandascore', ps);
const lpMatches = pick('liquipedia', lp);

// Jogos que vêm da Liquipedia não são duplicados com os da PandaScore.
const lpGames = new Set(lpMatches.map((m) => m.game));
psMatches = psMatches.filter((m) => !lpGames.has(m.game));

const minDate = now.getTime() - DAYS_BACK * 864e5;
const maxDate = now.getTime() + (DAYS_AHEAD + 1) * 864e5;
const matches = [...psMatches, ...lpMatches]
  .filter((m) => {
    const t = new Date(m.begin).getTime();
    return t >= minDate && t <= maxDate;
  })
  .sort((a, b) => new Date(a.begin) - new Date(b.begin));

for (const m of matches) sources[m.source] && sources[m.source].count++;

const output = {
  version: 1,
  demo: false,
  generatedAt: now.toISOString(),
  sources,
  matches,
};

if (!ps.ok && !lp.ok && !previous) {
  console.error('Nenhuma fonte respondeu e não há dados anteriores. Nada foi gravado.');
  process.exit(1);
}

await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(output));
console.log(`→ ${matches.length} partidas gravadas em app/data/matches.json`);
