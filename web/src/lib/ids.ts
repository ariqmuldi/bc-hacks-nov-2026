import "server-only";
import { createHash, createHmac, randomBytes, randomInt, randomUUID } from "node:crypto";

const ID_ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";
// No 0/O, 1/I/L or U, so codes survive being read out loud or typed.
const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";

function randomChars(alphabet: string, length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) out += alphabet[randomInt(alphabet.length)];
  return out;
}

/** Opaque id such as `crd_4k2j…`. The prefix says what kind of thing it is. */
export function newId(prefix: string): string {
  return `${prefix}_${randomChars(ID_ALPHABET, 20)}`;
}

/** URL-safe random secret. */
export function randomToken(bytes = 24): string {
  return randomBytes(bytes).toString("base64url");
}

export function newSerial(): string {
  return randomUUID();
}

/** Human-friendly card code printed under the QR, e.g. `LP-7K2M-9QXD`. */
export function newScanCode(): string {
  return `LP-${randomChars(CODE_ALPHABET, 4)}-${randomChars(CODE_ALPHABET, 4)}`;
}

/** Public code in a member's invite link (/r/<code>), e.g. `K7QX2MPA`. */
export function newReferralCode(): string {
  return randomChars(CODE_ALPHABET, 8);
}

export function sha256(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

export function hmac(secret: string, input: string): string {
  return createHmac("sha256", secret).update(input).digest("base64url");
}
