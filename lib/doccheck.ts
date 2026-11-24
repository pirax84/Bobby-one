// Vérification d'un document importé AVANT de pré-remplir quoi que ce soit depuis le coffre-fort.
// Les textes des alertes sont fixes (traduisibles) ; les adresses et domaines sont à part (`value`)
// pour ne jamais être envoyés à un service de traduction.
import { analyzeText, analyzeUrl, levelOf, Level } from "./engine";
import { SenderRule, matchBlocked, emailsIn, linkDomainsIn, domainOf } from "./senders";
import type { ProfileKind } from "./vault";

export interface Issue { level: "info" | "careful" | "danger"; text: string; value?: string; }
export interface DocMeta { replyTo?: string; displayName?: string; }
export interface DocCheck {
  verdict: "blocked" | Level; score: number; issues: Issue[]; sender: string;
  blockedBy?: SenderRule; claims: string | null; suggested: ProfileKind | null;
}

// Organismes souvent imités : [reconnaissance dans l'en-tête, « venir de … », domaines officiels, contexte obligatoire].
interface Org { re: RegExp; from: string; domains: string[]; needs?: RegExp; }
const ORGS: Org[] = [
  { re: /imp[ôo]ts|dgfip|finances publiques|tr[ée]sor public/i, from: "de l'administration des impôts", domains: ["impots.gouv.fr", "dgfip.finances.gouv.fr", "finances.gouv.fr"] },
  { re: /\bantai\b|amende/i, from: "de l'ANTAI (amendes)", domains: ["antai.gouv.fr", "amendes.gouv.fr"], needs: /amende|avis de contravention|paiement/i },
  { re: /ameli|assurance maladie|\bcpam\b/i, from: "de l'Assurance Maladie", domains: ["ameli.fr", "assurance-maladie.fr"] },
  { re: /\bcaf\b|allocations familiales/i, from: "de la CAF", domains: ["caf.fr"] },
  { re: /\bants\b|agence nationale des titres/i, from: "de l'ANTS", domains: ["ants.gouv.fr"] },
  { re: /urssaf/i, from: "de l'URSSAF", domains: ["urssaf.fr"] },
  { re: /france travail|p[ôo]le emploi/i, from: "de France Travail", domains: ["francetravail.fr", "pole-emploi.fr"] },
  { re: /pr[ée]fecture|minist[èe]re (de|des|du)|gendarmerie nationale|police nationale/i, from: "d'un service de l'État", domains: ["gouv.fr", "service-public.fr"] },
  { re: /la poste|colissimo|chronopost/i, from: "de La Poste", domains: ["laposte.fr", "laposte.net", "colissimo.fr", "chronopost.fr"], needs: /colis|avis de passage|livraison|frais de (port|r[ée]exp[ée]dition|douane)|suivi/i },
  { re: /\bedf\b|engie|[ée]lectricit[ée] de france/i, from: "d'un fournisseur d'énergie", domains: ["edf.fr", "engie.fr", "engie.com"], needs: /facture|remboursement|compteur|paiement/i },
];
const OFFICIAL_ALL = ORGS.flatMap((o) => o.domains);
const FREE_MAIL = /^(gmail\.com|googlemail\.com|outlook\.(fr|com)|hotmail\.(fr|com)|live\.(fr|com)|yahoo\.(fr|com)|icloud\.com|aol\.(fr|com)|gmx\.(fr|com|net)|orange\.fr|wanadoo\.fr|free\.fr|sfr\.fr|neuf\.fr|laposte\.net|proton(mail)?\.(me|com)|mail\.ru|yandex\.(ru|com))$/;
export const isFreeMail = (d: string) => FREE_MAIL.test(d.toLowerCase());
const BAD_TLD = /\.(xyz|top|click|icu|buzz|cfd|rest|live|shop|online|site|info|ru|cn|tk|ml|ga|gq|cf|sbs|lol)$/;
const isOfficialFor = (d: string, o: Org) => o.domains.some((x) => d === x || d.endsWith("." + x)) || (o.domains.includes("gouv.fr") && d.endsWith(".gouv.fr"));
const isOfficial = (d: string) => OFFICIAL_ALL.some((o) => d === o || d.endsWith("." + o)) || d.endsWith(".gouv.fr");

