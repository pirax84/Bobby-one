"use client";
// Éditeur : le document avec les informations posées dessus. On touche une information pour la corriger,
// on la fait glisser pour la déplacer, on ajoute la signature, puis on voit l'aperçu final et on exporte.
import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Plus, PenLine, CalendarDays, Type, Trash2, Minus, Check, X, Eye, Download, Share2, Printer, Mail, ListChecks, Loader2, Paperclip, Save, ArrowLeft } from "lucide-react";
import { useS, type Box, type DocRecord, type Template } from "@/lib/store";
import { useT } from "@/lib/i18n";
import { META } from "@/lib/engine";
import { detectFields, formNameToLabel, matchLabel, valueFor, prefill, SENSITIVE, mask, type ProfileKind, type Vault, type TLine } from "@/lib/vault";
import { renderPdf, type DocModel, type PageImg } from "@/lib/docread";
import { buildPdf, summaryLayout, type Summary } from "@/lib/pdfout";
import { pngSize } from "@/lib/sigtools";
import { saveBlob, loadBlob } from "@/lib/secure";
import { saveNow } from "@/lib/securestore";
import { pdfFile, download, shareFiles, printPdf, emailPdf } from "@/lib/share";
import { Portal } from "./Portal";

export interface EditorDoc { kind: "pdf" | "image" | "text"; name: string; mime: string; bytes?: Uint8Array; pages: PageImg[]; summary?: Summary; text?: string; templateId?: string; }
const uid = () => Math.random().toString(36).slice(2, 9);
const PC: Record<ProfileKind, string> = { PERSONAL: "var(--brand2)", PROFESSIONAL: "var(--brand)" };

/** Prépare le document et place les informations du profil actif aux bons endroits. */
export function prepareEditor(m: DocModel, p: ProfileKind, v: Vault): { doc: EditorDoc; boxes: Box[] } {
  const boxes: Box[] = [];
  if (m.kind === "text" || !m.pages.length) {
    const found = prefill(m.text, p, v).map((f) => f.label);
    const labels = [...new Set([...found, "Fait à", "Date"])];
    const lay = summaryLayout(m.name.replace(/\.[a-z0-9]+$/i, "") || "Mes réponses", labels);
    lay.slots.forEach((s) => { const mm = matchLabel(s.label, p); const key = mm?.key || null; boxes.push({ id: uid(), page: 0, x: s.x, y: s.y, size: 11, text: valueFor(key, p, v), key, label: s.label, kind: "text" }); });
    return { doc: { kind: "text", name: m.name, mime: "text/plain", pages: [lay.page], summary: lay.summary, text: m.text }, boxes };
  }
  if (m.formFields.length) {
    for (const f of m.formFields) {
      const label = formNameToLabel(f.name, f.label); const mm = matchLabel(label, p); const key = mm?.key || null;
      const size = Math.max(7, Math.min(11, f.h * 0.65));
      boxes.push({ id: uid(), page: f.page, x: f.x + 2, y: f.y + Math.max(0, (f.h - size) / 2 - 1), size, text: f.type === "text" ? valueFor(key, p, v) : "", key, label: mm?.rule.label || label, kind: f.type === "check" ? "check" : "text", formName: f.name, checked: false });
    }
  } else {
    for (const f of detectFields(m.lines, p, v)) {
      const pg = m.pages[f.page]; if (!pg) continue;
      boxes.push({ id: uid(), page: f.page, x: Math.min(f.x, pg.w * 0.92), y: f.y, size: Math.max(pg.w * 0.012, Math.min(f.size * 0.95, pg.w * 0.03)), text: f.value, key: f.key, label: f.label, kind: "text", ocr: m.ocr });
    }
  }
  return { doc: { kind: m.kind, name: m.name, mime: m.mime, bytes: m.bytes, pages: m.pages, text: m.text }, boxes };
}

