"use client";
// « Mes documents » (historique + modèles) et « Pièces justificatives », séparés par profil et chiffrés.
import { useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { FileText, Download, Share2, Trash2, Eye, Repeat, Plus, Paperclip, ArrowLeft, Loader2, FolderOpen } from "lucide-react";
import { useS, type Attachment, type Template } from "@/lib/store";
import { useT } from "@/lib/i18n";
import { valueFor } from "@/lib/vault";
import { renderPdf, reopenPages } from "@/lib/docread";
import { summaryLayout } from "@/lib/pdfout";
import { loadBlob, saveBlob, dropBlob } from "@/lib/secure";
import { pdfFile, download, shareFiles } from "@/lib/share";
import { Title } from "./ui";
import { Gate } from "./Lock";
import { ProfileSwitch, ProfileTag } from "./Docs";
import { Editor, type EditorDoc } from "./Editor";
import { Portal } from "./Portal";
import type { Box } from "@/lib/store";

const size = (n: number) => (n > 1e6 ? (n / 1e6).toFixed(1) + " Mo" : Math.max(1, Math.round(n / 1e3)) + " ko");

function Viewer({ imgs, title, onClose }: { imgs: string[]; title: string; onClose: () => void }) {
  const t = useT();
  return (<motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[80] flex flex-col" style={{ background: "var(--bg)" }}>
    <div className="flex items-center gap-3 p-4 border-b" style={{ borderColor: "var(--bd)", paddingTop: "max(1rem, env(safe-area-inset-top))" }}><button type="button" className="btn2" onClick={onClose}><ArrowLeft size={16} />{t("Retour")}</button><h2 className="font-bold flex-1 truncate">{title}</h2></div>
    <div className="flex-1 overflow-y-auto p-4"><div className="max-w-3xl mx-auto space-y-4">{imgs.map((s, i) => <img key={i} src={s} alt={t("Page") + " " + (i + 1)} className="w-full rounded-xl shadow-lg bg-white" />)}</div></div>
  </motion.div>);
}

export function MyDocsV() { return <Gate><MyDocsInner /></Gate>; }
function MyDocsInner() {
  const t = useT(); const { profile, vault, records, setRecords, templates, setTemplates, notify, go } = useS();
  const [view, setView] = useState<{ imgs: string[]; title: string } | null>(null); const [busy, setBusy] = useState(""); const [edit, setEdit] = useState<{ doc: EditorDoc; boxes: Box[] } | null>(null);
  const recs = records.filter((r) => r.profile === profile); const tpls = templates.filter((x) => x.profile === profile);
  const fileOf = async (id: string, title: string) => { const b = await loadBlob(id); return b ? pdfFile(b, title) : null; };
  const reuse = async (tp: Template) => {
    setBusy(tp.id);
    try {
      const boxes: Box[] = tp.boxes.map((b) => ({ ...b, text: b.key ? valueFor(b.key, profile, vault) : b.text }));
      if (tp.kind === "text") { const lay = summaryLayout(tp.name, [...new Set(tp.boxes.filter((b) => b.kind === "text").map((b) => b.label))]); setEdit({ doc: { kind: "text", name: tp.name, mime: "text/plain", pages: [lay.page], summary: lay.summary, text: tp.text, templateId: tp.id }, boxes }); }
      else { const bytes = await loadBlob(tp.sourceBlobId); if (!bytes) throw new Error("missing"); const pages = await reopenPages(tp.kind, bytes); setEdit({ doc: { kind: tp.kind, name: tp.sourceName, mime: tp.sourceMime, bytes, pages, templateId: tp.id }, boxes }); }
    } catch { notify("Je n'ai pas pu rouvrir ce modèle.", "bad"); }
    setBusy("");
  };
  if (edit) return <Editor doc={edit.doc} initial={edit.boxes} onClose={() => setEdit(null)} />;
  return (<div className="space-y-5"><Title t="Mes documents" d="Les documents que vous avez remplis, et vos modèles à refaire en un geste." />
    <ProfileSwitch />
    <section className="card p-5"><div className="flex items-center justify-between mb-3"><h2 className="font-semibold flex items-center gap-2"><Repeat size={18} />{t("Mes modèles")} ({tpls.length})</h2><ProfileTag p={profile} /></div>
      {tpls.length === 0 ? <p className="text-sm text-mute">{t("Aucun modèle. À la fin d'un document, cochez « Garder comme modèle ».")}</p>
        : <ul>{tpls.map((tp) => <li key={tp.id} className="py-3 flex flex-wrap items-center gap-3 border-t first:border-t-0" style={{ borderColor: "var(--bd)" }}>
          <span className="ico"><Repeat size={20} /></span><div className="min-w-0 flex-1 basis-40"><p className="font-medium break-words">{tp.name}</p><p className="text-xs text-mute">{new Date(tp.at).toLocaleDateString()}</p></div>
          <div className="flex gap-2 w-full sm:w-auto"><button type="button" className="btn flex-1 sm:flex-none" disabled={!!busy} onClick={() => reuse(tp)}>{busy === tp.id ? <Loader2 size={16} className="animate-spin" /> : <Repeat size={16} />}{t("Remplir à nouveau")}</button>
          <button type="button" className="btn2" aria-label={t("Supprimer le modèle")} onClick={async () => { setTemplates(templates.filter((x) => x.id !== tp.id)); if (!templates.some((x) => x.id !== tp.id && x.sourceBlobId === tp.sourceBlobId)) await dropBlob(tp.sourceBlobId).catch(() => {}); notify("Modèle supprimé."); }}><Trash2 size={16} /></button></div></li>)}</ul>}
    </section>
    <section className="card p-5"><h2 className="font-semibold mb-3 flex items-center gap-2"><FolderOpen size={18} />{t("Historique")} ({recs.length})</h2>
      {recs.length === 0 ? <div className="text-sm text-mute space-y-3"><p>{t("Aucun document rempli pour le moment.")}</p><button type="button" className="btn" onClick={() => go("docs")}><FileText size={16} />{t("Remplir un document")}</button></div>
        : <ul>{recs.map((r) => <li key={r.id} className="py-3 flex flex-wrap items-center gap-2 border-t first:border-t-0" style={{ borderColor: "var(--bd)" }}>
          <span className="ico"><FileText size={20} /></span><div className="min-w-0 flex-1 basis-40"><p className="font-medium break-words">{r.title}</p><p className="text-xs text-mute">{new Date(r.at).toLocaleString()} · {size(r.size)}</p></div>
          <div className="flex gap-1.5 w-full sm:w-auto justify-end">
            <button type="button" className="btn2" aria-label={t("Voir")} onClick={async () => { setBusy(r.id); const b = await loadBlob(r.blobId); if (b) setView({ imgs: (await renderPdf(b)).pages.map((p) => p.img), title: r.title }); setBusy(""); }}>{busy === r.id ? <Loader2 size={16} className="animate-spin" /> : <Eye size={16} />}</button>
            <button type="button" className="btn2" aria-label={t("Télécharger")} onClick={async () => { const f = await fileOf(r.blobId, r.title); if (f) download(f); }}><Download size={16} /></button>
            <button type="button" className="btn2" aria-label={t("Partager")} onClick={async () => { const f = await fileOf(r.blobId, r.title); if (f && (await shareFiles([f], r.title, "")) === "unsupported") notify("Le partage n'est pas possible ici : utilisez « Télécharger ».", "warn"); }}><Share2 size={16} /></button>
            <button type="button" className="btn2" aria-label={t("Supprimer")} onClick={async () => { setRecords(records.filter((x) => x.id !== r.id)); await dropBlob(r.blobId).catch(() => {}); notify("Document supprimé."); }}><Trash2 size={16} /></button></div></li>)}</ul>}
    </section>
    <Portal><AnimatePresence>{view && <Viewer imgs={view.imgs} title={view.title} onClose={() => setView(null)} />}</AnimatePresence></Portal>
  </div>);
}

const TYPES: Record<"PERSONAL" | "PROFESSIONAL", string[]> = {
  PERSONAL: ["Carte d'identité", "Passeport", "Permis de conduire", "Justificatif de domicile", "RIB", "Avis d'imposition", "Attestation de sécurité sociale", "Livret de famille", "Autre"],
  PROFESSIONAL: ["Extrait Kbis / avis de situation INSEE", "RIB professionnel", "Attestation URSSAF", "Attestation d'assurance", "Carte professionnelle", "Statuts", "Autre"],
};
export function FilesV() { return <Gate><FilesInner /></Gate>; }
function FilesInner() {
  const t = useT(); const { profile, attachments, setAttachments, notify } = useS(); const [type, setType] = useState(TYPES[profile][0]); const ref = useRef<HTMLInputElement>(null); const [view, setView] = useState<{ imgs: string[]; title: string } | null>(null);
  const mine = attachments.filter((a) => a.profile === profile); const types = TYPES[profile]; const cur = types.includes(type) ? type : types[0];
  const add = async (f?: File | null) => {
    if (!f) return; if (f.size > 15e6) { notify("Ce fichier est trop lourd (15 Mo maximum).", "warn"); return; }
    const id = "a" + Date.now().toString(36); await saveBlob(id, new Uint8Array(await f.arrayBuffer()));
    const a: Attachment = { id, profile, type: cur, name: f.name, mime: f.type || "application/octet-stream", size: f.size, blobId: id, at: Date.now() };
    setAttachments([a, ...attachments]); notify("Pièce ajoutée."); if (ref.current) ref.current.value = "";
  };
  const fileOf = async (a: Attachment) => { const b = await loadBlob(a.blobId); return b ? new File([b as BlobPart], a.name, { type: a.mime }) : null; };
  return (<div className="space-y-5"><Title t="Pièces justificatives" d="Vos papiers importants, rangés et chiffrés, prêts à joindre à vos démarches." />
    <ProfileSwitch />
    <section className="card p-5 space-y-3"><label htmlFor="ptype" className="font-semibold block">{t("Ajouter une pièce")}</label>
      <div className="flex gap-2 flex-col sm:flex-row"><select id="ptype" className="inp" value={cur} onChange={(e) => setType(e.target.value)}>{types.map((x) => <option key={x} value={x}>{t(x)}</option>)}</select>
        <button type="button" className="btn shrink-0" onClick={() => ref.current?.click()}><Plus size={18} />{t("Choisir le fichier")}</button></div>
      <input ref={ref} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => add(e.target.files?.[0])} />
      <p className="text-xs text-mute">{t("Photo ou PDF. Vous pourrez les joindre quand vous envoyez un document rempli.")}</p></section>
    <section className="card p-5"><div className="flex items-center justify-between mb-3"><h2 className="font-semibold flex items-center gap-2"><Paperclip size={18} />{t("Mes pièces")} ({mine.length})</h2><ProfileTag p={profile} /></div>
      {mine.length === 0 ? <p className="text-sm text-mute">{t("Aucune pièce pour ce profil.")}</p>
        : <ul>{mine.map((a) => <li key={a.id} className="py-3 flex flex-wrap items-center gap-2 border-t first:border-t-0" style={{ borderColor: "var(--bd)" }}>
          <span className="ico"><Paperclip size={20} /></span><div className="min-w-0 flex-1 basis-40"><p className="font-medium break-words">{t(a.type)}</p><p className="text-xs text-mute truncate">{a.name} · {size(a.size)}</p></div>
          <div className="flex gap-1.5 w-full sm:w-auto justify-end">
            <button type="button" className="btn2" aria-label={t("Voir")} onClick={async () => { const f = await fileOf(a); if (!f) return; if (a.mime === "application/pdf") setView({ imgs: (await renderPdf(new Uint8Array(await f.arrayBuffer()))).pages.map((p) => p.img), title: t(a.type) }); else setView({ imgs: [URL.createObjectURL(f)], title: t(a.type) }); }}><Eye size={16} /></button>
            <button type="button" className="btn2" aria-label={t("Partager")} onClick={async () => { const f = await fileOf(a); if (f && (await shareFiles([f], t(a.type), "")) === "unsupported") download(f); }}><Share2 size={16} /></button>
            <button type="button" className="btn2" aria-label={t("Supprimer")} onClick={async () => { setAttachments(attachments.filter((x) => x.id !== a.id)); await dropBlob(a.blobId).catch(() => {}); notify("Pièce supprimée."); }}><Trash2 size={16} /></button></div></li>)}</ul>}
    </section>
    <Portal><AnimatePresence>{view && <Viewer imgs={view.imgs} title={view.title} onClose={() => setView(null)} />}</AnimatePresence></Portal>
  </div>);
}
