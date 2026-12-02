import { usePeer, peerColor, PEER } from "../lib/peers";
import { ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useStore, type User } from "../lib/store";
import { t, T, locale } from "../i18n";
import { usePreviewAsk } from "./ChangePreview";

const P: Record<string, string> = {
  mobile: "M8 2.5h8a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2zM11 18h2",
  // Micro NOTIIF dessiné au trait (micro + ondes de chaque côté), pour les listes où toutes les icônes ont le même style.
  micw: "M12 4.5a2.3 2.3 0 0 1 2.3 2.3v3.9a2.3 2.3 0 0 1-4.6 0V6.8A2.3 2.3 0 0 1 12 4.5zM8.6 10.4a3.4 3.4 0 0 0 6.8 0M12 13.8v2.6M10 16.4h4M6 8.2c-.9 1.6-.9 3.6 0 5.2M18 8.2c.9 1.6.9 3.6 0 5.2M3.2 6.4c-1.6 2.8-1.6 6 0 8.8M20.8 6.4c1.6 2.8 1.6 6 0 8.8",
  sun: "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  moon: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z",
  palette: "M12 3a9 9 0 1 0 0 18c1.2 0 2-.8 2-1.8 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8zM7.5 11h.01M10 7.5h.01M14.5 7.5h.01",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9s1.3-6.3 3.8-9z",
  download: "M12 3v12M7 11l5 5 5-5M4 20h16",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v6M12 7.5h.01",
  flask: "M9 3h6M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2.2h12.4a1.5 1.5 0 0 0 1.3-2.2L14 9V3M7.5 15h9",
  home: "M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  users: "M16 11a4 4 0 1 0-8 0 4 4 0 0 0 8 0zM4 21c0-4 3.6-7 8-7s8 3 8 7",
  group: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2 20c0-3.5 3-6 7-6s7 2.5 7 6M17 5a3 3 0 0 1 0 6M19 14c2 .6 3 2.5 3 5",
  chat: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z",
  game: "M6 8h12a4 4 0 0 1 4 4v3a3 3 0 0 1-5.4 1.8L15 15H9l-1.6 1.8A3 3 0 0 1 2 15v-3a4 4 0 0 1 4-4zM8 10.5v3M6.5 12h3M16 11h.01M18 13h.01",
  cal: "M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM3 9h18M8 2v4M16 2v4",
  img: "M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM3 16l5-5 5 5 3-3 5 5M9 9.5h.01",
  bell: "M6 17V11a6 6 0 1 1 12 0v6l2 2H4zM10 21a2 2 0 0 0 4 0",
  user: "M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM4 21c0-4.4 3.6-7 8-7s8 2.6 8 7",
  cog: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  plus: "M12 5v14M5 12h14",
  x: "M6 6l12 12M18 6L6 18",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  lock: "M6 11h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1zM8 11V8a4 4 0 0 1 8 0v3",
  send: "M3 11l18-8-8 18-2-8z",
  mic: "M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6",
  smile: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8.5 14a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01",
  video: "M3 7h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H3zM16 11l5-3v8l-5-3",
  phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z",
  pin: "M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  apps: "M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z",
  back: "M15 5l-7 7 7 7",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.3-4.3",
};
export const Ico = ({ n, s = 22 }: { n: string; s?: number }) => n === "voice" ? <MicIcon size={Math.round(s * 0.9)} /> : (
  <svg className={n === "back" ? "ico-flip" : undefined} width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[n] || P.more} /></svg>
);
/** Bulle de BD dessinée à la main : l'aperçu de la story remplit toute la forme, avec un contour aux couleurs de l'application. */
export function Wreath({ img, video, bg, icon, blur, letter }: { img?: string | null; video?: string | null; bg?: string; icon?: string; blur?: boolean; letter?: string }) {
  return <><svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true"><clipPath id="bubbleclip" clipPathUnits="objectBoundingBox"><path transform="scale(0.01)" d="M30 3H70C90 3 97 10 97 30V70C97 90 90 97 70 97H30C10 97 3 90 3 70V30C3 10 10 3 30 3Z" /></clipPath></svg>
    <span className={"wmedia" + (blur ? " wblur" : "")} style={{ background: bg || "var(--grad)" }}>{img ? <><img className="wbg" src={img} alt="" /><img className="wfg" src={img} alt="" /></> : video ? <video className="wfg" src={video + "#t=0.1"} muted playsInline preload="metadata" /> : icon ? <span className="wicon">{icon === "mic" ? <MicIcon size={34} /> : icon}</span> : letter ? <b className="wletter">{letter}</b> : null}</span>
    <svg className="wreathsvg" viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="wg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--brand)" /><stop offset="1" stopColor="var(--brand2)" /></linearGradient></defs>
      <g className="wl" fill="none" strokeLinecap="round" strokeLinejoin="round"><path strokeWidth="4.2" d="M30 3H70C90 3 97 10 97 30V70C97 90 90 97 70 97H30C10 97 3 90 3 70V30C3 10 10 3 30 3Z" /></g></svg></>;
}
export const Logo = ({ s = 44 }: { s?: number }) => <img src={s > 96 ? "./logo-512.png" : "./logo-192.png"} width={s} height={s} alt={t("Logo NOTIIF")} style={{ borderRadius: s * 0.24 }} />;

