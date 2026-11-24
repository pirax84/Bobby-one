// Lecture d'un document importé : PDF (avec ses cases), photo/image, e-mail enregistré (.eml) ou texte.
// Résultat : le texte, l'expéditeur, les lignes avec la position des mots, les images des pages et les cases PDF.
import { decodeQr, loadScript, realText, ocrLines } from "./vision";
import { emailsIn } from "./senders";
import type { TLine } from "./vault";

const PDFJS = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/";
const MAX_PAGES = 8;

export interface PageImg { w: number; h: number; img: string; m?: number[]; }
export interface FormField { name: string; label: string; page: number; x: number; y: number; w: number; h: number; type: "text" | "check"; }
export interface DocModel {
  kind: "pdf" | "image" | "text"; name: string; mime: string; bytes?: Uint8Array; text: string;
  sender: string; replyTo?: string; displayName?: string; lines: TLine[]; pages: PageImg[]; formFields: FormField[]; ocr: boolean;
}

async function pdfjs() {
  await loadScript(PDFJS + "pdf.min.js"); const lib = (window as any).pdfjsLib; if (!lib) throw new Error("load");
  lib.GlobalWorkerOptions.workerSrc = PDFJS + "pdf.worker.min.js"; return lib;
}
const canvasToBlob = (c: HTMLCanvasElement, type = "image/png", q = 0.9): Promise<Blob> => new Promise((r) => c.toBlob((b) => r(b!), type, q));

/** Regroupe des mots positionnés en lignes (même hauteur sur la page). */
function toLines(words: { t: string; x0: number; y0: number; x1: number; y1: number }[], page: number): TLine[] {
  const ws = words.filter((w) => w.t.trim()).sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0); const out: TLine[] = [];
  for (const w of ws) {
    const h = w.y1 - w.y0; const last = out[out.length - 1];
    if (last && Math.abs(last.words[0].y0 - w.y0) < Math.max(3, h * 0.5)) last.words.push(w); else out.push({ page, words: [w] });
  }
  out.forEach((l) => l.words.sort((a, b) => a.x0 - b.x0));
  return out;
}

/** Images des pages d'un PDF (et la transformation page → image, pour écrire au bon endroit). */
export async function renderPdf(bytes: Uint8Array, onProgress?: (p: number) => void) {
  const lib = await pdfjs(); const doc = await lib.getDocument({ data: bytes.slice() }).promise;
  const pages: PageImg[] = []; const lines: TLine[] = []; const formFields: FormField[] = [];
  const n = Math.min(doc.numPages, MAX_PAGES);
  for (let i = 1; i <= n; i++) {
    const page = await doc.getPage(i); const vp = page.getViewport({ scale: 1 });
    const s = Math.min(2.2, 1500 / vp.width); const rv = page.getViewport({ scale: s });
    const cv = document.createElement("canvas"); cv.width = Math.round(rv.width); cv.height = Math.round(rv.height);
    const g = cv.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);
    await page.render({ canvasContext: g, viewport: rv, annotationMode: 1 }).promise;
    pages.push({ w: vp.width, h: vp.height, img: cv.toDataURL("image/jpeg", 0.85), m: Array.from(vp.transform) as number[] });
    const tc = await page.getTextContent(); const words: { t: string; x0: number; y0: number; x1: number; y1: number }[] = [];
    for (const it of tc.items as any[]) {
      if (!it.str?.trim()) continue; const tx = lib.Util.transform(vp.transform, it.transform);
      const fh = Math.hypot(tx[2], tx[3]) || 10; words.push({ t: it.str, x0: tx[4], y0: tx[5] - fh, x1: tx[4] + (it.width || it.str.length * fh * 0.5), y1: tx[5] });
    }
    lines.push(...toLines(words, i - 1));
    try {
      for (const a of await page.getAnnotations()) {
        if (!a.fieldName || a.readOnly || (a.fieldType !== "Tx" && !(a.fieldType === "Btn" && a.checkBox))) continue;
        const [x1, y1, x2, y2] = vp.convertToViewportRectangle(a.rect);
        formFields.push({ name: a.fieldName, label: String(a.alternativeText || ""), page: i - 1, x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1), type: a.fieldType === "Tx" ? "text" : "check" });
      }
    } catch {}
    onProgress?.(i / n / 2);
  }
  return { pages, lines, formFields, numPages: doc.numPages };
}