/** Endroit conseillé pour la signature : sous le mot « Signature », sinon en bas de la dernière page. */
function sigSpot(doc: EditorDoc, lines: TLine[] | undefined): { page: number; x: number; y: number } {
  const hit = (lines || []).find((l) => /signature/i.test(l.words.map((w) => w.t).join(" ")));
  if (hit) { const w = hit.words[0]; return { page: hit.page, x: w.x0, y: w.y1 + 4 }; }
  const last = doc.pages.length - 1; const pg = doc.pages[last];
  if (doc.summary) { const lastRow = doc.summary.rows[doc.summary.rows.length - 1]?.y || 100; return { page: 0, x: 300, y: Math.min(pg.h - 120, lastRow + 50) }; }
  return { page: last, x: pg.w * 0.55, y: pg.h * 0.82 };
}

type Status = "ok" | "check" | "missing" | "todo";
const statusOf = (b: Box): Status => b.kind !== "text" ? "ok" : !b.text.trim() ? (b.key ? "missing" : "todo") : b.ocr ? "check" : "ok";
const ST: Record<Status, { label: string; color: string }> = { ok: { label: "Rempli", color: META.safe.color }, check: { label: "À vérifier", color: META.suspicious.color }, missing: { label: "Manquant", color: META.danger.color }, todo: { label: "À remplir si besoin", color: "var(--mute)" } };

