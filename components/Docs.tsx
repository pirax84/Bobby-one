"use client";
// Démarches : vérifier un document puis le remplir depuis le coffre-fort (Profil Perso / Profil Pro),
// gérer le coffre-fort (onglets, sécurité, sauvegarde), les expéditeurs bloqués et la quarantaine.
import { useRef, useState } from "react";
import { motion } from "framer-motion";
import { User, Briefcase, Upload, ShieldCheck, ShieldAlert, ShieldX, Ban, Copy, Check, Eye, EyeOff, Trash2, Lock, Inbox, Info, RotateCcw, FileSignature, Fingerprint, KeyRound, HardDriveDownload, HardDriveUpload, Timer } from "lucide-react";
import { useS } from "@/lib/store";
import { useT } from "@/lib/i18n";
import { META } from "@/lib/engine";
import { SECTIONS, completeness, mask, type ProfileKind } from "@/lib/vault";
import { normalizeSender } from "@/lib/senders";
import { checkDocument, isFreeMail, type DocCheck } from "@/lib/doccheck";
import { readDocument, type DocModel } from "@/lib/docread";
import * as sec from "@/lib/secure";
import { lockNow, saveNow, afterUnlock } from "@/lib/securestore";
import { download } from "@/lib/share";
import { Title, Busy } from "./ui";
import { Gate, PinPad } from "./Lock";
import { Editor, prepareEditor, type EditorDoc } from "./Editor";
import type { Box } from "@/lib/store";

// Couleurs des profils, prises dans la palette de Bobby : bleu ciel = Perso, violet = Pro.
export const PC: Record<ProfileKind, string> = { PERSONAL: "var(--brand2)", PROFESSIONAL: "var(--brand)" };
export const PN: Record<ProfileKind, string> = { PERSONAL: "Profil Perso", PROFESSIONAL: "Profil Pro" };

export async function copyText(x: string, notify: (s: string, t?: any) => void) {
  try { await navigator.clipboard.writeText(x); notify("Copié !"); } catch { notify("Impossible de copier ici.", "warn"); }
}

export function ProfileSwitch() {
  const t = useT(); const { profile, setProfile } = useS();
  return (<div role="radiogroup" aria-label={t("Profil utilisé")} className="grid grid-cols-2 gap-1 p-1 rounded-2xl border" style={{ borderColor: "var(--bd)", background: "var(--card)" }}>
    {(["PERSONAL", "PROFESSIONAL"] as ProfileKind[]).map((p) => { const on = profile === p; const I = p === "PERSONAL" ? User : Briefcase;
      return <button type="button" key={p} role="radio" aria-checked={on} onClick={() => setProfile(p)} className="min-h-12 rounded-xl flex items-center justify-center gap-2 font-semibold transition" style={on ? { background: PC[p], color: "#fff", boxShadow: `inset 0 0 0 2px rgba(255,255,255,.35)` } : { color: "var(--mute)" }}><I size={18} />{t(PN[p])}{on && <Check size={16} />}</button>; })}
  </div>);
}

