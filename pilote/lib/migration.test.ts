import { describe, expect, it } from "vitest";
import { migrerReglages, reglagesParDefaut } from "./store";
import { ANCIENS_SPORTS_PAR_DEFAUT, SPORTS_PAR_DEFAUT, developperSports } from "./sports";

describe("migration des réglages et championnats", () => {
  it("passe l'ancienne liste par défaut à la nouvelle et retire les marchés que Winamax ne fournit pas", () => {
    const r = { ...reglagesParDefaut(), sports: [...ANCIENS_SPORTS_PAR_DEFAUT].reverse(), marches: ["totals", "h2h"] as ("h2h" | "totals")[] };
    const m = migrerReglages(r);
    expect(m.sports).toEqual(SPORTS_PAR_DEFAUT);
    expect(m.marches).toEqual(["h2h"]);
  });
  it("ne touche pas aux choix faits à la main", () => {
    const r = { ...reglagesParDefaut(), sports: ["soccer_france_ligue_one", "basketball_nba"], marches: ["h2h", "spreads"] as ("h2h" | "spreads")[] };
    expect(migrerReglages(r)).toBe(r);
  });
  it("remplace « tous les tournois » par les tournois de tennis en cours", () => {
    const actifs = [
      { key: "tennis_atp_aus_open_singles", active: true, outrights: false },
      { key: "tennis_wta_aus_open_singles", active: true, outrights: false },
      { key: "tennis_atp_wimbledon", active: false, outrights: false },
    ];
    expect(developperSports(["soccer_epl", "tennis_atp"], actifs)).toEqual(["soccer_epl", "tennis_atp_aus_open_singles"]);
    expect(developperSports(["tennis_wta"], [])).toEqual([]);
  });
});