export function Editor({ doc, initial, lines, onClose, onStep }: { doc: EditorDoc; initial: Box[]; lines?: TLine[]; onClose: () => void; onStep?: (n: number) => void }) {
  const t = useT(); const { profile, vault, setField, signatures, records, setRecords, templates, setTemplates, attachments, notify } = useS();
  const [boxes, setBoxes] = useState<Box[]>(initial); const [sel, setSel] = useState<string | null>(null); const [list, setList] = useState(false);
  const [flatten, setFlatten] = useState(true); const [asTpl, setAsTpl] = useState(!!doc.templateId); const [tplName, setTplName] = useState(doc.name.replace(/\.[a-z0-9]+$/i, ""));
  const [out, setOut] = useState<{ bytes: Uint8Array; imgs: string[] } | null>(null); const [building, setBuilding] = useState(false); const [saveKey, setSaveKey] = useState<Record<string, boolean>>({});
  const mySigs = signatures.filter((s) => s.profile === profile);
  const upd = (id: string, p: Partial<Box>) => setBoxes((bs) => bs.map((b) => (b.id === id ? { ...b, ...p, ocr: p.text !== undefined ? false : b.ocr } : b)));
  const cur = boxes.find((b) => b.id === sel) || null;
  const hasSig = boxes.some((b) => b.kind === "sig");
  useEffect(() => { onStep?.(out ? 3 : hasSig ? 2 : 1); }, [out, hasSig]);
  // L'élément choisi reste visible au-dessus du panneau de réglage.
  useEffect(() => { if (!sel) return; const el = document.querySelector(`[data-box="${sel}"]`); el?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [sel]);
  const counts = useMemo(() => { const c = { ok: 0, check: 0, missing: 0 }; boxes.filter((b) => b.kind === "text" && (b.key || b.text)).forEach((b) => { const s = statusOf(b); if (s !== "todo") c[s]++; }); return c; }, [boxes]);
  const baseSize = doc.pages[0] ? (doc.kind === "image" ? doc.pages[0].w * 0.02 : 10.5) : 11;

  const addText = (text: string, label: string, key: string | null = null) => {
    const pIdx = Math.max(0, doc.pages.length - 1); const pg = doc.pages[pIdx]; const id = uid();
    setBoxes((bs) => [...bs, { id, page: pIdx, x: pg.w * 0.1, y: pg.h * 0.45, size: baseSize, text, key, label, kind: "text" }]); setSel(id);
  };
  const addSig = async (sigId: string) => {
    const s = signatures.find((x) => x.id === sigId)!; const { w, h } = await pngSize(s.png); const spot = sigSpot(doc, lines); const pg = doc.pages[spot.page];
    const bw = pg.w * (s.kind === "tampon" ? 0.32 : s.kind === "paraphe" ? 0.1 : 0.24); const bh = (bw * h) / w; const id = uid();
    setBoxes((bs) => [...bs, { id, page: spot.page, x: Math.min(spot.x, pg.w - bw - 4), y: Math.min(spot.y, pg.h - bh - 4), size: 0, text: "", key: null, label: s.name, kind: "sig", sigId, w: bw, h: bh }]); setSel(id);
  };

  const build = async () => {
    setBuilding(true);
    try {
      // Enregistrer dans le coffre-fort ce que l'utilisateur a choisi d'ajouter
      boxes.forEach((b) => { if (saveKey[b.id] && b.key && !b.key.startsWith("*") && b.text.trim()) setField(profile, b.key, b.text.trim()); });
      const sigPng: Record<string, string> = {}; signatures.forEach((s) => { sigPng[s.id] = s.png; });
      const title = doc.name.replace(/\.[a-z0-9]+$/i, "") || "Document";
      const bytes = await buildPdf({ kind: doc.kind, bytes: doc.bytes, pages: doc.pages, boxes: boxes.map((b) => ({ ...b })), sigPng, flatten, title, summary: doc.summary });
      const imgs = (await renderPdf(bytes)).pages.map((p) => p.img);
      setOut({ bytes, imgs });
      // Historique + modèle (chiffrés)
      const rid = "r" + Date.now().toString(36); await saveBlob(rid, bytes);
      const rec: DocRecord = { id: rid, title, profile, at: Date.now(), blobId: rid, size: bytes.length }; setRecords([rec, ...records].slice(0, 200));
      if (asTpl) {
        const sid = doc.templateId ? templates.find((x) => x.id === doc.templateId)?.sourceBlobId || "" : "t" + Date.now().toString(36);
        if (!doc.templateId && doc.bytes) await saveBlob(sid, doc.bytes);
        const tpl: Template = { id: doc.templateId || "m" + Date.now().toString(36), name: tplName.trim() || title, profile, kind: doc.kind, sourceBlobId: sid, sourceName: doc.name, sourceMime: doc.mime, boxes: boxes.map((b) => ({ ...b, text: b.key ? "" : b.text })), text: doc.text, at: Date.now() };
        setTemplates([tpl, ...templates.filter((x) => x.id !== tpl.id)]);
      }
      await saveNow();
    } catch (e) { console.error(e); notify("Je n'ai pas réussi à fabriquer le PDF. Réessayez.", "bad"); }
    setBuilding(false);
  };

  return (<div className="space-y-4 pb-6">
    <div className="flex items-center gap-3"><button type="button" className="btn2" onClick={onClose}><ArrowLeft size={16} className="rtl:rotate-180" />{t("Retour")}</button>
      <div className="min-w-0 flex-1"><p className="font-semibold truncate">{doc.name}</p><p className="text-xs" style={{ color: PC[profile] }}>{t(profile === "PERSONAL" ? "Profil Perso" : "Profil Pro")}</p></div></div>

    <section className="card p-4 space-y-3">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">{(["ok", "check", "missing"] as const).map((k) => <span key={k} className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full" style={{ background: ST[k].color }} />{counts[k]} {t(k === "ok" ? (counts.ok > 1 ? "remplies" : "remplie") : k === "check" ? "à vérifier" : (counts.missing > 1 ? "manquantes" : "manquante"))}</span>)}</div>
      <p className="text-xs text-mute">{t("Touchez une information pour la corriger, faites-la glisser pour la déplacer. Vérifiez tout avant d'envoyer.")}</p>
      <div className="flex gap-2 overflow-x-auto -mx-1 px-1 pb-1 [&>button]:shrink-0">
        <button type="button" className="btn2" onClick={() => addText("", "Texte libre")}><Type size={16} />{t("Texte")}</button>
        <button type="button" className="btn2" onClick={() => addText(new Date().toLocaleDateString("fr-FR"), "Date", "*today")}><CalendarDays size={16} />{t("Date du jour")}</button>
        <button type="button" className="btn2" onClick={() => addText("Lu et approuvé", "Mention")}><Plus size={16} />{t("Lu et approuvé")}</button>
        {mySigs.length ? mySigs.map((s) => <button type="button" key={s.id} className="btn2" onClick={() => addSig(s.id)}><PenLine size={16} />{s.name}</button>)
          : <button type="button" className="btn2" onClick={() => useS.getState().go("sign")}><PenLine size={16} />{t("Créer ma signature")}</button>}
        <button type="button" className={"btn2 " + (list ? "on" : "")} aria-expanded={list} onClick={() => setList(!list)}><ListChecks size={16} />{t("Liste des cases")}</button>
      </div>
    </section>

    {list && <section className="card p-4"><ul>{boxes.filter((b) => b.kind !== "sig").map((b) => { const s = statusOf(b); const canSave = b.key && !b.key.startsWith("*") && b.text.trim() && (vault[profile][b.key] || "") !== b.text.trim(); return (
      <li key={b.id} className="py-3 border-t first:border-t-0 space-y-1.5" style={{ borderColor: "var(--bd)" }}>
        <div className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: ST[s].color }} /><span className="text-sm font-medium flex-1 min-w-0 truncate">{t(b.label)}</span><span className="text-xs" style={{ color: ST[s].color }}>{t(ST[s].label)}</span></div>
        {b.kind === "check" ? <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="w-5 h-5" checked={!!b.checked} onChange={(e) => upd(b.id, { checked: e.target.checked })} />{t("Cocher cette case")}</label>
          : <input className="inp" aria-label={t(b.label)} value={b.text} onChange={(e) => upd(b.id, { text: e.target.value })} />}
        {canSave && <label className="flex items-center gap-2 text-xs text-mute"><input type="checkbox" checked={!!saveKey[b.id]} onChange={(e) => setSaveKey({ ...saveKey, [b.id]: e.target.checked })} />{t("Enregistrer dans mon coffre-fort")}</label>}
      </li>); })}</ul></section>}

    <div className="space-y-4" onPointerDown={() => setSel(null)}>{doc.pages.map((pg, i) => <Page key={i} pg={pg} index={i} count={doc.pages.length} boxes={boxes.filter((b) => b.page === i)} sel={sel} setSel={setSel} upd={upd} sigs={signatures} />)}</div>

    <section className="card p-5 space-y-3">
      <h2 className="font-semibold">{t("Terminer")}</h2>
      {doc.kind === "pdf" && boxes.some((b) => b.formName) && <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1 w-5 h-5" checked={flatten} onChange={(e) => setFlatten(e.target.checked)} /><span>{t("Verrouiller le PDF : les cases ne pourront plus être modifiées par erreur.")}</span></label>}
      <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1 w-5 h-5" checked={asTpl} onChange={(e) => setAsTpl(e.target.checked)} /><span>{t("Garder comme modèle : la prochaine fois, Bobby remplit ce document en un geste.")}</span></label>
      {asTpl && <input className="inp" aria-label={t("Nom du modèle")} value={tplName} onChange={(e) => setTplName(e.target.value)} />}
      <button type="button" className="btn w-full sm:w-auto" disabled={building} onClick={build}>{building ? <Loader2 size={18} className="animate-spin" /> : <Eye size={18} />}{t("Voir l'aperçu final")}</button>
    </section>

    {cur && <Portal><SelPanel b={cur} upd={upd} onDelete={() => { setBoxes((bs) => bs.filter((x) => x.id !== cur.id)); setSel(null); }} onClose={() => setSel(null)} canSave={!!cur.key && !cur.key.startsWith("*") && !!cur.text.trim() && (vault[profile][cur.key] || "") !== cur.text.trim()} save={!!saveKey[cur.id]} setSave={(v) => setSaveKey({ ...saveKey, [cur.id]: v })} /></Portal>}
    <Portal><AnimatePresence>{out && <Final out={out} name={doc.name} profile={profile} attachments={attachments.filter((a) => a.profile === profile)} onClose={() => setOut(null)} onDone={onClose} />}</AnimatePresence></Portal>
  </div>);
}