export const SHAPES: Record<string, string> = { puffy: "M30 2H70C90 2 98 10 98 30V70C98 90 90 98 70 98H30C10 98 2 90 2 70V30C2 10 10 2 30 2Z", star: "M50.0 0.0C55.5 -0.0 58.2 23.4 66.5 29.3C74.7 35.3 97.8 30.7 99.5 35.9C101.2 41.1 79.8 51.0 76.6 60.7C73.5 70.3 85.0 90.8 80.6 94.1C76.1 97.3 60.2 80.0 50.0 80.0C39.8 80.0 23.9 97.3 19.4 94.1C15.0 90.8 26.5 70.3 23.4 60.7C20.2 51.0 -1.2 41.1 0.5 35.9C2.2 30.7 25.3 35.3 33.5 29.3C41.8 23.4 44.5 0.0 50.0 0.0Z", heart: "M50 82C14 58 5 44 5 30C5 14 18 6 30 6C40 6 47 11 50 19C53 11 60 6 70 6C82 6 95 14 95 30C95 44 86 58 50 82Z", hex: "M30 2H70C90 2 98 10 98 30V70C98 90 90 98 70 98H30C10 98 2 90 2 70V30C2 10 10 2 30 2Z" };
/** Photo de profil en forme : étoile arrondie pour moi, cœur pour la famille, étoile pour les favoris, hexagone pour les autres. */
/** « MM-JJ » : est-ce l'anniversaire aujourd'hui (0) ou dans N jours ? */
export function isBirthday(b: string | undefined, inDays: number): boolean { if (!b) return false; const d = new Date(Date.now() + inDays * 864e5); return b === String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
export function Avatar({ u, s = 44 }: { u?: User; s?: number }) {
  const pr = usePeer(u?.id.startsWith("sb_") ? u.id.slice(3) : undefined);
  const me = useStore((x) => x.me); const isFriend = useStore((x) => !!u && (x.social.friends[x.me] || []).includes(u.id)); const tie = useStore((x) => (u ? x.social.ties?.[u.id] : undefined));
  if (!u) return <div className="av" style={{ width: s, height: s, background: "#555" }}>?</div>;
  const vis = u.avatarVis || "friends"; const show = !!u.avatar && (u.id === me || vis === "all" || (vis === "friends" && isFriend));
  const shape = u.id === me ? "puffy" : tie === "family" ? "heart" : tie === "fav" ? "star" : "hex";
  const bday = isBirthday(u.birthday, 0); const g = u.id === me || tie === "family" ? "ga" : tie === "fav" ? "gb" : isFriend ? "gc" : "gd"; const d = SHAPES[shape];
  const pc = pr ? peerColor(pr) : ""; return <span className="avs" style={{ width: s, height: s, position: "relative", ...(pr ? { filter: `drop-shadow(2px 0 0 ${pc}) drop-shadow(-2px 0 0 ${pc}) drop-shadow(0 2px 0 ${pc}) drop-shadow(0 -2px 0 ${pc})` } : {}) }} aria-label={u.name + (pr ? " · " + PEER[pr].label : "")} role="img">{pr && <i style={{ position: "absolute", right: -1, bottom: -1, width: Math.max(10, Math.round(s * 0.28)), height: Math.max(10, Math.round(s * 0.28)), borderRadius: "50%", background: pc, border: "2.5px solid var(--bg, #fff)", boxSizing: "border-box", zIndex: 2 }} />}<svg viewBox="-4 -4 108 108" width={s} height={s} aria-hidden="true" style={{ overflow: "visible" }}>
    <path d={d} fill={!show && u.id !== me ? `hsl(${(u.hue ?? 260)} 60% 44%)` : `url(#${g})`} />
    {show ? <image href={u.avatar!} x="0" y="0" width="100" height="100" preserveAspectRatio="xMidYMid slice" clipPath={`url(#clip-${shape})`} /> : <text x="50" y={shape === "star" ? 62 : 58} textAnchor="middle" fontSize="36" fontWeight="800" fill="#fff" fontFamily="system-ui,sans-serif">{u.name.slice(0, 1).toUpperCase()}</text>}
    <path d={d} fill="none" stroke="var(--ink)" strokeWidth={s < 40 ? 7 : 6} strokeLinejoin="round" />
    {bday && (u.id === me || isFriend) && <text x="50" y="-4" fontSize="46" textAnchor="middle" transform="rotate(-16 50 0)">🎂</text>}</svg></span>;
}
/** Bloque le défilement de la page derrière une fenêtre ouverte (compteur : plusieurs fenêtres possibles). */
let lockN = 0;
export function useScrollLock(on = true) { useEffect(() => { if (!on) return; if (lockN++ === 0) { document.documentElement.style.overflow = "hidden"; document.body.style.overflow = "hidden"; } return () => { if (--lockN === 0) { document.documentElement.style.overflow = ""; document.body.style.overflow = ""; } }; }, [on]); }
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useScrollLock();
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  return (<div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}><div className="modal" role="dialog" aria-modal="true" aria-label={title}>
    <div className="row" style={{ marginBottom: 12 }}><h2 className="grow" style={{ fontSize: "1.2rem" }}>{title}</h2><button className="btn ghost sm" onClick={onClose} aria-label={t("Fermer")}><Ico n="x" s={18} /></button></div>{children}</div></div>);
}
let toastSet: ((s: string) => void) | null = null;
export const toast = (s: string) => toastSet?.(s);
export function ToastHost() { const [m, setM] = useState(""); useEffect(() => { toastSet = (s) => { setM(s); setTimeout(() => setM((x) => (x === s ? "" : x)), 3500); }; return () => { toastSet = null; }; }, []); return m ? <div className="toast" role="status">{m}</div> : null; }

