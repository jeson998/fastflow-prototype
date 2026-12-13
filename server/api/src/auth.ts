import { createHash, randomBytes, scrypt as nodeScrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(nodeScrypt);

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const hash = (await scrypt(password, salt, 64)) as Buffer;
  return `${salt}:${hash.toString("hex")}`;
}

export async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  const [salt, expected] = encoded.split(":");
  if (!salt || !expected) return false;
  const actual = (await scrypt(password, salt, 64)) as Buffer;
  const expectedBuffer = Buffer.from(expected, "hex");
  if (expectedBuffer.length !== actual.length) return false;
  return timingSafeEqual(actual, expectedBuffer);
}

export const AGENT_TOKEN_PREFIX = "ff_ag_";

export function createAccessToken(): string {
  return randomBytes(32).toString("base64url");
}

export function createAgentAccessToken(): { token: string; tokenPrefix: string; tokenHash: string } {
  const token = `${AGENT_TOKEN_PREFIX}${randomBytes(24).toString("base64url")}`;
  return {
    token,
    tokenPrefix: `${token.slice(0, 12)}...`,
    tokenHash: hashAccessToken(token),
  };
}

export function isAgentAccessToken(token: string | null | undefined): boolean {
  return Boolean(token && token.startsWith(AGENT_TOKEN_PREFIX));
}

/** Stores only a one-way token digest, never the bearer token itself. */
export function hashAccessToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
