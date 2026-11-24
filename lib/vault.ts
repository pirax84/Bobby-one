// Coffre-fort de Bobby One : deux espaces strictement séparés, Profil Perso et Profil Pro.
// Aucune fonction de ce fichier ne lit un profil pour en remplir un autre.
export type ProfileKind = "PERSONAL" | "PROFESSIONAL";
export type Vault = Record<ProfileKind, Record<string, string>>;

export interface FieldDef { key: string; label: string; sensitive?: boolean; required?: boolean; placeholder?: string; }
export interface SectionDef { title: string; fields: FieldDef[]; }

export const SECTIONS: Record<ProfileKind, SectionDef[]> = {
  PERSONAL: [
    { title: "Identité", fields: [
      { key: "civility", label: "Civilité", required: true, placeholder: "M. ou Mme" },
      { key: "lastName", label: "Nom d'usage", required: true },
      { key: "birthLastName", label: "Nom de naissance" },
      { key: "firstNames", label: "Prénoms", required: true },
      { key: "birthDate", label: "Date de naissance", required: true, placeholder: "JJ/MM/AAAA" },
      { key: "birthPlace", label: "Lieu de naissance", required: true },
      { key: "birthCountry", label: "Pays de naissance" },
      { key: "nationality", label: "Nationalité", required: true },
      { key: "maritalStatus", label: "Situation familiale" },
    ] },
    { title: "Coordonnées", fields: [
      { key: "address", label: "Adresse", required: true },
      { key: "postalCode", label: "Code postal", required: true },
      { key: "city", label: "Ville", required: true },
      { key: "country", label: "Pays" },
      { key: "phone", label: "Téléphone", required: true },
      { key: "email", label: "E-mail", required: true },
    ] },
    { title: "Banque et administratif", fields: [
      { key: "socialSecurityNumber", label: "N° de sécurité sociale", sensitive: true },
      { key: "taxNumber", label: "Numéro fiscal", sensitive: true },
      { key: "healthInsurance", label: "Mutuelle" },
      { key: "iban", label: "IBAN", sensitive: true },
      { key: "bic", label: "BIC" },
      { key: "drivingLicense", label: "N° de permis de conduire", sensitive: true },
      { key: "vehiclePlate", label: "Immatriculation du véhicule" },
    ] },
  ],
  PROFESSIONAL: [
    { title: "Entreprise", fields: [
      { key: "businessName", label: "Raison sociale / Nom commercial", required: true },
      { key: "legalForm", label: "Forme juridique", required: true, placeholder: "Micro-entreprise, SASU, salarié…" },
      { key: "contactName", label: "Nom et prénom du responsable", required: true },
      { key: "roleTitle", label: "Fonction" },
      { key: "siret", label: "SIRET", required: true },
      { key: "siren", label: "SIREN" },
      { key: "apeCode", label: "Code APE / NAF" },
      { key: "vatNumber", label: "N° de TVA" },
    ] },
    { title: "Coordonnées professionnelles", fields: [
      { key: "address", label: "Adresse professionnelle", required: true },
      { key: "postalCode", label: "Code postal", required: true },
      { key: "city", label: "Ville", required: true },
      { key: "country", label: "Pays" },
      { key: "phone", label: "Téléphone pro", required: true },
      { key: "email", label: "E-mail pro", required: true },
      { key: "website", label: "Site web" },
    ] },
    { title: "Banque et administratif", fields: [
      { key: "iban", label: "IBAN professionnel", sensitive: true },
      { key: "bic", label: "BIC professionnel" },
      { key: "employeeId", label: "Matricule" },
    ] },
  ],
};

export const EMPTY_VAULT: Vault = { PERSONAL: { nationality: "Française", country: "France", birthCountry: "France" }, PROFESSIONAL: { country: "France" } };
export const SENSITIVE = new Set(["socialSecurityNumber", "taxNumber", "iban", "drivingLicense"]);

export function completeness(v: Vault, p: ProfileKind): number {
  const req = SECTIONS[p].flatMap((s) => s.fields.filter((f) => f.required));
  const ok = req.filter((f) => (v[p][f.key] || "").trim()).length;
  return Math.round((ok / req.length) * 100);
}
export const mask = (x: string) => { const c = x.replace(/\s/g, ""); return c.length <= 4 ? "••••" : "•••• " + c.slice(-4); };
export const fieldLabel = (p: ProfileKind, key: string) => SECTIONS[p].flatMap((s) => s.fields).find((f) => f.key === key)?.label || key;

