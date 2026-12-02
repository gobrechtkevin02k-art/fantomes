// Client serveur pour The Odds API (https://the-odds-api.com), avec un cache mémoire pour économiser le quota.
// La clé reste côté serveur : elle n'est jamais envoyée au navigateur.

import "server-only";
import type { Bookmaker, MarketKey, Quota, ScoreEvent, SportEvent, SportInfo } from "./types";
import { BOOKMAKERS_API, developperSports } from "./sports";

const BASE = "https://api.the-odds-api.com/v4";
const TTL_COTES = 10 * 60_000;
const TTL_SCORES = 5 * 60_000; // court : les scores servent au suivi en temps réel
const TTL_SPORTS = 6 * 3_600_000;
const TTL_EVENEMENTS = 20 * 60_000;

interface Entree<T> {
  t: number;
  data: T;
}
const cache = new Map<string, Entree<unknown>>();
let dernierQuota: Quota = { remaining: null, used: null };

export const cleApi = () => process.env.ODDS_API_KEY?.trim() || "";
export const cleSportValide = (s: string) => /^[a-z0-9_]{2,80}$/.test(s);

// The Odds API refuse les rafales (« 429 Requests are too frequent ») : les demandes partent au plus
// deux à la fois, espacées, et un refus pour cause de rafale est retenté après une courte pause.
const EN_PARALLELE = 2;
const ESPACEMENT_MS = 200;
let enCours = 0;
let dernierDepart = 0;
const attente: (() => void)[] = [];
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function obtenirPlace(): Promise<void> {
  if (enCours >= EN_PARALLELE) await new Promise<void>((r) => attente.push(r));
  enCours++;
  const delai = dernierDepart + ESPACEMENT_MS - Date.now();
  dernierDepart = Math.max(Date.now(), dernierDepart + ESPACEMENT_MS);
  if (delai > 0) await pause(delai);
}

function libererPlace() {
  enCours--;
  attente.shift()?.();
}

async function envoyerEspace(url: string): Promise<Response> {
  for (let essai = 0; ; essai++) {
    await obtenirPlace();
    let res: Response;
    try {
      res = await fetch(url, { cache: "no-store", headers: { Accept: "application/json" } });
    } finally {
      libererPlace();
    }
    if (res.status !== 429 || essai >= 3) return res;
    await pause(1000 * 2 ** essai); // 1 s, 2 s, 4 s
  }
}

async function appeler<T>(chemin: string, params: Record<string, string>, ttl: number): Promise<T> {
  const cleCache = `${chemin}?${new URLSearchParams(params).toString()}`;
  const hit = cache.get(cleCache) as Entree<T> | undefined;
  if (hit && Date.now() - hit.t < ttl) return hit.data;

  const url = `${BASE}${chemin}?${new URLSearchParams({ ...params, apiKey: cleApi() }).toString()}`;
  const res = await envoyerEspace(url);
  const rem = res.headers.get("x-requests-remaining");
  const used = res.headers.get("x-requests-used");
  if (rem !== null || used !== null) dernierQuota = { remaining: rem !== null ? Number(rem) : null, used: used !== null ? Number(used) : null };
  if (!res.ok) {
    let msg = `${res.status}`;
    try {
      const j = (await res.json()) as { message?: string };
      if (j.message) msg += ` ${j.message}`;
    } catch {
      /* corps non JSON */
    }
    throw new Error(msg);
  }
  const data = (await res.json()) as T;
  cache.set(cleCache, { t: Date.now(), data });
  return data;
}

export const quota = () => dernierQuota;

/**
 * Diagnostic : cotes d'un marché « additionnel » (buteurs…) pour un match, sans cache.
 * Ces marchés se demandent match par match ; le coût réel est renvoyé par The Odds API (x-requests-last).
 */
