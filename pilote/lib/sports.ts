// Catalogue des compétitions les plus courantes (clés de The Odds API) avec leur nom en français.

export interface SportCatalogue {
  key: string;
  titre: string;
  groupe: string;
  emoji: string;
}

export const CATALOGUE: SportCatalogue[] = [
  { key: "soccer_france_ligue_one", titre: "Ligue 1", groupe: "Football", emoji: "⚽" },
  { key: "soccer_france_ligue_two", titre: "Ligue 2", groupe: "Football", emoji: "⚽" },
  { key: "soccer_epl", titre: "Premier League", groupe: "Football", emoji: "⚽" },
  { key: "soccer_efl_champ", titre: "Championship (Angleterre D2)", groupe: "Football", emoji: "⚽" },
  { key: "soccer_spain_la_liga", titre: "LaLiga", groupe: "Football", emoji: "⚽" },
  { key: "soccer_spain_segunda_division", titre: "LaLiga 2", groupe: "Football", emoji: "⚽" },
  { key: "soccer_italy_serie_a", titre: "Serie A", groupe: "Football", emoji: "⚽" },
  { key: "soccer_italy_serie_b", titre: "Serie B", groupe: "Football", emoji: "⚽" },
  { key: "soccer_germany_bundesliga", titre: "Bundesliga", groupe: "Football", emoji: "⚽" },
  { key: "soccer_germany_bundesliga2", titre: "2. Bundesliga", groupe: "Football", emoji: "⚽" },
  { key: "soccer_portugal_primeira_liga", titre: "Liga Portugal", groupe: "Football", emoji: "⚽" },
  { key: "soccer_netherlands_eredivisie", titre: "Eredivisie", groupe: "Football", emoji: "⚽" },
  { key: "soccer_belgium_first_div", titre: "Pro League (Belgique)", groupe: "Football", emoji: "⚽" },
  { key: "soccer_turkey_super_league", titre: "Süper Lig (Turquie)", groupe: "Football", emoji: "⚽" },
  { key: "soccer_uefa_champs_league", titre: "Ligue des champions", groupe: "Football", emoji: "⚽" },
  { key: "soccer_uefa_europa_league", titre: "Ligue Europa", groupe: "Football", emoji: "⚽" },
  { key: "soccer_uefa_europa_conference_league", titre: "Ligue Conférence", groupe: "Football", emoji: "⚽" },
  { key: "basketball_nba", titre: "NBA", groupe: "Basket", emoji: "🏀" },
  { key: "basketball_euroleague", titre: "Euroleague", groupe: "Basket", emoji: "🏀" },
  { key: "tennis_atp", titre: "Tennis ATP (tous les tournois en cours)", groupe: "Tennis", emoji: "🎾" },
  { key: "tennis_wta", titre: "Tennis WTA (tous les tournois en cours)", groupe: "Tennis", emoji: "🎾" },
  { key: "icehockey_nhl", titre: "NHL", groupe: "Hockey", emoji: "🏒" },
  { key: "americanfootball_nfl", titre: "NFL", groupe: "Foot US", emoji: "🏈" },
  { key: "rugbyunion_six_nations", titre: "Tournoi des Six Nations", groupe: "Rugby", emoji: "🏉" },
];

/**
 * Compétitions suivies par défaut. Les championnats moins exposés (D2, petites ligues, Euroleague…)
 * sont inclus exprès : Winamax y ajuste ses cotes plus lentement, ce qui crée plus d'occasions.
 */
export const SPORTS_PAR_DEFAUT = [
  "soccer_france_ligue_one",
  "soccer_france_ligue_two",
  "soccer_epl",
  "soccer_efl_champ",
  "soccer_spain_la_liga",
  "soccer_spain_segunda_division",
  "soccer_italy_serie_a",
  "soccer_italy_serie_b",
  "soccer_germany_bundesliga",
  "soccer_germany_bundesliga2",
  "soccer_portugal_primeira_liga",
  "soccer_netherlands_eredivisie",
  "soccer_belgium_first_div",
  "soccer_turkey_super_league",
  "soccer_uefa_champs_league",
  "soccer_uefa_europa_league",
  "soccer_uefa_europa_conference_league",
  "basketball_nba",
  "basketball_euroleague",
  "icehockey_nhl",
  "tennis_atp",
  "tennis_wta",
];

/** Ancienne liste par défaut : les profils qui l'ont gardée telle quelle passent à la nouvelle. */
export const ANCIENS_SPORTS_PAR_DEFAUT = [
  "soccer_france_ligue_one",
  "soccer_epl",
  "soccer_spain_la_liga",
  "soccer_italy_serie_a",
  "soccer_germany_bundesliga",
  "soccer_uefa_champs_league",
  "basketball_nba",
];

/**
 * Clés « tous les tournois » : The Odds API publie une clé par tournoi de tennis (tennis_atp_aus_open…),
 * active seulement pendant le tournoi. Ces clés regroupées sont remplacées par les tournois en cours.
 */
export const GROUPES_SPORTS: Record<string, string> = { tennis_atp: "tennis_atp_", tennis_wta: "tennis_wta_" };

export function developperSports(sports: string[], actifs: { key: string; active: boolean; outrights: boolean }[]): string[] {
  const out = new Set<string>();
  for (const s of sports) {
    const prefixe = GROUPES_SPORTS[s];
    if (!prefixe) out.add(s);
    else for (const a of actifs) if (a.active && !a.outrights && a.key.startsWith(prefixe)) out.add(a.key);
  }
  return [...out];
}

const parCle = new Map(CATALOGUE.map((s) => [s.key, s]));

export function nomSport(key: string, titreApi?: string): string {
  const connu = parCle.get(key)?.titre ?? titreApi;
  if (connu) return connu;
  // Les tournois de tennis ont chacun leur clé (tennis_atp_aus_open_singles…).
  if (key.startsWith("tennis_atp_")) return "Tennis ATP";
  if (key.startsWith("tennis_wta_")) return "Tennis WTA";
  return key;
}

export function emojiSport(key: string): string {
  const s = parCle.get(key);
  if (s) return s.emoji;
  if (key.startsWith("soccer")) return "⚽";
  if (key.startsWith("basketball")) return "🏀";
  if (key.startsWith("tennis")) return "🎾";
  if (key.startsWith("icehockey")) return "🏒";
  if (key.startsWith("americanfootball")) return "🏈";
  if (key.startsWith("rugby")) return "🏉";
  if (key.startsWith("baseball")) return "⚾";
  if (key.startsWith("mma") || key.startsWith("boxing")) return "🥊";
  return "🏆";
}

/** Bookmakers demandés à The Odds API (10 maximum pour un coût d'un crédit par marché). */
export const BOOKMAKERS_API = [
  "winamax_fr",
  "pinnacle",
  "betfair_ex_eu",
  "betclic_fr",
  "unibet_fr",
  "pmu_fr",
  "netbet_fr",
  "marathonbet",
  "onexbet",
  "sport888",
];
