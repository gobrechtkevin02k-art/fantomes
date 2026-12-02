import { NextResponse } from "next/server";
import { cleApi, cleSportValide, diagnosticMarche, prochainsMatchs, quota } from "@/lib/oddsapi";
import { BOOKMAKERS_API } from "@/lib/sports";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Diagnostic réservé au propriétaire (même clé secrète que le réveil de l'agent) :
// quels bookmakers fournissent un marché additionnel (buteurs…) pour les prochains matchs ?
// Exemple : /api/admin/marches?cle=…&sport=soccer_epl&marche=player_goal_scorer_anytime&n=1
// Coût : environ 1 crédit par match pour nos bookmakers (dont Winamax), plus 1 par région interrogée.
export async function GET(req: Request) {
  const u = new URL(req.url);
  const secret = process.env.CRON_SECRET;
  const autorise = !!secret && (req.headers.get("authorization") === `Bearer ${secret}` || u.searchParams.get("cle") === secret);
  if (!autorise) return NextResponse.json({ erreur: "Non autorisé." }, { status: 401 });
  if (!cleApi()) return NextResponse.json({ erreur: "Pas de clé The Odds API." }, { status: 400 });

  const sport = u.searchParams.get("sport") ?? "soccer_epl";
  const marche = u.searchParams.get("marche") ?? "player_goal_scorer_anytime";
  const n = Math.min(3, Math.max(1, Number(u.searchParams.get("n")) || 1));
  const regions = u.searchParams.get("regions") ?? "uk,eu";
  if (!cleSportValide(sport) || !/^[a-z0-9_]{2,60}$/.test(marche) || !/^[a-z0-9,]{2,30}$/.test(regions))
    return NextResponse.json({ erreur: "Paramètres invalides." }, { status: 400 });

  const matchs = (await prochainsMatchs(sport)).filter((m) => Date.parse(m.commence) > Date.now()).slice(0, n);
  const resultats = [];
  for (const m of matchs) {
    const nosBookmakers = await diagnosticMarche(sport, m.id, marche, { bookmakers: BOOKMAKERS_API.join(",") });
    const parRegion = await diagnosticMarche(sport, m.id, marche, { regions });
    resultats.push({ match: `${m.home} – ${m.away}`, commence: m.commence, nosBookmakers, parRegion: { regions, ...parRegion } });
  }
  const winamax = resultats.some((r) => r.nosBookmakers.bookmakers?.some((b) => b.key === "winamax_fr" && b.issues > 0));
  return NextResponse.json({ sport, marche, winamax, resultats, credits: quota() });
}
