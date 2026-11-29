// Notifications push (Web Push + clés VAPID).

import "server-only";
import { generateVAPIDKeys, sendNotification, type PushSubscription } from "web-push";
import { stockage, stockagePersistant } from "./stockage";

interface ClesVapid {
  publique: string;
  privee: string;
}

const CLE_VAPID = "vapid:cles";
let cles: Promise<ClesVapid | null> | null = null;

async function chargerCles(): Promise<ClesVapid | null> {
  const publique = process.env.VAPID_PUBLIC_KEY?.trim() || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privee = process.env.VAPID_PRIVATE_KEY?.trim();
  if (publique && privee) return { publique, privee };
  // Sans clés fournies, le serveur crée les siennes une seule fois et les garde dans la base :
  // elles ne doivent plus changer, sinon les téléphones abonnés ne recevraient plus rien.
  if (!stockagePersistant()) return null;
  const existantes = await stockage().get<ClesVapid>(CLE_VAPID);
  if (existantes) return existantes;
  const { publicKey, privateKey } = generateVAPIDKeys();
  await stockage().setSiAbsent(CLE_VAPID, { publique: publicKey, privee: privateKey });
  return stockage().get<ClesVapid>(CLE_VAPID); // si deux requêtes arrivent ensemble, la première écrite fait foi
}

/** Clés VAPID : celles des variables d'environnement, sinon celles créées par le serveur. */
export function clesVapid(): Promise<ClesVapid | null> {
  cles ??= chargerCles().catch(() => {
    cles = null; // base momentanément injoignable : on réessaiera
    return null;
  });
  return cles;
}

export const clePubliqueVapid = async () => (await clesVapid())?.publique ?? "";
export const pushConfigure = async () => !!(await clesVapid());

function sujetVapid(): string {
  const site = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  return process.env.VAPID_SUBJECT?.trim() || (site ? `https://${site}` : "mailto:pilote@example.com");
}

export interface Notification {
  titre: string;
  texte: string;
  url: string;
  tag?: string;
  actions?: { action: string; title: string }[];
  urlAction?: string;
  badge?: number; // pastille sur l'icône de l'appli installée (nombre de paris à valider)
}

const clePush = (id: string) => `push:${id}`;

export async function abonnements(profilId: string): Promise<PushSubscription[]> {
  return (await stockage().get<PushSubscription[]>(clePush(profilId))) ?? [];
}

export async function abonner(profilId: string, sub: PushSubscription) {
  const subs = (await abonnements(profilId)).filter((s) => s.endpoint !== sub.endpoint);
  await stockage().set(clePush(profilId), [...subs, sub].slice(-5));
}

export async function desabonner(profilId: string, endpoint: string) {
  const subs = (await abonnements(profilId)).filter((s) => s.endpoint !== endpoint);
  await stockage().set(clePush(profilId), subs);
}

/** Envoie une notification sur tous les appareils du profil ; retourne le nombre d'envois réussis. */
export async function envoyer(profilId: string, n: Notification): Promise<number> {
  const c = await clesVapid();
  if (!c) return 0;
  const vapidDetails = { subject: sujetVapid(), publicKey: c.publique, privateKey: c.privee };
  const subs = await abonnements(profilId);
  let ok = 0;
  const morts: string[] = [];
  await Promise.all(
    subs.map(async (s) => {
      try {
        await sendNotification(s, JSON.stringify(n), { TTL: 6 * 3600, urgency: "high", vapidDetails });
        ok++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) morts.push(s.endpoint); // abonnement expiré
      }
    }),
  );
  if (morts.length) await stockage().set(clePush(profilId), subs.filter((s) => !morts.includes(s.endpoint)));
  return ok;
}
