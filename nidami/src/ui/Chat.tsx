import { usePref } from "../lib/uipref";
import { usePresence, setPresence, setAutoMode, setAbsentMsg, PRESENCES, type AutoMode } from "../lib/presence";
import { recordAbsent } from "../lib/absent";
import { FxSwitch } from "./FxSwitch";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { LinkifiedText } from "./Links";
import { createPortal } from "react-dom";
import { useStore, actions, userOf, Msg, Conv } from "../lib/store";
import { areFriends } from "../lib/engine";
import { PhoneCallFor } from "./Phone";
import { micText, Avatar, Ico, toast, ago, fileToDataUrl, useNow, EMOJIS, EmojiGrid, lp, ConfirmDel, Modal, GrowText, SendBig } from "./common";
import { FxGrid } from "./FxBar";
import { AudioWave } from "./AudioWave";
import { MicBtn, Camera } from "./Recorder";
import { soundStart, soundEnd } from "../lib/fx";
import { startCall } from "../lib/call";
import { typingPing, setActiveConv } from "../lib/sync";
import { NewGroup } from "./NewGroup";
import { usePeer, peerColor, PEER } from "../lib/peers";
import { WmImage, VideoWm, useCaptureGuard } from "./Wm";
import { t, T } from "../i18n";
import { Eph } from "./Vanish";
const ONCE_MS = 8000;