function Page({ pg, index, count, boxes, sel, setSel, upd, sigs }: { pg: PageImg; index: number; count: number; boxes: Box[]; sel: string | null; setSel: (s: string) => void; upd: (id: string, p: Partial<Box>) => void; sigs: { id: string; png: string }[] }) {
  const t = useT(); const ref = useRef<HTMLDivElement>(null); const [k, setK] = useState(1);
  useEffect(() => { const el = ref.current!; const fit = () => setK(el.clientWidth / pg.w); fit(); const ro = new ResizeObserver(fit); ro.observe(el); return () => ro.disconnect(); }, [pg.w]);
  const drag = useRef<{ id: string; sx: number; sy: number; x: number; y: number; mode: "move" | "size"; w: number; h: number } | null>(null);
  const down = (e: React.PointerEvent, b: Box, mode: "move" | "size") => { e.stopPropagation(); setSel(b.id); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); drag.current = { id: b.id, sx: e.clientX, sy: e.clientY, x: b.x, y: b.y, mode, w: b.w || 0, h: b.h || 0 }; };
  const move = (e: React.PointerEvent) => { const d = drag.current; if (!d) return; const dx = (e.clientX - d.sx) / k, dy = (e.clientY - d.sy) / k;
    if (d.mode === "move") upd(d.id, { x: Math.max(0, Math.min(pg.w - 10, d.x + dx)), y: Math.max(0, Math.min(pg.h - 6, d.y + dy)) });
    else { const w = Math.max(20, d.w + dx); upd(d.id, { w, h: (w * d.h) / d.w }); } };
  return (<figure className="space-y-1.5">
    {count > 1 && <figcaption className="text-xs text-mute">{t("Page")} {index + 1} / {count}</figcaption>}
    <div ref={ref} className="relative w-full rounded-xl overflow-hidden shadow-lg select-none" style={{ aspectRatio: `${pg.w} / ${pg.h}`, background: "#fff" }} onPointerMove={move} onPointerUp={() => { drag.current = null; }}>
      <img src={pg.img} alt={t("Page") + " " + (index + 1)} className="absolute inset-0 w-full h-full" draggable={false} />
      {boxes.map((b) => { const on = sel === b.id; const s = statusOf(b);
        if (b.kind === "sig") { const png = sigs.find((x) => x.id === b.sigId)?.png; return (<div key={b.id} data-box={b.id} role="button" aria-label={b.label} tabIndex={0} onPointerDown={(e) => down(e, b, "move")} className="absolute touch-none cursor-move" style={{ left: b.x * k, top: b.y * k, width: (b.w || 100) * k, height: (b.h || 40) * k, outline: on ? "2px dashed var(--brand)" : "none", outlineOffset: 2 }}>
          {png && <img src={png} alt="" className="w-full h-full" draggable={false} />}
          {on && <span onPointerDown={(e) => down(e, b, "size")} aria-label={t("Agrandir ou réduire")} className="absolute -right-3 -bottom-3 w-7 h-7 rounded-full border-2 border-white touch-none" style={{ background: "var(--brand)" }} />}</div>); }
        if (b.kind === "check") return (<button type="button" key={b.id} aria-label={b.label} onPointerDown={(e) => { e.stopPropagation(); upd(b.id, { checked: !b.checked }); }} className="absolute grid place-items-center font-bold" style={{ left: b.x * k - 2, top: b.y * k - 2, width: Math.max(16, b.size * k * 1.4), height: Math.max(16, b.size * k * 1.4), color: "#0f1a52", fontSize: b.size * k * 1.2, outline: "1px dashed rgba(91,71,245,.5)" }}>{b.checked ? "X" : ""}</button>);
        const empty = !b.text.trim();
        return (<div key={b.id} data-box={b.id} role="button" tabIndex={0} aria-label={`${b.label} : ${b.text || "vide"}`} onPointerDown={(e) => down(e, b, "move")} className="absolute touch-none cursor-move whitespace-pre leading-none rounded-sm"
          style={{ left: b.x * k, top: b.y * k, fontSize: Math.max(6, b.size * k), fontFamily: "Helvetica, Arial, sans-serif", color: empty ? ST[s].color : "#0f1a52", padding: "1px 2px", background: on ? "rgba(91,71,245,.14)" : empty ? "rgba(239,68,68,.08)" : s === "check" ? "rgba(249,115,22,.12)" : "rgba(91,71,245,.06)", outline: on ? "2px solid var(--brand)" : empty ? `1px dashed ${ST[s].color}` : "none", minWidth: 24 * Math.min(1, k * 2) }}>
          {empty ? (b.key ? "?" : "") : SENSITIVE.has(b.key || "") && !on ? mask(b.text) : b.text}</div>);
      })}
    </div></figure>);
}

