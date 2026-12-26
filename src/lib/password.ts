
import bcrypt from "bcryptjs";

const SALT_ROUNDS = 12;
const DUMMY_PASSWORD_HASH =
  "$2b$12$TH1sIsANotSoSecretDummyHashForTimingOnly1234567890abcdefghi";

export async function hashPassword(
  password: string
): Promise<string> {
  if (!password || bcrypt.truncates(password)) {
    throw new Error("Invalid password length");
  }

  return bcrypt.hash(password, SALT_ROUNDS);
}

export async function verifyPassword(
  password: string,
  passwordHash: string
): Promise<boolean> {
  if (!password || bcrypt.truncates(password)) {
    return false;
  }

  return bcrypt.compare(password, passwordHash);
}

export async function verifyPasswordAgainstDummy(
  password: string
): Promise<boolean> {
  return verifyPassword(password, DUMMY_PASSWORD_HASH);
}
