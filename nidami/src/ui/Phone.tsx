import { useState } from "react";
import { createPortal } from "react-dom";
import { useStore, userOf } from "../lib/store";
import { startCall } from "../lib/call";
import { Avatar, Ico, Modal, toast, isPC } from "./common";
import { t } from "../i18n";
import { QrSvg } from "./Social";

/**
 * Appels téléphone (lien « tel: ») : un carnet de numéros gardé uniquement sur cet appareil.
 * - numéro associé à un ami NOTIIF (clé = son identifiant) ;
 * - contacts rapides ajoutés à la main (nom + numéro).
 * Chaque appel passe par une fenêtre de confirmation, pour éviter les appuis par erreur.
 */
type Fav = { id: string; name: string; num: string };
type Book = { nums: Record<string, string>; favs: Fav[] };
const KEY = "notiif-phonebook";
const load = (): Book => { try { const j = JSON.parse(localStorage.getItem(KEY) || "null"); return { nums: j?.nums || {}, favs: Array.isArray(j?.favs) ? j.favs : [] }; } catch { return { nums: {}, favs: [] }; } };
const save = (b: Book) => { try { localStorage.setItem(KEY, JSON.stringify(b)); } catch { /* ignoré */ } window.dispatchEvent(new Event("notiif-phonebook")); };
export const numOf = (userId: string) => load().nums[userId] || "";
const clean = (n: string) => n.replace(/[^\d+*#]/g, "").replace(/(?!^)\+/g, "");
const okNum = (n: string) => clean(n).replace(/\D/g, "").length >= 3;
/** Affichage lisible : 06 12 34 56 78 / +33 6 12 34 56 78. */
const pretty = (n: string) => { const c = clean(n); if (/^0\d{9}$/.test(c)) return c.replace(/(\d{2})(?=\d)/g, "$1 "); if (/^\+33\d{9}$/.test(c)) return "+33 " + c.slice(3, 4) + " " + c.slice(4).replace(/(\d{2})(?=\d)/g, "$1 "); return c; };

function useBook(): [Book, (f: (b: Book) => Book) => void] {
  const [b, setB] = useState(load);
  const upd = (f: (b: Book) => Book) => { const n = f(load()); save(n); setB(n); };
  return [b, upd];
}
const copy = async (n: string) => { try { await navigator.clipboard.writeText(clean(n)); toast(t("Numéro copié.")); } catch { toast(clean(n)); } };

/** Lance l'appel : appli Téléphone sur Android (pont natif), lien « tel: » ailleurs (PC : appli de téléphone de Windows). */
export function dial(num: string) {
  const n = clean(num); if (!okNum(n)) return toast(t("Écrivez un numéro de téléphone valide."));
  const nat = (window as any).CercleNative;
  if (nat) { if (typeof nat.dial === "function") { try { nat.dial(n); } catch { /* ignoré */ } return; } void copy(n); return toast(t("Mettez à jour l'appli Android NOTIIF pour appeler directement. Le numéro est copié.")); }
  location.href = "tel:" + n;
}

/** Fenêtre de confirmation avant l'appel. */
export function ConfirmCall({ name, num, onClose }: { name: string; num: string; onClose: () => void }) {
  const pc = isPC(); const app = !!(window as any).CercleNative;
  // Sur ordinateur : pas de bouton « Appeler » (le PC ne téléphone pas) → un code à scanner avec son téléphone, qui propose l'appel.
  if (pc && !app) return createPortal(<Modal title={t("Appeler {name} ?", { name })} onClose={onClose}><div className="col" style={{ gap: 12, alignItems: "center", textAlign: "center" }}>
    <div className="phonebig">{pretty(num)}</div>
    <div className="qrcall"><QrSvg text={"tel:" + clean(num)} size={200} /></div>
    <p style={{ margin: 0 }}>{t("Scannez ce code avec votre téléphone : il propose d'appeler ce numéro.")}</p>
    <div className="row" style={{ gap: 8, width: "100%" }}><button type="button" className="btn grow" onClick={() => void copy(num)}>{t("Copier le numéro")}</button><button type="button" className="btn ghost grow" onClick={onClose}>{t("Fermer")}</button></div>
  </div></Modal>, document.body);
  return createPortal(<Modal title={t("Appeler {name} ?", { name })} onClose={onClose}><div className="col" style={{ gap: 12, alignItems: "center", textAlign: "center" }}>
    <div className="phonebig" aria-label={t("Numéro de téléphone")}>{pretty(num)}</div>
    {app && <p className="muted small" style={{ margin: 0 }}>{t("L'appli Téléphone s'ouvre avec le numéro : touchez le bouton vert pour appeler.")}</p>}
    <button type="button" className="btn callgo" onClick={() => { dial(num); onClose(); }}><Ico n="phone" s={22} />{t("Appeler")}</button>
    <div className="row" style={{ gap: 8, width: "100%" }}><button type="button" className="btn ghost grow" onClick={() => void copy(num)}>{t("Copier le numéro")}</button><button type="button" className="btn ghost grow" onClick={onClose}>{t("Annuler")}</button></div>
  </div></Modal>, document.body);
}

/** Fenêtre pour ajouter ou modifier un numéro (et le nom, pour un contact rapide). */
function EditNum({ title, name, num, withName, onSave, onDelete, onClose }: { title: string; name?: string; num: string; withName?: boolean; onSave: (name: string, num: string) => void; onDelete?: () => void; onClose: () => void }) {
  const [n, setN] = useState(name || ""); const [v, setV] = useState(num); const [err, setErr] = useState("");
  const ok = () => { if (withName && !n.trim()) return setErr(t("Nom du contact")); if (!okNum(v)) return setErr(t("Écrivez un numéro de téléphone valide.")); onSave(n.trim().slice(0, 40), clean(v)); toast(t("Numéro enregistré.")); onClose(); };
  return createPortal(<Modal title={title} onClose={onClose}><form className="col" style={{ gap: 10 }} onSubmit={(e) => { e.preventDefault(); ok(); }}>
    {withName && <label className="col" style={{ gap: 3 }}><span className="muted small">{t("Nom du contact")}</span><input className="inp" value={n} onChange={(e) => setN(e.target.value)} maxLength={40} autoComplete="name" autoFocus /></label>}
    <label className="col" style={{ gap: 3 }}><span className="muted small">{t("Numéro de téléphone")}</span><input className="inp phoneinp" type="tel" inputMode="tel" value={v} onChange={(e) => setV(e.target.value.replace(/[^0-9+ *#().-]/g, "").slice(0, 24))} autoComplete="tel" autoFocus={!withName} placeholder="06 12 34 56 78" /></label>
    {err && <div className="authnote alert"><div className="authnote-x">{err}</div></div>}
    <p className="muted small" style={{ margin: 0 }}>{t("Le numéro reste uniquement sur cet appareil.")}</p>
    <button className="btn">{t("Enregistrer")}</button>
    {onDelete && <button type="button" className="btn ghost" onClick={() => { onDelete(); onClose(); }}>{t("Supprimer")}</button>}
  </form></Modal>, document.body);
}

/** Bouton « Appel téléphone » pour un ami (utilisé aussi dans la fenêtre d'appel d'une conversation). */
export function PhoneCallFor({ userId, name, onDone }: { userId: string; name: string; onDone?: () => void }) {
  const [book, upd] = useBook(); const num = book.nums[userId] || ""; const [ask, setAsk] = useState<"" | "edit" | "call">("");
  return <>
    <button type="button" className="btn bigbtn" onClick={() => setAsk(num ? "call" : "edit")}><span className="grow"><b>{t("📱 Appel téléphone")}</b><small>{num ? pretty(num) : t("Ajouter un numéro")}</small></span></button>
    {num && <button type="button" className="linkish small" style={{ alignSelf: "center" }} onClick={() => setAsk("edit")}>{t("Modifier le numéro")}</button>}
    {ask === "call" && <ConfirmCall name={name} num={num} onClose={() => { setAsk(""); onDone?.(); }} />}
    {ask === "edit" && <EditNum title={num ? t("Modifier le numéro") : t("Ajouter un numéro")} num={num} onSave={(_, v) => upd((b) => ({ ...b, nums: { ...b.nums, [userId]: v } }))} onDelete={num ? () => upd((b) => { const nums = { ...b.nums }; delete nums[userId]; return { ...b, nums }; }) : undefined} onClose={() => { setAsk(""); }} />}
  </>;
}

/** Page « Appels » : composer un numéro, appeler un ami ou un contact rapide, gérer les numéros. */
export function CallsPage() {
  const s = useStore((x) => x); const me = s.me;
  const friends = (s.social.friends[me] || []).map((id) => userOf(s, id)).filter(Boolean) as NonNullable<ReturnType<typeof userOf>>[];
  const [book, upd] = useBook(); const [typed, setTyped] = useState("");
  const [call, setCall] = useState<{ name: string; num: string } | null>(null);
  const [edit, setEdit] = useState<{ kind: "friend"; id: string; name: string } | { kind: "fav"; fav?: Fav } | null>(null);
  const rows: { key: string; name: string; num: string; u?: (typeof friends)[number]; fav?: Fav }[] = [
    ...book.favs.map((f) => ({ key: "f" + f.id, name: f.name, num: f.num, fav: f })),
    ...friends.map((u) => ({ key: u.id, name: u.name, num: book.nums[u.id] || "", u })),
  ];
  const pc = isPC() && !(window as any).CercleNative;
  const net = (id: string, video = false) => { if (!id.startsWith("sb_")) return toast(t("L'appel NOTIIF se fait avec un ami qui a un compte NOTIIF.")); void startCall(id.slice(3), video).then((ok) => { if (!ok) toast(video ? t("Visio impossible : autorise la caméra et le micro, puis réessaie.") : t("Appel impossible : autorisez le micro, puis réessayez.")); }); };
  if (pc) return <div className="col callspage">
    <h1>{t("Appels")}</h1>
    <p className="muted" style={{ margin: 0 }}>{t("Sur ordinateur, on s'appelle par internet avec NOTIIF (micro et caméra de l'ordinateur). Pour un appel téléphone classique, cliquez sur « Téléphone » : un code s'affiche, scannez-le avec votre téléphone.")}</p>
    <div className="card col" style={{ gap: 4 }}>
      {friends.length === 0 && <p className="muted small" style={{ margin: "6px 0" }}>{t("Pas encore d'amis. Ajoutez-en dans l'onglet Amis.")}</p>}
      {friends.map((u) => { const num = book.nums[u.id] || ""; return <div key={u.id} className="callrow">
        <Avatar u={u} s={42} /><b className="grow ell">{u.name}</b>
        <button type="button" className="chip callchip" onClick={() => net(u.id)}><Ico n="phone" s={16} />{t("Appel")}</button>
        <button type="button" className="chip callchip" onClick={() => net(u.id, true)}><Ico n="video" s={16} />{t("Visio")}</button>
        <button type="button" className="chip callchip" title={num ? pretty(num) : t("Ajouter un numéro")} onClick={() => num ? setCall({ name: u.name, num }) : setEdit({ kind: "friend", id: u.id, name: u.name })}><Ico n="mobile" s={16} />{t("Téléphone")}</button>
      </div>; })}
    </div>
    {call && <ConfirmCall name={call.name} num={call.num} onClose={() => setCall(null)} />}
    {edit?.kind === "friend" && <EditNum title={book.nums[edit.id] ? t("Modifier le numéro") : t("Ajouter un numéro")} num={book.nums[edit.id] || ""} onSave={(_, v) => upd((b) => ({ ...b, nums: { ...b.nums, [edit.id]: v } }))} onDelete={book.nums[edit.id] ? () => upd((b) => { const nums = { ...b.nums }; delete nums[edit.id]; return { ...b, nums }; }) : undefined} onClose={() => setEdit(null)} />}
  </div>;
  return <div className="col callspage">
    <h1>{t("Appels")}</h1>
    <form className="card col" style={{ gap: 10 }} onSubmit={(e) => { e.preventDefault(); if (!okNum(typed)) return toast(t("Écrivez un numéro de téléphone valide.")); setCall({ name: pretty(typed), num: typed }); }}>
      <b>{t("Composer un numéro")}</b>
      <div className="row" style={{ gap: 8, alignItems: "center" }}>
        <input className="inp grow phoneinp" type="tel" inputMode="tel" value={typed} onChange={(e) => setTyped(e.target.value.replace(/[^0-9+ *#().-]/g, "").slice(0, 24))} placeholder="06 12 34 56 78" aria-label={t("Numéro de téléphone")} autoComplete="tel" />
        <button className="callround" aria-label={t("Appeler")} title={t("Appeler")} disabled={!okNum(typed)}><Ico n="phone" s={24} /></button>
      </div>
    </form>
    <div className="card col" style={{ gap: 4 }}>
      <div className="row" style={{ alignItems: "center", gap: 8 }}><b className="grow">{t("Mes contacts")}</b><button type="button" className="chip" onClick={() => setEdit({ kind: "fav" })}>＋ {t("Ajouter un contact")}</button></div>
      {rows.length === 0 && <p className="muted small" style={{ margin: "6px 0" }}>{t("Aucun contact pour l'instant : ajoutez un numéro avec le bouton ci-dessus.")}</p>}
      {rows.map((r) => <div key={r.key} className="callrow">
        {r.u ? <Avatar u={r.u} s={42} /> : <span className="callav" aria-hidden="true">{r.name.slice(0, 1).toUpperCase()}</span>}
        <span className="grow" style={{ minWidth: 0 }}><b className="ell" style={{ display: "block" }}>{r.name}</b>
          <button type="button" className="linkish small" onClick={() => setEdit(r.fav ? { kind: "fav", fav: r.fav } : { kind: "friend", id: r.u!.id, name: r.name })}>{r.num ? pretty(r.num) + " · " + t("Modifier le numéro") : t("Ajouter un numéro")}</button></span>
        {r.u && r.u.id.startsWith("sb_") && <button type="button" className="chip" onClick={() => { void startCall(r.u!.id.slice(3)).then((ok) => { if (!ok) toast(t("Appel impossible : autorisez le micro, puis réessayez.")); }); }} title={t("Appel NOTIIF")}>{t("Appel NOTIIF")}</button>}
        <button type="button" className="callround sm" aria-label={t("Appeler {name} ?", { name: r.name })} title={t("Appeler")} onClick={() => r.num ? setCall({ name: r.name, num: r.num }) : setEdit(r.fav ? { kind: "fav", fav: r.fav } : { kind: "friend", id: r.u!.id, name: r.name })}><Ico n="phone" s={20} /></button>
      </div>)}
      <p className="muted small" style={{ margin: "6px 0 0" }}>{t("Le numéro reste uniquement sur cet appareil.")}</p>
    </div>
    {call && <ConfirmCall name={call.name} num={call.num} onClose={() => setCall(null)} />}
    {edit?.kind === "friend" && <EditNum title={book.nums[edit.id] ? t("Modifier le numéro") : t("Ajouter un numéro")} num={book.nums[edit.id] || ""} onSave={(_, v) => upd((b) => ({ ...b, nums: { ...b.nums, [edit.id]: v } }))} onDelete={book.nums[edit.id] ? () => upd((b) => { const nums = { ...b.nums }; delete nums[edit.id]; return { ...b, nums }; }) : undefined} onClose={() => setEdit(null)} />}
    {edit?.kind === "fav" && <EditNum title={edit.fav ? t("Modifier le numéro") : t("Ajouter un contact")} withName name={edit.fav?.name} num={edit.fav?.num || ""} onSave={(n, v) => upd((b) => ({ ...b, favs: edit.fav ? b.favs.map((f) => f.id === edit.fav!.id ? { ...f, name: n, num: v } : f) : [...b.favs, { id: Date.now().toString(36), name: n, num: v }] }))} onDelete={edit.fav ? () => upd((b) => ({ ...b, favs: b.favs.filter((f) => f.id !== edit.fav!.id) })) : undefined} onClose={() => setEdit(null)} />}
  </div>;
}