function SelPanel({ b, upd, onDelete, onClose, canSave, save, setSave }: { b: Box; upd: (id: string, p: Partial<Box>) => void; onDelete: () => void; onClose: () => void; canSave: boolean; save: boolean; setSave: (v: boolean) => void }) {
  const t = useT();
  return (<motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} role="dialog" aria-label={t(b.label)} className="fixed inset-x-3 md:inset-x-auto md:right-6 md:w-[380px] z-[60] bottom-[calc(5.5rem+env(safe-area-inset-bottom))] md:bottom-6 card p-4 space-y-3 shadow-2xl" style={{ background: "var(--solid)" }}>
    <div className="flex items-center gap-2"><p className="font-semibold flex-1">{t(b.label)}</p><button type="button" className="btn2" aria-label={t("Fermer")} onClick={onClose}><X size={16} /></button></div>
    {b.kind === "text" && <input autoFocus className="inp" aria-label={t(b.label)} value={b.text} onChange={(e) => upd(b.id, { text: e.target.value })} onKeyDown={(e) => e.key === "Enter" && onClose()} />}
    {canSave && <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="w-5 h-5" checked={save} onChange={(e) => setSave(e.target.checked)} />{t("Enregistrer dans mon coffre-fort")}</label>}
    <div className="flex flex-wrap gap-2">
      {b.kind === "text" && <><button type="button" className="btn2" aria-label={t("Écrire plus petit")} onClick={() => upd(b.id, { size: Math.max(4, b.size * 0.88) })}><Minus size={16} /></button><button type="button" className="btn2" aria-label={t("Écrire plus grand")} onClick={() => upd(b.id, { size: b.size * 1.12 })}><Plus size={16} /></button></>}
      {b.kind === "sig" && <><button type="button" className="btn2" aria-label={t("Plus petit")} onClick={() => upd(b.id, { w: (b.w || 100) * 0.88, h: (b.h || 40) * 0.88 })}><Minus size={16} /></button><button type="button" className="btn2" aria-label={t("Plus grand")} onClick={() => upd(b.id, { w: (b.w || 100) * 1.12, h: (b.h || 40) * 1.12 })}><Plus size={16} /></button></>}
      <button type="button" className="btn2" onClick={onDelete}><Trash2 size={16} />{t("Retirer")}</button>
      <span className="flex-1" /><button type="button" className="btn" onClick={onClose}><Check size={18} />{t("OK")}</button></div>
  </motion.div>);
}