async function ocrImagePage(img: string, page: number, scale: number, onProgress?: (p: number) => void) {
  const blob = await (await fetch(img)).blob(); const r = await ocrLines(blob, onProgress);
  const lines: TLine[] = r.lines.map((ws) => ({ page, words: ws.map((w) => ({ t: w.t, x0: w.x0 / scale, y0: w.y0 / scale, x1: w.x1 / scale, y1: w.y1 / scale })) }));
  return { text: r.text, lines };
}

/** Image (photo, capture) → page unique, réduite pour rester légère. */
export async function imageToPage(file: Blob): Promise<{ page: PageImg; blob: Blob }> {
  const bmp = await createImageBitmap(file); const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement("canvas"); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
  const g = cv.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(bmp, 0, 0, cv.width, cv.height);
  return { page: { w: cv.width, h: cv.height, img: cv.toDataURL("image/jpeg", 0.88) }, blob: await canvasToBlob(cv, "image/jpeg", 0.9) };
}

/* ---------- e-mails (.eml) ---------- */
function decodeWords(s: string): string {
  return s.replace(/=\?([^?]+)\?([bqBQ])\?([^?]*)\?=/g, (_, cs, e, t) => {
    try { const bytes = e.toUpperCase() === "B" ? Uint8Array.from(atob(t), (c) => c.charCodeAt(0)) : qpBytes(t.replace(/_/g, " ")); return new TextDecoder(cs).decode(bytes); } catch { return t; }
  });
}
function qpBytes(s: string): Uint8Array { const t = s.replace(/=\r?\n/g, ""); const out: number[] = []; for (let i = 0; i < t.length; i++) { if (t[i] === "=" && /^[0-9A-F]{2}$/i.test(t.substr(i + 1, 2))) { out.push(parseInt(t.substr(i + 1, 2), 16)); i += 2; } else out.push(t.charCodeAt(i) & 255); } return new Uint8Array(out); }
interface Part { headers: Record<string, string>; body: string; }
function splitPart(raw: string): Part {
  const i = raw.search(/\r?\n\r?\n/); const head = i < 0 ? raw : raw.slice(0, i); const body = i < 0 ? "" : raw.slice(i).replace(/^\r?\n\r?\n/, "");
  const headers: Record<string, string> = {};
  head.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/).forEach((l) => { const m = l.match(/^([\w-]+):\s*(.*)$/); if (m) headers[m[1].toLowerCase()] = m[2]; });
  return { headers, body };
}
function partText(p: Part): { plain: string; html: string } {
  const ct = p.headers["content-type"] || "text/plain"; const te = (p.headers["content-transfer-encoding"] || "").toLowerCase();
  const bnd = ct.match(/boundary="?([^";]+)"?/i)?.[1];
  if (/multipart\//i.test(ct) && bnd) {
    let plain = "", html = "";
    for (const chunk of p.body.split("--" + bnd).slice(1)) { if (chunk.startsWith("--")) break; const r = partText(splitPart(chunk.replace(/^\r?\n/, ""))); plain ||= r.plain; html ||= r.html; }
    return { plain, html };
  }
  if (!/text\/(plain|html)/i.test(ct)) return { plain: "", html: "" };
  const cs = ct.match(/charset="?([^";]+)"?/i)?.[1] || "utf-8";
  let txt = p.body;
  if (te === "base64" || te === "quoted-printable") {
    let bytes: Uint8Array;
    if (te === "base64") { try { bytes = Uint8Array.from(atob(p.body.replace(/\s/g, "")), (c) => c.charCodeAt(0)); } catch { bytes = new TextEncoder().encode(p.body); } }
    else bytes = qpBytes(p.body);
    try { txt = new TextDecoder(cs).decode(bytes); } catch { txt = new TextDecoder("windows-1252").decode(bytes); }
  }
  return /html/i.test(ct) ? { plain: "", html: txt } : { plain: txt, html: "" };
}
const htmlToText = (h: string) => h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, "\n").replace(/<a [^>]*href="([^"]+)"[^>]*>/gi, " $1 ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();