export async function diagnosticMarche(
  sport: string,
  evenement: string,
  marche: string,
  cible: { bookmakers?: string; regions?: string },
): Promise<{ statut: number; cout: number | null; erreur?: string; bookmakers?: { key: string; issues: number; exemples: string[] }[] }> {
  const params = new URLSearchParams({ markets: marche, oddsFormat: "decimal", dateFormat: "iso", apiKey: cleApi(), ...(cible.bookmakers ? { bookmakers: cible.bookmakers } : { regions: cible.regions ?? "eu" }) });
  const res = await envoyerEspace(`${BASE}/sports/${sport}/events/${evenement}/odds?${params.toString()}`);
  const rem = res.headers.get("x-requests-remaining");
  const used = res.headers.get("x-requests-used");
  if (rem !== null || used !== null) dernierQuota = { remaining: rem !== null ? Number(rem) : null, used: used !== null ? Number(used) : null };
  const dernier = res.headers.get("x-requests-last");
  const cout = dernier !== null ? Number(dernier) : null;
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { message?: string };
    return { statut: res.status, cout, erreur: j.message ?? String(res.status) };
  }
  const data = (await res.json()) as { bookmakers?: { key: string; markets: { key: string; outcomes: { name: string; description?: string; price: number }[] }[] }[] };
  return {
    statut: res.status,
    cout,
    bookmakers: (data.bookmakers ?? []).map((b) => {
      const issues = b.markets.flatMap((m) => m.outcomes);
      return { key: b.key, issues: issues.length, exemples: issues.slice(0, 4).map((o) => `${o.description ?? o.name} ${o.price}`) };
    }),
  };
}

/** Prochains matchs d'un sport (gratuit) : identifiant, équipes, date. */
export async function prochainsMatchs(sport: string): Promise<{ id: string; home: string; away: string; commence: string }[]> {
  const data = await appeler<{ id: string; home_team: string; away_team: string; commence_time: string }[]>(`/sports/${sport}/events`, { dateFormat: "iso" }, 20 * 60_000);
  return data.map((e) => ({ id: e.id, home: e.home_team, away: e.away_team, commence: e.commence_time }));
}

interface ApiOutcome {
  name: string;
  price: number;
  point?: number;
  link?: string;
  sid?: string;
}
interface ApiEvent {
  id: string;
  sport_key: string;
  sport_title: string;
  commence_time: string;
  home_team: string;
  away_team: string;
  bookmakers?: { key: string; title: string; link?: string; sid?: string; markets: { key: string; link?: string; sid?: string; outcomes: ApiOutcome[] }[] }[];
}

const MARCHES_CONNUS = new Set<MarketKey>(["h2h", "totals", "spreads"]);

function normaliser(e: ApiEvent): SportEvent {
  const bookmakers: Bookmaker[] = (e.bookmakers ?? []).map((b) => ({
    key: b.key,
    title: b.title,
    link: b.link,
    ...(b.sid ? { sid: String(b.sid) } : {}),
    markets: b.markets
      .filter((m) => MARCHES_CONNUS.has(m.key as MarketKey))
      .map((m) => ({
        key: m.key as MarketKey,
        link: m.link,
        outcomes: m.outcomes.map((o) => ({ name: o.name, price: Number(o.price), point: o.point, link: o.link, ...(o.sid ? { sid: String(o.sid) } : {}) })),
      })),
  }));
  return { id: e.id, sportKey: e.sport_key, sportTitle: e.sport_title, commence: e.commence_time, home: e.home_team, away: e.away_team, bookmakers };
}

export async function cotesLive(sport: string, marches: MarketKey[], ttl = TTL_COTES): Promise<SportEvent[]> {
  const data = await appeler<ApiEvent[]>(
    `/sports/${sport}/odds`,
    {
      bookmakers: BOOKMAKERS_API.join(","),
      markets: marches.join(","),
      oddsFormat: "decimal",
      dateFormat: "iso",
      includeLinks: "true",
      includeSids: "true",
    },
    ttl,
  );
  return data.map(normaliser);
}

interface ApiScore {
  id: string;
  sport_key: string;
  commence_time: string;
  completed: boolean;
  home_team: string;
  away_team: string;
  scores: { name: string; score: string }[] | null;
}