export const ProfileTag = ({ p }: { p: ProfileKind }) => { const t = useT(); return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold" style={{ background: `color-mix(in srgb, ${PC[p]} 18%, transparent)`, color: PC[p] }}>{p === "PERSONAL" ? <User size={12} /> : <Briefcase size={12} />}{t(PN[p])}</span>; };

/** Les 4 étapes, toujours visibles : où on en est. */
function Steps({ step }: { step: number }) {
  const t = useT(); const S = ["Vérifier", "Remplir", "Signer", "Exporter"];
  return <ol className="grid grid-cols-4 gap-1 text-center text-xs font-medium" aria-label={t("Étapes")}>{S.map((s, i) => <li key={s} aria-current={i === step ? "step" : undefined} className="flex flex-col items-center gap-1"><span className="w-7 h-7 rounded-full grid place-items-center text-sm" style={{ background: i <= step ? "var(--brand)" : "var(--card)", color: i <= step ? "#fff" : "var(--mute)", border: "1px solid var(--bd)" }}>{i < step ? <Check size={14} /> : i + 1}</span><span style={{ color: i === step ? "var(--fg)" : "var(--mute)" }}>{t(s)}</span></li>)}</ol>;
}

/* ------------------------------------------------------------------ */
/* Remplir un document                                                  */
/* ------------------------------------------------------------------ */
const VERDICT: Record<DocCheck["verdict"], { icon: any; color: string; title: string; sub: string }> = {
  blocked: { icon: Ban, color: META.danger.color, title: "Document refusé : expéditeur bloqué", sub: "Je l'ai mis en quarantaine. Aucune de vos informations n'a été utilisée." },
  danger: { icon: ShieldX, color: META.danger.color, title: "Attention : ce document ressemble à une arnaque", sub: "Je bloque le remplissage pour protéger vos informations." },
  suspicious: { icon: ShieldAlert, color: META.suspicious.color, title: "Ce document me paraît suspect", sub: "Je bloque le remplissage tant que vous n'avez pas vérifié." },
  careful: { icon: ShieldAlert, color: META.careful.color, title: "Quelques points à vérifier", sub: "Lisez-les avant de continuer." },
  safe: { icon: ShieldCheck, color: META.safe.color, title: "Ce document semble fiable", sub: "Vous pouvez le remplir avec votre coffre-fort." },
};

export function IssueList({ issues, hideInfo }: { issues: DocCheck["issues"]; hideInfo?: boolean }) {
  const t = useT(); const list = hideInfo ? issues.filter((i) => i.level !== "info") : issues;
  if (!list.length) return null;
  return <ul className="space-y-2">{list.map((i, k) => <li key={k} className="flex gap-2 text-sm"><span className="mt-1.5 w-2 h-2 rounded-full shrink-0" style={{ background: i.level === "danger" ? META.danger.color : i.level === "careful" ? META.suspicious.color : "var(--mute)" }} /><span>{t(i.text)}{i.value && <> <span dir="ltr" className="font-mono text-xs px-1.5 py-0.5 rounded-md break-all" style={{ background: "var(--soft)" }}>{i.value}</span></>}</span></li>)}</ul>;
}

export function DocsV() { return <Gate><DocsInner /></Gate>; }
function DocsInner() {
  const t = useT(); const { profile, setProfile, vault, addSender, removeSender, toQuarantine, notify, go } = useS();
  const [model, setModel] = useState<DocModel | null>(null); const [text, setText] = useState(""); const [sender, setSender] = useState("");
  const [busy, setBusy] = useState(false); const [pct, setPct] = useState(0); const [err, setErr] = useState("");
  const [res, setRes] = useState<DocCheck | null>(null); const [trust, setTrust] = useState(false); const [sure, setSure] = useState(false); const [profOk, setProfOk] = useState(false);
  const [edit, setEdit] = useState<{ doc: EditorDoc; boxes: Box[] } | null>(null); const [step, setStep] = useState(1);
  const fileRef = useRef<HTMLInputElement>(null);

  const reset = () => { setRes(null); setTrust(false); setSure(false); setProfOk(false); setErr(""); };
  const analyze = (m: DocModel | null, tx: string, sd: string) => {
    if (tx.trim().length < 3) { setErr("Importez un document ou collez son texte d'abord."); return; }
    reset(); const r = checkDocument(tx, sd, useS.getState().blockedSenders, useS.getState().profile, { replyTo: m?.replyTo, displayName: m?.displayName }); setRes(r);
    if (r.verdict === "blocked") toQuarantine({ name: m?.name || t("Texte collé"), sender: r.sender, reasons: r.issues.map((i) => i.text + (i.value ? " " + i.value : "")), excerpt: tx.slice(0, 1500) });
  };
  const onFile = async (f?: File | null) => {
    if (!f) return; reset(); setModel(null); setBusy(true); setPct(0);
    try { const m = await readDocument(f, setPct); setModel(m); setText(m.text); const sd = m.sender || sender; setSender(sd); analyze(m, m.text, sd); }
    catch (e) { console.error(e); setErr("Je n'ai pas pu lire ce document. Vérifiez votre connexion internet (la première lecture en a besoin) et réessayez."); }
    setBusy(false); if (fileRef.current) fileRef.current.value = "";
  };
  const locked = !!res && (res.verdict === "blocked" || (["danger", "suspicious"].includes(res.verdict) && !trust));
  const mismatch = !!res && !!res.suggested && res.suggested !== profile && !profOk;
  const V = res ? VERDICT[res.verdict] : null;
  const startFill = () => { const m: DocModel = model && model.text === text ? model : { kind: "text", name: t("Mes réponses"), mime: "text/plain", text, sender, lines: [], pages: [], formFields: [], ocr: false }; setEdit(prepareEditor(m, profile, vault)); window.scrollTo({ top: 0 }); };

  if (edit) return (<div className="space-y-4"><Steps step={step} /><Editor doc={edit.doc} initial={edit.boxes} lines={model?.lines} onStep={setStep} onClose={() => { setEdit(null); setModel(null); setText(""); setSender(""); setRes(null); }} /></div>);

  return (<div className="space-y-5"><Title t="Remplir un document" d="Bobby vérifie d'abord le document et son expéditeur, puis vous aide à le remplir, le signer et l'envoyer." />
    <Steps step={0} />
    <ProfileSwitch />
    <section className="card p-5 space-y-4">
      <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className="w-full grid place-items-center gap-2 border-2 border-dashed rounded-3xl p-7 text-center transition hover:border-[var(--brand)]" style={{ borderColor: "var(--bd)" }}>
        <span className="ico"><Upload size={22} /></span><span className="font-semibold">{t("Importer un document")}</span><span className="text-sm text-mute">{t("PDF, photo, capture d'écran ou e-mail enregistré (.eml)")}</span></button>
      <input ref={fileRef} type="file" accept="application/pdf,.pdf,image/*,.eml,.txt,.html,.htm,message/rfc822,text/*" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
      <div><label htmlFor="snd" className="text-sm font-medium">{t("Qui vous a envoyé ce document ? (adresse e-mail, facultatif)")}</label>
        <input id="snd" className="inp mt-1.5" dir="ltr" inputMode="email" autoComplete="off" placeholder="exemple@impots.gouv.fr" value={sender} onChange={(e) => { setSender(e.target.value); setRes(null); }} /></div>
      <details><summary className="cursor-pointer text-sm text-mute">{t("Ou collez le texte du document ou de l'e-mail")}</summary>
        <textarea className="inp min-h-28 mt-2 resize-y" aria-label={t("Texte du document")} value={text} onChange={(e) => { setText(e.target.value); setModel(null); setRes(null); }} /></details>
      {err && <p className="text-sm" role="alert" style={{ color: META.careful.color }}>{t(err)}</p>}
      <button type="button" className="btn w-full sm:w-auto" disabled={busy || text.trim().length < 3} onClick={() => analyze(model, text, sender)}><ShieldCheck size={18} />{t("Vérifier le document")}</button>
    </section>
    {busy && <><Busy steps={["Bobby lit le document…", "Je vérifie l'expéditeur…", "Je cherche les incohérences…"]} />{pct > 0 && <p className="text-xs text-mute">{Math.round(pct * 100)} %</p>}</>}

    {res && V && <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} role="alert" className="card p-5 md:p-6 space-y-4" style={{ borderColor: V.color, borderWidth: 2 }}>
      <div className="flex items-start gap-4"><span className="w-14 h-14 rounded-2xl grid place-items-center shrink-0" style={{ background: `color-mix(in srgb, ${V.color} 20%, transparent)`, color: V.color }}><V.icon size={30} /></span>
        <div className="min-w-0"><h2 className="text-lg md:text-xl font-bold leading-snug" style={{ color: V.color }}>{t(V.title)}</h2><p className="text-sm text-mute mt-1">{t(V.sub)}</p>
          {res.sender && <p className="text-sm mt-2 break-all"><span className="text-mute">{t("Expéditeur")} : </span><span dir="ltr">{res.sender}</span></p>}</div></div>
      <IssueList issues={res.issues} hideInfo={res.verdict === "safe"} />

      {res.verdict === "blocked" ? <div className="flex flex-wrap gap-2"><button type="button" className="btn2" onClick={() => go("senders")}><Inbox size={16} />{t("Voir la quarantaine")}</button>
        {res.blockedBy && <button type="button" className="btn2" onClick={() => { removeSender(res.blockedBy!.v); notify("Expéditeur débloqué."); analyze(model, text, sender); }}><RotateCcw size={16} />{t("Débloquer cet expéditeur")}</button>}</div>
      : res.verdict !== "safe" && <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn2" onClick={() => { toQuarantine({ name: model?.name || t("Texte collé"), sender: res.sender, reasons: res.issues.map((i) => i.text + (i.value ? " " + i.value : "")), excerpt: text.slice(0, 1500) }); notify("Document mis en quarantaine."); setText(""); setModel(null); setRes(null); }}><Inbox size={16} />{t("Mettre en quarantaine")}</button>
          {res.sender && <button type="button" className="btn2" onClick={() => { const r = normalizeSender(res.sender); if (r) { addSender(r); notify("Expéditeur bloqué."); analyze(model, text, sender); } }}><Ban size={16} />{t("Bloquer cet expéditeur")}</button>}
          {res.sender.includes("@") && !isFreeMail(res.sender.split("@")[1]) && <button type="button" className="btn2" onClick={() => { const r = normalizeSender(res.sender.split("@")[1]); if (r) { addSender(r); notify("Domaine entier bloqué."); analyze(model, text, sender); } }}><Ban size={16} />{t("Bloquer tout le domaine")} <span dir="ltr">@{res.sender.split("@")[1]}</span></button>}
        </div>
        {locked && <div className="rounded-2xl p-4 space-y-3" style={{ background: "var(--soft)" }}>
          {res.verdict === "danger" && <label className="flex items-start gap-3 text-sm cursor-pointer"><input type="checkbox" className="mt-1 w-5 h-5 accent-[var(--brand)]" checked={sure} onChange={(e) => setSure(e.target.checked)} /><span>{t("J'ai vérifié par un autre moyen (site officiel, appel à l'organisme) que ce document est authentique.")}</span></label>}
          <button type="button" className="btn2" disabled={res.verdict === "danger" && !sure} onClick={() => setTrust(true)}>{t("Je fais confiance à ce document, continuer")}</button></div>}
      </div>}
    </motion.section>}

    {res && !locked && mismatch && <section className="card p-5 space-y-3" style={{ borderColor: PC[res.suggested!] }}>
      <p className="font-semibold flex items-center gap-2"><Info size={18} style={{ color: PC[res.suggested!] }} />{t("Quel profil voulez-vous utiliser ?")}</p>
      <p className="text-sm text-mute">{t("Les informations Perso et Pro ne sont jamais mélangées. Choisissez le profil qui correspond à ce document.")}</p>
      <div className="flex flex-wrap gap-2"><button type="button" className="btn" onClick={() => { setProfile(res.suggested!); setProfOk(true); }}>{t(res.suggested === "PROFESSIONAL" ? "Utiliser le Profil Pro" : "Utiliser le Profil Perso")}</button><button type="button" className="btn2" onClick={() => setProfOk(true)}>{t(profile === "PROFESSIONAL" ? "Garder le Profil Pro" : "Garder le Profil Perso")}</button></div></section>}

    {res && !locked && !mismatch && <section className="card p-5 flex flex-col sm:flex-row sm:items-center gap-4">
      <div className="flex-1"><p className="font-semibold">{t("Prêt à remplir")}</p><p className="text-sm text-mute">{t("Bobby place vos informations sur le document. Vous vérifiez, vous signez, puis vous exportez.")}</p></div>
      <button type="button" className="btn" onClick={startFill}><FileSignature size={18} />{t("Remplir le document")}</button></section>}
  </div>);
}

