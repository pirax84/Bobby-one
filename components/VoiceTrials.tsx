"use client";
// Essai des nouvelles voix : trois extraits avec exactement le même texte, à écouter avant de choisir.
// (La voix actuelle de Bobby n'est pas modifiée tant que le choix n'est pas validé.)
import { useEffect, useRef, useState } from "react";
import { Play, Square } from "lucide-react";
import { useT } from "@/lib/i18n";
import { stopSpeak } from "@/lib/voice";

const TRIALS = [
  { n: 1, src: "/voix/essai-1.mp3", title: "Voix 1 — grave, calme et rassurante", sub: "Homme d'environ 50 ans" },
  { n: 2, src: "/voix/essai-2.mp3", title: "Voix 2 — naturelle, chaleureuse, comme une conversation", sub: "Homme d'environ 40-45 ans" },
  { n: 3, src: "/voix/essai-3.mp3", title: "Voix 3 — mature, dynamique et sympathique", sub: "Homme d'environ 50-55 ans" },
];
export const TRIAL_TEXT = "Bonjour, je suis Bobby. Je veille sur vous. Ce message vous demande de payer très vite par carte bancaire. Prenons deux secondes. Un vrai organisme ne vous presse jamais comme ça. Si vous voulez, on vérifie ensemble, tranquillement.";

export function VoiceTrials() {
  const t = useT(); const audio = useRef<HTMLAudioElement | null>(null); const [on, setOn] = useState(0); const [pct, setPct] = useState(0);
  const stop = () => { if (audio.current) { audio.current.pause(); audio.current = null; } setOn(0); setPct(0); };
  useEffect(() => () => stop(), []);
  const toggle = (n: number, src: string) => {
    if (on === n) return stop();
    stop(); stopSpeak(); const a = new Audio(src); audio.current = a; setOn(n);
    a.ontimeupdate = () => setPct(a.duration ? a.currentTime / a.duration : 0); a.onended = () => { setOn(0); setPct(0); };
    a.play().catch(() => setOn(0));
  };
  return (<div className="py-4 border-b space-y-3" style={{ borderColor: "var(--bd)" }}>
    <div><p className="font-semibold">{t("Essai des nouvelles voix")}</p><p className="text-xs text-mute">{t("Trois voix, exactement le même texte. Écoutez-les, puis dites à Claude laquelle vous préférez. La voix actuelle ne change pas pour l'instant.")}</p></div>
    <ul className="space-y-2">{TRIALS.map((v) => { const playing = on === v.n; return (
      <li key={v.n} className="rounded-2xl p-3 flex items-center gap-3" style={{ background: "var(--soft)" }}>
        <button type="button" onClick={() => toggle(v.n, v.src)} aria-label={t(playing ? "Arrêter" : "Écouter") + " " + t(v.title)} aria-pressed={playing}
          className="w-14 h-14 rounded-full grid place-items-center shrink-0 text-white transition active:scale-95" style={{ background: "linear-gradient(135deg, var(--brand), var(--brand2))", boxShadow: playing ? "0 0 0 4px color-mix(in srgb, var(--brand) 30%, transparent)" : undefined }}>
          {playing ? <Square size={20} fill="currentColor" /> : <Play size={22} fill="currentColor" className="ms-0.5" />}</button>
        <div className="min-w-0 flex-1"><p className="font-medium leading-snug">{t(v.title)}</p><p className="text-xs text-mute">{t(v.sub)}</p>
          <div className="h-1 mt-2 rounded-full overflow-hidden" style={{ background: "var(--bd)" }}><div className="h-full rounded-full" style={{ width: (playing ? pct * 100 : 0) + "%", background: "var(--brand)" }} /></div></div>
      </li>); })}</ul>
    <details className="text-xs text-mute"><summary className="cursor-pointer">{t("Le texte lu")}</summary><p className="mt-1">« {TRIAL_TEXT} »</p></details>
  </div>);
}
