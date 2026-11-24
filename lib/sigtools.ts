// Outils pour les signatures : recadrage, fond transparent, signature tapée au clavier, tampon professionnel.
export const SIG_INK = "#10205a";

/** Coupe les bords vides d'un dessin et renvoie une image PNG transparente. */
export function trimToPng(c: HTMLCanvasElement, pad = 8): string | null {
  const g = c.getContext("2d")!; const { width: w, height: h } = c; const d = g.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
  const o = document.createElement("canvas"); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1; o.getContext("2d")!.drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
  return o.toDataURL("image/png");
}

/** Image importée (photo d'une signature sur papier) : le fond blanc devient transparent. */
export async function importToPng(file: Blob): Promise<string | null> {
  const bmp = await createImageBitmap(file); const k = Math.min(1, 900 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext("2d")!; g.drawImage(bmp, 0, 0, c.width, c.height); const im = g.getImageData(0, 0, c.width, c.height); const d = im.data;
  for (let i = 0; i < d.length; i += 4) { const l = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]; if (l > 200) d[i + 3] = 0; else if (l > 150) d[i + 3] = Math.round(((200 - l) / 50) * d[i + 3]); }
  g.putImageData(im, 0, 0); return trimToPng(c, 4);
}

// Polices manuscrites déjà présentes sur les téléphones et ordinateurs (rien à télécharger).
export const SCRIPT_FONTS = [
  { id: "cursive", label: "Manuscrite", css: "'Dancing Script', 'Segoe Script', 'Snell Roundhand', 'Brush Script MT', cursive" },
  { id: "italic", label: "Italique", css: "italic 'Georgia', 'Times New Roman', serif" },
];
/** Signature tapée au clavier, dessinée dans une police manuscrite. */
export function typedToPng(name: string, fontCss: string): string | null {
  const c = document.createElement("canvas"); c.width = 900; c.height = 260; const g = c.getContext("2d")!;
  g.fillStyle = SIG_INK; g.textBaseline = "middle";
  const italic = fontCss.startsWith("italic"); const fam = italic ? fontCss.replace(/^italic\s+/, "") : fontCss;
  let size = 120; do { g.font = `${italic ? "italic " : ""}${size}px ${fam}`; size -= 6; } while (g.measureText(name).width > 860 && size > 30);
  g.fillText(name, 20, 130); return trimToPng(c, 6);
}

/** Tampon professionnel fabriqué à partir du Profil Pro. */
export function stampToPng(d: Record<string, string>): string | null {
  const lines = [d.businessName, d.legalForm, d.address, [d.postalCode, d.city].filter(Boolean).join(" "), d.siret ? "SIRET " + d.siret : "", d.phone ? "Tél. " + d.phone : ""].filter((x) => x && x.trim());
  if (!lines.length) return null;
  const c = document.createElement("canvas"); const g = c.getContext("2d")!; const pad = 28, lh = 34;
  g.font = "bold 30px Helvetica, Arial, sans-serif"; let w = g.measureText(lines[0]).width;
  g.font = "24px Helvetica, Arial, sans-serif"; lines.slice(1).forEach((l) => { w = Math.max(w, g.measureText(l).width); });
  c.width = Math.ceil(w + pad * 2); c.height = pad * 2 + lines.length * lh;
  const col = "#1d2a8a"; g.strokeStyle = col; g.lineWidth = 5; const r = 18;
  g.beginPath(); g.roundRect(4, 4, c.width - 8, c.height - 8, r); g.stroke();
  g.fillStyle = col; g.textAlign = "center"; g.textBaseline = "middle";
  lines.forEach((l, i) => { g.font = i === 0 ? "bold 30px Helvetica, Arial, sans-serif" : "24px Helvetica, Arial, sans-serif"; g.fillText(l, c.width / 2, pad + lh * i + lh / 2); });
  return c.toDataURL("image/png");
}

export const pngSize = (png: string): Promise<{ w: number; h: number }> => new Promise((res) => { const i = new Image(); i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = () => res({ w: 300, h: 100 }); i.src = png; });
