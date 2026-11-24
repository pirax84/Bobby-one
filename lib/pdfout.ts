// Fabrication du PDF final : cases du formulaire remplies, textes posés au bon endroit, signature, tampon.
import { PDFDocument, StandardFonts, rgb, PDFName, PDFArray, PDFRef, type PDFFont, type PDFPage } from "pdf-lib";
import type { PageImg } from "./docread";
import type { Box } from "./store";

const INK = rgb(0.06, 0.1, 0.32);
const SUBST: Record<string, string> = { "’": "'", "‘": "'", "“": '"', "”": '"', "–": "-", "—": "-", "…": "...", " ": " ", " ": " " };
/** Remplace les caractères que la police standard du PDF ne sait pas écrire. */
export function safeText(font: PDFFont, s: string): string {
  try { font.encodeText(s); return s; } catch {}
  return Array.from(s).map((ch) => { if (SUBST[ch]) return SUBST[ch]; try { font.encodeText(ch); return ch; } catch { return ch.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\x20-\x7e]/g, "?"); } }).join("");
}

/** Passage « coordonnées de l'aperçu » → « coordonnées du PDF » (gère les marges et pages tournées). */
function toPdf(m: number[] | undefined, x: number, y: number, pageH: number): [number, number] {
  if (!m) return [x, pageH - y];
  const [a, b, c, d, e, f] = m; const det = a * d - b * c;
  return [(d * (x - e) - c * (y - f)) / det, (-b * (x - e) + a * (y - f)) / det];
}

export interface Summary { title: string; rows: { label: string; y: number }[]; }
export interface ExportInput {
  kind: "pdf" | "image" | "text"; bytes?: Uint8Array; pages: PageImg[]; boxes: Box[]; sigPng: Record<string, string>;
  flatten: boolean; title: string; summary?: Summary;
}

function drawBoxes(page: PDFPage, boxes: Box[], font: PDFFont, imgs: Record<string, any>, map: (x: number, y: number) => [number, number], k: number) {
  for (const b of boxes) {
    if (b.kind === "text" && b.text.trim() && !b.formName) {
      const [px, py] = map(b.x, b.y + b.size * 0.82);
      page.drawText(safeText(font, b.text), { x: px, y: py, size: b.size * k, font, color: INK });
    } else if (b.kind === "check" && b.checked && !b.formName) {
      const [px, py] = map(b.x, b.y + b.size * 0.82); page.drawText("X", { x: px, y: py, size: b.size * k, font, color: INK });
    } else if (b.kind === "sig" && b.sigId && imgs[b.sigId]) {
      const w = (b.w || 120), h = (b.h || 50); const [px, py] = map(b.x, b.y + h);
      page.drawImage(imgs[b.sigId], { x: px, y: py, width: w * k, height: h * k });
    }
  }
}