const linkify = (tx: string) => <LinkifiedText text={tx} />;
const visible = (m: Msg, me: string, now: number) => m.from === me || (m.once ? false : m.secs === 0 || (m.reads[me] !== undefined && now < m.reads[me] + m.secs * 1000));
// Message « vu une fois » : plein écran, filigrané ; à la fermeture il disparaît pour ce destinataire.
function OnceViewer({ conv, m, me, name, onClose }: { conv: string; m: Msg; me: string; name: string; onClose: () => void }) {
  const hidden = useCaptureGuard(() => { actions.suspectCapture(null, conv, m.id); toast(t("Capture bloquée : l'auteur sera prévenu.")); }, true);
  const close = () => { actions.closeOnce(conv, m.id); onClose(); };
  return (<div className="viewer protected" role="dialog" aria-label={t("Message vu une fois")}><div className="row" style={{ width: "min(560px,100%)" }}><b className="grow">{m.audio ? t("🎧 Écouté une fois") : t("🔥 Vu une fois")}</b><button className="btn warm sm" onClick={close}>{t("Fermer (il disparaîtra)")}</button></div>
    <div style={{ position: "relative", width: "min(560px,100%)" }}>{m.img && <WmImage src={m.img} label={name} plain={!!m.nowm} alt={t("Photo vue une fois")} />}{m.text && <div className="tbg" style={{ background: "linear-gradient(135deg,#8B5CF6,#3B82F6)" }}>{m.text}</div>}{m.video && <video src={m.video} controls autoPlay playsInline style={{ maxWidth: "100%", borderRadius: 14 }} />}{m.audio && <AudioWave src={m.audio} />}{hidden && <div className="shield"><b>{t("Contenu masqué")}<br />{t("Capture ou changement de fenêtre détecté")}</b></div>}</div>
    <p className="muted small center" style={{ maxWidth: 520 }}>{t("Ce message disparaît quand vous fermez. Une photo peut toujours être photographiée avec un autre appareil : merci de respecter la confidentialité.")}</p></div>);
}
function OnceGuard({ conv, m }: { conv: string; m: Msg }) { const hidden = useCaptureGuard(() => { actions.suspectCapture(null, conv, m.id); toast(t("Capture bloquée : l'auteur sera prévenu.")); }, true); return hidden ? <div className="shield"><b>{t("Contenu masqué")}<br />{t("Capture ou changement de fenêtre détecté")}</b></div> : null; }
/** Bouton « Appeler » : on choisit appel simple ou visio. L'appel simple demande le serveur (bientôt) ; la visio marche déjà par un lien. */
export function CallButton({ convId }: { convId: string }) {
  const [open, setOpen] = useState(false);
  // Conversation à deux : on propose aussi l'appel téléphone classique (numéro enregistré sur cet appareil).
  const other = useStore((x) => { const c = x.convs.find((y) => y.id === convId); const ids = c ? c.memberIds.filter((m) => m !== x.me) : []; return !c?.groupId && ids.length === 1 ? userOf(x, ids[0]) : undefined; });
  const visio = () => { const a = new Uint8Array(9); crypto.getRandomValues(a); const room = t("Cercle") + Array.from(a, (x) => x.toString(36)).join(""); const url = "https://meet.jit.si/" + room; actions.send(convId, t("📹 Je lance une visio : {url}", { url }), 0); window.open(url, "_blank", "noopener"); toast(t("Visio lancée : le lien est envoyé dans la conversation."));  setOpen(false); };
  return <><button type="button" className="bi2" onClick={() => setOpen(true)} aria-label={t("Appeler")}><Ico n="phone" s={18} /></button>
    {open && createPortal(<Modal title={t("Appeler")} onClose={() => setOpen(false)}><div className="col" style={{ gap: 10 }}>
      <button className="btn bigbtn" onClick={() => { setOpen(false); if (convId.startsWith("sbc_")) { void startCall(convId.slice(4)).then((ok) => { if (!ok) toast("Appel impossible : autorise le micro, puis réessaie."); }); } else toast("L'appel vocal se fait avec un ami, pas dans un groupe."); }}><span className="grow"><b>{t("📞 Appel simple")}</b><small>{"Voix seulement · l'autre doit avoir NOTIIF ouvert"}</small></span></button>
      <button className="btn bigbtn" onClick={() => { if (convId.startsWith("sbc_")) { setOpen(false); void startCall(convId.slice(4), true).then((ok) => { if (!ok) toast(t("Visio impossible : autorise la caméra et le micro, puis réessaie.")); }); } else visio(); }}><span className="grow"><b>{t("📹 Visio")}</b><small>{t("Voix et image · disponible")}</small></span></button>
      {other && <PhoneCallFor userId={other.id} name={other.name} onDone={() => setOpen(false)} />}</div></Modal>, document.body)}</>;
}
/** Je suis présent, occupé, pas là, ou je reviens plus tard. + mon message d'absence (5 s) et la réponse automatique. */
const hm = (x: number) => new Date(x).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const sepLabel = (x: number) => { const d = new Date(x); const today = d.toDateString() === new Date().toDateString(); return (today ? "Aujourd’hui" : d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" })) + " · " + hm(x); };
function PeerTitle({ cid, name }: { cid: string; name: string }) {
  const pr = usePeer(cid.startsWith("sbc_") ? cid.slice(4) : undefined); const col = pr ? peerColor(pr) : undefined;
  return <div className="grow ell"><h2 className="ell" style={{ margin: 0, color: col }}>{name}</h2>{pr && <div className="small" style={{ color: col, fontWeight: 700 }}>{PEER[pr].label}</div>}</div>;
}
export function PresenceBar({ part }: { part?: "row" | "more" } = {}) {
  const { presence, mode, msg } = usePresence(); const [rec, setRec] = useState<{ stop: () => void } | null>(null); const [sec, setSec] = useState(0);
  const start = async () => { try { setSec(0); const r = await recordAbsent(setSec); setRec(r); const d = await r.done; setRec(null); setAbsentMsg(d); toast(t("Message enregistré.")); } catch { setRec(null); toast(t("Micro impossible. Autorisez le micro puis réessayez.")); } };
  const MODES: [AutoMode, string][] = [["off", "🚫 Jamais"], ["away", "🟡 Quand je ne suis pas là"], ["always", "🔁 Tout le temps"]];
  const shapes = usePref("a11y-shapes", "") === "1"; const shp = (k: string, e: string) => (shapes ? ({ here: "●", busy: "■", away: "▲", later: "◆" } as Record<string, string>)[k] || e : e);
  const rowEl = part === "row" ? <div className="row" style={{ gap: 6, flexWrap: "nowrap", overflowX: "auto" }} role="radiogroup" aria-label={t("Ma disponibilité")}>{PRESENCES.map(([k, e, l]) => <button key={k} type="button" role="radio" aria-checked={presence === k} aria-label={t(l)} className={"chip" + (presence === k ? " on" : "")} style={{ padding: "5px 10px", fontSize: 13, whiteSpace: "nowrap", flex: "none" }} onClick={() => setPresence(k)}>{shp(k, e)}{presence === k || shapes ? " " + t(l) : ""}</button>)}</div> : <div className="row wrap" style={{ gap: 6 }} role="radiogroup" aria-label={t("Ma disponibilité")}>{PRESENCES.map(([k, e, l]) => <button key={k} type="button" role="radio" aria-checked={presence === k} className={"chip" + (presence === k ? " on" : "")} onClick={() => setPresence(k)}>{shp(k, e)} {t(l)}</button>)}</div>;
  if (part === "row") return rowEl;
  return <div className="col" style={{ gap: 8 }}>
    {part !== "more" && rowEl}
    <b className="small">{t("🎙 Mon message d'absence")}</b>
    <span className="muted small">{t("Enregistrez votre voix (5 secondes maximum). Sinon, une voix par défaut est utilisée.")}</span>
    <div className="row wrap" style={{ gap: 8 }}>
      {rec ? <button type="button" className="btn sm" style={{ background: "var(--bad)", color: "#fff" }} onClick={() => rec.stop()}>{t("⏹ Arrêter")} ({sec.toFixed(1)} / 5 s)</button> : <button type="button" className="btn ghost sm" onClick={start}>{msg ? t("🎙 Réenregistrer") : t("🎙 Enregistrer (5 s max)")}</button>}
      {msg && !rec && <button type="button" className="btn ghost sm" onClick={() => setAbsentMsg("")}>{t("🗑 Supprimer")}</button>}
      <span className="grow" /><span className="small muted">{t("Écouter")}</span><FxSwitch k="absent" /></div>
    <b className="small">{t("Répondre automatiquement")}</b>
    <div className="row wrap" style={{ gap: 6 }} role="radiogroup" aria-label={t("Répondre automatiquement")}>{MODES.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={mode === k} className={"chip" + (mode === k ? " on" : "")} onClick={() => setAutoMode(k)}>{t(l)}</button>)}</div>
    <span className="muted small">{t("Quand quelqu'un m'envoie un effet, mon message d'absence répond tout seul.")}</span></div>;
}
function RxBar({ m, convId, me }: { m: Msg; convId: string; me: string }) {
  const [o, setO] = useState(false); const rx = m.rx || {}; const list = Object.values(rx);
  if (!list.length && m.from === me) return null;
  return <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 4, flexWrap: "wrap" }}>
    {list.length > 0 && <button type="button" className="chip on" style={{ fontSize: 16 }} onClick={() => { if (rx[me]) actions.reactMsg(convId, m.id, rx[me]); }} aria-label="Réactions">{list.join(" ")}</button>}
    {m.from !== me && <button type="button" className="chip" style={{ fontSize: 16 }} onClick={() => setO(!o)} aria-label="Réagir">{rx[me] ? "✏️" : "♡"}</button>}
    {o && <span className="row" style={{ gap: 2, background: "var(--card)", border: "1px solid rgba(127,127,127,.35)", borderRadius: 999, padding: "4px 8px", boxShadow: "0 3px 10px rgba(0,0,0,.2)" }}>{EMOJIS.slice(0, 6).map((e) => <button key={e} type="button" style={{ background: "none", border: 0, fontSize: 24, padding: "2px 4px", cursor: "pointer" }} onClick={() => { actions.reactMsg(convId, m.id, e); setO(false); }}>{e}</button>)}</span>}
  </div>;
}
export function Messages() {
  const s = useStore((x) => x); const me = s.me; const now = useNow(500); const [durs, setDurs] = useState<Record<string, number>>({}); const onceMs = (m: { id: string }) => durs[m.id] ?? ONCE_MS; const [sel, setSelRaw] = useState<string | null>(() => (history.state?.conv as string) || null); const setSel = (id: string | null) => { if (id) history.pushState({ v: "messages", conv: id }, ""); setSelRaw(id); }; const closeConv = () => { if (history.state?.conv) history.back(); else setSelRaw(null); }; useEffect(() => { const f = (e: PopStateEvent) => { if (!(e.state && e.state.conv)) setSelRaw(null); }; window.addEventListener("popstate", f); return () => window.removeEventListener("popstate", f); }, []); const [txt, setTxt] = useState(""); const [secs, setSecs] = useState(0); const [once, setOnce] = useState(false); const [openOnce, setOpenOnce] = useState<string | null>(null); const [q, setQ] = useState(""); const [edit, setEdit] = useState<string | null>(null); const [rep, setRep] = useState<Msg | null>(null); const [pinIdx, setPinIdx] = useState(0); const [emoTab, setEmoTab] = useState<"e" | "f">("e"); const [play, setPlay] = useState<Record<string, number>>({});
  const [del, setDel] = useState<string | null>(null); const [menu, setMenu] = useState<string | null>(null); const [opt, setOpt] = useState(false); const [dur, setDur] = useState(false); const [cam, setCam] = useState(false); const [pick, setPick] = useState<string[] | null>(null); const [delc, setDelc] = useState(false);
  const convs = s.convs.filter((c) => c.memberIds.includes(me)).map((c) => ({ ...c, n0: c.msgs.length, msgs: c.msgs.filter((m) => !m.hid?.includes(me)) })).filter((c) => c.n0 === 0 || c.msgs.length > 0).sort((a, b) => (b.msgs.at(-1)?.at || 0) - (a.msgs.at(-1)?.at || 0));
  const c = convs.find((x) => x.id === sel); useEffect(() => { for (const m of c?.msgs || []) { if (!m.once || durs[m.id] !== undefined) continue; const u = m.video || m.audio; if (!u) continue; try { const el = document.createElement(m.video ? "video" : "audio"); el.preload = "metadata"; el.onloadedmetadata = () => { if (isFinite(el.duration) && el.duration > 0) setDurs((d) => ({ ...d, [m.id]: Math.ceil(el.duration * 1000) + 1500 })); }; el.src = u; } catch { /* durée par défaut */ } } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [c?.msgs.length, c?.id]); useEffect(() => { setActiveConv(c?.id || ""); }, [c?.id]); const [ng, setNg] = useState(false); const img = useRef<HTMLInputElement>(null); const [wm, setWm] = useState(true); const [emo, setEmo] = useState(false); const end = useRef<HTMLDivElement>(null);
  const nw = useRef<{ conv: string; ids: Set<string> }>({ conv: "", ids: new Set() }); if (c) { if (nw.current.conv !== c.id) nw.current = { conv: c.id, ids: new Set() }; for (const m of c.msgs) if (m.from !== me && m.secs === 0 && !m.once && m.reads[me] === undefined) nw.current.ids.add(m.id); }
  useEffect(() => { if (c) actions.markRead(c.id); }, [sel, c?.msgs.length]);
  useEffect(() => { if (!c) return; try { const k = "notiif-draft-" + c.id; const d = sessionStorage.getItem(k); if (d) { sessionStorage.removeItem(k); setTxt(d); } } catch { /* ignoré */ } }, [c?.id]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [c?.msgs.length, sel]);
  const title = (x: Conv) => x.title || x.memberIds.filter((m) => m !== me).map((m) => userOf(s, m)?.name).join(", ");
  const unread = (x: Conv) => x.msgs.filter((m) => m.from !== me && m.reads[me] === undefined).length;
  const sendTxt = () => { if (!c) return; if (edit) { actions.editMsg(c.id, edit, txt); setEdit(null); } else { actions.send(c.id, txt, secs, null, rep?.id, null, once); soundEnd(); } setTxt(""); setRep(null); setEmo(false); setOpt(false); };
  const [vh, setVh] = useState(window.innerHeight); useEffect(() => { const f = () => setVh(window.innerHeight); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  const dens = (() => { const avail = Math.max(240, vh - 280); const n = convs.length; return n * 66 <= avail ? 0 : n * 50 <= avail ? 1 : 2; })(); const avs = [44, 34, 26][dens];
  const [flt, setFlt] = useState<"all" | "unread" | "groups">("all");
  const list = (
    <div className="col" style={{ gap: 8 }}><div className="row wrap" style={{ gap: 6 }} role="radiogroup" aria-label={t("Filtrer")}>{([["all", t("Tout")], ["unread", t("Non lus")], ["groups", t("Groupes")]] as const).map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={flt === k} className={"chip" + (flt === k ? " on" : "")} onClick={() => setFlt(k)}>{l}</button>)}</div><div className="row" style={{ gap: 8 }}><input className="inp grow" placeholder={t("🔎 Rechercher dans mes conversations")} value={q} onChange={(e) => setQ(e.target.value)} /><button type="button" className="btn ghost sm" aria-label="Nouveau groupe" onClick={() => setNg(true)}>👥+</button></div>{ng && <NewGroup onClose={() => setNg(false)} />}{convs.length > 0 && (pick ? <div className="row wrap selbar" style={{ gap: 8 }}><button className="btn ghost sm" onClick={() => setPick(pick.length === convs.length ? [] : convs.map((x) => x.id))}>{pick.length === convs.length ? t("Tout décocher") : t("Tout cocher")}</button><button className="btn sm" disabled={!pick.length} style={{ background: "var(--bad)", color: "#fff" }} onClick={() => setDelc(true)}>{t("🗑 Supprimer")} ({pick.length})</button><button className="btn ghost sm" onClick={() => setPick(null)}>{t("Annuler")}</button></div> : <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => setPick([])}>{t("Sélectionner")}</button>)}
      {convs.filter((x) => flt === "all" || (flt === "unread" ? unread(x) > 0 : !!x.groupId)).filter((x) => !q || title(x).toLowerCase().includes(q.toLowerCase()) || x.msgs.some((m) => visible(m, me, now) && m.text.toLowerCase().includes(q.toLowerCase()))).map((x) => { const last = x.msgs.at(-1); const u = unread(x); return <button key={x.id} className={"card row dn" + dens + (unread(x) > 0 ? " unread" : "") + (x.id === sel ? " cursel" : "")} style={{ color: "inherit", textAlign: "left" }} onClick={() => (pick ? setPick(pick.includes(x.id) ? pick.filter((i) => i !== x.id) : [...pick, x.id]) : setSel(x.id))}>{pick && <input type="checkbox" className="selck" readOnly checked={pick.includes(x.id)} aria-label={title(x)} />}
        {x.groupId ? <div className="av" style={{ width: avs, height: avs, background: "var(--grad)" }}>👥</div> : <Avatar u={userOf(s, x.memberIds.find((m) => m !== me)!)} s={avs} />}<div className="grow"><b>{title(x)}</b><div className="muted small ell">{last ? ((last.secs || last.once) && last.from !== me ? t("🔒 Message éphémère") : last.audio ? micText(t("🎤 Message vocal")) : last.text || t("📷 Photo")) : t("Nouvelle conversation")}</div></div><span className="col" style={{ alignItems: "flex-end", gap: 4, flex: "none" }}>{last && <span className="muted small">{ago(last.at)}</span>}{u > 0 && <span className="badge">{u}</span>}</span></button>; })}
      {delc && pick && <ConfirmDel what={t("{n} conversation(s)", { n: pick.length })} onYes={() => { actions.hideConvs(pick); setPick(null); }} onClose={() => setDelc(false)} />}
      {!convs.length && <p className="muted">{t("Aucune conversation : écrivez à un ami depuis « Amis ».")}</p>}
      <details className="card" style={{ padding: "10px 12px" }}><summary style={{ fontWeight: 700, cursor: "pointer" }}>{"⚙ Message d'absence et réponses"}</summary><div style={{ marginTop: 10 }} className="col"><b className="small">{t("Ma disponibilité")}</b><PresenceBar part="row" /><PresenceBar part="more" /></div></details></div>);
  useEffect(() => { const f = () => { const el = document.querySelector(".dlist"); if (el) { const r = el.getBoundingClientRect(); if (r.width) { const rs = document.documentElement.style; rs.setProperty("--dl-right", Math.round(r.right + 16) + "px"); const hd = document.querySelector(".dsearch") || document.querySelector(".brandbar"); rs.setProperty("--dl-top", Math.round((hd ? hd.getBoundingClientRect().bottom : 0) + 8) + "px"); const rg = document.querySelector(".right") as HTMLElement | null; const rr = rg && rg.offsetWidth ? rg.getBoundingClientRect().left : 0; rs.setProperty("--dl-redge", rr ? Math.round(window.innerWidth - rr + 16) + "px" : "20px"); } } }; f(); window.addEventListener("resize", f); const id = setTimeout(f, 300); return () => { window.removeEventListener("resize", f); clearTimeout(id); }; }, [sel]);
  if (!c) return (<div className="col"><h1>{t("Messages")}</h1>{list}</div>);
  const onceMsg = c.msgs.find((m) => m.id === openOnce);
  const fxOn = (s.settings[me]?.fx ?? true);
  const pinned = c.msgs.filter((m) => m.pinned && visible(m, me, now));
  return (<><div className="col dlist"><h1>{t("Messages")}</h1>{list}</div><div className="col chatfull dual" onDragOver={(e) => { if (e.dataTransfer?.types?.includes("Files")) e.preventDefault(); }} onDrop={async (e) => { const f = e.dataTransfer?.files?.[0]; if (!f || !f.type.startsWith("image/")) return; e.preventDefault(); try { actions.send(c.id, "", secs, await fileToDataUrl(f, 800), undefined, null, once, !wm); } catch { toast(t("Image illisible.")); } }}><div className="row"><button className="btn ghost sm" onClick={closeConv} aria-label={t("Retour")}><Ico n="back" s={16} /></button><PeerTitle cid={c.id} name={title(c)} /><CallButton convId={c.id} /></div>
    {pinned.length > 0 && (() => { const cur = pinned[pinIdx % pinned.length]; const goPin = () => { const el = document.getElementById("msg-" + cur.id); if (el) { el.scrollIntoView({ block: "center", behavior: "smooth" }); el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash"); } setPinIdx((i) => i + 1); }; return <div className="card small row" style={{ borderColor: "var(--brand)" }}><button type="button" className="grow ell" style={{ background: "none", border: 0, color: "inherit", textAlign: "left", padding: 0 }} onClick={goPin} aria-label={t("Aller au message épinglé")}>📌 {t("Épinglé")}{pinned.length > 1 ? " " + ((pinIdx % pinned.length) + 1) + "/" + pinned.length : ""} : {cur.text || (cur.audio ? micText(t("🎤 Message vocal")) : t("📷 Photo"))}</button><button type="button" className="btn ghost sm" onClick={goPin}>{t("Voir")}</button><button type="button" className="btn ghost sm" onClick={() => actions.pinMsg(c.id, cur.id)}>{t("Retirer")}</button></div>; })()}
    <div className="card msgs" role="log" aria-live="polite">{c.msgs.filter((m) => !(m.once ? (m.from === me ? !m.text && !m.img && !m.audio && !m.video : m.gone?.[me] !== undefined && !(play[m.id] && now < play[m.id] + onceMs(m))) : m.secs > 0 && (m.from === me ? c.memberIds.filter((x) => x !== me).every((x) => m.reads[x] !== undefined && now >= m.reads[x] + m.secs * 1000) : m.reads[me] !== undefined && now >= m.reads[me] + m.secs * 1000))).filter((m) => !q || m.text.toLowerCase().includes(q.toLowerCase())).map((m, i, arr) => { const mine = m.from === me; const pv = arr[i - 1]; const gap = !pv || m.at - pv.at > 1800000 || new Date(m.at).toDateString() !== new Date(pv.at).toDateString(); const lastMine = mine && i === arr.length - 1; const ok = visible(m, me, now); const left = m.secs && m.reads[me] !== undefined ? Math.max(0, Math.ceil((m.reads[me] + m.secs * 1000 - now) / 1000)) : 0; const from = userOf(s, m.from); const rp = m.replyTo ? c.msgs.find((x) => x.id === m.replyTo) : null;
      const isNw = nw.current.conv === c.id && nw.current.ids.has(m.id); const firstNw = isNw && !arr.slice(0, i).some((x) => nw.current.ids.has(x.id)); const nwCount = firstNw ? arr.filter((x) => nw.current.ids.has(x.id)).length : 0;
      return <Fragment key={m.id}>{firstNw && <div className="nwsep"><span>{nwCount > 1 ? nwCount + " nouveaux messages" : "Nouveau message"}</span></div>}{gap && <div className="muted small center" style={{ margin: "10px 0 4px", fontWeight: 600 }}>{sepLabel(m.at)}</div>}<div id={"msg-" + m.id} style={{ display: "flex", flexDirection: "column", alignItems: mine ? "flex-end" : "flex-start", borderRadius: 18, marginBottom: 2 }}>{!mine && c.groupId && <span className="muted small">{from?.name}</span>}
        {(m.once && !mine && !(play[m.id] && now < play[m.id] + onceMs(m))) ? (m.gone?.[me] !== undefined ? <div className="bubble muted">{m.audio ? t("🎧 Vocal écouté et disparu") : t("🔥 Message vu et disparu")}</div> : <button className="bubble" style={{ border: "1px dashed var(--warm)" }} onClick={() => { setPlay((p) => ({ ...p, [m.id]: Date.now() })); actions.closeOnce(c.id, m.id); }}>{m.audio ? t("🎧 Vocal à écouter une seule fois · toucher pour ouvrir") : t("🔥 Message à voir une seule fois · toucher pour ouvrir")}</button>) : (ok || (m.once && !mine)) ? <div className={"bubble rel" + (mine ? " me" : "") + (isNw ? " nw" : "")} {...lp(() => setMenu(m.id))}>{m.once && !mine && <OnceGuard conv={c.id} m={m} />}{rp && <div className="small" style={{ opacity: .75, borderLeft: "3px solid currentColor", paddingLeft: 6, marginBottom: 4 }}>{rp.text.slice(0, 60)}</div>}{(() => { const e = !mine ? (m.once ? (play[m.id] ? { start: play[m.id], total: onceMs(m), clear: 2500 } : null) : (m.secs > 0 && m.reads[me] !== undefined ? { start: m.reads[me], total: m.secs * 1000, clear: Math.min(Math.max(1500, m.secs * 350), m.secs * 600) } : null)) : null; const W = (kind: "photo" | "mask" | "burn", src: string | undefined, n: ReactNode) => e ? <Eph kind={kind} id={m.id} src={src} start={e.start} total={e.total} clear={e.clear}>{n}</Eph> : n; return <>{m.img && W("photo", m.img, <div style={{ maxWidth: 240 }}><WmImage src={m.img} label={userOf(s, me)?.name || ""} plain={!!m.nowm} alt={t("Photo")} style={{ borderRadius: 12 }} /></div>)}{m.video && W("burn", undefined, <video src={m.video} controls playsInline style={{ maxWidth: 240, borderRadius: 12, display: "block" }} />)}{m.audio && W("mask", undefined, <AudioWave src={m.audio} mine={mine} />)}{m.text && W("mask", undefined, <>{linkify(m.text)}</>)}</>; })()}{m.pinned && <span className="small" aria-label={t("Épinglé")}>{" "}📌</span>}{m.edited && <i className="small">{" "}{t("(modifié)")}</i>}{m.secs > 0 && !mine && <div className="small" style={{ opacity: .8 }}>{t("⏱ {left} s", { left })}</div>}{m.secs > 0 && mine && <div className="small" style={{ opacity: .8 }}>{t("⏱ éphémère {secs} s après lecture", { secs: m.secs })}</div>}{m.once && mine && <div className="small" style={{ opacity: .85 }}>{t("🔥 vue unique ·")}{" "}{Object.keys(m.gone || {}).length ? t("vu ✓") : "pas encore vu"}</div>}</div>
          : m.reads[me] === undefined ? <button className="bubble" style={{ border: "1px dashed var(--brand)" }} onClick={() => actions.openMsg(c.id, m.id)}>{t("🔒 Message éphémère · toucher pour lire ({secs} s)", { secs: m.secs })}</button> : <div className="bubble muted">{t("⌛ Message expiré")}</div>}
        {(m.img || m.video) && ok && <RxBar m={m} convId={c.id} me={me} />}
        {lastMine && <div className="muted small" style={{ display: "flex", gap: 6 }}>{Object.keys(m.reads).length === 0 ? t(" · ✓ envoyé").replace(/^ · /, "") : c.memberIds.filter((x) => x !== me).every((x) => m.reads[x] !== undefined) ? <><span style={{ color: "#22c55e", fontWeight: 800 }}>✓✓</span>{(m.audio ? t(" · ✓✓ écouté") : m.img || m.video ? t(" · ✓✓ vu") : t(" · ✓✓ lu")).replace(/^ · ✓✓/, "")} · {hm(Math.max(...Object.values(m.reads)))}</> : t(" · ✓ envoyé").replace(/^ · /, "")}</div>}
        </div></Fragment>; })}
      {!c.msgs.length && <p className="muted center">{t("Dites bonjour 👋")}</p>}<div ref={end} /></div>
    {menu && (() => { const m = c.msgs.find((x) => x.id === menu); if (!m) return null; const mine = m.from === me; const close = () => setMenu(null); return <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && close()}><div className="modal msgmenu" role="dialog" aria-modal="true" aria-label={t("Actions du message")}>
      <button type="button" className="bigact" onClick={() => { setRep(m); close(); }}>{t("↩︎ Répondre")}</button>
      <button type="button" className="bigact" onClick={() => { actions.pinMsg(c.id, m.id); close(); }}>{t("📌 Épingler")}</button>
      {mine && !!m.text && !m.img && !m.audio && <button type="button" className="bigact" onClick={() => { setEdit(m.id); setTxt(m.text); close(); }}>{t("✎ Modifier")}</button>}
      {mine ? <button type="button" className="bigact bad" onClick={() => { setDel(m.id); close(); }}>{t("🗑 Supprimer")}</button> : <button type="button" className="bigact bad" onClick={() => { actions.hideMsg(c.id, m.id); close(); }}>{t("🗑 Supprimer pour moi")}</button>}</div></div>; })()}
    {del && <ConfirmDel what={t("ce message")} onYes={() => actions.deleteMsg(c.id, del)} onClose={() => setDel(null)} />}
    {onceMsg && <OnceViewer conv={c.id} m={onceMsg} me={me} name={userOf(s, me)?.name || ""} onClose={() => setOpenOnce(null)} />}
    {edit && <div className="card small row" style={{ borderColor: "var(--brand)" }}><span className="grow ell">✎ {t("Vous modifiez ce message")}</span><button className="btn ghost sm" onClick={() => { setEdit(null); setTxt(""); }}>{t("Annuler")}</button></div>}
    {rep && <div className="card small row" style={{ borderColor: "var(--brand)" }}><span className="grow ell">↩︎ {t("Réponse à")} {userOf(s, rep.from)?.name} : {rep.text ? rep.text.slice(0, 50) : t("Message")}</span><button className="btn ghost sm" onClick={() => setRep(null)}><Ico n="x" s={14} /></button></div>}
    {dur && <div className="card col" style={{ gap: 10 }}>
      <div className="row"><b className="grow">{t("Durée du message")}</b><button type="button" className="btn ghost sm" onClick={() => setDur(false)} aria-label={t("Fermer les options")}>✕</button></div>
      <div className="row wrap" style={{ gap: 6 }}>{[["p", t("Normal")], ["o", t("Éphémère")], ["10", t("⏱ 10 s")], ["60", t("⏱ 1 min")]].map(([v, l]) => { const on = v === "p" ? !once && secs === 0 : v === "o" ? once : !once && secs === Number(v); return <button type="button" key={v} className={"chip" + (on ? " on" : "")} onClick={() => { setOnce(v === "o"); setSecs(v === "p" || v === "o" ? 0 : Number(v)); setDur(false); }}>{l}</button>; })}</div>
    </div>}
    {opt && <div className="card col" style={{ gap: 10 }}>
      <div className="row"><b className="grow">{t("Pièces jointes")}</b><button type="button" className="btn ghost sm" onClick={() => setOpt(false)} aria-label={t("Fermer les options")}>✕</button></div>
      <div className="row wrap" style={{ gap: 6 }}><button type="button" className="chip" onClick={() => { img.current?.click(); }}>{t("📷 Envoyer une photo")}</button><button type="button" className="chip" onClick={() => { setCam(true); setOpt(false); }}>{t("🤳 Selfie")}</button><button type="button" className={"chip" + (wm ? " on" : "")} onClick={() => setWm(!wm)} aria-pressed={wm}>{t("🛡 Filigrane")}{" "}{wm ? t("activé") : t("retiré")}</button></div>
    </div>}
    {cam && <Camera max={30} onClose={() => setCam(false)} onVideo={(u) => { actions.send(c.id, "", secs, null, undefined, null, once, false, u); soundEnd(); setCam(false); }} onPhoto={(u) => { actions.send(c.id, "", secs, u, undefined, null, once, !wm); soundEnd(); setCam(false); }} />}
    {emo && <div className="empanel"><div className="row" style={{ gap: 6, marginBottom: 8 }}><button type="button" className={"chip grow" + (emoTab === "e" ? " on" : "")} onClick={() => setEmoTab("e")}>{t("😀 Emojis")}</button><button type="button" className={"chip grow" + (emoTab === "f" ? " on" : "")} onClick={() => setEmoTab("f")}>{t("✨ Effets")}</button><button type="button" className="btn ghost sm" onClick={() => setEmo(false)} aria-label={t("Fermer les emojis")}>✕</button></div>
      {emoTab === "e" ? <EmojiGrid onPick={(e) => setTxt((tx) => tx + e)} /> : <FxGrid convId={c.id} onSent={() => setEmo(false)} />}</div>}
    <form className="row chatform" onSubmit={(e) => { e.preventDefault(); if (txt.trim()) sendTxt(); }}>
      <input ref={img} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f && c) { try { actions.send(c.id, "", secs, await fileToDataUrl(f, 800), undefined, null, once, !wm); } catch { toast(t("Image illisible.")); } } e.target.value = ""; }} />
      <button type="button" className={"btn ghost sm" + (opt ? " on" : "")} onClick={() => { setOpt(!opt); setDur(false); setEmo(false); }} aria-label={t("Pièces jointes")} aria-expanded={opt}>＋</button>
      <div className={"pillin grow" + (txt.length > 28 || txt.includes("\n") ? " multi" : "")}><button type="button" className={"pilleft" + (emo ? " on" : "")} onClick={() => { setEmo(!emo); setOpt(false); setDur(false); }} aria-label={t("Emojis et effets")} aria-expanded={emo}><Ico n="smile" s={20} /></button>
        <GrowText className="pillfield" placeholder={edit ? t("Modifier le message…") : t("Votre message…")} value={txt} onFocus={() => { setEmo(false); setOpt(false); setDur(false); }} onChange={(v) => { if (c) typingPing(c.id); if (!txt && v && !edit) { try { soundStart(); } catch { /* son ignoré */ } } setTxt(v); }} onSend={sendTxt} label={t("Message")} />
        <button type="button" className="pilltag" onClick={() => { setDur(!dur); setOpt(false); setEmo(false); }} aria-label={t("Durée du message")} aria-expanded={dur}>{once ? t("Éphémère") : secs > 0 ? "⏱ " + (secs >= 60 ? secs / 60 + " min" : secs + " s") : t("Normal")}</button></div>
      {txt.trim() ? <SendBig /> : <MicBtn max={600} onDone={(u) => actions.send(c.id, "", secs, null, undefined, u, once)} />}</form></div></>);
}

// ───────── Jeux : 12 jeux (cartes, plateau, mer) contre l'ordinateur ; Morpion aussi avec un ami
import { MorpionBot, MemoryGame } from "./Solo";
import { GameLogo, GAME_KEYS } from "./games/logos";
import { Bataille } from "./games/Bataille";
import { Aligne4 } from "./games/Aligne4";
import { Dames } from "./games/Dames";
import { Navale } from "./games/Navale";
import { Dominos } from "./games/Dominos";
import { Pouilleux } from "./games/Pouilleux";
import { Huit } from "./games/Huit";
import { Rami } from "./games/Rami";
import { Belote } from "./games/Belote";
import { Tarot } from "./games/Tarot";
import { Noyau } from "./games/Noyau";
import { Prisme } from "./games/Prisme";
export function Games() {
  const s = useStore((x) => x); const me = s.me; const [tab, setTab] = useState(""); const friends = (s.social.friends[me] || []).map((i) => userOf(s, i)!).filter(Boolean);
  const games = s.games.filter((g) => g.xId === me || g.oId === me);
  const board = (g: (typeof games)[0]) => { const mine = (g.turn === "X" ? g.xId : g.oId) === me; const w = g.winner; const nm = (id: string) => userOf(s, id)?.name;
    return <div key={g.id} className="card col" style={{ alignItems: "center" }}><div className="row" style={{ gap: 14, alignItems: "flex-start", justifyContent: "center" }}><div className="center col" style={{ alignItems: "center", gap: 2 }}><Avatar u={userOf(s, g.xId)!} s={52} /><small>{g.xId === me ? t("Toi") : nm(g.xId)} · ✕</small></div><span className="muted" style={{ alignSelf: "center" }}>{t("contre")}</span><div className="center col" style={{ alignItems: "center", gap: 2 }}><Avatar u={userOf(s, g.oId)!} s={52} /><small>{g.oId === me ? t("Toi") : nm(g.oId)} · ◯</small></div></div>
      <div className="ttt">{g.board.map((c, i) => <button key={i} onClick={() => actions.play(g.id, i)} disabled={!!c || !!w || !mine} aria-label={t("Case {v1}", { v1: (i + 1) })} style={{ color: c === "X" ? "var(--brand2)" : "var(--warm)" }}>{c === "X" ? "✕" : c === "O" ? "◯" : ""}</button>)}</div>
      <div className={"gstatus" + (w ? "" : " muted")}>{w ? (w === "draw" ? t("Match nul 🤝") : t("🏆 {name} a gagné !", { name: nm(w === "X" ? g.xId : g.oId) })) : mine ? t("C'est votre tour") : t("Au tour de {name} (changez de membre dans Paramètres pour jouer à sa place en démo)", { name: nm(g.turn === "X" ? g.xId : g.oId) })}</div>{w && <button className="btn ghost" onClick={() => actions.newGame(g.xId === me ? g.oId : g.xId)}>{t("Nouvelle partie")}</button>}</div>; };
  const gt: Record<string, string> = { prisme: t("Prisme"), noyau: t("Noyau"), belote: t("Belote"), rami: t("Rami"), tarot: t("Tarot"), bataille: t("Bataille"), pouilleux: t("Pouilleux"), huit: t("8 américain"), aligne4: t("Aligne 4"), dames: t("Dames"), navale: t("Bataille navale"), morpion: t("Morpion"), dominos: t("Dominos"), memory: t("Memory") };
  const sub: Record<string, string> = { prisme: t("Aligne, combine, explose"), noyau: t("Un tap, un rythme"), belote: t("4 joueurs · atout"), rami: t("Suites et brelans"), tarot: t("Prises, bouts"), bataille: t("Le plus fort gagne"), pouilleux: t("Évite le valet"), huit: t("Pose, pioche, 8 !"), aligne4: t("4 jetons alignés"), dames: t("Prends tous les pions"), navale: t("Coule la flotte"), morpion: t("Avec un ami ou seul"), dominos: t("Pose bout à bout"), memory: t("Trouve les paires") };
  const ready: Record<string, ReactNode> = { prisme: <Prisme />, noyau: <Noyau />, belote: <Belote />, rami: <Rami />, tarot: <Tarot />, huit: <Huit />, bataille: <Bataille />, aligne4: <Aligne4 />, dames: <Dames />, navale: <Navale />, dominos: <Dominos />, pouilleux: <Pouilleux />, memory: <MemoryGame /> };
  const [mode, setMode] = useState<"" | "ami" | "bot">("");
  const back = () => { if (tab === "morpion" && mode) setMode(""); else { setTab(""); setMode(""); } };
  useEffect(() => { const f = () => { setTab(""); setMode(""); }; window.addEventListener("notiif-gameback", f); return () => window.removeEventListener("notiif-gameback", f); }, []);
  const felted = ["belote", "rami", "tarot", "bataille", "pouilleux", "huit"].includes(tab);
  return (<div className="col">
    {tab && !felted ? <div className="row" style={{ gap: 8 }}><button className="btn ghost sm" onClick={back} aria-label={t("Retour")}><Ico n="back" s={18} /></button><h1 className="grow" style={{ margin: 0 }}>{gt[tab]}</h1></div> : !tab ? <h1>{t("Jeux")}</h1> : null}
    {!tab && <><div className="gtotal"><div className="grow"><div className="muted small">{t("Ton total")}</div><b>{s.scores[me] || 0} {t("points")}</b></div><Ico n="user" s={24} /></div>
      <div className="ggrid">{GAME_KEYS.map((k) => <button key={k} className="gcard" onClick={() => setTab(k)}><GameLogo k={k} size={76} /><b>{gt[k]}</b><span className="muted small">{sub[k]}{ready[k] ? "" : " · " + t("Bientôt")}</span></button>)}</div>
      <div className="muted small center" style={{ textAlign: "center" }}>{t("Touche un jeu pour jouer.")}</div></>}
    {tab && ready[tab]}
    {tab && !ready[tab] && tab !== "morpion" && <div className="card col center" style={{ alignItems: "center", gap: 8 }}><GameLogo k={tab} size={96} /><b>{t("Ce jeu arrive très bientôt.")}</b></div>}
    {tab === "morpion" && !mode && <div className="card col" style={{ gap: 8 }}><button className="btn" onClick={() => setMode("bot")}>{t("Seul contre l'ordinateur")}</button><button className="btn ghost" onClick={() => setMode("ami")}>{t("Avec un ami")}</button></div>}
    {tab === "morpion" && mode === "bot" && <MorpionBot />}
    {tab === "morpion" && mode === "ami" && <><div className="card col"><b>{t("Inviter un ami")}</b><div className="tabs" style={{ flexWrap: "wrap" }}>{friends.map((f) => <button key={f.id} className="chip" onClick={() => { if (areFriends(s.social, me, f.id)) { actions.newGame(f.id); toast(t("Partie lancée avec {name}.", { name: f.name })); } }}>{f.name}</button>)}</div></div>{games.map(board)}{!games.length && <p className="muted">{t("Aucune partie. Invitez un ami ci-dessus.")}</p>}</>}
  </div>);
}

export function PhotoView({ id, onClose }: { id: string; onClose: () => void }) {
  const p = useStore((x) => x.posts.find((y) => y.id === id)); const me = useStore((x) => x.me); const users = useStore((x) => x.users);
  const hidden = useCaptureGuard(() => { actions.suspectCapture(id); toast(t("Capture bloquée : l'auteur sera prévenu.")); }, true);
  useEffect(() => { const f = () => onClose(); window.addEventListener("popstate", f); return () => window.removeEventListener("popstate", f); }, []);
  const close = () => { if (history.state?.photo) history.back(); else onClose(); };
  if (!p || (!p.img && !p.video)) return null; const u = users.find((x) => x.id === p.authorId); const mine = p.authorId === me; const my = p.reactions[me];
  return createPortal(<div className="detail" role="dialog" aria-label={t("Photo")}><div className="dhead"><button className="btn ghost sm" onClick={close} aria-label={t("Retour")} style={{ minWidth: 44 }}><Ico n="back" s={18} /></button><Avatar u={u} s={34} /><b className="grow ell">{u?.name}</b>{mine && <button className="btn danger sm" onClick={() => { if (confirm(t("Supprimer partout, y compris chez ceux qui l'ont reçue ?"))) { actions.deletePost(id); close(); } }}>{t("Supprimer")}</button>}</div>
    <div className={"dbody protected" + (hidden ? " blur" : "")} style={{ textAlign: "center" }}>{p.video ? <VideoWm src={p.video} label={users.find((x) => x.id === me)?.name || ""} /> : <WmImage src={p.img!} label={users.find((x) => x.id === me)?.name || ""} alt={p.text || t("Photo")} style={{ borderRadius: 18 }} />}{p.text && <p>{p.text}</p>}
      <div className="row wrap" style={{ justifyContent: "center", gap: 8 }}>{EMOJIS.map((e) => <button key={e} className={"react" + (my === e ? " on" : "")} onClick={() => actions.react(id, e)} aria-label={t("Réagir {e}", { e })}>{e}</button>)}</div>
      <p className="muted small">{t("🔒 Photo protégée : filigrane à votre nom, captures d'écran bloquées dans l'application Android, partage seulement avec l'accord de l'auteur.")}</p></div></div>, document.body);
}
export function Soon({ title, icon, why }: { title: string; icon: string; why: string }) {
  return <div className="col"><h1>{title}</h1><div className="card center col" style={{ alignItems: "center", padding: 34 }}><div style={{ fontSize: "3rem" }}>{icon}</div><h3>{t("Bientôt disponible")}</h3><p className="muted" style={{ maxWidth: 420 }}>{why}</p></div></div>;
}