export function parseEmail(raw: string) {
  const top = splitPart(raw); const h = top.headers; const from = decodeWords(h["from"] || ""); const r = partText(top);
  const body = r.plain || htmlToText(r.html) || top.body;
  const displayName = from.replace(/<[^>]*>|[\w.+-]+@[\w.-]+/g, "").replace(/["']/g, "").trim() || undefined;
  return { sender: emailsIn(from)[0] || "", replyTo: emailsIn(decodeWords(h["reply-to"] || ""))[0], displayName, subject: decodeWords(h["subject"] || ""), text: body.slice(0, 40000) };
}

/** Lit n'importe quel document importé. */
export async function readDocument(file: File, onProgress?: (p: number) => void): Promise<DocModel> {
  const name = file.name || "document"; const lower = name.toLowerCase(); const mime = file.type || "";
  if (mime === "application/pdf" || lower.endsWith(".pdf")) {
    const bytes = new Uint8Array(await file.arrayBuffer()); const r = await renderPdf(bytes, onProgress);
    let lines = r.lines; let text = lines.map((l) => l.words.map((w) => w.t).join(" ")).join("\n"); let ocr = false;
    if (!realText(text) && r.formFields.length === 0) {
      ocr = true; lines = []; text = "";
      for (let i = 0; i < Math.min(r.pages.length, 3); i++) {
        const pg = r.pages[i]; const img = new Image(); img.src = pg.img; await img.decode();
        const o = await ocrImagePage(pg.img, i, img.naturalWidth / pg.w, (p) => onProgress?.(0.5 + (i + p) / Math.min(r.pages.length, 3) / 2));
        lines.push(...o.lines); text += o.text + "\n";
      }
    }
    if (r.formFields.length) text += "\n" + r.formFields.map((f) => (f.label || f.name) + " :").join("\n");
    return { kind: "pdf", name, mime: "application/pdf", bytes, text: text.trim(), sender: "", lines, pages: r.pages, formFields: r.formFields, ocr };
  }
  if (mime.startsWith("image/")) {
    const { page, blob } = await imageToPage(file);
    const o = await ocrImagePage(page.img, 0, 1, onProgress); const q = await decodeQr(file).catch(() => null);
    const text = [realText(o.text) ? o.text : "", q ? "QR code : " + q : ""].join("\n").trim();
    return { kind: "image", name, mime: "image/jpeg", bytes: new Uint8Array(await blob.arrayBuffer()), text, sender: "", lines: o.lines, pages: [page], formFields: [], ocr: true };
  }
  const raw = await file.text();
  if (lower.endsWith(".eml") || mime === "message/rfc822" || /^(from|received|return-path|mime-version):/im.test(raw.slice(0, 3000))) {
    const e = parseEmail(raw); const text = ("Objet : " + e.subject + "\n" + e.text).trim();
    return { kind: "text", name, mime: "text/plain", text, sender: e.sender, replyTo: e.replyTo, displayName: e.displayName, lines: [], pages: [], formFields: [], ocr: false };
  }
  const text = (/<html|<body|<div/i.test(raw) ? htmlToText(raw) : raw).slice(0, 40000).trim();
  const from = text.match(/^(?:from|de|exp[ée]diteur)\s*:\s*(.+)$/im)?.[1] || "";
  return { kind: "text", name, mime: "text/plain", text, sender: emailsIn(from)[0] || "", lines: [], pages: [], formFields: [], ocr: false };
}

/** Rouvre un document enregistré comme modèle (sans relire le texte). */
export async function reopenPages(kind: "pdf" | "image" | "text", bytes: Uint8Array): Promise<PageImg[]> {
  if (kind === "pdf") return (await renderPdf(bytes)).pages;
  if (kind === "image") { const { page } = await imageToPage(new Blob([bytes as BlobPart], { type: "image/jpeg" })); return [page]; }
  return [];
}
