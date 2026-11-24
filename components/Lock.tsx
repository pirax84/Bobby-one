"use client";
// Verrouillage du coffre-fort : création du code, déverrouillage (code ou empreinte), verrouillage automatique.
import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Lock as LockI, Fingerprint, Delete, ShieldCheck, AlertTriangle } from "lucide-react";
import { useS } from "@/lib/store";
import { useT } from "@/lib/i18n";
import * as sec from "@/lib/secure";
import { afterUnlock, lockNow, resetVault } from "@/lib/securestore";

const LEN = 6;

export function PinPad({ value, onChange, onDone, disabled, label }: { value: string; onChange: (v: string) => void; onDone: (v: string) => void; disabled?: boolean; label: string }) {
  const t = useT();
  const press = (d: string) => { if (disabled) return; if (d === "del") return onChange(value.slice(0, -1)); if (value.length >= LEN) return; const v = value + d; onChange(v); if (v.length === LEN) setTimeout(() => onDone(v), 120); };
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (/^\d$/.test(e.key)) press(e.key); else if (e.key === "Backspace") press("del"); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  });
  return (<div className="space-y-5" aria-label={t(label)}>
    <div className="flex justify-center gap-3" role="status" aria-label={`${value.length} / ${LEN}`}>{Array.from({ length: LEN }, (_, i) => <span key={i} className="w-4 h-4 rounded-full transition" style={{ background: i < value.length ? "var(--brand)" : "transparent", border: "2px solid var(--brand)" }} />)}</div>
    <div className="grid grid-cols-3 gap-3 max-w-[300px] mx-auto">{["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"].map((d) => d === "" ? <span key="x" /> :
      <button type="button" key={d} disabled={disabled} onClick={() => press(d)} aria-label={d === "del" ? t("Effacer un chiffre") : d} className="h-16 rounded-2xl text-2xl font-semibold grid place-items-center active:scale-95 transition border" style={{ background: "var(--card)", borderColor: "var(--bd)" }}>{d === "del" ? <Delete size={24} /> : d}</button>)}</div>
  </div>);
}

/** Verrouille tout seul après quelques minutes sans utilisation, ou quand l'application reste en arrière-plan. */
export function AutoLock() {
  const unlocked = useS((s) => s.unlocked); const minutes = useS((s) => s.autoLock); const last = useRef(Date.now()); const hiddenAt = useRef(0);
  useEffect(() => {
    if (!unlocked) return; last.current = Date.now();
    const act = () => { last.current = Date.now(); };
    const vis = () => { if (document.hidden) hiddenAt.current = Date.now(); else if (hiddenAt.current && Date.now() - hiddenAt.current > 60_000) lockNow(); };
    const id = setInterval(() => { if (minutes > 0 && Date.now() - last.current > minutes * 60_000) lockNow(); }, 15_000);
    ["pointerdown", "keydown", "scroll"].forEach((e) => window.addEventListener(e, act, { passive: true })); document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(id); ["pointerdown", "keydown", "scroll"].forEach((e) => window.removeEventListener(e, act)); document.removeEventListener("visibilitychange", vis); };
  }, [unlocked, minutes]);
  return null;
}

