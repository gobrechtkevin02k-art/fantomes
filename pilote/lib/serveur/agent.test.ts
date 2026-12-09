import { describe, expect, it } from "vitest";
import { coteDemo, scoresDemo } from "../demo";
import { etatInitial } from "../store";
import type { EtatApp, SportEvent } from "../types";
import { tacheProfil, type MetaProfil } from "./agent";
import { droitsDe } from "../offres";

const deps = { cotes: async (s: string[]) => coteDemo(s, Date.parse("2026-11-17T06:05:00Z")), scores: async (s: string[]) => scoresDemo(s, Date.parse("2026-11-17T06:05:00Z")) };

function etat(): EtatApp {
  const e = etatInitial();
  return { ...e, onboarding: true, reglages: { ...e.reglages, bankrollInitiale: 500, conseiller: { ...e.reglages.conseiller, fuseau: "Europe/Paris" } } };
}

describe("agent autonome", () => {
  it("envoie le récap et le plan à 7h si l'appli n'a pas été ouverte, une seule fois", async () => {
    const t = Date.parse("2026-11-17T06:05:00Z"); // 7h05 à Paris
    const { notifications, meta } = await tacheProfil(etat(), { derniereOuverture: "2026-11-16T21:00:00Z" }, t, deps);
    expect(notifications).toHaveLength(1);
    expect(notifications[0].titre).toContain("☀️");
    expect(notifications[0].texte).toMatch(/Aujourd'hui/);
    expect(meta.matinEnvoye).toBe("2026-11-17");
    expect(meta.plan?.jour).toBe("2026-11-17");
    const encore = await tacheProfil(etat(), meta, t + 15 * 60_000, deps);
    expect(encore.notifications.filter((n) => n.tag.startsWith("matin"))).toHaveLength(0);
  });

  it("ne réveille pas avant l'heure du récap et se tait si l'appli a été ouverte ce matin", async () => {
    const avant = await tacheProfil(etat(), {}, Date.parse("2026-11-17T05:30:00Z"), deps);
    expect(avant.notifications).toHaveLength(0);
    const ouvert = await tacheProfil(etat(), { derniereOuverture: "2026-11-17T05:50:00Z" }, Date.parse("2026-11-17T06:05:00Z"), deps);
    expect(ouvert.notifications).toHaveLength(0);
    expect(ouvert.meta.plan).toBeDefined();
  });

  it("prévient à l'heure de jeu avec un lien de validation en un clic", async () => {
    const meta: MetaProfil = {
      matinEnvoye: "2026-11-17",
      plan: {
        jour: "2026-11-17",
        verdict: "jouer",
        message: "",
        calculeLe: "2026-11-17T06:00:00Z",
        source: "client",
        sessions: [
          { id: "2026-11-17-1855", heure: "2026-11-17T17:55:00Z", libelle: "18h55", nb: 2, total: 8.4 },
          { id: "2026-11-17-2100", heure: "2026-11-17T20:00:00Z", libelle: "21h00", nb: 1, total: 3 },
        ],
      },
    };
    const a = await tacheProfil(etat(), meta, Date.parse("2026-11-17T17:56:00Z"), deps);
    expect(a.notifications).toHaveLength(1);
    expect(a.notifications[0].url).toBe("/?session=2026-11-17-1855");
    expect(a.notifications[0].texte).toContain("2 paris prêts");
    const b = await tacheProfil(etat(), a.meta, Date.parse("2026-11-17T18:10:00Z"), deps);
    expect(b.notifications).toHaveLength(0);
  });

  it("notifie un résultat en temps réel, sans courir après la perte, une seule fois", async () => {
    const t = Date.parse("2026-11-17T19:30:00Z");
    const commence = "2026-11-17T16:00:00Z";
    const e = etat();
    e.paris = [
      {
        id: "p1",
        creeLe: "2026-11-17T15:00:00Z",
        mode: "classique",
        cote: 2.1,
        mise: 10,
        confiance: 80,
        edge: 0.04,
        probaEstimee: 0.5,
        statut: "en_cours",
        jambes: [{ selectionId: "x", eventId: "m1", sportKey: "soccer_epl", sportTitle: "EPL", commence, home: "A", away: "B", market: "h2h", issue: "A", label: "Victoire A", odds: 2.1, fairProb: 0.5, statut: "en_cours" }],
      },
    ];
    const depsPerdu = { cotes: async () => [], scores: async () => [{ id: "m1", sportKey: "soccer_epl", commence, completed: true, home: "A", away: "B", scores: [{ name: "A", score: 0 }, { name: "B", score: 1 }] }] };
    const a = await tacheProfil(e, { matinEnvoye: "2026-11-17" }, t, depsPerdu, droitsDe("pro"));
    const n = a.notifications.find((x) => x.tag === "resultat-p1")!;
    expect(n.titre).toContain("Perdu");
    expect(n.texte).toContain("Je ne cours pas après la perte");
    expect(n.texte).toContain("Bankroll : 490,00");
    const b = await tacheProfil(e, a.meta, t + 15 * 60_000, depsPerdu, droitsDe("pro"));
    expect(b.notifications.filter((x) => x.tag === "resultat-p1")).toHaveLength(0);
    const decouverte = await tacheProfil(e, { matinEnvoye: "2026-11-17" }, t, depsPerdu, droitsDe("decouverte"));
    expect(decouverte.notifications).toHaveLength(0);
  });
});

describe("alertes occasions (surveillance dans la journée)", () => {
  const t = Date.parse("2026-11-17T09:00:00Z"); // 10h à Paris
  const depsT = { cotes: async (s: string[]) => coteDemo(s, t), scores: async (s: string[]) => scoresDemo(s, t) };
  const vide = (): MetaProfil => ({
    matinEnvoye: "2026-11-17",
    derniereOuverture: "2026-11-17T06:30:00Z",
    plan: { jour: "2026-11-17", verdict: "repos", message: "", calculeLe: "2026-11-17T06:00:00Z", source: "serveur", sessions: [] },
  });
  const occasions = <T extends { tag: string }>(n: T[]) => n.filter((x) => x.tag.startsWith("occasion-"));
  // Pronostics simples (sans cote minimum par pari) : les données de démo de ce jour-là ne permettent pas de combiné à 1,80.
  const simples = (): EtatApp => {
    const e = etat();
    return { ...e, reglages: { ...e.reglages, classique: { ...e.reglages.classique, coteCible: 1 } } };
  };

  it("annonce une nouvelle occasion une seule fois, avec la mise et des cotes fraîches à l'ouverture", async () => {
    const a = await tacheProfil(simples(), vide(), t, depsT, droitsDe("pro"), { scan: true });
    const alertes = occasions(a.notifications);
    expect(alertes).toHaveLength(1);
    // Par défaut, l'indice est la chance de gagner : l'agent partage ses pronostics à 70 % et plus.
    expect(alertes[0].titre).toContain("Nouveau pronostic");
    expect(alertes[0].texte).toMatch(/\d+ % de chances de gagner/);
    expect(Number(alertes[0].texte.match(/(\d+) % de chances/)?.[1])).toBeGreaterThanOrEqual(70);
    expect(alertes[0].texte).toMatch(/Mise conseillée/);
    expect(alertes[0].url).toContain("rafraichir=1");
    expect(a.meta.occasions?.cles.length).toBeGreaterThan(0);
    // Passe suivante : rien de nouveau, rien d'annoncé.
    const b = await tacheProfil(simples(), a.meta, t + 60 * 60_000, depsT, droitsDe("pro"), { scan: true });
    expect(occasions(b.notifications)).toHaveLength(0);
  });

  it("se tait sans passe de surveillance, la nuit, sur l'offre Découverte ou si l'alerte est désactivée", async () => {
    expect(occasions((await tacheProfil(etat(), vide(), t, depsT, droitsDe("pro"))).notifications)).toHaveLength(0);
    expect(occasions((await tacheProfil(etat(), vide(), Date.parse("2026-11-17T22:30:00Z"), depsT, droitsDe("pro"), { scan: true })).notifications)).toHaveLength(0);
    expect(occasions((await tacheProfil(etat(), vide(), t, depsT, droitsDe("decouverte"), { scan: true })).notifications)).toHaveLength(0);
    const sans = etat();
    sans.reglages.conseiller.alertesValeur = false;
    expect(occasions((await tacheProfil(sans, vide(), t, depsT, droitsDe("pro"), { scan: true })).notifications)).toHaveLength(0);
  });

  it("un plan venu d'une ancienne version de l'appli sert de point de départ, sans fausse alerte", async () => {
    const ancien = vide();
    ancien.plan = { ...ancien.plan!, verdict: "jouer", source: "client", sessions: [{ id: "2026-11-17-maintenant", heure: "2026-11-17T09:00:00Z", libelle: "maintenant", nb: 1, total: 5 }] };
    const a = await tacheProfil(simples(), ancien, t, depsT, droitsDe("pro"), { scan: true });
    expect(occasions(a.notifications)).toHaveLength(0);
    expect(a.meta.occasions?.cles.length).toBeGreaterThan(0);
  });

  it("annonce un combiné à 1,50 minimum construit avec des pronostics à 70 % et plus", async () => {
    // Trois favoris NBA ce soir, payés 1,25 par Winamax, environ 75 % de chances chacun selon Pinnacle.
    const match = (id: string, heure: string): SportEvent => ({
      id,
      sportKey: "basketball_nba",
      sportTitle: "NBA",
      commence: heure,
      home: `${id} Dom`,
      away: `${id} Ext`,
      bookmakers: [
        { key: "winamax_fr", title: "Winamax", markets: [{ key: "h2h", outcomes: [{ name: `${id} Dom`, price: 1.25 }, { name: `${id} Ext`, price: 3.6 }] }] },
        { key: "pinnacle", title: "Pinnacle", markets: [{ key: "h2h", outcomes: [{ name: `${id} Dom`, price: 1.28 }, { name: `${id} Ext`, price: 3.9 }] }] },
      ],
    });
    const soir = [match("A", "2026-11-17T19:00:00Z"), match("B", "2026-11-17T19:30:00Z"), match("C", "2026-11-17T20:00:00Z")];
    const depsSoir = { cotes: async () => soir, scores: async () => [] };
    const a = await tacheProfil(etat(), vide(), t, depsSoir, droitsDe("pro"), { scan: true });
    const alertes = occasions(a.notifications);
    expect(alertes).toHaveLength(1);
    // Par défaut, cote minimum 1,50 : deux favoris à 1,25 suffisent (1,25 × 1,25 = 1,56).
    expect(alertes[0].titre).toMatch(/Nouveau combiné à 1,56/);
    expect(alertes[0].texte).toMatch(/\d+ % de chances que tout passe/);
    expect(alertes[0].texte).toMatch(/Mise conseillée/);
  });
});
