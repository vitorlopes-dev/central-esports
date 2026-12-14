// Gera app/data/matches.json com dados de EXEMPLO (equipes fictícias), para ver a interface
// antes da primeira coleta real. O app mostra um aviso enquanto estiver com esses dados.
// Uso: node scripts/make-demo.mjs

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../app/data/matches.json');

const SETS = {
  cs2: { t: ['Major de Exemplo', 'Liga Pro Exemplo'], teams: ['Falcões', 'Lobos Cinzentos', 'Nova Aurora', 'Pulso', 'Vértice', 'Brasa', 'Órbita', 'Titânio'] },
  lol: { t: ['Mundial de Exemplo', 'Liga Regional Exemplo'], teams: ['Dragões Azuis', 'Fênix', 'Sentinelas', 'Rúnicos', 'Zênite', 'Corvo'] },
  valorant: { t: ['Champions Exemplo', 'Desafiantes Exemplo'], teams: ['Spectra', 'Neon Rush', 'Lâmina', 'Eclipse', 'Horizonte', 'Kairo'] },
  deadlock: { t: ['Copa Deadlock Exemplo'], teams: ['Patrões', 'Relíquia', 'Engrenagem', 'Sombra Urbana'] },
};

const now = Date.now();
const H = 3600e3;
const matches = [];
let id = 1;
// Distribui partidas entre ontem e daqui a 6 dias.
const offsets = [-26, -20, -5, -3.5, -1, -0.3, 0.7, 2, 3.5, 6, 9, 22, 26, 30, 48, 52, 75, 100, 130];

for (const [game, s] of Object.entries(SETS)) {
  offsets.forEach((off, i) => {
    if ((i + game.length) % 3 === 0) return; // varia a quantidade por jogo
    const begin = new Date(Math.round((now + off * H) / 9e5) * 9e5); // arredonda para 15 min
    const a = s.teams[i % s.teams.length];
    const b = s.teams[(i + 3) % s.teams.length];
    const bestOf = game === 'lol' ? (i % 2 ? 5 : 1) : 3;
    const status = off < -2 ? 'finished' : off < 0 ? 'live' : 'upcoming';
    const win = Math.ceil(bestOf / 2);
    const sa = status === 'finished' ? (i % 2 ? win : i % win) : status === 'live' ? 1 : null;
    const sb = status === 'finished' ? (i % 2 ? i % win : win) : status === 'live' ? (i % 2) : null;
    matches.push({
      id: `demo-${id++}`,
      game,
      status,
      begin: begin.toISOString(),
      tournament: s.t[i % s.t.length],
      league: s.t[i % s.t.length],
      leagueLogo: null,
      stage: i % 2 ? 'Fase de grupos' : 'Playoffs',
      bestOf,
      teams: [
        { name: a, acronym: a.slice(0, 3).toUpperCase(), logo: null, score: sa, winner: status === 'finished' && sa > sb },
        { name: b, acronym: b.slice(0, 3).toUpperCase(), logo: null, score: sb, winner: status === 'finished' && sb > sa },
      ],
      streams: status === 'finished' ? [] : [
        { url: 'https://www.twitch.tv/', lang: 'pt', official: true, main: true },
        { url: 'https://www.youtube.com/', lang: 'en', official: true, main: false },
      ],
      source: 'demo',
    });
  });
}

matches.sort((x, y) => new Date(x.begin) - new Date(y.begin));
await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify({ version: 1, demo: true, generatedAt: new Date().toISOString(), sources: {}, matches }));
console.log(`Dados de exemplo gravados: ${matches.length} partidas`);