export async function scoresLive(sport: string, joursAvant: number, ttl = TTL_SCORES): Promise<ScoreEvent[]> {
  const data = await appeler<ApiScore[]>(`/sports/${sport}/scores`, { daysFrom: String(joursAvant), dateFormat: "iso" }, ttl);
  return data.map((s) => ({
    id: s.id,
    sportKey: s.sport_key,
    commence: s.commence_time,
    completed: s.completed,
    home: s.home_team,
    away: s.away_team,
    scores: s.scores ? s.scores.map((x) => ({ name: x.name, score: Number(x.score) })) : null,
  }));
}

interface ApiSport {
  key: string;
  group: string;
  title: string;
  active: boolean;
  has_outrights: boolean;
}

export async function sportsLive(): Promise<SportInfo[]> {
  const data = await appeler<ApiSport[]>("/sports", {}, TTL_SPORTS);
  return data.map((s) => ({ key: s.key, group: s.group, title: s.title, active: s.active, outrights: s.has_outrights }));
}

// ---------------------------------------------------------------------------
// Économie de crédits : la liste des sports et la liste des matchs d'un sport sont gratuites chez
// The Odds API. On s'en sert pour ne demander les cotes (payantes) que là où il y a des matchs.

interface ApiEventSimple {
  id: string;
  commence_time: string;
}

/** Dates de début des matchs à venir d'un sport (gratuit). */
export async function evenementsLive(sport: string): Promise<string[]> {
  const data = await appeler<ApiEventSimple[]>(`/sports/${sport}/events`, { dateFormat: "iso" }, TTL_EVENEMENTS);
  return data.map((e) => e.commence_time);
}

/**
 * Sports à interroger : les groupes (tennis_atp…) remplacés par les tournois en cours, puis seulement
 * ceux qui ont au moins un match dans les `heures` à venir. En cas d'erreur sur la liste des matchs,
 * le sport est gardé (mieux vaut dépenser un crédit que rater une occasion).
 */
export async function sportsAvecMatchs(sports: string[], maintenant: number, heures = 24 * 21): Promise<string[]> {
  const actifs = sports.some((s) => s.startsWith("tennis_")) ? await sportsLive().catch(() => []) : [];
  const liste = developperSports(sports, actifs);
  const limite = maintenant + heures * 3_600_000;
  const garder = await Promise.all(
    liste.map(async (s) => {
      try {
        const dates = await evenementsLive(s);
        return dates.some((d) => {
          const t = Date.parse(d);
          return t > maintenant && t <= limite;
        });
      } catch {
        return true;
      }
    }),
  );
  return liste.filter((_, i) => garder[i]);
}

// ---------------------------------------------------------------------------
// Historique (offres payantes de The Odds API) : instantanés de cotes passés, pour le backtest.
// Coût : 1 crédit pour la liste des matchs, 10 crédits par marché pour un instantané de cotes.

const TTL_HISTORIQUE = 24 * 3_600_000; // un instantané passé ne change plus

interface Enveloppe<T> {
  timestamp?: string;
  data?: T;
}

export async function historiqueMatchs(sport: string, dateIso: string): Promise<{ id: string; commence: string; home: string; away: string }[]> {
  const r = await appeler<Enveloppe<ApiEvent[]> | ApiEvent[]>(`/historical/sports/${sport}/events`, { date: dateIso, dateFormat: "iso" }, TTL_HISTORIQUE);
  const data = Array.isArray(r) ? r : (r.data ?? []);
  return data.map((e) => ({ id: e.id, commence: e.commence_time, home: e.home_team, away: e.away_team }));
}

export async function historiqueCotes(sport: string, dateIso: string, marches: MarketKey[]): Promise<{ t: string; events: SportEvent[] }> {
  const r = await appeler<Enveloppe<ApiEvent[]> | ApiEvent[]>(
    `/historical/sports/${sport}/odds`,
    { date: dateIso, bookmakers: BOOKMAKERS_API.join(","), markets: marches.join(","), oddsFormat: "decimal", dateFormat: "iso" },
    TTL_HISTORIQUE,
  );
  const data = Array.isArray(r) ? r : (r.data ?? []);
  return { t: (!Array.isArray(r) && r.timestamp) || dateIso, events: data.map(normaliser) };
}
