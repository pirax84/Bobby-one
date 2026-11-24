// Fait le lien entre le coffre-fort chiffré (lib/secure.ts) et l'état de l'application.
// Tant que le coffre est fermé, aucune donnée sensible n'est en mémoire.
import { useS } from "./store";
import * as sec from "./secure";
import { EMPTY_VAULT, type Vault } from "./vault";

const FIELDS = ["vault", "quarantine", "signatures", "records", "templates", "attachments"] as const;
type Data = Pick<ReturnType<typeof useS.getState>, (typeof FIELDS)[number]>;
const EMPTY: Data = { vault: EMPTY_VAULT, quarantine: [], signatures: [], records: [], templates: [], attachments: [] };
let timer: ReturnType<typeof setTimeout> | null = null; let subscribed = false;

const pick = (s: any): Data => Object.fromEntries(FIELDS.map((f) => [f, s[f]])) as Data;
const mergeVault = (a: Vault, b: Partial<Vault>): Vault => ({ PERSONAL: { ...a.PERSONAL, ...(b.PERSONAL || {}) }, PROFESSIONAL: { ...a.PROFESSIONAL, ...(b.PROFESSIONAL || {}) } });

export async function saveNow() { if (timer) { clearTimeout(timer); timer = null; } if (!sec.isUnlocked()) return; await sec.saveJSON("data", pick(useS.getState())); }

/** À appeler juste après l'ouverture du coffre : charge les données (et récupère l'ancien contenu en clair, puis l'efface). */
export async function afterUnlock() {
  const saved = await sec.loadJSON<Data | null>("data", null);
  let d: Data = { ...EMPTY, ...(saved || {}) }; d.vault = mergeVault(EMPTY_VAULT, d.vault || {});
  let legacy: any = null; try { legacy = JSON.parse(localStorage.getItem("bobby-one-legacy") || "null"); } catch {}
  if (legacy) { if (legacy.vault) d.vault = mergeVault(d.vault, legacy.vault); if (Array.isArray(legacy.quarantine)) d.quarantine = [...legacy.quarantine, ...d.quarantine]; }
  useS.setState({ ...d, unlocked: true });
  await saveNow(); if (legacy) localStorage.removeItem("bobby-one-legacy");
  if (!subscribed) {
    subscribed = true;
    useS.subscribe((s, p) => { if (s.unlocked && FIELDS.some((f) => (s as any)[f] !== (p as any)[f])) { if (timer) clearTimeout(timer); timer = setTimeout(() => { saveNow().catch(() => {}); }, 120); } });
    // Si l'application se ferme juste après une modification, on enregistre tout de suite.
    const flush = () => { if (timer) saveNow().catch(() => {}); };
    window.addEventListener("pagehide", flush); document.addEventListener("visibilitychange", () => { if (document.hidden) flush(); });
  }
}

/** Ferme le coffre : enregistre ce qui est en cours, oublie la clé et vide la mémoire. */
export async function lockNow() { try { await saveNow(); } catch {} sec.lock(); useS.setState({ ...EMPTY, unlocked: false }); }

/** Efface tout le coffre-fort (code oublié). */
export async function resetVault() { await sec.wipeSecure(); try { localStorage.removeItem("bobby-one-legacy"); localStorage.removeItem("bobby-pin-fails"); } catch {} useS.setState({ ...EMPTY, unlocked: false }); }
