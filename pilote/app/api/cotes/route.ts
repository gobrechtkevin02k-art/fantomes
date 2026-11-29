import { NextResponse } from "next/server";
import { coteDemo, sportsDemo } from "@/lib/demo";
import { developperSports } from "@/lib/sports";
import { cleApi, cleSportValide, cotesLive, quota, sportsAvecMatchs } from "@/lib/oddsapi";
import type { MarketKey, OddsResponse } from "@/lib/types";
import { stockage, stockagePersistant } from "@/lib/serveur/stockage";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // les demandes à The Odds API sont espacées : une première passe complète prend quelques secondes

const MARCHES: MarketKey[] = ["h2h", "totals", "spreads"];

export async function GET(req: Request) {
  const u = new URL(req.url);
  const sports = (u.searchParams.get("sports") ?? "").split(",").filter(cleSportValide).slice(0, 40);
  const marches = (u.searchParams.get("markets") ?? "h2h").split(",").filter((m): m is MarketKey => MARCHES.includes(m as MarketKey));
  const forceDemo = u.searchParams.get("demo") === "1";

  if (!cleApi() || forceDemo) {
    const body: OddsResponse = { source: "demo", fetchedAt: new Date().toISOString(), events: coteDemo(developperSports(sports, sportsDemo())), quota: { remaining: null, used: null }, errors: [] };
    return NextResponse.json(body);
  }

  const errors: string[] = [];
  // Seuls les championnats qui ont des matchs à venir sont cotés (la liste des matchs est gratuite).
  const aCoter = await sportsAvecMatchs(sports, Date.now());
  const resultats = await Promise.all(
    aCoter.map((s) =>
      cotesLive(s, marches.length ? marches : ["h2h"]).catch((e: Error) => {
        errors.push(`${s} : ${e.message}`);
        return [];
      }),
    ),
  );
  const q = quota();
  if (q.remaining !== null && stockagePersistant()) await stockage().set("oddsapi:quota", q).catch(() => {});
  const body: OddsResponse = {
    source: "live",
    fetchedAt: new Date().toISOString(),
    events: resultats.flat().sort((a, b) => a.commence.localeCompare(b.commence)),
    quota: q,
    errors,
  };
  return NextResponse.json(body);
}
