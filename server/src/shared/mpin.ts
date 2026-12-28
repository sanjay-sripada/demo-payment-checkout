import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const KEY_LEN = 32;

/** Hash MPIN with a unique per-account salt (scrypt). */
export function hashMpin(mpin: string, salt: Buffer): string {
  return scryptSync(mpin, salt, KEY_LEN).toString("hex");
}

export function createMpinSalt(): Buffer {
  return randomBytes(16);
}

export function saltToHex(salt: Buffer): string {
  return salt.toString("hex");
}

export function verifyMpin(mpin: string, saltHex: string, hashHex: string): boolean {
  const salt = Buffer.from(saltHex, "hex");
  const derived = scryptSync(mpin, salt, KEY_LEN);
  const expected = Buffer.from(hashHex, "hex");
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}