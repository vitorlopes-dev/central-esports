// Catálogo de jogos conhecidos. Usado pelo app (cores, nomes) e pelo coletor (mapeamento de fontes).
// Para adicionar um jogo novo: inclua uma entrada aqui. Jogos que a PandaScore enviar e que não
// estiverem nesta lista também aparecem no app, com nome e cor genéricos.

export const GAMES = [
  { id: 'cs2',          name: 'Counter-Strike 2',    short: 'CS2',   color: '#f2a93b', pandascore: ['csgo', 'cs-go', 'cs-2', 'cs2', 'counter-strike'] },
  { id: 'lol',          name: 'League of Legends',   short: 'LoL',   color: '#c8aa6e', pandascore: ['league-of-legends', 'lol'] },
  { id: 'valorant',     name: 'Valorant',            short: 'VAL',   color: '#ff4655', pandascore: ['valorant'] },
  { id: 'deadlock',     name: 'Deadlock',            short: 'DL',    color: '#9b8cff', pandascore: ['deadlock'], liquipedia: 'deadlock' },
  { id: 'dota2',        name: 'Dota 2',              short: 'Dota',  color: '#e0503c', pandascore: ['dota-2', 'dota2'] },
  { id: 'r6',           name: 'Rainbow Six Siege',   short: 'R6',    color: '#4aa3ff', pandascore: ['r6-siege', 'r6siege', 'rainbow-six-siege'] },
  { id: 'overwatch',    name: 'Overwatch 2',         short: 'OW',    color: '#fa9c1e', pandascore: ['ow', 'overwatch', 'overwatch-2'] },
  { id: 'rocketleague', name: 'Rocket League',       short: 'RL',    color: '#2b9bf4', pandascore: ['rl', 'rocket-league'] },
  { id: 'cod',          name: 'Call of Duty',        short: 'CoD',   color: '#7fbf4d', pandascore: ['cod-mw', 'cod', 'call-of-duty'] },
  { id: 'pubg',         name: 'PUBG',                short: 'PUBG',  color: '#f5c518', pandascore: ['pubg'] },
  { id: 'mlbb',         name: 'Mobile Legends',      short: 'MLBB',  color: '#3fb4e5', pandascore: ['mlbb', 'mobile-legends'] },
  { id: 'wildrift',     name: 'LoL: Wild Rift',      short: 'WR',    color: '#33c3c3', pandascore: ['lol-wild-rift', 'wild-rift'] },
  { id: 'sc2',          name: 'StarCraft II',        short: 'SC2',   color: '#5bc0eb', pandascore: ['starcraft-2', 'sc2'] },
  { id: 'kog',          name: 'King of Glory',       short: 'KoG',   color: '#e5a43f', pandascore: ['kog', 'king-of-glory'] },
];

// Jogos ativados na primeira vez que o app é aberto.
export const DEFAULT_ENABLED = ['cs2', 'lol', 'valorant', 'deadlock'];

export function gameBySlug(slug) {
  const s = String(slug || '').toLowerCase();
  return GAMES.find((g) => g.pandascore && g.pandascore.includes(s)) || null;
}

export function gameById(id) {
  return GAMES.find((g) => g.id === id) || null;
}