function Final({ out, name, profile, attachments, onClose, onDone }: { out: { bytes: Uint8Array; imgs: string[] }; name: string; profile: ProfileKind; attachments: { id: string; name: string; mime: string; blobId: string; type: string }[]; onClose: () => void; onDone: () => void }) {
  const t = useT(); const notify = useS((s) => s.notify); const [join, setJoin] = useState<Record<string, boolean>>({});
  const file = pdfFile(out.bytes, (name.replace(/\.[a-z0-9]+$/i, "") || "document") + " - rempli");
  const files = async () => { const extra: File[] = []; for (const a of attachments.filter((x) => join[x.id])) { const b = await loadBlob(a.blobId); if (b) extra.push(new File([b as BlobPart], a.name, { type: a.mime })); } return [file, ...extra]; };
  const subject = name.replace(/\.[a-z0-9]+$/i, ""); const body = t("Bonjour,\n\nVeuillez trouver ci-joint le document complété et signé.\n\nCordialement");
  return (<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} role="dialog" aria-modal="true" aria-label={t("Aperçu final")} className="fixed inset-0 z-[80] flex flex-col" style={{ background: "var(--bg)" }}>
    <div className="flex items-center gap-3 p-4 border-b" style={{ borderColor: "var(--bd)", paddingTop: "max(1rem, env(safe-area-inset-top))" }}><button type="button" className="btn2" onClick={onClose}><ArrowLeft size={16} />{t("Modifier")}</button><h2 className="font-bold flex-1">{t("Aperçu final")}</h2></div>
    <div className="flex-1 overflow-y-auto p-4"><div className="max-w-3xl mx-auto space-y-4">
      <p className="text-sm text-mute">{t("Voici exactement le PDF qui sera envoyé. Il est enregistré dans « Mes documents ».")}</p>
      {out.imgs.map((src, i) => <img key={i} src={src} alt={t("Page") + " " + (i + 1)} className="w-full rounded-xl shadow-lg bg-white" />)}
      {attachments.length > 0 && <div className="card p-4 space-y-2"><p className="font-semibold flex items-center gap-2"><Paperclip size={16} />{t("Joindre des pièces justificatives")}</p>
        {attachments.map((a) => <label key={a.id} className="flex items-center gap-2 text-sm"><input type="checkbox" className="w-5 h-5" checked={!!join[a.id]} onChange={(e) => setJoin({ ...join, [a.id]: e.target.checked })} />{t(a.type)} · {a.name}</label>)}</div>}
    </div></div>
    <div className="p-3 border-t grid grid-cols-2 sm:grid-cols-5 gap-2" style={{ borderColor: "var(--bd)", background: "var(--solid)", paddingBottom: "max(.75rem, env(safe-area-inset-bottom))" }}>
      <button type="button" className="btn2 justify-center" onClick={async () => { (await files()).forEach(download); notify("Document téléchargé."); }}><Download size={16} />{t("Télécharger")}</button>
      <button type="button" className="btn2 justify-center" onClick={async () => { const r = await shareFiles(await files(), subject, body); if (r === "unsupported") notify("Le partage n'est pas possible ici : utilisez « Télécharger ».", "warn"); }}><Share2 size={16} />{t("Partager")}</button>
      <button type="button" className="btn2 justify-center" onClick={() => { if (printPdf(file) === "opened") notify("Le PDF est ouvert : utilisez le menu ⋮ puis « Imprimer ».", "info"); }}><Printer size={16} />{t("Imprimer")}</button>
      <button type="button" className="btn2 justify-center" onClick={async () => { const r = await emailPdf(await files(), subject, body); if (r === "mailto") notify("Le document est téléchargé : joignez-le au message qui s'ouvre.", "info"); }}><Mail size={16} />{t("E-mail")}</button>
      <button type="button" className="btn justify-center col-span-2 sm:col-span-1" onClick={onDone}><Save size={16} />{t("Terminé")}</button>
    </div>
  </motion.div>);
}