/* ------------------------------------------------------------------ */
/* Coffre-fort (onglets) + sécurité + sauvegarde                        */
/* ------------------------------------------------------------------ */
function VaultField({ p, k, label, sensitive, placeholder }: { p: ProfileKind; k: string; label: string; sensitive?: boolean; placeholder?: string }) {
  const t = useT(); const v = useS((s) => s.vault[p][k] || ""); const { setField, notify } = useS(); const [show, setShow] = useState(false); const [ok, setOk] = useState(false);
  const id = `${p}-${k}`;
  return (<div className="py-3 space-y-1.5 border-t first:border-t-0" style={{ borderColor: "var(--bd)" }}><label htmlFor={id} className="text-sm text-mute">{t(label)}</label>
    <div className="flex gap-2"><input id={id} className="inp" type={sensitive && !show ? "password" : "text"} autoComplete="off" placeholder={placeholder ? t(placeholder) : ""} value={v} onChange={(e) => setField(p, k, e.target.value)} />
      {sensitive && <button type="button" className="btn2 shrink-0" aria-label={t(show ? "Masquer" : "Afficher")} onClick={() => setShow(!show)}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>}
      <button type="button" className="btn2 shrink-0" disabled={!v} aria-label={t("Copier") + " " + t(label)} onClick={async () => { await copyText(v, notify); setOk(true); setTimeout(() => setOk(false), 1400); }}>{ok ? <Check size={16} /> : <Copy size={16} />}</button></div>
    {sensitive && v && !show && <p className="text-xs text-mute" dir="ltr">{mask(v)}</p>}</div>);
}

