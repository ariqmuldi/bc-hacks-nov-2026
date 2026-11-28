// Verification of NXP NTAG 424 DNA "Secure Unique NFC" (SUN) messages, per NXP
// application note AN12196. These tags put an encrypted UID + tap counter and a MAC
// in the URL on every tap, so a copied or replayed link can be told from a real tap
// (SEC-01). Server-only: uses node:crypto.
import { createCipheriv, createDecipheriv, timingSafeEqual } from "node:crypto";

const BLOCK = 16;
const ZERO_BLOCK = Buffer.alloc(BLOCK);

function aesEncryptBlock(key: Buffer, block: Buffer): Buffer {
  const cipher = createCipheriv("aes-128-ecb", key, null);
  cipher.setAutoPadding(false);
  return Buffer.concat([cipher.update(block), cipher.final()]);
}

function xor(a: Buffer, b: Buffer): Buffer {
  const out = Buffer.alloc(a.length);
  for (let i = 0; i < a.length; i++) out[i] = a[i] ^ b[i];
  return out;
}

function shiftLeft(input: Buffer): Buffer {
  const out = Buffer.alloc(input.length);
  let carry = 0;
  for (let i = input.length - 1; i >= 0; i--) {
    out[i] = ((input[i] << 1) & 0xff) | carry;
    carry = (input[i] & 0x80) >>> 7;
  }
  return out;
}

/** AES-CMAC (RFC 4493) with a 128-bit key. */
export function aesCmac(key: Buffer, message: Buffer): Buffer {
  const l = aesEncryptBlock(key, ZERO_BLOCK);
  const k1 = shiftLeft(l);
  if (l[0] & 0x80) k1[BLOCK - 1] ^= 0x87;
  const k2 = shiftLeft(k1);
  if (k1[0] & 0x80) k2[BLOCK - 1] ^= 0x87;

  const blockCount = message.length === 0 ? 1 : Math.ceil(message.length / BLOCK);
  const lastIsComplete = message.length !== 0 && message.length % BLOCK === 0;
  const lastStart = (blockCount - 1) * BLOCK;
  let last: Buffer;
  if (lastIsComplete) {
    last = xor(message.subarray(lastStart, lastStart + BLOCK), k1);
  } else {
    const padded = Buffer.alloc(BLOCK);
    const tail = message.subarray(lastStart);
    tail.copy(padded);
    padded[tail.length] = 0x80;
    last = xor(padded, k2);
  }

  let state: Buffer = ZERO_BLOCK;
  for (let i = 0; i < blockCount - 1; i++) {
    state = aesEncryptBlock(key, xor(state, message.subarray(i * BLOCK, (i + 1) * BLOCK)));
  }
  return aesEncryptBlock(key, xor(state, last));
}

export type PiccData = { uid: string; counter: number };

function parseHex(value: string, bytes: number): Buffer | null {
  if (value.length !== bytes * 2 || !/^[0-9a-fA-F]+$/.test(value)) return null;
  return Buffer.from(value, "hex");
}

/** Decrypts the PICC data mirror (the `e` parameter) into the tag's UID and tap counter. */
export function decryptPiccData(metaKeyHex: string, encryptedHex: string): PiccData | null {
  const key = parseHex(metaKeyHex, BLOCK);
  const encrypted = parseHex(encryptedHex, BLOCK);
  if (!key || !encrypted) return null;
  const decipher = createDecipheriv("aes-128-cbc", key, ZERO_BLOCK);
  decipher.setAutoPadding(false);
  const plain = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  const tag = plain[0];
  // 0xC7: UID mirrored (bit 7), counter mirrored (bit 6), 7-byte UID (low nibble).
  if ((tag & 0x80) === 0 || (tag & 0x40) === 0 || (tag & 0x0f) !== 7) return null;
  const uid = plain.subarray(1, 8);
  const counter = plain[8] | (plain[9] << 8) | (plain[10] << 16);
  return { uid: uid.toString("hex").toUpperCase(), counter };
}

/** The 8-byte SDMMAC for a UID and counter, over an empty MAC input (our tag layout). */
export function computeSdmMac(fileKeyHex: string, uidHex: string, counter: number): string | null {
  const key = parseHex(fileKeyHex, BLOCK);
  const uid = parseHex(uidHex, 7);
  if (!key || !uid) return null;
  const counterBytes = Buffer.from([counter & 0xff, (counter >>> 8) & 0xff, (counter >>> 16) & 0xff]);
  const sessionVector = Buffer.concat([Buffer.from([0x3c, 0xc3, 0x00, 0x01, 0x00, 0x80]), uid, counterBytes]);
  const sessionKey = aesCmac(key, sessionVector);
  const full = aesCmac(sessionKey, Buffer.alloc(0));
  const truncated = Buffer.alloc(8);
  for (let i = 0; i < 8; i++) truncated[i] = full[i * 2 + 1];
  return truncated.toString("hex").toUpperCase();
}

export type SunResult = { ok: true; uid: string; counter: number } | { ok: false; reason: "malformed" | "bad_mac" };

/** Checks a tap's `e` (encrypted PICC data) and `c` (MAC) parameters against the tag's keys. */
export function verifySun(
  keys: { metaKeyHex: string; fileKeyHex: string },
  encryptedHex: string,
  macHex: string,
): SunResult {
  const picc = decryptPiccData(keys.metaKeyHex, encryptedHex);
  const given = parseHex(macHex, 8);
  if (!picc || !given) return { ok: false, reason: "malformed" };
  const expectedHex = computeSdmMac(keys.fileKeyHex, picc.uid, picc.counter);
  if (!expectedHex) return { ok: false, reason: "malformed" };
  const expected = Buffer.from(expectedHex, "hex");
  if (!timingSafeEqual(expected, given)) return { ok: false, reason: "bad_mac" };
  return { ok: true, uid: picc.uid, counter: picc.counter };
}