/** Construit le PDF et renvoie ses octets. */
export async function buildPdf(inp: ExportInput): Promise<Uint8Array> {
  let doc: PDFDocument;
  if (inp.kind === "pdf" && inp.bytes) doc = await PDFDocument.load(inp.bytes, { ignoreEncryption: true });
  else doc = await PDFDocument.create();
  doc.setTitle(inp.title); doc.setCreator("Bobby One"); doc.setProducer("Bobby One");
  const font = await doc.embedFont(StandardFonts.Helvetica); const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const imgs: Record<string, any> = {};
  for (const id of new Set(inp.boxes.filter((b) => b.kind === "sig" && b.sigId).map((b) => b.sigId!))) {
    const png = inp.sigPng[id]; if (!png) continue; imgs[id] = await doc.embedPng(Uint8Array.from(atob(png.split(",")[1]), (c) => c.charCodeAt(0)));
  }

  if (inp.kind === "pdf") {
    // 1. Les vraies cases du formulaire (Cerfa…)
    const fieldBoxes = inp.boxes.filter((b) => b.formName);
    if (fieldBoxes.length) {
      const form = doc.getForm();
      for (const b of fieldBoxes) {
        try {
          if (b.kind === "check") { const cb = form.getCheckBox(b.formName!); b.checked ? cb.check() : cb.uncheck(); }
          else { const tf = form.getTextField(b.formName!); const v = safeText(font, b.text); const max = tf.getMaxLength(); tf.setText(max ? v.slice(0, max) : v); }
        } catch { b.formName = undefined; } // case introuvable : on écrit le texte à sa place
      }
      try { form.updateFieldAppearances(font); } catch {}
      if (inp.flatten) {
        try {
          form.flatten();
          // Après verrouillage, on retire les références aux cases supprimées (sinon certains lecteurs, comme Adobe, signalent un fichier abîmé).
          for (const p of doc.getPages()) { const a = p.node.lookupMaybe(PDFName.of("Annots"), PDFArray); if (!a) continue; for (let i = a.size() - 1; i >= 0; i--) { const r = a.get(i); if (r instanceof PDFRef && !doc.context.lookup(r)) a.remove(i); } if (a.size() === 0) p.node.delete(PDFName.of("Annots")); }
        } catch {}
      }
    }
    // 2. Les textes et signatures posés sur les pages
    const pages = doc.getPages();
    inp.pages.forEach((pg, i) => { const page = pages[i]; if (!page) return; drawBoxes(page, inp.boxes.filter((b) => b.page === i), font, imgs, (x, y) => toPdf(pg.m, x, y, page.getHeight()), 1); });
  } else if (inp.kind === "image") {
    const jpg = await doc.embedJpg(inp.bytes!);
    inp.pages.forEach((pg, i) => {
      const W = 595.28; const k = W / pg.w; const H = pg.h * k; const page = doc.addPage([W, H]);
      if (i === 0) page.drawImage(jpg, { x: 0, y: 0, width: W, height: H });
      drawBoxes(page, inp.boxes.filter((b) => b.page === i), font, imgs, (x, y) => [x * k, H - y * k], k);
    });
  } else {
    // Fiche de réponses (document sans mise en page : e-mail, texte collé)
    const pg = inp.pages[0]; const page = doc.addPage([pg.w, pg.h]);
    if (inp.summary) {
      page.drawText(safeText(bold, inp.summary.title), { x: 48, y: pg.h - 70, size: 16, font: bold, color: rgb(0.1, 0.1, 0.2) });
      for (const r of inp.summary.rows) page.drawText(safeText(font, r.label + " :"), { x: 48, y: pg.h - r.y - 11, size: 11, font, color: rgb(0.35, 0.37, 0.45) });
    }
    drawBoxes(page, inp.boxes.filter((b) => b.page === 0), font, imgs, (x, y) => [x, pg.h - y], 1);
  }
  return doc.save({ useObjectStreams: false });
}

/** Page « fiche de réponses » pour un document sans mise en page (e-mail, texte). */
export function summaryLayout(title: string, labels: string[]): { page: PageImg; summary: Summary; slots: { label: string; x: number; y: number }[] } {
  const W = 595.28, H = 841.89; const rows = labels.map((label, i) => ({ label, y: 110 + i * 30 }));
  const cv = document.createElement("canvas"); const s = 2; cv.width = W * s; cv.height = H * s; const g = cv.getContext("2d")!;
  g.scale(s, s); g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.fillStyle = "#1a1a33"; g.font = "bold 16px Helvetica, Arial, sans-serif"; g.fillText(title, 48, 70);
  g.font = "11px Helvetica, Arial, sans-serif"; g.fillStyle = "#59607a"; rows.forEach((r) => g.fillText(r.label + " :", 48, r.y + 11));
  g.strokeStyle = "#e3e5ee"; rows.forEach((r) => { g.beginPath(); g.moveTo(48, r.y + 18); g.lineTo(W - 48, r.y + 18); g.stroke(); });
  return { page: { w: W, h: H, img: cv.toDataURL("image/jpeg", 0.9) }, summary: { title, rows }, slots: rows.map((r) => ({ label: r.label, x: 230, y: r.y })) };
}