/** Lit les en-têtes « Reply-To / Répondre à » et le nom affiché quand le texte est un e-mail collé. */
export function metaFromText(text: string): DocMeta {
  const head = text.slice(0, 3000);
  const rt = head.match(/^(?:reply-to|r[ée]pondre [àa])\s*:\s*(.+)$/im)?.[1] || "";
  const from = head.match(/^(?:from|de|exp[ée]diteur)\s*:\s*(.+)$/im)?.[1] || "";
  const dn = from.replace(/<[^>]*>|[\w.+-]+@[\w.-]+/g, "").replace(/["']/g, "").trim();
  return { replyTo: emailsIn(rt)[0], displayName: dn || undefined };
}

/** Analyse le texte d'un document et son expéditeur. `sender` peut être vide (document sans expéditeur connu). */
export function checkDocument(text: string, sender: string, blocked: SenderRule[], profile: ProfileKind, meta: DocMeta = {}): DocCheck {
  const issues: Issue[] = []; let pen = 0;
  const add = (level: Issue["level"], txt: string, w: number, value?: string) => { issues.push({ level, text: txt, value }); pen += w; };
  const m = { ...metaFromText(text), ...Object.fromEntries(Object.entries(meta).filter(([, v]) => v)) } as DocMeta;
  const s = sender.trim().toLowerCase(); const sd = s.includes("@") ? domainOf(s) : s;
  const head = text.slice(0, 400) + " " + (m.displayName || "");
  const claim = ORGS.find((o) => o.re.test(head) && (!o.needs || o.needs.test(text))) || null;
  const claims = claim ? claim.from : null;
  const suggested: ProfileKind | null = /\bsiret\b|\bsiren\b|raison sociale|code (ape|naf)|tva intracommunautaire|forme juridique|kbis/i.test(text) ? "PROFESSIONAL"
    : /[ée]tat civil|situation familiale|s[ée]curit[ée] sociale|date de naissance|lieu de naissance|ayants? droit|enfants? [àa] charge/i.test(text) ? "PERSONAL" : null;

  // 1. Expéditeur, adresse de réponse ou lien bloqué : refus immédiat, aucun pré-remplissage possible.
  const targets = [...(s ? [s] : []), ...(m.replyTo ? [m.replyTo] : []), ...emailsIn(text), ...linkDomainsIn(text)];
  for (const tg of targets) {
    const r = matchBlocked(tg, blocked);
    if (r) return { verdict: "blocked", score: 0, sender: s || tg, blockedBy: r, claims, suggested, issues: [{ level: "danger", text: r.kind === "email" ? "Cette adresse e-mail fait partie de vos expéditeurs bloqués." : "Ce domaine fait partie de vos expéditeurs bloqués.", value: r.v }] };
  }

  // 2. Expéditeur incohérent ou bizarre.
  if (sd) {
    if (claim && !isOfficialFor(sd, claim)) {
      if (FREE_MAIL.test(sd)) add("danger", `Le document dit venir ${claim.from}, mais il a été envoyé depuis une messagerie gratuite. Un organisme officiel n'écrit jamais depuis une adresse de ce type.`, 45, sd);
      else add("danger", `Le document dit venir ${claim.from}, mais l'adresse de l'expéditeur n'est pas une adresse officielle de cet organisme.`, 40, sd);
    }
    if (!isOfficial(sd) && /imp[oô]ts|ameli|\bcaf|gouv|\bants\b|urssaf|cpam|tresor|amende|antai|banque/.test(sd)) add("danger", "L'adresse de l'expéditeur imite le nom d'un organisme officiel.", 35, sd);
    if (BAD_TLD.test(sd)) add("careful", "La fin de l'adresse de l'expéditeur est très utilisée par les arnaqueurs.", 18, sd);
    const local = s.split("@")[0] || "";
    if (/\d{6,}/.test(local) || (local.length > 20 && !/[._-]/.test(local))) add("careful", "Le nom de l'adresse de l'expéditeur ressemble à une suite de caractères au hasard.", 12, s);
    if ((sd.match(/-/g) || []).length >= 3) add("careful", "Le domaine de l'expéditeur contient beaucoup de tirets, souvent signe de fausse adresse.", 10, sd);
  } else if (claim) add("info", `Ce document dit venir ${claim.from}. Vérifiez que vous l'avez bien reçu par un canal officiel (espace personnel, courrier).`, 4);

  // 3. Réponse détournée et nom affiché trompeur (ruses classiques des faux e-mails).
  if (m.replyTo) {
    const rd = domainOf(m.replyTo);
    if (sd && rd && rd !== sd && !rd.endsWith("." + sd) && !sd.endsWith("." + rd)) add(isOfficial(sd) || claim ? "danger" : "careful", "Quand vous répondez à ce message, votre réponse part vers une autre adresse que celle de l'expéditeur.", isOfficial(sd) || claim ? 40 : 15, m.replyTo);
  }
  if (m.displayName && sd && !isOfficial(sd) && /imp[ôo]ts|dgfip|ameli|assurance maladie|\bcaf\b|\bants\b|urssaf|gouv|police|gendarmerie|banque/i.test(m.displayName)) add("danger", "Le nom affiché de l'expéditeur imite un organisme officiel, mais son adresse ne correspond pas.", 35, m.displayName);

  // 4. Liens contenus dans le document.
  for (const d of linkDomainsIn(text)) {
    const u = analyzeUrl(d);
    if (claim && !isOfficialFor(d, claim) && !isOfficial(d)) add("danger", `Le document contient un lien qui ne mène pas au site officiel ${claim.from}.`, 30, d);
    else if (u && u.score < 60) add("careful", "Ce lien paraît douteux.", 16, d);
  }

  // 5. Demandes qu'un vrai formulaire ne fait jamais.
  if (/cryptogramme|\bcvv\b|code (de (votre )?carte|confidentiel)|date d'expiration de (votre )?carte|num[ée]ro de (votre )?carte bancaire/i.test(text)) add("danger", "Le document demande les numéros ou le code de votre carte bancaire. Un formulaire administratif ne le demande jamais.", 40);
  if (/mot de passe|identifiant de connexion|code (re[çc]u par )?sms|code de v[ée]rification/i.test(text)) add("danger", "Le document demande un mot de passe ou un code reçu par SMS. Ne le donnez jamais.", 35);
  if (/carte cadeau|paysafe|transcash|neosurf|bitcoin|\bcrypto(-?monnaie)?s?\b/i.test(text)) add("danger", "Le document demande un paiement par carte cadeau ou cryptomonnaie : c'est toujours une arnaque.", 40);

  // 6. Signes d'arnaque habituels de Bobby (urgence, argent, émotions…). Les simples cases « IBAN : » d'un formulaire ne comptent pas.
  const body = text.replace(/\b(iban|bic|rib|coordonn[ée]es bancaires)\b\s*[:：(]/gi, " ").replace(/^.*\b(iban|bic)\b.*$/gim, (l) => (l.length < 40 ? " " : l));
  const base = analyzeText(body);
  if (base.score < 85) base.reasons.filter((r) => !/Je n'ai repéré|paraît douteux/.test(r)).forEach((r) => add(base.score < 60 ? "careful" : "info", r, base.score < 60 ? 10 : 3));

  // 7. Cohérence avec le profil choisi (séparation stricte Perso / Pro).
  if (suggested && suggested !== profile) add("careful", suggested === "PROFESSIONAL"
    ? "Ce document ressemble à un document professionnel (SIRET, raison sociale…), alors que le Profil Perso est sélectionné."
    : "Ce document ressemble à un document personnel (état civil, sécurité sociale…), alors que le Profil Pro est sélectionné.", 0);

  // 8. Document illisible ou presque vide.
  if (text.replace(/\s/g, "").length < 40) add("careful", "Je n'arrive presque pas à lire ce document : je ne peux pas bien le vérifier.", 12);

  const score = Math.max(2, Math.min(98, 96 - pen));
  return { verdict: levelOf(score), score, issues, sender: s, claims, suggested };
}
