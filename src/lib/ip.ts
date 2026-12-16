import type { NextRequest } from "next/server";

/**
 * Extracts the client IP address reliably behind Vercel / reverse proxies.
 */
export function getClientIp(request: Request | NextRequest): string {
  const headers = request.headers;

  const candidates = [
    headers.get("x-vercel-forwarded-for"),
    headers.get("cf-connecting-ip"),
    headers.get("x-real-ip"),
    headers.get("x-forwarded-for"),
  ];

  for (const raw of candidates) {
    if (!raw) continue;
    // x-forwarded-for can contain a comma-separated list; leftmost is original client
    const first = raw.split(",")[0]?.trim();
    if (first) {
      return normalizeIp(first);
    }
  }

  return "127.0.0.1";
}

function normalizeIp(ip: string): string {
  const cleaned = ip.trim();
  if (cleaned.startsWith("::ffff:")) {
    return cleaned.slice(7);
  }
  if (cleaned === "::1") {
    return "127.0.0.1";
  }
  return cleaned;
}

/**
 * Masks an IP address for non-admin public feedback while preserving anonymity.
 */
export function maskIp(ip: string): string {
  if (ip.includes(".")) {
    const parts = ip.split(".");
    if (parts.length === 4) {
      return `${parts[0]}.${parts[1]}.xxx.xxx`;
    }
  }
  if (ip.includes(":")) {
    const parts = ip.split(":");
    return `${parts.slice(0, 2).join(":")}:••••`;
  }
  return "xxx.xxx.xxx.xxx";
}