export function ago(tx: number, n = Date.now()) { const d = Math.max(0, n - tx) / 1000; if (d < 60) return t("à l'instant"); if (d < 3600) return t("il y a {n} min", { n: Math.floor(d / 60) }); if (d < 86400) return t("il y a {n} h", { n: Math.floor(d / 3600) }); return new Date(tx).toLocaleDateString(locale(), { day: "numeric", month: "short" }); }
// Réduit la photo avant de la garder (légère, rapide à charger).
export function fileToDataUrl(f: File, max = 960, q = 0.74): Promise<string> {
  return new Promise((res, rej) => { const r = new FileReader(); r.onerror = () => rej(new Error("lecture")); r.onload = () => { const im = new Image(); im.onerror = () => rej(new Error("image")); im.onload = () => { const k = Math.min(1, max / Math.max(im.width, im.height)); const c = document.createElement("canvas"); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext("2d")!.drawImage(im, 0, 0, c.width, c.height); res(c.toDataURL("image/jpeg", q)); }; im.src = String(r.result); }; r.readAsDataURL(f); });
}
export const BG = ["linear-gradient(135deg,#8B5CF6,#3B82F6)", "linear-gradient(135deg,#FF9A5A,#F43F5E)", "linear-gradient(135deg,#2FCDBE,#0EA5E9)", "linear-gradient(135deg,#F472B6,#8B5CF6)", "linear-gradient(135deg,#F59E0B,#EF4444)"];
export const EMOJIS = ["❤️", "😂", "😮", "😢", "👏", "🔥", "👍", "🥰", "🎉", "🙏"];
export const EMOJI_GROUPS: [string, string[]][] = [
  [T("Visages"), ["😀", "😃", "😄", "😁", "😆", "🥹", "😅", "😂", "🤣", "😊", "😇", "🙂", "😉", "😍", "🥰", "😘", "😋", "😛", "😜", "🤪", "🤗", "🤭", "🤔", "😎", "🤩", "🥳", "😏", "😌", "😴", "😢", "😭", "🥺", "😮", "😱", "😡", "🤯", "🥶", "🥵", "🤒", "🤮", "🙃", "😐", "😑", "😶", "🙄", "😬", "😪", "😤", "😠", "😩", "😫", "🥱", "😓", "😰", "😨", "😳", "🤤", "🤑", "🤠", "😈", "👻", "💀", "🤡", "🤖", "😺", "😸", "😹", "😻", "🙈", "🙉", "🙊", "🫠", "🫢", "🫣", "🥲", "😵", "🤐", "🤫", "🧐", "🤓", "😕", "😟", "🙁", "😖", "😞", "😔", "😣", "😥", "🤧", "😷"]],
  [T("Mains"), ["👍", "👎", "👏", "🙌", "🙏", "🤝", "💪", "✌️", "🤞", "👌", "🤟", "🫶", "👋", "🤙", "☝️", "🫡", "✊", "👊", "🤛", "🤜", "👆", "👇", "👈", "👉", "🖐️", "✋", "🖖", "🤌", "🤏", "✍️", "🤳", "💅", "🙋", "🙆", "🙅", "🤷", "🤦", "🤗", "👶", "👧", "🧒", "👨", "👩", "🧓", "👵", "👴", "🤰", "🎅", "🤶", "🧙", "🧚", "🦸"]],
  [T("Cœurs"), ["❤️", "🧡", "💛", "💚", "💙", "💜", "🖤", "🤍", "🤎", "💖", "💗", "💕", "💞", "💝", "💘", "💔", "✨", "💯", "❣️", "💟", "❤️‍🔥", "💌", "💋", "🫀", "🌹", "🥀", "💐", "🎀", "💍", "👑", "🍀", "🌻", "🌷", "🌼", "🪷"]],
  [T("Fête et nature"), ["🎉", "🎂", "🎁", "🎈", "🍾", "🥂", "🍕", "🍔", "🍟", "🍰", "☕", "🍷", "🌞", "🌈", "🌸", "🌳", "🐶", "🐱", "🦋", "🐻", "⚽", "🎶", "📸", "🏖️", "🚗", "✈️", "🏡", "🔥", "⭐", "🌙", "🥳", "🎊", "🎆", "🎇", "🧨", "🪅", "🎃", "🎄", "🕎", "🎍", "🎏", "🎐", "🍻", "🥃", "🍸", "🍽️", "🌴", "🌵", "🍁", "🍂", "🌊", "⛄", "☃️", "🌤️", "⛅", "🌧️", "⛈️", "🌠", "🎡", "🎢", "🎠", "⛺", "🎪"]],
  [T("Animaux"), ["🐶", "🐱", "🐭", "🐹", "🐰", "🦊", "🐻", "🐼", "🐨", "🐯", "🦁", "🐮", "🐷", "🐸", "🐵", "🐔", "🐧", "🐦", "🦆", "🦉", "🦋", "🐝", "🐞", "🐢", "🐍", "🐙", "🐠", "🐬", "🐳", "🦄", "🐴", "🐺", "🦝", "🦒", "🦓", "🐘", "🦏", "🐪", "🐑", "🐐", "🐓", "🦃", "🦜", "🦢", "🦩", "🕊️", "🐿️", "🦔", "🦇", "🐌", "🦀", "🦞", "🦐", "🐡", "🦈", "🐊", "🐅", "🐆", "🦎", "🐾"]],
  [T("Nourriture"), ["🍎", "🍌", "🍇", "🍓", "🍑", "🍍", "🥑", "🍅", "🥕", "🌽", "🥐", "🍞", "🧀", "🍳", "🍗", "🍝", "🍣", "🍩", "🍪", "🍫", "🍦", "🥤", "🍺", "🍹", "🍉", "🍊", "🍋", "🍒", "🥝", "🥥", "🥭", "🍆", "🥔", "🥦", "🥬", "🌶️", "🍄", "🥜", "🌰", "🥖", "🥨", "🥞", "🧇", "🥓", "🥩", "🌭", "🌮", "🌯", "🥙", "🍜", "🍲", "🍛", "🍱", "🍙", "🍚", "🍡", "🥟", "🍮", "🍭", "🍬", "🍰", "🧁", "🥧", "☕", "🍵", "🥛", "🍼", "🧃", "🍷", "🥂", "🍾"]],
  [T("Sport et loisirs"), ["⚽", "🏀", "🏈", "🎾", "🏐", "🏓", "🥊", "🏊", "🚴", "🎮", "🎯", "🎲", "🎸", "🎤", "🎧", "🎬", "🎨", "📚", "🧩", "🏆", "🥇", "🥈", "🥉", "🏅", "⚾", "🏉", "🎱", "🏸", "🏒", "🏑", "🏏", "⛳", "🏹", "🎣", "🥋", "⛸️", "🎿", "🏂", "🏋️", "🤸", "🤾", "🧘", "🏄", "🚣", "🧗", "🎹", "🥁", "🎷", "🎺", "🎻", "🎭", "🎰", "♟️", "🪁"]],
  [T("Voyages"), ["🚗", "🚕", "🚌", "🚲", "🛵", "🚆", "✈️", "🚀", "⛵", "🏖️", "🏔️", "🌋", "🏕️", "🗼", "🏰", "🌍", "🗺️", "🌅", "🌃", "🏠", "🚑", "🚒", "🚓", "🚜", "🏍️", "🚁", "🛶", "⛴️", "🚢", "🛳️", "🚂", "🚄", "🚇", "🗽", "🗿", "🕌", "⛪", "🛕", "🎑", "🏞️", "🏝️", "🏜️", "🏙️", "🌉", "⛲", "🛖", "🏡", "🏫", "🏥", "🏢"]],
  [T("Objets"), ["📱", "💻", "📷", "🎥", "💡", "🔑", "🎁", "💰", "💎", "⏰", "🔔", "📌", "✏️", "📖", "🧸", "🛒", "💊", "🔧", "🧭", "🕯️", "📞", "☎️", "📺", "📻", "🎙️", "📡", "🔋", "🔌", "💳", "🧾", "✉️", "📦", "📅", "📎", "✂️", "🔒", "🔓", "🛏️", "🛋️", "🚿", "🧼", "🧺", "🧹", "🪑", "👓", "🕶️", "👜", "🎒", "👟", "👠", "🧢", "🧣", "🧤", "👗", "👕"]],
  [T("Symboles"), ["✅", "❌", "❗", "❓", "💤", "💥", "💫", "🔥", "⭐", "🌟", "⚡", "☀️", "🌙", "☁️", "❄️", "🌈", "♻️", "➕", "➖", "🔴", "🟢", "🔵", "⚠️", "🚫", "💬", "💭", "🗯️", "➡️", "⬅️", "⬆️", "⬇️", "🔄", "🔁", "🔔", "🔕", "📣", "🆗", "🆕", "🆒", "🔝", "🔜", "©️", "™️", "✔️", "☑️", "🟡", "🟠", "🟣", "⚫", "⚪", "🔶", "🔷", "▶️", "⏸️", "🎵"]],
  [T("Plus"), ["🥲", "😵", "🤐", "🤫", "🧐", "🤓", "😷", "🤕", "🤢", "🤧", "😇", "🥴", "😵‍💫", "😮‍💨", "🫣", "🫤", "🥸", "😒", "😞", "😔", "😟", "😕", "🙁", "☹️", "😣", "😖", "😿", "😾", "👀", "👁️", "👅", "👄", "🫦", "🧠", "🦷", "🦴", "👣", "🫂", "🪩", "🪄", "🔮", "🧿", "🪬", "🎖️", "🎗️", "🎫", "🏁", "🚩", "🎌", "🏴", "🏳️", "🌐", "🧬", "🔭", "🔬", "🪐", "🌌", "🌑", "🌕", "☄️", "🌪️", "🌫️", "🌡️", "🍯", "🧂", "🫖", "🧋", "🥡", "🍿", "🧆", "🫓", "🫔", "🥪", "🌈"]],
];
/** Émojis ajoutés par le développeur (gardés sur l'appareil) : un groupe « Mes émojis » en tête du sélecteur. */
const DEVEMO = "notiif-devemoji";
export const devEmojiList = (): string[] => { try { return JSON.parse(localStorage.getItem(DEVEMO) || "[]"); } catch { return []; } };
export function applyDevEmojis() { const l = devEmojiList(); const i = EMOJI_GROUPS.findIndex((g) => g[0] === "__dev"); if (i >= 0) EMOJI_GROUPS.splice(i, 1); if (l.length) EMOJI_GROUPS.unshift(["__dev", l]); }
export function setDevEmojis(l: string[]) { try { localStorage.setItem(DEVEMO, JSON.stringify(l)); } catch { /* ignoré */ } applyDevEmojis(); }
applyDevEmojis();
/** Les emojis que la personne utilise le plus (gardés sur l'appareil) : toujours les 5 premiers proposés. */
const useKey = (me: string) => "notiif-emoji-use-" + me;
export function topEmojis(me: string, n = 5): string[] { let c: Record<string, number> = {}; try { c = JSON.parse(localStorage.getItem(useKey(me)) || "{}"); } catch { /* ignoré */ } const base = EMOJIS.slice(0, n); const used = Object.entries(c).sort((a, b) => b[1] - a[1]).map(([e]) => e).slice(0, n); return [...used, ...base.filter((e) => !used.includes(e))].slice(0, n); }
export function bumpEmoji(me: string, e: string) { try { const c = JSON.parse(localStorage.getItem(useKey(me)) || "{}"); c[e] = (c[e] || 0) + 1; localStorage.setItem(useKey(me), JSON.stringify(c)); } catch { /* ignoré */ } }
export function EmojiGrid({ onPick, onClose }: { onPick: (e: string) => void; onClose?: () => void }) {
  return <div className="egrid">{onClose && <div style={{ position: "sticky", top: 0, display: "flex", justifyContent: "flex-end", zIndex: 1 }}><button type="button" className="btn ghost sm" onClick={onClose} aria-label={t("Fermer les emojis")} style={{ background: "var(--card)" }}>✕</button></div>}{EMOJI_GROUPS.map(([tx, l]) => <div key={tx}><div className="muted small" style={{ margin: "6px 2px" }}>{tx === "__dev" ? t("Mes émojis") : t(tx)}</div><div className="erow">{l.map((e) => <button type="button" key={e} onClick={() => onPick(e)} aria-label={e}>{e}</button>)}</div></div>)}</div>;
}
export function useNow(ms = 1000) { const [tx, setT] = useState(Date.now()); useEffect(() => { const i = setInterval(() => setT(Date.now()), ms); return () => clearInterval(i); }, [ms]); return tx; }

