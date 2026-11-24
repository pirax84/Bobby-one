// Tests automatiques de Bobby One : détection des documents suspects, reconnaissance des cases, e-mails.
// Lancer : npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkDocument } from "../lib/doccheck";
import { normalizeSender, withBlocked, matchBlocked } from "../lib/senders";
import { prefill, EMPTY_VAULT, formNameToLabel, type Vault } from "../lib/vault";
import { parseEmail } from "../lib/docread";
import { analyzeText } from "../lib/engine";

const bl = [normalizeSender("promo@bizarre-mail.xyz")!, normalizeSender("faux-impots.com")!];
const bad = (v: string) => v === "danger" || v === "suspicious";

test("documents suspects détectés", () => {
  assert.ok(bad(checkDocument("Direction générale des Finances publiques\nRemboursement de 312 €. Urgent.\nNuméro de carte bancaire :\nCryptogramme :", "dgfip.remboursement@gmail.com", bl, "PERSONAL").verdict));
  assert.ok(bad(checkDocument("Assurance Maladie : mettez à jour votre carte Vitale en ligne.", "contact@ameli-securite.fr", bl, "PERSONAL").verdict));
  assert.ok(bad(checkDocument("From: Impots <ne-pas-repondre@dgfip.finances.gouv.fr>\nReply-To: remboursement@gmail.com\nVotre remboursement est disponible.", "ne-pas-repondre@dgfip.finances.gouv.fr", bl, "PERSONAL").verdict));
  assert.ok(bad(checkDocument('From: "Impots.gouv" <service@notif-client.com>\nMerci de compléter le formulaire pour votre remboursement.', "service@notif-client.com", bl, "PERSONAL").verdict));
  assert.ok(bad(checkDocument("Colissimo : votre colis est en attente. Payez 1,99 € de frais de réexpédition sur https://colis-suivi.top", "info@livraison-colis.top", bl, "PERSONAL").verdict));
});

test("pas de fausse alerte sur des documents normaux", () => {
  assert.equal(checkDocument("Direction générale des Finances publiques\nVotre avis d'impôt est disponible sur impots.gouv.fr", "ne-pas-repondre@dgfip.finances.gouv.fr", bl, "PERSONAL").verdict, "safe");
  assert.equal(checkDocument("Cabinet Martin, avocat. Audience au tribunal judiciaire le 3 mars. Merci de nous retourner le formulaire signé.", "contact@cabinet-martin-avocat.fr", bl, "PERSONAL").verdict, "safe");
  assert.equal(checkDocument("Mairie de Sorgues. Renvoyez ce formulaire par La Poste avant le 30. Merci de joindre un justificatif.", "accueil@sorgues.fr", bl, "PERSONAL").verdict, "safe");
  assert.equal(checkDocument("Demande de remboursement des frais de cantine\nNom :\nPrénom :\nAdresse :\nIBAN :\nBIC :\nFait à :", "accueil@sorgues.fr", bl, "PERSONAL").verdict, "safe");
});

test("expéditeurs bloqués", () => {
  assert.equal(checkDocument("Bonjour", "promo@bizarre-mail.xyz", bl, "PERSONAL").verdict, "blocked");
  assert.equal(checkDocument("Remplissez sur https://secure.faux-impots.com/form", "", bl, "PERSONAL").verdict, "blocked");
  assert.ok(matchBlocked("x@sub.faux-impots.com", bl));
  assert.equal(matchBlocked("x@impots.gouv.fr", bl), null);
  assert.equal(withBlocked(analyzeText("voir promo@bizarre-mail.xyz"), "voir promo@bizarre-mail.xyz", bl).level, "danger");
  assert.equal(normalizeSender("toto"), null);
  assert.deepEqual(normalizeSender("@Exemple.COM")?.v, "exemple.com");
});

test("séparation Perso / Pro", () => {
  const r = checkDocument("Demande d'aide\nRaison sociale :\nSIRET :", "", [], "PERSONAL");
  assert.equal(r.suggested, "PROFESSIONAL");
  const v: Vault = { PERSONAL: { firstNames: "Jean", lastName: "Exemple", iban: "FR76 PERSO" }, PROFESSIONAL: { iban: "FR76 PRO", businessName: "Exemple SAS" } };
  assert.deepEqual(prefill("IBAN :", "PERSONAL", v).map((f) => f.value), ["FR76 PERSO"]);
  assert.deepEqual(prefill("IBAN :", "PROFESSIONAL", v).map((f) => f.value), ["FR76 PRO"]);
  assert.deepEqual(prefill("Prénom :", "PROFESSIONAL", v), []); // jamais une info Perso dans un document Pro
});

test("reconnaissance des cases", () => {
  const v: Vault = { PERSONAL: { ...EMPTY_VAULT.PERSONAL, firstNames: "Jean", lastName: "Exemple", iban: "FR76", city: "Avignon", postalCode: "84000", birthPlace: "Lyon", taxNumber: "123" }, PROFESSIONAL: {} };
  const L = (s: string) => prefill(s, "PERSONAL", v).map((f) => f.label + "=" + f.value);
  assert.deepEqual(L("Numéro fiscal du contribuable :"), ["Numéro fiscal=123"]);
  assert.deepEqual(L("Date d'attribution du logement :"), []);
  assert.deepEqual(L("Nom : ________ Prénom : ________"), ["Nom=Exemple", "Prénom(s)=Jean"]);
  assert.deepEqual(L("Le dossier doit être fait avant le 15 mars"), []);
  assert.deepEqual(L("En fonction de votre situation, joignez :"), []);
  assert.deepEqual(L("Ville de naissance :"), ["Lieu de naissance=Lyon"]);
  assert.equal(L("Fait à : ____ Le : ____")[0], "Fait à=Avignon");
  assert.equal(formNameToLabel("topmostSubform[0].Page1[0].Nom_naissance[0]"), "Nom naissance");
});

test("e-mails encodés", () => {
  const body = Buffer.from("Votre remboursement d'impôt de 312 € est prêt.").toString("base64");
  const raw = `From: =?UTF-8?B?${Buffer.from("Impôts.gouv").toString("base64")}?= <service@notif-client.com>\r\nReply-To: paiement@gmail.com\r\nSubject: =?utf-8?Q?Remboursement_d=E2=80=99imp=C3=B4t?=\r\nContent-Type: multipart/alternative; boundary="XYZ"\r\n\r\n--XYZ\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${body}\r\n--XYZ--\r\n`;
  const e = parseEmail(raw);
  assert.equal(e.sender, "service@notif-client.com"); assert.equal(e.replyTo, "paiement@gmail.com"); assert.equal(e.displayName, "Impôts.gouv");
  assert.match(e.text, /312 €/); assert.equal(e.subject, "Remboursement d’impôt");
});

test("noms techniques des cases PDF", () => {
  const v: Vault = { PERSONAL: { birthDate: "01/02/1970", birthPlace: "Lyon", lastName: "Exemple" }, PROFESSIONAL: {} };
  const L = (n: string) => prefill(formNameToLabel(n) + " :", "PERSONAL", v).map((f) => f.label)[0];
  assert.equal(L("date_naissance"), "Date de naissance");
  assert.equal(L("lieu_naissance"), "Lieu de naissance");
  assert.equal(L("date_signature"), "Date");
  assert.equal(L("NomNaissance"), "Nom de naissance");
});