export function VaultV() { return <Gate><VaultInner /></Gate>; }
function VaultInner() {
  const t = useT(); const { profile, vault } = useS(); const pct = completeness(vault, profile); const [tab, setTab] = useState(0);
  const sections = SECTIONS[profile]; const s = sections[Math.min(tab, sections.length - 1)];
  return (<div className="space-y-5"><Title t="Coffre-fort" d="Vos informations pour remplir les documents. Le Profil Perso et le Profil Pro restent séparés." />
    <ProfileSwitch />
    <section className="card p-5 space-y-2"><div className="flex justify-between items-center"><p className="font-semibold">{t("Profil complet à")} {pct} %</p><ProfileTag p={profile} /></div>
      <div className="h-2.5 rounded-full overflow-hidden" style={{ background: "var(--bd)" }}><div className="h-full rounded-full transition-all" style={{ width: pct + "%", background: PC[profile] }} /></div>
      <p className="text-xs text-mute flex items-center gap-1.5"><Lock size={12} />{t("Chiffré sur cet appareil. Seul votre code peut l'ouvrir.")}</p></section>
    <div role="tablist" aria-label={t("Rubriques")} className="flex gap-1 p-1 rounded-2xl border overflow-x-auto" style={{ borderColor: "var(--bd)", background: "var(--card)" }}>{sections.map((x, i) => <button type="button" role="tab" aria-selected={i === tab} key={x.title} onClick={() => setTab(i)} className="flex-1 min-h-11 px-3 rounded-xl text-sm font-semibold whitespace-nowrap" style={i === tab ? { background: "var(--soft)", color: PC[profile] } : { color: "var(--mute)" }}>{t(x.title)}</button>)}</div>
    <section role="tabpanel" className="card p-5"><div>{s.fields.map((f) => <VaultField key={profile + f.key} p={profile} k={f.key} label={f.label} sensitive={f.sensitive} placeholder={f.placeholder} />)}</div></section>
    <SecurityCard />
  </div>);
}

