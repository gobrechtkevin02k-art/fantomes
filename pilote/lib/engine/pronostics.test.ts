import { describe, expect, it } from "vitest";
import type { Reglages, Selection } from "../types";
import { combinerPronostics } from "./pronostics";
import { planDuJour } from "./conseiller";
import { calculerBankroll, protections } from "./bankroll";
import { reglagesParDefaut } from "../reglages";

const T = Date.parse("2026-12-02T08:00:00Z"); // mercredi 9h à Paris
const TZ = "Europe/Paris";

function fav(id: string, odds: number, p: number, heureUtc: string, sport = "basketball_nba"): Selection {
  return {
    id: `${id}|h2h|A`,
    eventId: id,
    sportKey: sport,
    sportTitle: "NBA",
    commence: heureUtc,
    home: `${id}-dom`,
    away: `${id}-ext`,
    market: "h2h",
    ligne: "h2h",
    issue: "A",
    label: `Victoire ${id}`,
    odds,
    fairProb: p,
    fairOdds: 1 / p,
    impliedProb: 1 / odds,
    edge: p * odds - 1,
    sigma: 0.1,
    confidence: 20,
    facteurs: { marche: 90, accord: 90, delai: 100, niveau: 100 },
    books: 8,
    sharp: true,
    suspect: false,
  };
}

describe("pronostics regroupés à une cote minimum", () => {
  const legs = [
    fav("a", 1.22, 0.78, "2026-12-02T19:00:00Z"),
    fav("b", 1.25, 0.75, "2026-12-02T19:30:00Z"),
    fav("c", 1.3, 0.72, "2026-12-02T20:00:00Z"),
    fav("d", 1.17, 0.81, "2026-12-02T20:30:00Z"),
    fav("e", 1.95, 0.71, "2026-12-02T21:00:00Z"), // déjà au-dessus de 1,80 : reste un pari simple
    fav("f", 1.2, 0.8, "2026-12-03T19:00:00Z"), // autre jour : jamais mélangé avec mercredi
  ];

  it("chaque pari atteint la cote voulue, chaque pronostic sert une fois, sans mélanger les jours", () => {
    const paris = combinerPronostics(legs, 1.8, 3, TZ);
    expect(paris.length).toBeGreaterThan(0);
    for (const c of paris) {
      expect(c.cote).toBeGreaterThanOrEqual(1.8);
      expect(new Set(c.jambes.map((j) => j.commence.slice(0, 10))).size).toBe(1);
    }
    const ids = paris.flatMap((c) => c.jambes.map((j) => j.eventId));
    expect(new Set(ids).size).toBe(ids.length);
    expect(paris.some((c) => c.jambes.length === 1 && c.jambes[0].eventId === "e")).toBe(true);
    expect(ids).not.toContain("f"); // seul ce jour-là, il ne peut pas atteindre 1,80
  });

  it("sans cote minimum, chaque pronostic reste un pari simple", () => {
    expect(combinerPronostics(legs, 1, 3, TZ)).toHaveLength(legs.length);
  });

  it("le plan du jour propose des combinés à 1,80 construits avec des pronostics à 70 % et plus", () => {
    const base = reglagesParDefaut();
    const r: Reglages = { ...base, bankrollInitiale: 500, classique: { ...base.classique, coteCible: 1.8 }, conseiller: { ...base.conseiller, fuseau: TZ, attendreCompos: false } };
    const bk = calculerBankroll({ reglages: r, paris: [], mouvements: [] });
    const ctx = { reglages: r, poches: bk.poches, total: bk.total, protections: protections(r, [], bk, T) };
    const plan = planDuJour([...legs, fav("g", 1.1, 0.6, "2026-12-02T19:00:00Z")], ctx, [], T, {});
    const items = plan.sessions.flatMap((s) => s.items);
    expect(items.length).toBeGreaterThan(0);
    for (const it of items) {
      expect(it.cote).toBeGreaterThanOrEqual(1.8);
      for (const s of it.selections) expect(s.fairProb).toBeGreaterThanOrEqual(0.7);
    }
    const combine = items.find((i) => i.type === "combine");
    expect(combine?.message).toMatch(/Combiné de \d pronostics/);
    expect(combine?.message).toMatch(/% de chances que tout passe/);
    expect(plan.message).toMatch(/Si tout passe/);
  });

  it("par défaut, la cote minimum est 1,50 : des combinés de 2 sélections, donc plus de paris", () => {
    const base = reglagesParDefaut();
    expect(base.classique.coteCible).toBe(1.5);
    const paris = combinerPronostics(legs, base.classique.coteCible!, base.classique.jambesMax!, TZ);
    for (const c of paris) expect(c.cote).toBeGreaterThanOrEqual(1.5);
    expect(paris.filter((c) => c.jambes.length === 2).length).toBeGreaterThanOrEqual(2);
    expect(paris.length).toBeGreaterThan(combinerPronostics(legs, 1.8, 3, TZ).length);
  });
});