/** Interrupteur (à la place des cases à cocher). */
export function Switch({ on, onChange, label, noPreview }: { on: boolean; onChange: (v: boolean) => void; label: string; noPreview?: boolean }) {
  const pv = usePreviewAsk();
  const click = (e: React.MouseEvent<HTMLButtonElement>) => { const v = !on; const row = e.currentTarget.closest("label,.row"); const desc = row?.querySelector(".muted")?.textContent || undefined; if (noPreview) { onChange(v); return; } pv.ask({ kind: "toggle", from: on ? "1" : "0", to: v ? "1" : "0", fromLabel: t(on ? "Activé" : "Désactivé"), toLabel: t(v ? "Activé" : "Désactivé"), desc: desc || label, apply: () => onChange(v) }); };
  return <><button type="button" role="switch" aria-checked={on} aria-label={label} className={"switch" + (on ? " on" : "")} onClick={click}><span /></button>{pv.node}</>;
}

/** Appui long (ou clic droit) : renvoie les gestes à poser sur un élément. */
const lpTimer: { t?: number } = {};
export function lp(onLong: () => void) {
  const stop = () => { if (lpTimer.t) { clearTimeout(lpTimer.t); lpTimer.t = undefined; } };
  return {
    onPointerDown: () => { stop(); lpTimer.t = window.setTimeout(() => { lpTimer.t = undefined; onLong(); }, 550); },
    onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop, onPointerMove: stop,
    onContextMenu: (e: { preventDefault: () => void }) => { e.preventDefault(); stop(); onLong(); },
    style: { WebkitTouchCallout: "none", userSelect: "none" } as const,
  };
}
/** Fenêtre « Supprimer ? » */
export function ConfirmDel({ what, onYes, onClose }: { what: string; onYes: () => void; onClose: () => void }) {
  return <Modal title={t("Supprimer {what} ?", { what })} onClose={onClose}><p className="muted">{t("Cette action est définitive.")}</p><div className="row" style={{ gap: 8 }}><button className="btn ghost grow" onClick={onClose}>{t("Garder")}</button><button className="btn grow" style={{ background: "var(--bad)", color: "#fff" }} onClick={() => { onYes(); onClose(); }}>{t("🗑 Supprimer")}</button></div></Modal>;
}