function SecurityCard() {
  const t = useT(); const { notify, autoLock, setAutoLock } = useS(); const [mode, setMode] = useState<"" | "pin" | "save" | "load">(""); const [pin, setPin] = useState(""); const [first, setFirst] = useState("");
  const [pw, setPw] = useState(""); const [pw2, setPw2] = useState(""); const [file, setFile] = useState<File | null>(null); const [busy, setBusy] = useState(false);
  const [bio, setBio] = useState<boolean | null>(null); if (bio === null) sec.bioEnabled().then(setBio);
  return (<section className="card p-5 space-y-4"><h2 className="font-semibold flex items-center gap-2"><ShieldCheck size={18} />{t("Sécurité et sauvegarde")}</h2>
    <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 [&>button]:justify-center [&>button]:text-center">
      <button type="button" className="btn2" onClick={() => lockNow()}><Lock size={16} />{t("Verrouiller maintenant")}</button>
      <button type="button" className="btn2" onClick={() => { setMode(mode === "pin" ? "" : "pin"); setPin(""); setFirst(""); }}><KeyRound size={16} />{t("Changer mon code")}</button>
      <button type="button" className="btn2" onClick={async () => { if (bio) { await sec.disableBio(); setBio(false); notify("Empreinte désactivée."); } else { const e = await sec.enableBio(); if (e) notify(e, "warn"); else { setBio(true); notify("Empreinte activée."); } } }}><Fingerprint size={16} />{t(bio ? "Désactiver l'empreinte" : "Activer l'empreinte")}</button>
      <button type="button" className="btn2" onClick={() => setMode(mode === "save" ? "" : "save")}><HardDriveDownload size={16} />{t("Faire une sauvegarde")}</button>
      <button type="button" className="btn2" onClick={() => setMode(mode === "load" ? "" : "load")}><HardDriveUpload size={16} />{t("Restaurer une sauvegarde")}</button>
    </div>
    <label className="flex items-center gap-3 text-sm"><Timer size={16} className="text-mute" />{t("Verrouillage automatique après")}
      <select className="inp !w-auto !min-h-10 !py-1" value={autoLock} onChange={(e) => setAutoLock(Number(e.target.value))}>{[1, 5, 15, 30].map((m) => <option key={m} value={m}>{m} min</option>)}</select></label>
    {mode === "pin" && <div className="rounded-2xl p-4 space-y-3 text-center" style={{ background: "var(--soft)" }}><p className="font-medium">{t(first ? "Tapez le nouveau code une deuxième fois" : "Choisissez un nouveau code de 6 chiffres")}</p>
      <PinPad label="Nouveau code" value={pin} onChange={setPin} onDone={async (v) => { if (!first) { setFirst(v); setPin(""); return; } if (v !== first) { notify("Les deux codes ne sont pas pareils.", "warn"); setFirst(""); setPin(""); return; } await sec.changePin(v); notify("Code changé."); setMode(""); }} /></div>}
    {mode === "save" && <div className="rounded-2xl p-4 space-y-3" style={{ background: "var(--soft)" }}>
      <p className="text-sm">{t("La sauvegarde contient tout votre coffre-fort, vos signatures et vos documents. Elle est protégée par un mot de passe que vous choisissez : notez-le bien, sans lui elle est illisible.")}</p>
      <input className="inp" type="password" autoComplete="new-password" placeholder={t("Mot de passe de la sauvegarde (8 caractères minimum)")} value={pw} onChange={(e) => setPw(e.target.value)} />
      <input className="inp" type="password" autoComplete="new-password" placeholder={t("Le même mot de passe, une deuxième fois")} value={pw2} onChange={(e) => setPw2(e.target.value)} />
      <button type="button" className="btn" disabled={busy || pw.length < 8 || pw !== pw2} onClick={async () => { setBusy(true); try { const b = await sec.makeBackup(pw); download(new File([b], `bobby-one-sauvegarde-${new Date().toISOString().slice(0, 10)}.bobby`)); notify("Sauvegarde téléchargée. Gardez-la en lieu sûr."); setMode(""); setPw(""); setPw2(""); } catch { notify("La sauvegarde a échoué.", "bad"); } setBusy(false); }}><HardDriveDownload size={18} />{t("Télécharger la sauvegarde")}</button></div>}
    {mode === "load" && <div className="rounded-2xl p-4 space-y-3" style={{ background: "var(--soft)" }}>
      <p className="text-sm">{t("Choisissez le fichier .bobby et tapez son mot de passe. Son contenu remplace celui du coffre-fort.")}</p>
      <input type="file" accept=".bobby,application/octet-stream" className="text-sm" onChange={(e) => setFile(e.target.files?.[0] || null)} />
      <input className="inp" type="password" autoComplete="off" placeholder={t("Mot de passe de la sauvegarde")} value={pw} onChange={(e) => setPw(e.target.value)} />
      <button type="button" className="btn" disabled={busy || !file || !pw} onClick={async () => { setBusy(true); try { await saveNow(); const ok = await sec.restoreBackup(file!, pw); if (!ok) notify("Mot de passe incorrect.", "warn"); else { await afterUnlock(); setMode(""); setPw(""); notify("Sauvegarde restaurée."); } } catch { notify("Ce fichier n'est pas une sauvegarde Bobby One.", "warn"); } setBusy(false); }}><HardDriveUpload size={18} />{t("Restaurer")}</button></div>}
  </section>);
}

