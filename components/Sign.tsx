"use client";
// Signatures : une série pour le Profil Perso, une autre pour le Profil Pro (jamais mélangées).
import { useEffect, useRef, useState } from "react";
import { PenLine, Keyboard, ImagePlus, Stamp, Trash2, Undo2, Eraser, Check, Star } from "lucide-react";
import { useS, type Sig } from "@/lib/store";
import { useT } from "@/lib/i18n";
import { Title } from "./ui";
import { Gate } from "./Lock";
import { ProfileSwitch, ProfileTag } from "./Docs";
import { trimToPng, importToPng, typedToPng, stampToPng, SCRIPT_FONTS, SIG_INK } from "@/lib/sigtools";

const KINDS: { id: Sig["kind"]; label: string }[] = [{ id: "signature", label: "Signature" }, { id: "paraphe", label: "Paraphe (initiales)" }, { id: "tampon", label: "Tampon" }];

/** Zone pour signer au doigt, au stylet ou à la souris. */
export function SignaturePad({ onSave, onCancel }: { onSave: (png: string) => void; onCancel: () => void }) {
  const t = useT(); const ref = useRef<HTMLCanvasElement>(null); const strokes = useRef<{ x: number; y: number; p: number }[][]>([]); const cur = useRef<{ x: number; y: number; p: number }[] | null>(null); const [n, setN] = useState(0);
  const redraw = () => {
    const c = ref.current!; const g = c.getContext("2d")!; g.clearRect(0, 0, c.width, c.height); g.strokeStyle = SIG_INK; g.lineCap = "round"; g.lineJoin = "round";
    for (const s of strokes.current) { for (let i = 1; i < s.length; i++) { const a = s[i - 1], b = s[i]; g.lineWidth = 2.2 + 3.2 * ((a.p + b.p) / 2); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); } if (s.length === 1) { g.beginPath(); g.arc(s[0].x, s[0].y, 2.5, 0, 7); g.fillStyle = SIG_INK; g.fill(); } }
  };
  useEffect(() => { const c = ref.current!; const fit = () => { const r = c.getBoundingClientRect(); c.width = r.width * 2; c.height = r.height * 2; c.getContext("2d")!.setTransform(2, 0, 0, 2, 0, 0); redraw(); }; fit(); const ro = new ResizeObserver(fit); ro.observe(c); return () => ro.disconnect(); }, []);
  const pt = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, p: e.pressure && e.pointerType === "pen" ? e.pressure : 0.5 }; };
  return (<div className="space-y-3">
    <div className="relative rounded-2xl overflow-hidden" style={{ background: "#fff", border: "2px dashed var(--brand)" }}>
      <canvas ref={ref} aria-label={t("Zone de signature : dessinez votre signature avec le doigt ou la souris")} className="block w-full touch-none" style={{ height: 220 }}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); cur.current = [pt(e)]; strokes.current.push(cur.current); redraw(); }}
        onPointerMove={(e) => { if (!cur.current) return; cur.current.push(pt(e)); redraw(); }}
        onPointerUp={() => { cur.current = null; setN((x) => x + 1); }} onPointerCancel={() => { cur.current = null; }} />
      <span className="absolute left-6 right-6 bottom-12 border-b pointer-events-none" style={{ borderColor: "#c9cde0" }} />
      {strokes.current.length === 0 && <span className="absolute inset-0 grid place-items-center text-sm pointer-events-none" style={{ color: "#8a90a8" }}>{t("Signez ici")}</span>}
    </div>
    <div className="flex flex-wrap gap-2"><button type="button" className="btn2" disabled={!n} onClick={() => { strokes.current.pop(); setN((x) => x + 1); redraw(); }}><Undo2 size={16} />{t("Annuler le dernier trait")}</button>
      <button type="button" className="btn2" onClick={() => { strokes.current = []; setN(0); redraw(); }}><Eraser size={16} />{t("Tout effacer")}</button>
      <span className="flex-1" /><button type="button" className="btn2" onClick={onCancel}>{t("Annuler")}</button>
      <button type="button" className="btn" disabled={!strokes.current.length} onClick={() => { const c = ref.current!; const out = document.createElement("canvas"); out.width = c.width; out.height = c.height; out.getContext("2d")!.drawImage(c, 0, 0); const png = trimToPng(out, 10); if (png) onSave(png); }}><Check size={18} />{t("Enregistrer")}</button></div>
  </div>);
}