/** Bouton qui réagit à un appui simple (clic) ET à un appui long. */
const pressState: { t?: number; fired: boolean } = { fired: false };
export function pressProps(onShort: () => void, onLong: () => void) {
  const st = pressState; const stop = () => { if (st.t) { clearTimeout(st.t); st.t = undefined; } };
  return {
    onPointerDown: () => { st.fired = false; stop(); st.t = window.setTimeout(() => { st.t = undefined; st.fired = true; onLong(); }, 550); },
    onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop,
    onClick: () => { if (st.fired) { st.fired = false; return; } onShort(); },
    onContextMenu: (e: { preventDefault: () => void }) => { e.preventDefault(); },
    style: { WebkitTouchCallout: "none", userSelect: "none" } as const,
  };
}

/** Micro d'époque dessiné pour NOTIIF (aux couleurs de l'application). */
export function MicIcon({ size = 120, level = 0 }: { size?: number; level?: number }) {
  return <span style={{ display: "inline-block", lineHeight: 0, ...(level > 0 ? { transform: `scale(${1 + level * 0.28})`, transition: "transform .08s" } : {}) }}><MkTile k="o" size={size} /></span>;
}

/** Remplace le vieux micro 🎤 d'un texte par le micro NOTIIF. */
export function micText(s: string): ReactNode { const i = s.indexOf("🎤"); if (i < 0) return s; return <>{s.slice(0, i)}<span style={{ display: "inline-block", verticalAlign: "-4px" }}><MicIcon size={20} /></span>{s.slice(i + 2)}</>; }

