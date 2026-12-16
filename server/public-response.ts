import { gzipSync } from "node:zlib";
import type { IncomingMessage, ServerResponse } from "node:http";

/** Transport compression only. Never cache a commercial response or its data. */
export function acceptsEncoding(header: string | undefined, encoding: string): boolean {
  if (!header) return false;
  const encodings = new Map<string, number>();
  for (const item of header.split(",")) {
    const [name = "", ...params] = item.trim().toLowerCase().split(";");
    const quality = params.map(p => p.trim()).find(p => p.startsWith("q="));
    const q = quality === undefined ? 1 : Number(quality.slice(2));
    encodings.set(name.trim(), Number.isFinite(q) && q >= 0 && q <= 1 ? q : 0);
  }
  return (encodings.get(encoding) ?? encodings.get("*") ?? 0) > 0;
}

/** These public, non-personalized GET responses are safe to compress.
 * Keep the caller's freshness headers and use the same logical body every time. */
export function preparePublicJson(req: IncomingMessage, value: unknown) {
  const identity = Buffer.from(JSON.stringify(value));
  const gzip = acceptsEncoding(req.headers["accept-encoding"], "gzip") && identity.length >= 1024;
  const body = gzip ? gzipSync(identity, { level: 1 }) : identity;
  return { body, gzip };
}

export function sendPreparedPublicJson(req: IncomingMessage, res: ServerResponse, { body, gzip }: ReturnType<typeof preparePublicJson>) {
  res.setHeader("Vary", "Accept-Encoding");
  res.writeHead(200, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": body.length,
    ...(gzip ? { "Content-Encoding": "gzip" } : {}),
  });
  res.end(req.method === "HEAD" ? undefined : body);
}

export function sendPublicJson(req: IncomingMessage, res: ServerResponse, value: unknown) {
  sendPreparedPublicJson(req, res, preparePublicJson(req, value));
}
