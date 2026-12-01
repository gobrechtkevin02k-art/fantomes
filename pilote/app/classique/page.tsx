"use client";

import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { useCalculs, useDonnees } from "@/lib/donnees";
import { FRACTION_KELLY, LIBELLE_PROFIL, MISE_MAX_PCT, MISE_PRONO_PCT, planClassique } from "@/lib/engine/mise";
import { cote, eur, pct } from "@/lib/format";
import { emojiSport, nomSport } from "@/lib/sports";
import { CarteCombo, CarteSelection, ModalPari, type ProjetPari } from "@/components/Paris";
import { combinerPronostics, JAMBES_MAX_DEFAUT } from "@/lib/engine/pronostics";
import { Verrou } from "@/components/Offres";
import { debutJour } from "@/lib/engine/temps";
import { indiceClassique, modeIndice } from "@/lib/engine/valeur";
import { Carte, Puces, Vide } from "@/components/ui";
import { IcBouclier, IcChevron } from "@/components/Icones";

export default function Classique() {
  const { etat } = useStore();
  const { selections, chargement, maintenant, droits } = useDonnees();
  const { ctx, bk, prot } = useCalculs();
  const [sport, setSport] = useState("tous");
  const [projet, setProjet] = useState<ProjetPari | null>(null);
  const [methode, setMethode] = useState(false);
  const r = etat.reglages;
  const pronostics = modeIndice(r) === "probabilite";

  const plan = useMemo(() => planClassique(selections, ctx, etat.paris, maintenant), [selections, ctx, etat.paris, maintenant]);
  const sports = useMemo(() => [...new Set(plan.map((p) => p.selection.sportKey))], [plan]);
  // Limite de l'offre : les meilleurs paris restent visibles, les autres sont réservés.
  const joues = etat.paris.filter((p) => p.mode === "classique" && Date.parse(p.creeLe) >= debutJour(maintenant, r.conseiller.fuseau)).length;
  const places = Math.max(0, droits.parisParJour - joues);
  const visibles = new Set(
    plan
      .filter((p) => p.mise.mise > 0 && !p.dejaJoue)
      .sort((a, b) => (pronostics ? indiceClassique(b.selection, r) - indiceClassique(a.selection, r) : b.gainAttendu - a.gainAttendu))
      .slice(0, places)
      .map((p) => p.selection.id),
  );
  const reserves = Number.isFinite(droits.parisParJour) ? plan.filter((p) => p.mise.mise > 0 && !p.dejaJoue && !visibles.has(p.selection.id)).length : 0;
  const liste = plan.filter((p) => (sport === "tous" || p.selection.sportKey === sport) && (!Number.isFinite(droits.parisParJour) || visibles.has(p.selection.id) || p.dejaJoue));
  const jouables = liste.filter((p) => p.mise.mise > 0 && !p.horsBudget && !p.dejaJoue);
  const total = jouables.reduce((s, p) => s + p.mise.mise, 0);
  const attendu = jouables.reduce((s, p) => s + p.gainAttendu, 0);
  // Pronostics avec cote minimum par pari : les sélections retenues sont regroupées en paris à la cote voulue.
  const cible = r.classique.coteCible ?? 1;
  const enCombines = pronostics && cible > 1;
  const combines = useMemo(() => {
    if (!enCombines) return [];
    const legs = plan.filter((p) => p.mise.mise > 0 && !p.dejaJoue).map((p) => p.selection);
    const miseParPari = plan.find((p) => p.mise.mise > 0)?.mise;
    return combinerPronostics(legs, cible, r.classique.jambesMax ?? JAMBES_MAX_DEFAUT, r.conseiller.fuseau)
      .slice(0, Number.isFinite(droits.parisParJour) ? places : undefined)
      .map((c) => ({
        c: {
          ...c,
          confiance: Math.floor(c.probaJuste * 1000) / 10, // en pronostics, l'indice enregistré est la chance de passer
          titre: c.jambes.length > 1 ? `Combiné de ${c.jambes.length} pronostics` : "Pari simple",
          description: `${Math.floor(c.probaJuste * 100)} % de chances que tout passe · chaque sélection a au moins ${r.classique.confianceMin} % de chances`,
        },
        mise: miseParPari ?? { mise: 0, pctBankroll: 0, explication: "Aucune mise possible pour l'instant.", bloque: false },
      }));
  }, [enCombines, plan, cible, r.classique.jambesMax, r.classique.confianceMin, r.conseiller.fuseau, droits.parisParJour, places]);
  const siToutPasse = enCombines
    ? combines.reduce((s, x) => s + x.mise.mise * (x.c.cote - 1), 0)
    : jouables.reduce((s, p) => s + p.mise.mise * (p.selection.odds - 1), 0);
  const chanceMoyenne = enCombines
    ? combines.length
      ? combines.reduce((s, x) => s + x.c.probaJuste, 0) / combines.length
      : 0
    : jouables.length
      ? jouables.reduce((s, p) => s + p.selection.fairProb, 0) / jouables.length
      : 0;
  const totalAffiche = enCombines ? combines.reduce((s, x) => s + x.mise.mise, 0) : total;
  const nbAffiche = enCombines ? combines.length : jouables.length;

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-classique/15 text-xl text-classique">
          <IcBouclier />
        </div>
        <div>
          <h1 className="text-xl font-bold tracking-tight">Classique</h1>
          <p className="text-[14px] text-doux">
            {pronostics
              ? enCombines
                ? `Des paris à ${cote(cible)} minimum, simples ou combinés, construits uniquement avec des pronostics à ${r.classique.confianceMin} % de chances ou plus. Mise fixe et garde-fous.`
                : `Les pronostics les plus sûrs : tous les paris à ${r.classique.confianceMin} % de chances de gagner ou plus, avec une mise fixe et des garde-fous.`
              : "Faire grossir la bankroll sans prise de risque : uniquement des paris à valeur positive, mises calculées au centime."}
          </p>
        </div>
      </div>

      <Carte>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <div className="text-[12px] text-doux">Poche Classique</div>
            <div className="num text-[17px] font-bold text-classique">{eur(bk.poches.classique)}</div>
          </div>
          <div>
            <div className="text-[12px] text-doux">À miser</div>
            <div className="num text-[17px] font-bold">{eur(totalAffiche)}</div>
            <div className="num text-[11px] text-doux">reste {eur(prot.expositionRestante)} autorisés</div>
          </div>
          {pronostics ? (
            <div>
              <div className="text-[12px] text-doux">Si tout passe</div>
              <div className="num text-[17px] font-bold text-positif">+{eur(siToutPasse)}</div>
              <div className="num text-[11px] text-doux">{nbAffiche ? `chance moy. ${Math.floor(chanceMoyenne * 100)} %` : "—"}</div>
            </div>
          ) : (
            <div>
              <div className="text-[12px] text-doux">Gain attendu</div>
              <div className="num text-[17px] font-bold text-positif">+{eur(attendu)}</div>
              <div className="text-[11px] text-doux">en moyenne</div>
            </div>
          )}
        </div>
        <button onClick={() => setMethode((m) => !m)} className="mt-3 flex items-center gap-1 text-[13px] font-medium text-doux hover:text-texte" aria-expanded={methode}>
          <IcChevron className={methode ? "rotate-90 transition" : "transition"} /> Comment Pilote choisit et mise
        </button>
        {methode && pronostics && (
          <div className="apparait mt-3 space-y-2 border-t border-ligne pt-3 text-[13px] leading-relaxed text-doux">
            <p>
              <strong className="text-texte">1. La chance de gagner.</strong> Pour chaque match, Pilote retire la marge de chaque bookmaker de référence (Pinnacle, Betfair, Betclic, Unibet…)
              et en fait une moyenne pondérée : c&apos;est l&apos;estimation la plus fiable de la probabilité réelle de chaque issue. C&apos;est l&apos;indice affiché.
            </p>
            <p>
              <strong className="text-texte">2. Le seuil.</strong> Tous les paris à {r.classique.confianceMin} % ou plus, avec une cote Winamax d&apos;au moins {String(r.classique.coteMin).replace(".", ",")}, sont
              proposés (un seul par match).
            </p>
            <p>
              <strong className="text-texte">3. La mise.</strong> Mise fixe de {pct(MISE_PRONO_PCT[r.profil], 0)} de la poche Classique (profil {LIBELLE_PROFIL[r.profil].toLowerCase()}), plafonnée à{" "}
              {pct(MISE_MAX_PCT[r.profil], 0)} de la bankroll par pari et {r.expositionMax} % engagés au total. Limites de perte et mode prudence restent actifs.
            </p>
            <p>
              <strong className="text-texte">À savoir.</strong> Winamax paie en général ces favoris un peu sous leur juste prix : on gagne souvent, mais chaque gain est petit, et une
              défaite efface plusieurs victoires. Le mode « valeur » (Réglages) ne garde que les cotes au-dessus du juste prix.
            </p>
          </div>
        )}
        {methode && !pronostics && (
          <div className="apparait mt-3 space-y-2 border-t border-ligne pt-3 text-[13px] leading-relaxed text-doux">
            <p>
              <strong className="text-texte">1. Le juste prix.</strong> Pour chaque match, Pilote retire la marge de chaque bookmaker de référence (Pinnacle, Betfair, Betclic, Unibet…) et en
              fait une moyenne pondérée, les bookmakers les plus précis pesant plus lourd.
            </p>
            <p>
              <strong className="text-texte">2. La valeur.</strong> Si Winamax paie une issue plus cher que ce juste prix, le pari a une espérance positive : c&apos;est le seul cas où Pilote
              recommande de jouer.
            </p>
            <p>
              <strong className="text-texte">3. L&apos;indice de confiance.</strong> Il mesure la probabilité que cet avantage soit réel, compte tenu du nombre de bookmakers, de leur accord,
              du délai avant le match et du niveau de cote.
            </p>
            <p>
              <strong className="text-texte">4. La mise.</strong> Critère de Kelly (la mise qui maximise la croissance à long terme) × {FRACTION_KELLY[r.profil]} (profil{" "}
              {LIBELLE_PROFIL[r.profil].toLowerCase()}), avantage réduit selon la confiance, plafonnée à {pct(MISE_MAX_PCT[r.profil], 0)} de la bankroll par pari et{" "}
              {r.expositionMax} % engagés au total.
            </p>
          </div>
        )}
      </Carte>

      {sports.length > 1 && !enCombines && (
        <div className="-mx-4 overflow-x-auto px-4 pb-1">
          <div className="flex w-max gap-2">
            <Puces
              label="Filtrer par compétition"
              valeur={sport}
              onChange={setSport}
              couleur="#34d399"
              options={[{ v: "tous", l: "Tout" }, ...sports.map((k) => ({ v: k, l: `${emojiSport(k)} ${nomSport(k)}` }))]}
            />
          </div>
        </div>
      )}

      {chargement && plan.length === 0 ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-56 animate-pulse rounded-2xl border border-ligne bg-surface" />
          ))}
        </div>
      ) : enCombines ? (
        combines.length === 0 ? (
          <Vide titre={`Aucun pari à ${cote(cible)} pour l'instant`} icone={<IcBouclier />}>
            {prot.bloque
              ? prot.raisons.join(" ")
              : `Il n'y a pas encore assez de pronostics à ${r.classique.confianceMin} % ou plus le même jour pour atteindre une cote de ${cote(cible)}. Reviens plus tard : de nouveaux matchs arrivent chaque jour.`}
          </Vide>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {combines.map(({ c, mise }) => (
              <CarteCombo key={c.jambes.map((j) => j.id).join("+")} c={c} mise={mise} mode="classique" onParier={setProjet} pronostic />
            ))}
          </div>
        )
      ) : liste.length === 0 ? (
        <Vide titre="Aucun pari Classique pour l'instant" icone={<IcBouclier />}>
          {prot.bloque
            ? prot.raisons.join(" ")
            : pronostics
              ? `Aucun match à venir n'a ${r.classique.confianceMin} % de chances ou plus avec une cote Winamax d'au moins ${String(r.classique.coteMin).replace(".", ",")}. Reviens plus tard : de nouveaux matchs arrivent chaque jour.`
              : `Aucune cote Winamax entre ${r.classique.coteMin} et ${r.classique.coteMax} n'offre au moins ${pct(r.classique.edgeMin)} d'avantage avec un indice ≥ ${r.classique.confianceMin}. Reviens plus tard : les cotes bougent toute la journée.`}
        </Vide>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {liste.map((p) => (
            <CarteSelection key={p.selection.id} s={p.selection} mise={p.mise} mode="classique" horsBudget={p.horsBudget} dejaJoue={p.dejaJoue} onParier={setProjet} />
          ))}
        </div>
      )}

      {reserves > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-dashed border-ligne p-4 text-[13px] text-doux">
          <span>
            {reserves} autre{reserves > 1 ? "s" : ""} pari{reserves > 1 ? "s" : ""} {pronostics ? "retenu" : "à valeur positive"}{reserves > 1 && pronostics ? "s" : ""} aujourd&apos;hui
            {joues > 0 ? ` (tu as déjà joué ${joues} pari${joues > 1 ? "s" : ""})` : ""}.
          </span>
          <Verrou test={(d) => d.parisParJour > droits.parisParJour} className="shrink-0" />
        </div>
      )}

      <ModalPari projet={projet} onFermer={() => setProjet(null)} />
    </div>
  );
}