/** Date de naissance : jour, mois, année. Âge calculé à partir de la date saisie (déclaratif, non vérifié). */
export const ageFrom = (d: string, m: string, y: string): number | null => { const D = +d, M = +m, Y = +y; if (!D || !M || !/^(19|20)\d\d$/.test(y)) return null; const n = new Date(); let a = n.getFullYear() - Y; if (n.getMonth() + 1 < M || (n.getMonth() + 1 === M && n.getDate() < D)) a--; return a >= 0 && a < 120 ? a : null; };
export function DobFields({ d, m, y, onChange }: { d: string; m: string; y: string; onChange: (d: string, m: string, y: string) => void }) {
  return <div className="row" style={{ gap: 8 }} role="group" aria-label={t("Date de naissance")}>
    <select className="inp" value={d} onChange={(e) => onChange(e.target.value, m, y)} aria-label={t("Jour")}><option value="">{t("Jour")}</option>{Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select>
    <select className="inp" value={m} onChange={(e) => onChange(d, e.target.value, y)} aria-label={t("Mois")}><option value="">{t("Mois")}</option>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{new Intl.DateTimeFormat(locale(), { month: "long" }).format(new Date(2024, i, 1))}</option>)}</select>
    <input className="inp" inputMode="numeric" maxLength={4} style={{ maxWidth: 100 }} placeholder={t("Année")} value={y} onChange={(e) => onChange(d, m, e.target.value.replace(/\D/g, "").slice(0, 4))} aria-label={t("Année")} /></div>;
}

