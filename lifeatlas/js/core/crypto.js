// Encryption and key management. Only Web Crypto primitives; nothing home-made.
//
//   master password --PBKDF2-SHA-256--> KEK --AES-256-GCM--> wraps a random DEK
//   DEK --AES-256-GCM, fresh 96-bit nonce per write--> every record
//
// The password, the KEK and the raw DEK are never written anywhere.
const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });

export const FORMAT = 1;
export const KDF_ITERATIONS = 600_000;
// Bounds on values read from a file or storage: no downgrade, no endless loop.
const MIN_ITERATIONS = 600_000;
const MAX_ITERATIONS = 5_000_000;
const PAD = 1024;

export class WrongPassword extends Error { constructor() { super('That password did not unlock the vault.'); this.name = 'WrongPassword'; } }
export class CorruptData extends Error { constructor(m = 'This data is damaged or has been changed.') { super(m); this.name = 'CorruptData'; } }

export const randomBytes = n => globalThis.crypto.getRandomValues(new Uint8Array(n));

export function toB64(bytes) {
  const b = new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromB64(s) {
  if (typeof s !== 'string') throw new CorruptData();
  try { return Uint8Array.from(atob(s), c => c.charCodeAt(0)); } catch { throw new CorruptData(); }
}

// Everything that describes how the key was made is authenticated with the wrapped key.
const headerAAD = h => enc.encode(['lifeatlas', 'key', h.format, h.vaultId, h.createdAt, h.kdf.name, h.kdf.hash, h.kdf.iterations, h.kdf.salt].join('|'));

export function checkHeader(h) {
  const k = h?.kdf;
  if (!h || !k || !h.wrap || typeof h.vaultId !== 'string') throw new CorruptData();
  if (h.format !== FORMAT) throw new CorruptData('This vault was made by a different version of LifeAtlas.');
  if (k.name !== 'PBKDF2' || k.hash !== 'SHA-256' || !Number.isInteger(k.iterations) ||
      k.iterations < MIN_ITERATIONS || k.iterations > MAX_ITERATIONS || fromB64(k.salt).length < 16 ||
      fromB64(h.wrap.iv).length !== 12) throw new CorruptData('The vault settings are not safe to use.');
  return h;
}

async function deriveKek(password, kdf) {
  const base = await subtle.importKey('raw', enc.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', hash: kdf.hash, iterations: kdf.iterations, salt: fromB64(kdf.salt) },
    base, { name: 'AES-GCM', length: 256 }, false, ['wrapKey', 'unwrapKey']);
}

async function wrap(dek, password, vaultId, createdAt) {
  const h = {
    format: FORMAT, vaultId, createdAt,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: KDF_ITERATIONS, salt: toB64(randomBytes(32)) },
  };
  const kek = await deriveKek(password, h.kdf);
  const iv = randomBytes(12);
  const key = await subtle.wrapKey('raw', dek, kek, { name: 'AES-GCM', iv, additionalData: headerAAD(h) });
  h.wrap = { alg: 'AES-256-GCM', iv: toB64(iv), key: toB64(key) };
  return h;
}

export async function unwrapDek(header, password, extractable = false) {
  checkHeader(header);
  const kek = await deriveKek(password, header.kdf);
  try {
    return await subtle.unwrapKey('raw', fromB64(header.wrap.key), kek,
      { name: 'AES-GCM', iv: fromB64(header.wrap.iv), additionalData: headerAAD(header) },
      { name: 'AES-GCM', length: 256 }, extractable, ['encrypt', 'decrypt']);
  } catch (e) {
    if (e instanceof CorruptData) throw e;
    throw new WrongPassword(); // GCM cannot tell a wrong password from a changed header
  }
}

export async function createHeader(password) {
  const temp = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  return wrap(temp, password, globalThis.crypto.randomUUID(), new Date().toISOString());
}

export async function rewrapHeader(header, oldPassword, newPassword) {
  const dek = await unwrapDek(header, oldPassword, true);
  return wrap(dek, newPassword, header.vaultId, header.createdAt);
}

// Padding with trailing spaces (valid JSON) hides the exact size of a record.
export async function seal(dek, aad, obj) {
  let bytes = enc.encode(JSON.stringify(obj));
  const padded = new Uint8Array(Math.ceil((bytes.length + 1) / PAD) * PAD).fill(32);
  padded.set(bytes);
  const iv = randomBytes(12);
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, dek, padded);
  return { v: FORMAT, iv, ct: new Uint8Array(ct) };
}

export async function open(dek, aad, box) {
  if (box?.v !== FORMAT) throw new CorruptData();
  try {
    const pt = await subtle.decrypt({ name: 'AES-GCM', iv: box.iv, additionalData: enc.encode(aad) }, dek, box.ct);
    return JSON.parse(dec.decode(pt));
  } catch { throw new CorruptData(); }
}
