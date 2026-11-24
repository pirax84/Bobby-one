import { create } from "zustand";
import { persist } from "zustand/middleware";
import { EMPTY_VAULT, type ProfileKind, type Vault } from "./vault";
import type { SenderRule } from "./senders";

// Anciennes versions : le coffre-fort et la quarantaine étaient enregistrés en clair.
// On les met de côté (sans les perdre) jusqu'à la création du code, puis ils sont chiffrés et effacés.
if (typeof window !== "undefined") {
  try {
    const raw = localStorage.getItem("bobby-one"); const j = raw ? JSON.parse(raw) : null;
    if (j?.state && (j.state.vault || j.state.quarantine)) {
      localStorage.setItem("bobby-one-legacy", JSON.stringify({ vault: j.state.vault, quarantine: j.state.quarantine }));
      delete j.state.vault; delete j.state.quarantine; localStorage.setItem("bobby-one", JSON.stringify(j));
    }
  } catch {}
}
export type View = "home" | "chat" | "text" | "web" | "image" | "qr" | "calls" | "threats" | "family" | "community" | "settings" | "docs" | "vault" | "senders" | "sign" | "mydocs" | "files";
export interface Settings { lang: string; notif: boolean; privacy: boolean; theme: "dark" | "light"; security: "Standard" | "Renforcé" | "Maximum"; voice?: boolean; voiceName?: string; deep?: boolean; pitch?: number; rate?: number; country?: string; ghost?: boolean; micOn?: boolean; flash?: boolean; geoOn?: boolean; }
export interface Scan { id: number; kind: "text" | "web" | "image" | "qr" | "call"; label: string; score: number; level: string; at: number; }
export interface Sig { id: string; profile: ProfileKind; kind: "signature" | "paraphe" | "tampon"; name: string; png: string; at: number; }
export interface Box { id: string; page: number; x: number; y: number; size: number; text: string; key: string | null; label: string; kind: "text" | "sig" | "check"; w?: number; h?: number; sigId?: string; formName?: string; checked?: boolean; ocr?: boolean; }
export interface DocRecord { id: string; title: string; profile: ProfileKind; at: number; blobId: string; size: number; }
export interface Template { id: string; name: string; profile: ProfileKind; kind: "pdf" | "image" | "text"; sourceBlobId: string; sourceName: string; sourceMime: string; boxes: Box[]; text?: string; at: number; }
export interface Attachment { id: string; profile: ProfileKind; type: string; name: string; mime: string; size: number; blobId: string; at: number; }
export interface QItem { id: number; name: string; sender: string; at: number; reasons: string[]; excerpt: string; }
export interface Toast { id: number; text: string; tone: "ok" | "warn" | "bad" | "info"; }
interface S {
  view: View; go: (v: View) => void; onboarded: boolean; setup: boolean; finish: () => void; emergency: string; setEmergency: (x: string) => void;
  protectedToday: number; blocked: number; bump: (bad: boolean) => void;
  settings: Settings; set: (p: Partial<Settings>) => void;
  reported: string[]; report: (x: string) => void;
  pending: string | null; ask: (t: string) => void;
  incoming: string | null; setIncoming: (x: string | null) => void;
  history: Scan[]; addScan: (s: Omit<Scan, "id" | "at">) => void; clearHistory: () => void;
  blockedNums: string[]; setBlockedNums: (b: string[]) => void;
  contacts: { n: string; t: string[] }[]; setContacts: (c: { n: string; t: string[] }[]) => void;
  sharedFile: File | null; setSharedFile: (f: File | null) => void;
  flashing: { level: string; score: number; id: number } | null; setFlashing: (f: { level: string; score: number } | null) => void;
  toast: Toast | null; notify: (text: string, tone?: Toast["tone"]) => void;
  vault: Vault; setField: (p: ProfileKind, k: string, v: string) => void;
  profile: ProfileKind; setProfile: (p: ProfileKind) => void;
  blockedSenders: SenderRule[]; addSender: (r: SenderRule) => void; removeSender: (v: string) => void;
  quarantine: QItem[]; toQuarantine: (q: Omit<QItem, "id" | "at">) => void; dropQuarantine: (id: number) => void;
  unlocked: boolean; setUnlocked: (u: boolean) => void;
  signatures: Sig[]; setSignatures: (s: Sig[]) => void;
  records: DocRecord[]; setRecords: (r: DocRecord[]) => void;
  templates: Template[]; setTemplates: (t: Template[]) => void;
  attachments: Attachment[]; setAttachments: (a: Attachment[]) => void;
  autoLock: number; setAutoLock: (m: number) => void;
}
let tid = 1;
export const useS = create<S>()(persist((set) => ({
  view: "home", go: (view) => set({ view: view === "qr" ? "image" : view }), onboarded: false, setup: false, finish: () => set({ onboarded: true, setup: true }), emergency: "", setEmergency: (emergency) => set({ emergency }),
  protectedToday: 0, blocked: 0, bump: (bad) => set((s) => ({ protectedToday: s.protectedToday + 1, blocked: s.blocked + (bad ? 1 : 0) })),
  settings: { lang: "Français", notif: true, privacy: true, theme: "dark", security: "Renforcé", voice: false, deep: true, pitch: 0.75, rate: 0.92 }, set: (p) => set((s) => ({ settings: { ...s.settings, ...p } })),
  pending: null, ask: (t) => set({ view: "chat", pending: t }),
  incoming: null, setIncoming: (incoming) => set({ incoming }),
  reported: [], report: (x) => set((s) => ({ reported: [x, ...s.reported] })),
  history: [], addScan: (x) => set((s) => ({ history: [{ ...x, id: Date.now() + Math.random(), at: Date.now() }, ...s.history].slice(0, 12) })), clearHistory: () => set({ history: [] }),
  blockedNums: [], setBlockedNums: (blockedNums) => set({ blockedNums }),
  contacts: [], setContacts: (contacts) => set({ contacts }),
  sharedFile: null, setSharedFile: (sharedFile) => set({ sharedFile }),
  flashing: null, setFlashing: (f) => set({ flashing: f ? { ...f, id: Date.now() } : null }),
  vault: EMPTY_VAULT, setField: (p, k, v) => set((s) => ({ vault: { ...s.vault, [p]: { ...s.vault[p], [k]: v } } })),
  profile: "PERSONAL", setProfile: (profile) => set({ profile }),
  blockedSenders: [], addSender: (r) => set((s) => ({ blockedSenders: [r, ...s.blockedSenders.filter((x) => x.v !== r.v)] })), removeSender: (v) => set((s) => ({ blockedSenders: s.blockedSenders.filter((x) => x.v !== v) })),
  quarantine: [], toQuarantine: (q) => set((s) => ({ quarantine: [{ ...q, id: Date.now() + Math.random(), at: Date.now() }, ...s.quarantine].slice(0, 50) })), dropQuarantine: (id) => set((s) => ({ quarantine: s.quarantine.filter((x) => x.id !== id) })),
  unlocked: false, setUnlocked: (unlocked) => set({ unlocked }),
  signatures: [], setSignatures: (signatures) => set({ signatures }),
  records: [], setRecords: (records) => set({ records }),
  templates: [], setTemplates: (templates) => set({ templates }),
  attachments: [], setAttachments: (attachments) => set({ attachments }),
  autoLock: 5, setAutoLock: (autoLock) => set({ autoLock }),
  toast: null, notify: (text, tone = "ok") => { const id = tid++; set({ toast: { id, text, tone } }); setTimeout(() => set((s) => (s.toast?.id === id ? { toast: null } : s)), 3800); },
}), { name: "bobby-one", version: 4, migrate: (st: any, v: number) => { let o = st; if (v < 2) o = { ...o, protectedToday: 0, blocked: 0, history: [] }; if (v < 3) o = { ...o, settings: { ...o.settings, voice: false } }; if (v < 4) o = { ...o, settings: { ...o.settings, voiceName: "", pitch: 0.75 } }; return o; }, partialize: (s) => ({ setup: s.setup, emergency: s.emergency, blockedNums: s.blockedNums, contacts: s.contacts, onboarded: s.onboarded, settings: s.settings, reported: s.reported, protectedToday: s.protectedToday, blocked: s.blocked, history: s.history, profile: s.profile, blockedSenders: s.blockedSenders, autoLock: s.autoLock }) }));