/** Vrai sur un ordinateur (souris), faux sur téléphone ou tablette tactile. */
export const isPC = () => { try { return matchMedia("(hover: hover) and (pointer: fine)").matches; } catch { return false; } };

/* ───────── Les 3 logos de la famille NOTIIF : N (ma story) · O (vocal) · ii (créer). Les couleurs suivent le thème (voir .mk dans styles.css). */
export function NMark({ size = 40 }: { size?: number }) {
  return <img className="mk-nimg" src="./n-white.png" alt="" aria-hidden="true" width={Math.round(size * 1.15)} height={Math.round(size)} style={{ width: size * 1.1, height: "auto" }} />;
}
const MK_ARC = (cx: number, r: number, left: boolean) => { const a = (40 * Math.PI) / 180, x = cx + (left ? -1 : 1) * r * Math.cos(a), dy = r * Math.sin(a); return `M${x.toFixed(1)} ${(24 - dy).toFixed(1)}A${r} ${r} 0 0 ${left ? 0 : 1} ${x.toFixed(1)} ${(24 + dy).toFixed(1)}`; };
export function OMark({ size = 40 }: { size?: number }) {
  const id = "mko" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const k = 11.5 / 17;
  return (<svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true"><defs><mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="48" height="48"><rect width="48" height="48" fill="#fff" /><g transform={`translate(24 24) scale(${k.toFixed(3)}) translate(-24 -24.5)`} stroke="#000" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" fill="none"><rect x="19" y="10.5" width="10" height="18" rx="5" /><path d="M21.2 15.5h5.6M21.2 19h5.6M21.2 22.5h5.6" /><path d="M14.5 25a9.5 9.5 0 0 0 19 0M24 34.5v4M19.5 38.5h9" /></g></mask></defs>
    <circle cx="24" cy="24" r="11.5" style={{ fill: "var(--mk-fg)" }} mask={`url(#${id})`} />
    <g strokeLinecap="round" strokeWidth="3.2" fill="none"><path d={MK_ARC(24, 16.5, false)} style={{ stroke: "var(--mk-w1)" }} /><path d={MK_ARC(24, 16.5, true)} style={{ stroke: "var(--mk-w1)" }} /><path d={MK_ARC(24, 22, false)} style={{ stroke: "var(--mk-w2)" }} /><path d={MK_ARC(24, 22, true)} style={{ stroke: "var(--mk-w2)" }} /></g></svg>);
}
export function IiMark({ size = 40 }: { size?: number }) {
  return (<svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true"><rect x="9" y="22" width="9" height="21" rx="4.5" style={{ fill: "var(--mk-fg)" }} /><rect x="26" y="22" width="9" height="21" rx="4.5" style={{ fill: "var(--mk-fg)" }} />
    <path d="M9.5 6.2l9 5.8-9 5.8z" strokeWidth="2.6" strokeLinejoin="round" style={{ fill: "var(--mk-tri)", stroke: "var(--mk-tri)" }} /><circle cx="30.5" cy="12" r="5.4" style={{ fill: "var(--mk-dot)" }} />
    <g strokeLinecap="round" strokeWidth="2.8" style={{ stroke: "var(--mk-fg)" }}><path d="M38.5 7a7 7 0 0 1 0 10" /><path d="M42.5 3.5a12 12 0 0 1 0 17" opacity=".6" /></g></svg>);
}
/** Pastille arrondie (forme du profil) qui contient un des 3 logos. */
export function MkTile({ k, size = 56 }: { k: "n" | "o" | "ii"; size?: number }) {
  return <span className={"mk mk-" + k} style={{ width: size, height: size }}>{k === "n" ? <NMark size={size * 0.56} /> : k === "o" ? <OMark size={size * 0.74} /> : <IiMark size={size * 0.74} />}</span>;
}

