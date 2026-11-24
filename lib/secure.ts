// Coffre-fort chiffré de Bobby One (AES-256-GCM), stocké dans le téléphone (IndexedDB).
// - Une clé de données aléatoire chiffre tout ; elle est elle-même enfermée par le code PIN
//   (PBKDF2-SHA-256, 310 000 tours) et, si le téléphone le permet, par l'empreinte (WebAuthn « PRF »).
// - Sans le code (ou l'empreinte), personne ne peut lire le contenu, pas même Bobby.
const DB = "bobby-secure"; const ST = "kv"; const ITER = 310_000;
const enc = new TextEncoder(); const dec = new TextDecoder();
type Bytes = Uint8Array<ArrayBuffer>;
const u8 = (x: ArrayBuffer | ArrayLike<number>): Bytes => new Uint8Array(x as ArrayBuffer) as Bytes;
const b64 = (b: ArrayBuffer | Uint8Array) => { const u = b instanceof Uint8Array ? b : new Uint8Array(b); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s: string): Bytes => u8(Array.from(atob(s), (c) => c.charCodeAt(0)));
const rnd = (n: number): Bytes => crypto.getRandomValues(u8(new ArrayBuffer(n)));

/* ---------- petite base locale ---------- */
function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(ST); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
async function op<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const d = await db(); return new Promise((res, rej) => { const tx = d.transaction(ST, mode); const r = f(tx.objectStore(ST)); r.onsuccess = () => res(r.result as T); r.onerror = () => rej(r.error); });
}
export const idbGet = <T = any>(k: string) => op<T | undefined>("readonly", (s) => s.get(k));
export const idbSet = (k: string, v: any) => op<void>("readwrite", (s) => s.put(v, k));
export const idbDel = (k: string) => op<void>("readwrite", (s) => s.delete(k));
export const idbKeys = () => op<IDBValidKey[]>("readonly", (s) => s.getAllKeys());
export async function wipeSecure() { try { (await db()).close(); } catch {} await new Promise<void>((r) => { const q = indexedDB.deleteDatabase(DB); q.onsuccess = q.onerror = q.onblocked = () => r(); }); key = null; }

/* ---------- clés ---------- */
interface Meta { v: 1; salt: string; iter: number; iv: string; wrapped: string; bio?: { cred: string; salt: string; iv: string; wrapped: string } }
let key: CryptoKey | null = null;
export const isUnlocked = () => !!key;
export const lock = () => { key = null; };
export const hasPin = async () => !!(await idbGet<Meta>("meta"));

async function pinKey(pin: string, salt: Bytes, iter: number) {
  const base = await crypto.subtle.importKey("raw", u8(enc.encode(pin)), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, base, { name: "AES-GCM", length: 256 }, false, ["wrapKey", "unwrapKey"]);
}
const wrap = async (k: CryptoKey, w: CryptoKey) => { const iv = rnd(12); const out = await crypto.subtle.wrapKey("raw", k, w, { name: "AES-GCM", iv }); return { iv: b64(iv), wrapped: b64(out) }; };
const unwrap = (wrapped: string, iv: string, w: CryptoKey) => crypto.subtle.unwrapKey("raw", unb64(wrapped), w, { name: "AES-GCM", iv: unb64(iv) }, { name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);

/** Premier réglage : crée la clé de données et l'enferme avec le code PIN. */
export async function setupPin(pin: string) {
  const dk = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  const salt = rnd(16); const w = await wrap(dk, await pinKey(pin, salt, ITER));
  await idbSet("meta", { v: 1, salt: b64(salt), iter: ITER, ...w } as Meta); key = dk;
}

/** Ouvre le coffre-fort avec le code. Renvoie false si le code est faux. */
export async function unlockPin(pin: string): Promise<boolean> {
  const m = await idbGet<Meta>("meta"); if (!m) return false;
  try { key = await unwrap(m.wrapped, m.iv, await pinKey(pin, unb64(m.salt), m.iter)); return true; } catch { return false; }
}

/** Change le code (le coffre-fort doit être ouvert). */
export async function changePin(pin: string) {
  if (!key) throw new Error("locked"); const m = (await idbGet<Meta>("meta"))!; const salt = rnd(16);
  await idbSet("meta", { ...m, salt: b64(salt), iter: ITER, ...(await wrap(key, await pinKey(pin, salt, ITER))) });
}

/* ---------- empreinte / visage (WebAuthn PRF) ---------- */
export async function bioAvailable(): Promise<boolean> {
  try { return !!(window.PublicKeyCredential && await (PublicKeyCredential as any).isUserVerifyingPlatformAuthenticatorAvailable()); } catch { return false; }
}
export const bioEnabled = async () => !!(await idbGet<Meta>("meta"))?.bio;
async function prfKey(secret: ArrayBuffer) {
  const base = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: u8(enc.encode("bobby-one-prf")), info: u8(enc.encode("vault")) }, base, { name: "AES-GCM", length: 256 }, false, ["wrapKey", "unwrapKey"]);
}
async function prfEval(cred: Bytes, salt: Bytes): Promise<ArrayBuffer | null> {
  const a: any = await navigator.credentials.get({ publicKey: { challenge: rnd(32), allowCredentials: [{ type: "public-key", id: cred }], userVerification: "required", timeout: 60000, extensions: { prf: { eval: { first: salt } } } as any } });
  return a?.getClientExtensionResults?.()?.prf?.results?.first || null;
}
/** Active l'empreinte. Renvoie un message d'erreur simple, ou "" si tout va bien. */
export async function enableBio(): Promise<string> {
  if (!key) return "Ouvrez d'abord le coffre-fort.";
  if (!(await bioAvailable())) return "Ce téléphone ou ce navigateur ne permet pas d'utiliser l'empreinte pour Bobby.";
  try {
    const c: any = await navigator.credentials.create({ publicKey: {
      challenge: rnd(32), rp: { name: "Bobby One", id: location.hostname }, user: { id: rnd(16), name: "coffre-fort", displayName: "Coffre-fort Bobby One" },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "preferred" }, timeout: 60000,
      extensions: { prf: {} } as any } });
    if (!c?.getClientExtensionResults?.()?.prf?.enabled) return "Ce téléphone ne permet pas encore d'utiliser l'empreinte pour protéger le coffre-fort. Votre code reste actif.";
    const cred = u8(c.rawId); const salt = rnd(32); const secret = await prfEval(cred, salt);
    if (!secret) return "L'empreinte n'a pas pu être enregistrée. Votre code reste actif.";
    const m = (await idbGet<Meta>("meta"))!; const w = await wrap(key, await prfKey(secret));
    await idbSet("meta", { ...m, bio: { cred: b64(cred), salt: b64(salt), ...w } }); return "";
  } catch (e: any) { return e?.name === "NotAllowedError" ? "Opération annulée." : "L'empreinte n'a pas pu être enregistrée. Votre code reste actif."; }
}
export async function disableBio() { const m = await idbGet<Meta>("meta"); if (m) { delete m.bio; await idbSet("meta", m); } }
export async function unlockBio(): Promise<boolean> {
  const m = await idbGet<Meta>("meta"); if (!m?.bio) return false;
  try { const s = await prfEval(unb64(m.bio.cred), unb64(m.bio.salt)); if (!s) return false; key = await unwrap(m.bio.wrapped, m.bio.iv, await prfKey(s)); return true; } catch { return false; }
}

