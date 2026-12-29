import { NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";

/**
 * GET /api/favicon?url=<encoded_url>
 *
 * Server-side favicon proxy for the local control plane:
 *  - Fetches the target page with TLS verification relaxed on retry
 *    (self-signed LAN certs like Proxmox :8006 are expected).
 *  - Parses <link rel="icon" | "shortcut icon" | "apple-touch-icon"> from
 *    the HTML <head>, resolving relative URLs against the target origin.
 *  - Falls back to ${origin}/favicon.ico when no link tag is found.
 *  - Streams the image bytes with a 24h public cache; 404 when nothing
 *    can be fetched at all.
 */

const ICON_CONTENT_TYPES: Record<string, string> = {
  ".ico": "image/x-icon",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
};

function contentTypeFor(url: string, headerType?: string | null): string {
  if (headerType && /^image\//i.test(headerType)) return headerType;
  try {
    const ext = new URL(url).pathname.match(/\.[a-z0-9]+$/i)?.[0].toLowerCase();
    if (ext && ICON_CONTENT_TYPES[ext]) return ICON_CONTENT_TYPES[ext];
  } catch {
    // fall through
  }
  return "image/x-icon";
}

/** Fetch a URL server-side; on failure retry once with the undici insecure
 *  dispatcher (self-signed LAN certs). */
async function fetchRelaxed(url: string, timeoutMs: number): Promise<Response> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, {
        headers: { Accept: "text/html,image/*,*/*" },
        redirect: "follow",
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }
  } catch {
    const { Agent } = await import("undici");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, {
        headers: { Accept: "text/html,image/*,*/*" },
        redirect: "follow",
        signal: controller.signal,
        // @ts-expect-error undici option not in the DOM fetch types
        dispatcher: new Agent({ connect: { rejectUnauthorized: false } }),
      });
    } finally {
      clearTimeout(timeout);
    }
  }
}

/** Pull the href of the first preferred icon <link> tag out of HTML. */
function findIconHref(html: string): string | null {
  const linkTags = html.match(/<link\b[^>]*>/gi) ?? [];
  // Preference order: any rel containing "icon" first, then apple-touch-icon
  const passes: RegExp[] = [/\bicon\b/i, /apple-touch-icon/i];
  for (const relTest of passes) {
    for (const tag of linkTags) {
      const rel = tag.match(/\brel\s*=\s*("([^"]*)"|'([^']*)'|[^\s>]+)/i);
      const href = tag.match(/\bhref\s*=\s*("([^"]*)"|'([^']*)'|[^\s>]+)/i);
      if (!rel || !href) continue;
      const relVal = (rel[2] ?? rel[3] ?? rel[1] ?? "").trim().toLowerCase();
      const hrefVal = (href[2] ?? href[3] ?? href[1] ?? "").trim();
      if (!hrefVal || !relTest.test(relVal)) continue;
      // Skip lookalike rels (search / manifest / preload) unless they
      // genuinely mention "icon"
      if (!/\bicon\b/i.test(relVal)) continue;
      return hrefVal;
    }
  }
  return null;
}

/** Turn a possibly relative href into an absolute URL against the origin. */
function resolveHref(href: string, origin: string): string | null {
  try {
    if (href.startsWith("//")) return `https:${href}`;
    return new URL(href, origin).toString();
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest): Promise<Response> {
  // Request-bound (Cache Components equivalent of force-dynamic)
  await connection();

  const rawUrl = req.nextUrl.searchParams.get("url");
  if (!rawUrl) {
    return NextResponse.json({ error: "Missing url parameter" }, { status: 400 });
  }

  let target: URL;
  try {
    target = new URL(rawUrl);
  } catch {
    return NextResponse.json({ error: "Invalid url" }, { status: 400 });
  }
  if (target.protocol !== "http:" && target.protocol !== "https:") {
    return NextResponse.json({ error: "Only http(s) URLs are supported" }, { status: 400 });
  }

  const origin = target.origin;

  // 1. Try the page itself and extract an icon <link>.
  try {
    const pageRes = await fetchRelaxed(target.toString(), 3000);
    const contentType = pageRes.headers.get("content-type") ?? "";
    if (pageRes.ok && /text\/html/i.test(contentType)) {
      const html = (await pageRes.text()).slice(0, 200_000);
      const href = findIconHref(html);
      const iconUrl = href ? resolveHref(href, origin) : null;
      if (iconUrl) {
        const iconRes = await fetchRelaxed(iconUrl, 3000);
        if (iconRes.ok) {
          const bytes = await iconRes.arrayBuffer();
          if (bytes.byteLength > 0) {
            return new Response(bytes, {
              headers: {
                "Content-Type": contentTypeFor(iconUrl, iconRes.headers.get("content-type")),
                "Cache-Control": "public, max-age=86400",
              },
            });
          }
        }
      }
    }
  } catch {
    // fall through to the conventional favicon.ico fallback
  }

  // 2. Conventional /favicon.ico fallback.
  try {
    const fallback = await fetchRelaxed(`${origin}/favicon.ico`, 3000);
    if (fallback.ok) {
      const bytes = await fallback.arrayBuffer();
      if (bytes.byteLength > 0) {
        return new Response(bytes, {
          headers: {
            "Content-Type": contentTypeFor(`${origin}/favicon.ico`, fallback.headers.get("content-type")),
            "Cache-Control": "public, max-age=86400",
          },
        });
      }
    }
  } catch {
    // nothing reachable
  }

  return NextResponse.json({ error: "No favicon found" }, { status: 404 });
}