/* ------------------------------------------------------------------ */
/* Reconnaissance des cases d'un document                              */
/* ------------------------------------------------------------------ */
// Chaque règle reconnaît un LIBELLÉ de case (« Nom », « Code postal »…), jamais une phrase entière.
// `key` = information du coffre-fort du profil ACTIF. « * » = calculé (date du jour, nom complet).
interface Rule { re: RegExp; label: string; key: Partial<Record<ProfileKind, string>>; }
const R = (re: RegExp, label: string, perso?: string, pro?: string): Rule => ({ re, label, key: { ...(perso ? { PERSONAL: perso } : {}), ...(pro ? { PROFESSIONAL: pro } : {}) } });
export const RULES: Rule[] = [
  R(/nom,? et pr[ée]noms?|pr[ée]noms? et nom|je soussign[ée]|nom complet|identit[ée] du (demandeur|signataire)/i, "Nom et prénom", "*fullName", "contactName"),
  R(/raison sociale|d[ée]nomination|nom commercial|nom de l'entreprise|nom de la soci[ée]t[ée]|^\W*enseigne\b/i, "Raison sociale", undefined, "businessName"),
  R(/nom (de )?naissance|nom patronymique|nom de jeune fille/i, "Nom de naissance", "birthLastName"),
  R(/lieu (de )?naissance|ville (de )?naissance|commune (de )?naissance|^\W*n[ée]\(?e?\)? [àa](?![a-z])/i, "Lieu de naissance", "birthPlace"),
  R(/pays de naissance/i, "Pays de naissance", "birthCountry"),
  R(/date (de )?naissance|^\W*n[ée]\(?e?\)? le\b|^\W*naissance\s*$/i, "Date de naissance", "birthDate"),
  R(/^\W*pr[ée]noms?\b/i, "Prénom(s)", "firstNames"),
  R(/^\W*nom\b|nom d'usage|nom de famille|nom marital/i, "Nom", "lastName", "contactName"),
  R(/civilit[ée]/i, "Civilité", "civility"),
  R(/nationalit[ée]/i, "Nationalité", "nationality"),
  R(/situation (familiale|matrimoniale)/i, "Situation familiale", "maritalStatus"),
  R(/num[ée]ro fiscal|n° ?fiscal|identifiant fiscal|r[ée]f[ée]rence fiscale|\bspi\b/i, "Numéro fiscal", "taxNumber"),
  R(/\bsiret\b/i, "SIRET", undefined, "siret"),
  R(/\bsiren\b/i, "SIREN", undefined, "siren"),
  R(/code (ape|naf)|^\W*ape\b|^\W*naf\b/i, "Code APE / NAF", undefined, "apeCode"),
  R(/n° ?(de )?tva|tva intracommunautaire|num[ée]ro de tva/i, "N° de TVA", undefined, "vatNumber"),
  R(/forme juridique|statut juridique/i, "Forme juridique", undefined, "legalForm"),
  R(/^\W*fonction\b|qualit[ée] du signataire|^\W*poste occup[ée]/i, "Fonction", undefined, "roleTitle"),
  R(/s[ée]curit[ée] sociale|n° ?s[ée]cu\b|\bnir\b|immatriculation de l'assur[ée]|immatriculation sociale/i, "N° de sécurité sociale", "socialSecurityNumber"),
  R(/mutuelle|compl[ée]mentaire sant[ée]/i, "Mutuelle", "healthInsurance"),
  R(/e-?mail|courriel|adresse [ée]lectronique|^\W*m[ée]l\b/i, "E-mail", "email", "email"),
  R(/code postal|^\W*c\.?p\.?(\s|$)/i, "Code postal", "postalCode", "postalCode"),
  R(/^\W*pays\b/i, "Pays", "country", "country"),
  R(/^\W*adresse\b|domicile|demeurant|si[èe]ge social|^\W*n° et (nom de la )?(rue|voie)|^\W*(rue|voie)\b/i, "Adresse", "address", "address"),
  R(/^\W*ville\b|^\W*commune\b|localit[ée]/i, "Ville", "city", "city"),
  R(/t[ée]l[ée]phone|^\W*t[ée]l\b|portable|^\W*mobile\b/i, "Téléphone", "phone", "phone"),
  R(/\biban\b|\brib\b|relev[ée] d'identit[ée] bancaire|coordonn[ée]es bancaires/i, "IBAN", "iban", "iban"),
  R(/\bbic\b|\bswift\b/i, "BIC", "bic", "bic"),
  R(/permis de conduire|n° de permis/i, "N° de permis", "drivingLicense"),
  R(/immatriculation|plaque/i, "Immatriculation", "vehiclePlate"),
  R(/^\W*matricule\b/i, "Matricule", undefined, "employeeId"),
  R(/site (web|internet)/i, "Site web", undefined, "website"),
  R(/^\W*fait [àa](?![a-z])|^\W*[ée]tabli [àa](?![a-z])/i, "Fait à", "city", "city"),
  R(/^\W*fait le\b|date du jour|^\W*le\s*$|date (de la )?(demande|signature)|^\W*date\s*$/i, "Date", "*today", "*today"),
];

export function matchLabel(label: string, p: ProfileKind): { rule: Rule; key: string | null } | null {
  const l = label.trim(); if (l.length < 2 || l.length > 48) return null;
  const rule = RULES.find((r) => r.re.test(l)); if (!rule) return null;
  return { rule, key: rule.key[p] || null };
}

export function valueFor(key: string | null, p: ProfileKind, v: Vault): string {
  if (!key) return "";
  if (key === "*today") return new Date().toLocaleDateString("fr-FR");
  const d = v[p] || {};
  if (key === "*fullName") return [d.firstNames, d.lastName].filter(Boolean).join(" ");
  return (d[key] || "").trim();
}

// Texte positionné : une ligne = des mots avec leur place sur la page (origine en haut à gauche).
export interface Word { t: string; x0: number; y0: number; x1: number; y1: number; }
export interface TLine { page: number; words: Word[]; }
export interface Field {
  id: string; label: string; source: string; key: string | null; value: string; sensitive: boolean; missing: boolean;
  page: number; x: number; y: number; size: number; formName?: string;
}

const cleanLabel = (s: string) => (s.replace(/^[\s_.…·•\-–—*]+/, "").replace(/[\s_.…·•*]+$/, "").split(/[.!?;]\s+/).pop() || "").trim();

/** Transforme un texte simple en lignes (sans positions). */
export function textToLines(text: string): TLine[] {
  return text.split(/\r?\n/).map((l) => ({ page: -1, words: l.trim() ? [{ t: l.trim(), x0: 0, y0: 0, x1: 0, y1: 0 }] : [] }));
}

/** Trouve les cases d'un document et propose la valeur du profil actif, avec l'endroit où l'écrire. */
export function detectFields(lines: TLine[], p: ProfileKind, v: Vault): Field[] {
  const out: Field[] = []; const seen = new Set<string>(); let n = 0;
  const push = (label: string, page: number, x: number, y: number, size: number) => {
    const m = matchLabel(label, p); if (!m || !m.key) return;
    const dedupe = page < 0 ? m.rule.label : `${m.rule.label}@${page}:${Math.round(y / 6)}:${Math.round(x / 40)}`;
    if (seen.has(dedupe)) return; seen.add(dedupe);
    const value = valueFor(m.key, p, v);
    out.push({ id: "f" + n++, label: m.rule.label, source: label.slice(0, 60), key: m.key, value, sensitive: !!m.key && SENSITIVE.has(m.key), missing: !value, page, x, y, size });
  };
  for (const line of lines) {
    if (!line.words.length) continue;
    const text = line.words.map((w) => w.t).join(" ").trim();
    const y = Math.min(...line.words.map((w) => w.y0));
    const h = Math.max(...line.words.map((w) => w.y1 - w.y0)) || 10;
    if (/[:：]/.test(text)) {
      // Plusieurs cases possibles sur une même ligne : « Nom : ____ Prénom : ____ ».
      let acc = "";
      line.words.forEach((w, wi) => {
        const per = (w.x1 - w.x0) / Math.max(1, w.t.length); let cx = w.x0;
        if (wi > 0 && acc) acc += " ";
        for (const part of w.t.split(/([:：])/)) {
          if (part === ":" || part === "：") { push(cleanLabel(acc), line.page, cx + per + Math.max(4, h * 0.35), y, h); acc = ""; }
          else acc += part;
          cx += part.length * per;
        }
      });
    } else if (text.length <= 32) {
      push(cleanLabel(text), line.page, Math.max(...line.words.map((w) => w.x1)) + Math.max(6, h * 0.5), y, h);
    }
  }
  return out;
}

/** Liste simple (sans positions) : pour un texte collé ou un e-mail. */
export function prefill(text: string, p: ProfileKind, v: Vault) { return detectFields(textToLines(text), p, v); }

/** Nom technique d'une case de formulaire PDF → libellé lisible (« Page1[0].Nom_naissance[0] » → « Nom naissance »). */
export function formNameToLabel(name: string, alt?: string): string {
  if (alt && alt.trim().length > 1) return alt.trim().split(/\n/)[0].slice(0, 48);
  const last = name.split(".").pop() || name;
  return last.replace(/\[\d+\]/g, "").replace(/[_-]+/g, " ").replace(/([a-zà-ÿ])([A-Z])/g, "$1 $2").replace(/\d+$/, "").trim();
}