/* ------------------------------------------------------------------ */
/* Expéditeurs bloqués et quarantaine                                   */
/* ------------------------------------------------------------------ */
export function SendersV() {
  const t = useT(); const { blockedSenders, addSender, removeSender, notify } = useS(); const [v, setV] = useState(""); const [err, setErr] = useState("");
  const add = () => { const r = normalizeSender(v); if (!r) { setErr("Je ne reconnais ni une adresse e-mail, ni un nom de domaine. Exemples : arnaque@exemple.com ou exemple.com"); return; } if (r.kind === "domain" && isFreeMail(r.v)) { setErr("Ce domaine est une messagerie utilisée par des millions de personnes : bloquez plutôt l'adresse précise."); return; } addSender(r); setV(""); setErr(""); notify(r.kind === "email" ? "Adresse bloquée." : "Domaine entier bloqué."); };
  return (<div className="space-y-5"><Title t="Expéditeurs bloqués" d="Les documents, messages et liens venant de ces adresses sont refusés et mis en quarantaine." />
    <section className="card p-5 space-y-3"><label htmlFor="blk" className="font-semibold block">{t("Bloquer une adresse e-mail ou un domaine")}</label>
      <div className="flex gap-2 flex-col sm:flex-row"><input id="blk" className="inp" dir="ltr" inputMode="email" autoComplete="off" placeholder="arnaque@exemple.com · exemple.com" value={v} onChange={(e) => { setV(e.target.value); setErr(""); }} onKeyDown={(e) => e.key === "Enter" && add()} /><button type="button" className="btn shrink-0" disabled={!v.trim()} onClick={add}><Ban size={18} />{t("Bloquer")}</button></div>
      {err && <p className="text-sm" role="alert" style={{ color: META.careful.color }}>{t(err)}</p>}
      <p className="text-xs text-mute">{t("Une adresse bloque seulement cette adresse. Un domaine (ex. exemple.com) bloque toutes les adresses et tous les liens de ce domaine.")}</p></section>
    <section className="card p-5"><h2 className="font-semibold mb-3">{t("Ma liste de blocage")} ({blockedSenders.length})</h2>
      {blockedSenders.length === 0 ? <p className="text-sm text-mute">{t("Aucun expéditeur bloqué pour le moment.")}</p>
        : <ul>{blockedSenders.map((b) => <li key={b.v} className="py-3 flex items-center gap-3 border-t first:border-t-0" style={{ borderColor: "var(--bd)" }}><Ban size={18} style={{ color: META.danger.color }} className="shrink-0" />
          <div className="min-w-0 flex-1"><p className="font-medium break-all" dir="ltr">{b.kind === "domain" ? "@" + b.v : b.v}</p><p className="text-xs text-mute">{t(b.kind === "email" ? "Adresse e-mail" : "Domaine entier")} · {new Date(b.at).toLocaleDateString()}</p></div>
          <button type="button" className="btn2" onClick={() => { removeSender(b.v); notify("Expéditeur débloqué."); }}>{t("Débloquer")}</button></li>)}</ul>}</section>
    <Gate><Quarantine /></Gate>
  </div>);
}
function Quarantine() {
  const t = useT(); const { quarantine, dropQuarantine, notify } = useS();
  return (<section className="card p-5"><h2 className="font-semibold mb-3 flex items-center gap-2"><Inbox size={18} />{t("Quarantaine")} ({quarantine.length})</h2>
    {quarantine.length === 0 ? <p className="text-sm text-mute">{t("Aucun document en quarantaine.")}</p>
      : <ul className="space-y-3">{quarantine.map((q) => <li key={q.id} className="rounded-2xl p-4 space-y-2" style={{ background: "var(--soft)" }}>
        <div className="flex items-start gap-3"><div className="min-w-0 flex-1"><p className="font-medium break-words">{q.name}</p><p className="text-xs text-mute break-all">{q.sender && <span dir="ltr">{q.sender} · </span>}{new Date(q.at).toLocaleString()}</p></div>
          <button type="button" className="btn2" aria-label={t("Supprimer définitivement")} onClick={() => { dropQuarantine(q.id); notify("Document supprimé."); }}><Trash2 size={16} /></button></div>
        {q.reasons[0] && <p className="text-sm" dir="auto">{q.reasons[0]}</p>}
        <details><summary className="text-xs text-mute cursor-pointer">{t("Voir un extrait")}</summary><p className="text-xs whitespace-pre-wrap mt-2 max-h-40 overflow-y-auto" dir="auto">{q.excerpt}</p></details></li>)}</ul>}</section>);
}
