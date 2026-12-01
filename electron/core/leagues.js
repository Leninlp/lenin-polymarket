// Ligas soportadas en la fase 1 (deportes) y cómo se mapean entre Polymarket, ESPN y The Odds API.
// fetch: 'tag' consulta /markets por etiqueta (ligas con cientos de mercados por partido, como NBA/NFL);
//        'series' consulta /events por serie (fútbol y tenis, donde las etiquetas no cubren los partidos).
// sdMargin / sdTotal: desviación típica del margen y del total de puntos, usada para convertir
// líneas de casas de apuestas en probabilidades para hándicaps y totales con otra línea.
export const LEAGUES = {
  nba: { code: 'nba', name: 'NBA', sport: 'basketball', emoji: '🏀', tagId: 745, seriesId: 10345, fetch: 'tag', ordering: 'away', espn: 'basketball/nba', odds: 'basketball_nba', sdMargin: 12.5, sdTotal: 18, homeAdv: 0.03 },
  nfl: { code: 'nfl', name: 'NFL', sport: 'football', emoji: '🏈', tagId: 450, seriesId: 12185, fetch: 'tag', ordering: 'away', espn: 'football/nfl', odds: 'americanfootball_nfl', sdMargin: 13.5, sdTotal: 13.5, homeAdv: 0.025 },
  epl: { code: 'epl', name: 'Premier League', sport: 'soccer', emoji: '⚽', tagId: 306, seriesId: 10188, fetch: 'series', ordering: 'home', espn: 'soccer/eng.1', odds: 'soccer_epl', homeAdv: 0.05 },
  lal: { code: 'lal', name: 'LaLiga', sport: 'soccer', emoji: '⚽', tagId: 780, seriesId: 10193, fetch: 'series', ordering: 'home', espn: 'soccer/esp.1', odds: 'soccer_spain_la_liga', homeAdv: 0.05 },
  ucl: { code: 'ucl', name: 'Champions League', sport: 'soccer', emoji: '⚽', tagId: 1234, seriesId: 10204, fetch: 'series', ordering: 'home', espn: 'soccer/uefa.champions', odds: 'soccer_uefa_champs_league', homeAdv: 0.05 },
  sea: { code: 'sea', name: 'Serie A', sport: 'soccer', emoji: '⚽', tagId: 100618, seriesId: 10203, fetch: 'series', ordering: 'home', espn: 'soccer/ita.1', odds: 'soccer_italy_serie_a', homeAdv: 0.05 },
  bun: { code: 'bun', name: 'Bundesliga', sport: 'soccer', emoji: '⚽', tagId: 1494, seriesId: 10194, fetch: 'series', ordering: 'home', espn: 'soccer/ger.1', odds: 'soccer_germany_bundesliga', homeAdv: 0.05 },
  fl1: { code: 'fl1', name: 'Ligue 1', sport: 'soccer', emoji: '⚽', tagId: 102070, seriesId: 10195, fetch: 'series', ordering: 'home', espn: 'soccer/fra.1', odds: 'soccer_france_ligue_one', homeAdv: 0.05 },
  mls: { code: 'mls', name: 'MLS', sport: 'soccer', emoji: '⚽', tagId: 100100, seriesId: 10189, fetch: 'series', ordering: 'home', espn: 'soccer/usa.1', odds: 'soccer_usa_mls', homeAdv: 0.05 },
  atp: { code: 'atp', name: 'Tenis ATP', sport: 'tennis', emoji: '🎾', tagId: 101232, seriesId: 10365, fetch: 'series', ordering: 'home', espn: null, odds: 'tennis_atp', homeAdv: 0 },
};

// En fútbol solo se modela el 1X2 (ganador/empate); hándicaps asiáticos y totales de goles quedan para una fase posterior.
export const MODELED_TYPES = { basketball: ['moneyline', 'spreads', 'totals'], football: ['moneyline', 'spreads', 'totals'], soccer: ['moneyline'], tennis: ['moneyline'] };

export const SPORT_LABEL = { basketball: 'Baloncesto', football: 'Fútbol americano', soccer: 'Fútbol', tennis: 'Tenis' };
