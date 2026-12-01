// Mode pronostics avec cote minimum par pari : les pronostics retenus (chaque sélection ≥ le seuil de chance)
// sont regroupés en combinés qui atteignent la cote voulue (1,80 par défaut), jour par jour,
// en cherchant à chaque fois la combinaison qui a le plus de chances de passer.
// Un pronostic déjà coté au-dessus de la cible reste un pari simple.

import type { Selection } from "../types";
import { evaluerCombo, meilleursCombosParTaille, type Combo } from "./combos";
import { cleJour } from "./temps";

export const COTE_CIBLE_DEFAUT = 1.8;
export const JAMBES_MAX_DEFAUT = 3;

/**
 * Regroupe les pronostics en paris qui atteignent `cible`. Chaque pronostic sert au plus une fois,
 * une seule sélection par match, et les combinés ne mélangent pas les jours (ils se règlent le jour même).
 * Les pronostics qui ne peuvent entrer dans aucun pari à la cote voulue sont laissés de côté.
 */
export function combinerPronostics(legs: Selection[], cible: number, jambesMax: number, fuseau: string): Combo[] {
  if (!(cible > 1)) return legs.map((s) => evaluerCombo([s]));
  const parJour = new Map<string, Selection[]>();
  for (const s of legs) {
    const j = cleJour(Date.parse(s.commence), fuseau);
    parJour.set(j, [...(parJour.get(j) ?? []), s]);
  }
  const out: Combo[] = [];
  for (const jour of [...parJour.keys()].sort()) {
    let restants = parJour.get(jour)!;
    for (;;) {
      const candidats = meilleursCombosParTaille(restants, cible, Math.max(1, jambesMax))
        .filter((x): x is Selection[] => !!x)
        .map(evaluerCombo)
        .filter((c) => c.cote >= cible - 1e-9);
      if (!candidats.length) break;
      // Le plus de chances de passer ; à chances égales, le moins de sélections.
      const choisi = candidats.sort((a, b) => b.probaJuste - a.probaJuste || a.jambes.length - b.jambes.length)[0];
      out.push(choisi);
      const pris = new Set(choisi.jambes.map((s) => s.eventId));
      restants = restants.filter((s) => !pris.has(s.eventId));
    }
  }
  return out.sort((a, b) => a.premierMatch.localeCompare(b.premierMatch));
}