export function SignV() { return <Gate><SignInner /></Gate>; }
function SignInner() {
  const t = useT(); const { profile, signatures, setSignatures, vault, notify } = useS(); const [mode, setMode] = useState<"" | "draw" | "type">(""); const [kind, setKind] = useState<Sig["kind"]>("signature");
  const [typed, setTyped] = useState(""); const [font, setFont] = useState(SCRIPT_FONTS[0].css); const fileRef = useRef<HTMLInputElement>(null);
  const mine = signatures.filter((s) => s.profile === profile);
  const add = (png: string, k = kind, name?: string) => { const s: Sig = { id: "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), profile, kind: k, name: name || t(KINDS.find((x) => x.id === k)!.label), png, at: Date.now() }; setSignatures([...signatures, s]); setMode(""); notify("Signature enregistrée."); };
  const preview = typed.trim() ? typedToPng(typed.trim(), font) : null;
  const d = vault[profile]; const suggestion = profile === "PERSONAL" ? [d.firstNames, d.lastName].filter(Boolean).join(" ") : d.contactName || "";
  return (<div className="space-y-5"><Title t="Signatures" d="Enregistrez votre signature une fois : Bobby la pose sur vos documents en un geste." />
    <ProfileSwitch />
    <section className="card p-5 space-y-4">
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("Type")}>{KINDS.filter((k) => profile === "PROFESSIONAL" || k.id !== "tampon").map((k) => <button type="button" key={k.id} role="radio" aria-checked={kind === k.id} className={"btn2 " + (kind === k.id ? "on" : "")} onClick={() => setKind(k.id)}>{t(k.label)}</button>)}</div>
      {mode === "" && <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button type="button" className="card p-4 flex flex-col items-center gap-2 text-sm font-medium" onClick={() => setMode("draw")}><span className="ico"><PenLine size={22} /></span>{t("Dessiner")}</button>
        <button type="button" className="card p-4 flex flex-col items-center gap-2 text-sm font-medium" onClick={() => { setMode("type"); setTyped(kind === "paraphe" ? suggestion.split(" ").map((w) => w[0] || "").join("").toUpperCase() : suggestion); }}><span className="ico"><Keyboard size={22} /></span>{t("Écrire au clavier")}</button>
        <button type="button" className="card p-4 flex flex-col items-center gap-2 text-sm font-medium" onClick={() => fileRef.current?.click()}><span className="ico"><ImagePlus size={22} /></span>{t("Importer une photo")}</button>
        {profile === "PROFESSIONAL" && <button type="button" className="card p-4 flex flex-col items-center gap-2 text-sm font-medium" onClick={() => { const png = stampToPng(vault.PROFESSIONAL); if (png) add(png, "tampon", t("Tampon de l'entreprise")); else notify("Remplissez d'abord le Profil Pro dans le coffre-fort (raison sociale, adresse, SIRET).", "warn"); }}><span className="ico"><Stamp size={22} /></span>{t("Créer mon tampon")}</button>}
      </div>}
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; const png = await importToPng(f); if (png) add(png); else notify("Je ne trouve pas de signature sur cette image.", "warn"); }} />
      {mode === "draw" && <SignaturePad onSave={(png) => add(png)} onCancel={() => setMode("")} />}
      {mode === "type" && <div className="space-y-3">
        <label className="text-sm font-medium block" htmlFor="typed">{t("Votre nom, tel que vous voulez le signer")}</label>
        <input id="typed" className="inp" value={typed} onChange={(e) => setTyped(e.target.value)} />
        <div className="flex gap-2 flex-wrap">{SCRIPT_FONTS.map((f) => <button type="button" key={f.id} className={"btn2 " + (font === f.css ? "on" : "")} onClick={() => setFont(f.css)}>{t(f.label)}</button>)}</div>
        {preview && <div className="rounded-2xl p-4 grid place-items-center" style={{ background: "#fff" }}><img src={preview} alt={t("Aperçu de la signature")} className="max-h-24" /></div>}
        <div className="flex gap-2 justify-end"><button type="button" className="btn2" onClick={() => setMode("")}>{t("Annuler")}</button><button type="button" className="btn" disabled={!preview} onClick={() => preview && add(preview)}><Check size={18} />{t("Enregistrer")}</button></div>
      </div>}
    </section>
    <section className="card p-5"><div className="flex items-center justify-between mb-3"><h2 className="font-semibold">{t("Mes signatures")} ({mine.length})</h2><ProfileTag p={profile} /></div>
      {mine.length === 0 ? <p className="text-sm text-mute">{t("Aucune signature pour ce profil.")}</p> :
        <ul className="grid sm:grid-cols-2 gap-3">{mine.map((s, i) => { const first = mine.findIndex((x) => x.kind === s.kind) === i; return (<li key={s.id} className="rounded-2xl p-3 space-y-2" style={{ background: "var(--soft)" }}>
          <div className="rounded-xl grid place-items-center h-24 p-2" style={{ background: "#fff" }}><img src={s.png} alt={s.name} className="max-h-20 max-w-full" /></div>
          <div className="flex items-center gap-2"><div className="flex-1 min-w-0"><p className="font-medium text-sm truncate">{s.name}</p><p className="text-xs text-mute">{t(KINDS.find((k) => k.id === s.kind)!.label)}{first && <> · <Star size={11} className="inline -mt-0.5" /> {t("utilisée par défaut")}</>}</p></div>
            {!first && <button type="button" className="btn2" aria-label={t("Utiliser par défaut")} onClick={() => setSignatures([s, ...signatures.filter((x) => x.id !== s.id)])}><Star size={16} /></button>}
            <button type="button" className="btn2" aria-label={t("Supprimer")} onClick={() => { setSignatures(signatures.filter((x) => x.id !== s.id)); notify("Signature supprimée."); }}><Trash2 size={16} /></button></div>
        </li>); })}</ul>}</section>
  </div>);
}
