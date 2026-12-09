// Réglages par défaut (module sans React : utilisable côté serveur, dans les tests et le backtest).

import type { Reglages } from "./types";
import { ANCIENS_SPORTS_PAR_DEFAUT, SPORTS_PAR_DEFAUT } from "./sports";

export function reglagesParDefaut(): Reglages {
  const dans6mois = new Date();
  dans6mois.setMonth(dans6mois.getMonth() + 6);
  return {
    bankrollInitiale: 100,
    dateDebut: new Date().toISOString(),
    allocation: { classique: 80, objectif: 15, jackpot: 5 },
    profil: "equilibre",
    objectif: { montant: 200, date: dans6mois.toISOString().slice(0, 10) },
    stopLossJour: 10,
    stopLossSemaine: 20,
    expositionMax: 15,
    miseMin: 0.1,
    arrondi: 0.1,
    sports: SPORTS_PAR_DEFAUT,
    marches: ["h2h"], // Winamax ne fournit que le 1N2 dans les données de The Odds API
    classique: { coteMin: 1.15, coteMax: 3.2, confianceMin: 70, edgeMin: 0.01, coteCible: 1.5, jambesMax: 3 },
    objectifCote: { cible: 10, horizonJours: 7, jambesMax: 8, coteJambeMax: 3.5, confianceMin: 45 },
    jackpot: { coteMin: 20, cibleCombo: 100, misePct: 2 },
    pause: null,
    indice: "probabilite",
    versionReglages: 4,
    conseiller: {
      conviction: true,
      boostMax: 1.5,
      attendreCompos: true,
      combineDuJour: true,
      analyseAuto: false,
      modeSimple: true,
      heureRecap: 7,
      alertesValeur: true,
      fuseau: fuseauNavigateur(),
    },
  };
}

function fuseauNavigateur(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Paris";
  } catch {
    return "Europe/Paris";
  }
}

const memesElements = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

/**
 * Met à jour les réglages enregistrés avec une ancienne version. Les choix faits à la main ne sont pas touchés.
 * - Plus de championnats suivis, et le 1N2 seul (Winamax ne fournit pas les autres marchés).
 * - Version 2 : l'indice du mode Classique devient la chance de gagner (pronostics à 70 % et plus,
 *   cote minimum 1,15), à la place de la probabilité que la cote soit au-dessus du juste prix.
 * - Version 3 : en pronostics, chaque pari vise une cote d'au moins 1,80 (combinés de 3 sélections au plus).
 * - Version 4 : cette cote minimum passe à 1,50.
 */
export function migrerReglages(r: Reglages): Reglages {
  let out = r;
  if (memesElements(r.sports, ANCIENS_SPORTS_PAR_DEFAUT)) out = { ...out, sports: [...SPORTS_PAR_DEFAUT] };
  if (memesElements(r.marches, ["h2h", "totals"])) out = { ...out, marches: ["h2h"] };
  if ((out.versionReglages ?? 1) < 2) {
    const c = out.classique;
    out = {
      ...out,
      indice: out.indice ?? "probabilite",
      classique: { ...c, confianceMin: c.confianceMin === 60 ? 70 : c.confianceMin, coteMin: c.coteMin === 1.3 ? 1.15 : c.coteMin },
      versionReglages: 2,
    };
  }
  // Version 3 : en pronostics, chaque pari (simple ou combiné) vise une cote d'au moins 1,80.
  if ((out.versionReglages ?? 1) < 3) {
    out = { ...out, classique: { ...out.classique, coteCible: out.classique.coteCible ?? 1.8, jambesMax: out.classique.jambesMax ?? 3 }, versionReglages: 3 };
  }
  // Version 4 : cote minimum par pari ramenée à 1,50 (des combinés de 2 sélections, plus de paris proposés).
  if ((out.versionReglages ?? 1) < 4) {
    const c = out.classique;
    out = { ...out, classique: { ...c, coteCible: c.coteCible === 1.8 ? 1.5 : c.coteCible }, versionReglages: 4 };
  }
  return out;
}