/* ---------- chiffrement des données ---------- */
async function seal(data: Bytes, k: CryptoKey) { const iv = rnd(12); return { iv: b64(iv), ct: u8(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, data)) }; }
async function open_(box: { iv: string; ct: Bytes | ArrayBuffer }, k: CryptoKey) { return u8(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(box.iv) }, k, box.ct)); }

export async function saveJSON(name: string, value: unknown) { if (!key) throw new Error("locked"); await idbSet("j:" + name, await seal(u8(enc.encode(JSON.stringify(value))), key)); }
export async function loadJSON<T>(name: string, fallback: T): Promise<T> {
  if (!key) throw new Error("locked"); const box = await idbGet<{ iv: string; ct: Bytes }>("j:" + name); if (!box) return fallback;
  return JSON.parse(dec.decode(await open_(box, key))) as T;
}
export async function saveBlob(id: string, bytes: Uint8Array) { if (!key) throw new Error("locked"); await idbSet("b:" + id, await seal(u8(bytes), key)); }
export async function loadBlob(id: string): Promise<Uint8Array | null> { if (!key) throw new Error("locked"); const box = await idbGet<{ iv: string; ct: Bytes }>("b:" + id); return box ? open_(box, key) : null; }
export const dropBlob = (id: string) => idbDel("b:" + id);

/* ---------- sauvegarde protégée par mot de passe (fichier .bobby) ---------- */
async function passKey(pw: string, salt: Bytes) {
  const base = await crypto.subtle.importKey("raw", u8(enc.encode(pw)), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ITER }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
/** Fabrique un fichier de sauvegarde avec tout le contenu (données + fichiers), chiffré par un mot de passe. */
export async function makeBackup(password: string): Promise<Blob> {
  if (!key) throw new Error("locked"); const all: Record<string, string> = {};
  for (const k of await idbKeys()) { const s = String(k); if (s.startsWith("j:") || s.startsWith("b:")) { const box = await idbGet(s); all[s] = b64(await open_(box, key)); } }
  const salt = rnd(16); const box = await seal(u8(enc.encode(JSON.stringify(all))), await passKey(password, salt));
  return new Blob([JSON.stringify({ format: "bobby-one-backup", v: 1, iter: ITER, salt: b64(salt), iv: box.iv, ct: b64(box.ct) })], { type: "application/octet-stream" });
}
/** Restaure une sauvegarde dans le coffre-fort ouvert. Renvoie false si le mot de passe est faux. */
export async function restoreBackup(file: File, password: string): Promise<boolean> {
  if (!key) throw new Error("locked");
  const j = JSON.parse(await file.text()); if (j.format !== "bobby-one-backup") throw new Error("format");
  let raw: Uint8Array; try { raw = await open_({ iv: j.iv, ct: unb64(j.ct) }, await passKey(password, unb64(j.salt))); } catch { return false; }
  const all = JSON.parse(dec.decode(raw)) as Record<string, string>;
  for (const [k, v] of Object.entries(all)) await idbSet(k, await seal(unb64(v), key));
  return true;
}

/* ---------- protection contre les essais au hasard ---------- */
export function waitBeforeTry(): number {
  try { const f = JSON.parse(localStorage.getItem("bobby-pin-fails") || "{}"); if ((f.n || 0) < 5) return 0; const ms = 30000 * 2 ** Math.min(6, f.n - 5); return Math.max(0, f.at + ms - Date.now()); } catch { return 0; }
}
export function recordTry(ok: boolean) {
  try { if (ok) localStorage.removeItem("bobby-pin-fails"); else { const f = JSON.parse(localStorage.getItem("bobby-pin-fails") || "{}"); localStorage.setItem("bobby-pin-fails", JSON.stringify({ n: (f.n || 0) + 1, at: Date.now() })); } } catch {}
}
