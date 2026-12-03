import type { Context } from "hono";
import type { AppEnv } from "./types.ts";

function parseIpv4ToBigInt(raw: string): bigint | null {
  const parts = raw.split(".");
  if (parts.length !== 4) return null;

  let value = 0n;
  for (const part of parts) {
    if (!/^(0|[1-9][0-9]{0,2})$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    value = (value << 8n) | BigInt(n);
  }
  return value;
}

function parseIpv6ToBigInt(raw: string): bigint | null {
  if (!raw || raw.includes("%") || raw.includes(" ")) return null;

  const doubleColonParts = raw.split("::");
  if (doubleColonParts.length > 2) return null;

  const parseSide = (side: string): number[] | null => {
    if (side === "") return [];
    const tokens = side.split(":");
    const groups: number[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok.includes(".")) {
        if (i !== tokens.length - 1) return null;
        const v4 = parseIpv4ToBigInt(tok);
        if (v4 === null) return null;
        groups.push(Number((v4 >> 16n) & 0xffffn));
        groups.push(Number(v4 & 0xffffn));
      } else {
        if (!/^[0-9a-fA-F]{1,4}$/.test(tok)) return null;
        groups.push(parseInt(tok, 16));
      }
    }
    return groups;
  };

  let groups: number[];
  if (doubleColonParts.length === 2) {
    const left = parseSide(doubleColonParts[0]);
    const right = parseSide(doubleColonParts[1]);
    if (!left || !right) return null;
    const missing = 8 - (left.length + right.length);
    if (missing < 1) return null;
    groups = [...left, ...Array<number>(missing).fill(0), ...right];
  } else {
    const all = parseSide(raw);
    if (!all || all.length !== 8) return null;
    groups = all;
  }

  let value = 0n;
  for (const g of groups) {
    value = (value << 16n) | BigInt(g);
  }
  return value;
}

type ParsedIp =
  | { version: 4; value: bigint }
  | { version: 6; value: bigint };

function parseIp(raw: string): ParsedIp | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const v4 = parseIpv4ToBigInt(trimmed);
  if (v4 !== null) return { version: 4, value: v4 };
  const v6 = parseIpv6ToBigInt(trimmed);
  if (v6 !== null) return { version: 6, value: v6 };
  return null;
}

export interface ParsedCidrRange {
  readonly version: 4 | 6;
  readonly network: bigint;
  readonly mask: bigint;
}

export function parseCidrOrIp(raw: string): ParsedCidrRange | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const slashIdx = trimmed.indexOf("/");
  if (slashIdx === -1) {
    const ip = parseIp(trimmed);
    if (!ip) return null;
    const bits = ip.version === 4 ? 32 : 128;
    const mask = (1n << BigInt(bits)) - 1n;
    return { version: ip.version, network: ip.value, mask };
  }

  const ipPart = trimmed.slice(0, slashIdx);
  const prefixPart = trimmed.slice(slashIdx + 1);
  if (!/^(0|[1-9][0-9]{0,2})$/.test(prefixPart)) return null;

  const ip = parseIp(ipPart);
  if (!ip) return null;

  const bits = ip.version === 4 ? 32 : 128;
  const prefix = Number(prefixPart);
  if (prefix < 0 || prefix > bits) return null;

  const allOnes = (1n << BigInt(bits)) - 1n;
  const shift = BigInt(bits - prefix);
  const mask = prefix === 0 ? 0n : (allOnes << shift) & allOnes;
  return {
    version: ip.version,
    network: ip.value & mask,
    mask,
  };
}

export function isValidInetIp(raw: string | null | undefined): boolean {
  if (!raw) return false;
  return parseIp(raw) !== null;
}

export function normalizeInetForDb(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  return isValidInetIp(trimmed) ? trimmed : null;
}

export function isIpInRanges(
  rawIp: string,
  ranges: readonly string[],
): boolean {
  const parsed = parseIp(rawIp);
  if (!parsed) return false;

  for (const r of ranges) {
    const cidr = parseCidrOrIp(r);
    if (!cidr || cidr.version !== parsed.version) continue;
    if ((parsed.value & cidr.mask) === cidr.network) {
      return true;
    }
  }
  return false;
}

/**
 * Resolves the real client IP address safely (ALTO-01, ADR-025):
 * - Trusts `X-Forwarded-For` (right-to-left) and `X-Real-IP` ONLY when the
 *   actual TCP socket `remoteAddr` belongs to `trustedProxyRanges`.
 * - Ignores proxy headers completely on untrusted/direct connections.
 * - Always validates output against strict IPv4/IPv6 syntax for PostgreSQL `INET`.
 */
export function resolveClientIp(
  c: Context<AppEnv>,
  trustedProxyRanges: readonly string[],
): string | null {
  const socketIpRaw = (c.env as { remoteAddr?: string } | undefined)
    ?.remoteAddr;
  const socketIp = normalizeInetForDb(socketIpRaw);

  if (
    !socketIp ||
    trustedProxyRanges.length === 0 ||
    !isIpInRanges(socketIp, trustedProxyRanges)
  ) {
    return socketIp;
  }

  const xff = c.req.header("x-forwarded-for");
  if (xff) {
    const hops = xff.split(",").map((s) => s.trim()).filter(Boolean);
    for (let i = hops.length - 1; i >= 0; i--) {
      const candidate = normalizeInetForDb(hops[i]);
      if (!candidate) continue;
      if (!isIpInRanges(candidate, trustedProxyRanges)) {
        return candidate;
      }
    }
  }

  const xRealIp = normalizeInetForDb(c.req.header("x-real-ip"));
  if (xRealIp) {
    return xRealIp;
  }

  return socketIp;
}
