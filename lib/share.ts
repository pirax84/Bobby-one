// Sortie d'un PDF : télécharger, partager, imprimer, envoyer par e-mail.
export const pdfFile = (bytes: Uint8Array, name: string) => new File([bytes as BlobPart], name.replace(/[\\/:*?"<>|]+/g, "-").replace(/\.pdf$/i, "") + ".pdf", { type: "application/pdf" });

export function download(file: File) {
  const u = URL.createObjectURL(file); const a = document.createElement("a"); a.href = u; a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60_000);
}

/** Partage avec les applications du téléphone (e-mail, WhatsApp…). Renvoie "ok", "cancel" ou "unsupported". */
export async function shareFiles(files: File[], title: string, text: string): Promise<"ok" | "cancel" | "unsupported"> {
  const nav: any = navigator; if (!nav.canShare?.({ files })) return "unsupported";
  try { await nav.share({ files, title, text }); return "ok"; } catch (e: any) { return e?.name === "AbortError" ? "cancel" : "unsupported"; }
}

/** Imprime : sur ordinateur, la fenêtre d'impression s'ouvre ; sur téléphone, le PDF s'ouvre et on imprime depuis son menu. */
export function printPdf(file: File): "dialog" | "opened" {
  const u = URL.createObjectURL(file); const phone = /android|iphone|ipad/i.test(navigator.userAgent);
  if (!phone) {
    const f = document.createElement("iframe"); f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0"; f.src = u; document.body.appendChild(f);
    f.onload = () => { try { f.contentWindow?.focus(); f.contentWindow?.print(); } catch { window.open(u, "_blank"); } setTimeout(() => { f.remove(); URL.revokeObjectURL(u); }, 120_000); };
    return "dialog";
  }
  window.open(u, "_blank"); return "opened";
}

/** E-mail : avec le partage du téléphone si possible (pièce jointe), sinon téléchargement + message prêt à envoyer. */
export async function emailPdf(files: File[], subject: string, body: string): Promise<"shared" | "mailto" | "cancel"> {
  const r = await shareFiles(files, subject, body); if (r === "ok") return "shared"; if (r === "cancel") return "cancel";
  files.forEach(download);
  location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body + "\n\n(Pensez à joindre le fichier « " + files[0].name + " » qui vient d'être téléchargé.)")}`;
  return "mailto";
}