/**
 * Zone de saisie d'un message qui s'agrandit toute seule pendant qu'on écrit (comme les SMS) :
 * on relit un long texte en une fois avant d'envoyer. Au-delà d'environ 40 % de l'écran visible,
 * elle ne grandit plus et on fait défiler le texte à l'intérieur. Elle reste visible au-dessus du clavier.
 * Ordinateur : Entrée envoie, Maj + Entrée va à la ligne. Téléphone : Entrée va à la ligne, on envoie avec le bouton.
 */
export function GrowText({ value, onChange, onSend, onFocus, placeholder, label, className = "", autoFocus }: { value: string; onChange: (v: string) => void; onSend: () => void; onFocus?: () => void; placeholder?: string; label: string; className?: string; autoFocus?: boolean }) {
  const el = useRef<HTMLTextAreaElement>(null);
  const fine = typeof matchMedia !== "undefined" && matchMedia("(hover: hover) and (pointer: fine)").matches;
  const fit = () => {
    const a = el.current; if (!a) return;
    const vh = (window.visualViewport?.height || innerHeight);
    const max = Math.max(96, Math.round(vh * 0.4));
    a.style.height = "auto"; const h = Math.min(a.scrollHeight, max); a.style.height = h + "px";
    a.style.overflowY = a.scrollHeight > max ? "auto" : "hidden";
  };
  useLayoutEffect(fit, [value]);
  // Clavier qui s'ouvre (ou fenêtre qui change) : on recalcule et on garde la zone de saisie bien visible.
  useEffect(() => {
    const vv = window.visualViewport; const keep = () => { fit(); if (document.activeElement === el.current) el.current?.scrollIntoView({ block: "nearest" }); };
    vv?.addEventListener("resize", keep); addEventListener("resize", keep);
    return () => { vv?.removeEventListener("resize", keep); removeEventListener("resize", keep); };
  }, []);
  return <textarea ref={el} rows={1} className={"growtext " + className} placeholder={placeholder} aria-label={label} value={value} autoFocus={autoFocus} enterKeyHint={fine ? "send" : "enter"}
    onChange={(e) => onChange(e.target.value)}
    onFocus={() => { onFocus?.(); document.documentElement.classList.add("writing"); setTimeout(() => el.current?.scrollIntoView({ block: "nearest" }), 350); }}
    onBlur={() => document.documentElement.classList.remove("writing")}
    onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && fine && !e.nativeEvent.isComposing) { e.preventDefault(); if (value.trim()) onSend(); } }} />;
}
/** Gros bouton « Envoyer » : rond, bien contrasté, facile à toucher. */
export function SendBig({ disabled, onClick }: { disabled?: boolean; onClick?: () => void }) {
  // Style B validé : halo léger en permanence + petite onde qui part du bouton quand on touche (le message est parti).
  const wave = (e: React.PointerEvent<HTMLButtonElement>) => { const b = e.currentTarget; b.classList.remove("wave"); void b.offsetWidth; b.classList.add("wave"); setTimeout(() => b.classList.remove("wave"), 650); };
  return <button type={onClick ? "button" : "submit"} className="sendbig" disabled={disabled} onClick={onClick} onPointerDown={disabled ? undefined : wave} aria-label={t("Envoyer")} title={t("Envoyer")}><Ico n="send" s={26} /></button>;
}