/** Affiche le contenu seulement quand le coffre-fort est ouvert ; sinon l'écran de code. */
export function Gate({ children }: { children: React.ReactNode }) {
  const t = useT(); const unlocked = useS((s) => s.unlocked); const notify = useS((s) => s.notify);
  const [state, setState] = useState<"load" | "setup" | "locked">("load"); const [pin, setPin] = useState(""); const [first, setFirst] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false); const [bio, setBio] = useState(false); const [bioOk, setBioOk] = useState(false);
  const [wait, setWait] = useState(0); const [forgot, setForgot] = useState(false); const [step2, setStep2] = useState(false);
  useEffect(() => { if (unlocked) return; setState("load"); setPin(""); setFirst(""); setErr(""); (async () => { setState((await sec.hasPin()) ? "locked" : "setup"); setBio(await sec.bioEnabled()); setBioOk(await sec.bioAvailable()); })(); }, [unlocked]);
  useEffect(() => { if (state !== "locked") return; const id = setInterval(() => setWait(sec.waitBeforeTry()), 500); setWait(sec.waitBeforeTry()); return () => clearInterval(id); }, [state]);
  if (unlocked && !step2) return <>{children}</>;

  const openWithPin = async (v: string) => {
    if (sec.waitBeforeTry() > 0) return; setBusy(true); setErr("");
    const ok = await sec.unlockPin(v); sec.recordTry(ok); setPin("");
    if (ok) await afterUnlock(); else setErr("Code incorrect. Réessayez.");
    setBusy(false);
  };
  const openWithBio = async () => { setErr(""); const ok = await sec.unlockBio(); if (ok) await afterUnlock(); else setErr("L'empreinte n'a pas fonctionné. Utilisez votre code."); };
  const create = async (v: string) => {
    if (!first) { setFirst(v); setPin(""); return; }
    if (v !== first) { setErr("Les deux codes ne sont pas pareils. Recommencez."); setFirst(""); setPin(""); return; }
    if (/^(\d)\1{5}$|^123456$|^654321$/.test(v)) { setErr("Ce code est trop facile à deviner. Choisissez-en un autre."); setFirst(""); setPin(""); return; }
    setBusy(true); await sec.setupPin(v); await afterUnlock(); setBusy(false); setStep2(true);
  };

  if (step2) return (<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="card p-6 max-w-md mx-auto text-center space-y-4">
    <span className="ico mx-auto"><ShieldCheck size={22} /></span><h2 className="text-xl font-bold">{t("Votre coffre-fort est protégé")}</h2>
    <p className="text-mute">{t("Vos informations sont chiffrées sur ce téléphone. Sans votre code, personne ne peut les lire.")}</p>
    {bioOk && <button type="button" className="btn w-full" onClick={async () => { const e = await sec.enableBio(); if (e) notify(e, "warn"); else { notify("Empreinte activée."); setBio(true); } setStep2(false); }}><Fingerprint size={20} />{t("Utiliser aussi mon empreinte ou mon visage")}</button>}
    <button type="button" className={bioOk ? "btn2 w-full justify-center" : "btn w-full"} onClick={() => setStep2(false)}>{t("Continuer")}</button>
    <p className="text-xs text-mute">{t("Si vous oubliez votre code, personne ne pourra récupérer vos informations. Pensez à faire une sauvegarde (Coffre-fort, en bas de page).")}</p>
  </motion.div>);

  if (state === "load") return <div className="card p-6 h-40 skeleton" />;
  return (<div className="card p-6 max-w-md mx-auto space-y-5 text-center">
    <span className="ico mx-auto"><LockI size={22} /></span>
    {state === "setup" ? <>
      <h2 className="text-xl font-bold">{t(first ? "Tapez le même code une deuxième fois" : "Protégez vos informations")}</h2>
      <p className="text-mute text-sm">{t(first ? "Pour être sûr qu'il n'y a pas d'erreur." : "Choisissez un code secret de 6 chiffres. Il protège votre coffre-fort, vos signatures et vos documents.")}</p>
      <PinPad label="Code secret" value={pin} onChange={(v) => { setPin(v); setErr(""); }} onDone={create} disabled={busy} />
    </> : <>
      <h2 className="text-xl font-bold">{t("Coffre-fort verrouillé")}</h2>
      <p className="text-mute text-sm">{t("Tapez votre code pour l'ouvrir.")}</p>
      <PinPad label="Code secret" value={pin} onChange={(v) => { setPin(v); setErr(""); }} onDone={openWithPin} disabled={busy || wait > 0} />
      {bio && <button type="button" className="btn w-full" onClick={openWithBio}><Fingerprint size={20} />{t("Ouvrir avec mon empreinte")}</button>}
      {wait > 0 && <p className="text-sm" role="alert" style={{ color: "#F59E0B" }}>{t("Trop d'essais. Patientez avant de réessayer :")} {Math.ceil(wait / 1000)} s</p>}
      {!forgot ? <button type="button" className="text-sm text-mute underline" onClick={() => setForgot(true)}>{t("Code oublié ?")}</button>
        : <div className="rounded-2xl p-4 space-y-3 text-start" style={{ background: "var(--soft)" }}><p className="text-sm flex gap-2"><AlertTriangle size={18} className="shrink-0" style={{ color: "#F59E0B" }} />{t("Sans le code, personne ne peut ouvrir le coffre-fort, pas même Bobby. Vous pouvez tout effacer et recommencer, puis restaurer une sauvegarde si vous en avez une.")}</p>
          <div className="flex gap-2 flex-wrap"><button type="button" className="btn2" onClick={() => setForgot(false)}>{t("Annuler")}</button><button type="button" className="btn2" style={{ borderColor: "#EF4444", color: "#EF4444" }} onClick={async () => { await resetVault(); setForgot(false); setState("setup"); notify("Coffre-fort effacé. Choisissez un nouveau code."); }}>{t("Tout effacer et recommencer")}</button></div></div>}
    </>}
    {err && <p className="text-sm" role="alert" style={{ color: "#F59E0B" }}>{t(err)}</p>}
  </div>);
}
