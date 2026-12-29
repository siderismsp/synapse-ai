"use client";

import { useMemo, useState, useEffect } from "react";
import {
  Cpu,
  Cloud,
  Bot,
  Database,
  Globe,
  Monitor,
  Server,
  LayoutList,
} from "lucide-react";

/**
 * Unified service icon: resolves real favicons / brand SVGs with a graceful
 * Lucide fallback so broken images never appear.
 *
 * Priority:
 *  1. Explicit `icon` on the connection — a full URL (http(s)/data/root-
 *     relative) renders directly; a slug (e.g. "nvidia", "proxmox") loads
 *     the homarr-labs dashboard-icons CDN SVG.
 *  2. Smart brand defaults by provider type (e.g. gpu-node → nvidia).
 *  3. Auto-favicon via /api/favicon?url=... for http(s) webUiUrl/baseUrl.
 *  4. Crisp inline NVIDIA glyph (gpu-node), then the category Lucide icon.
 */

const DASHBOARD_ICONS_CDN = "https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg";

const LUCIDE_SVG_STYLE: React.CSSProperties = { width: "1em", height: "1em" };

const CATEGORY_ICONS: Record<string, React.ReactNode> = {
  "local-engine": <Cpu style={LUCIDE_SVG_STYLE} />,
  "cloud-router": <Cloud style={LUCIDE_SVG_STYLE} />,
  agent: <Bot style={LUCIDE_SVG_STYLE} />,
  memory: <Database style={LUCIDE_SVG_STYLE} />,
  gpu: <Monitor style={LUCIDE_SVG_STYLE} />,
  server: <Server style={LUCIDE_SVG_STYLE} />,
  services: <LayoutList style={LUCIDE_SVG_STYLE} />,
  generic: <Globe style={LUCIDE_SVG_STYLE} />,
};

/** Crisp inline NVIDIA-green glyph used when no image source resolves */
const NVIDIA_INLINE_SVG = (
  <svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true">
    <path
      fill="#76B900"
      d="M9.06 3.6c.6-.09 1.2-.13 1.8-.1 2.6.1 5.1 1.3 6.8 3.2 1.5 1.7 2.3 3.9 2.4 6.2.1 1.6-.2 3.2-.9 4.6-.7 1.5-2 2.7-3.6 3.1-1.3.4-2.7.3-4-.1-1.9-.6-3.5-1.9-4.6-3.5.9-.2 1.8-.5 2.5-1 1.1-.7 2.1-1.5 3-2.4-.7-.7-1.5-1.3-2.4-1.7-1-.4-2.2-.6-3.3-.3-.8.2-1.5.8-1.8 1.6-.3.8-.2 1.7.3 2.4-.6-.4-1-1.1-1.2-1.8-.3-1.3 0-2.7.7-3.8.9-1.4 2.3-2.4 3.9-2.9l.4-.1c-1.1-1-2.4-1.8-3.8-2.2.9-.5 1.9-.9 2.9-1.1l-.9-.1zm8.9 1.2c1.9.5 3.6 1.8 4.6 3.5.9 1.5 1.3 3.3 1.1 5-.2 1.9-1.1 3.7-2.5 5-.5-1.1-.8-2.3-.9-3.5-.1-2.3-.7-4.6-2-6.5-.7-1-1.6-1.9-2.7-2.4 0-.1 1.4-.6 2.4-1.1z"
    />
    <path fill="#76B900" d="M2.1 7.6c1.7-.4 3.5-.1 5 .8 1.2.7 2.2 1.7 3.1 2.7-.8.9-1.8 1.7-2.9 2.2-1.1.6-2.4.9-3.6.6-1.1-.3-2-1.2-2.2-2.3-.3-1.5.4-3.1 1.6-3.9l-1-.1z" />
  </svg>
);

/** Smart brand defaults keyed by provider type (dashboard-icons slugs) */
const BRAND_SLUGS: Record<string, string> = {
  ollama: "ollama",
  openrouter: "openrouter",
  "gpu-node": "nvidia",
  proxmox: "proxmox",
};

export interface ServiceIconProps {
  /** Rendered pixel size */
  size?: number;
  /** Category for the Lucide fallback */
  category?: string;
  /** Provider type, for smart brand defaults */
  providerType?: string;
  /** Explicit icon: full URL or dashboard-icons slug */
  icon?: string | null;
  /** Candidate http(s) URLs for the auto-favicon proxy */
  faviconUrls?: Array<string | null | undefined>;
  /** Extra classes applied to the rendered element */
  className?: string;
}

export function ServiceIcon({
  size = 20,
  category = "generic",
  providerType,
  icon,
  faviconUrls = [],
  className,
}: ServiceIconProps) {
  // Ordered candidate image sources (deduped, order = fallback ladder)
  const candidates = useMemo(() => {
    const list: string[] = [];
    const trimmedIcon = icon?.trim();
    if (trimmedIcon) {
      if (/^(https?:|data:|\/)/i.test(trimmedIcon)) list.push(trimmedIcon);
      else
        list.push(
          `${DASHBOARD_ICONS_CDN}/${trimmedIcon
            .replace(/[^a-z0-9-]/gi, "")
            .toLowerCase()}.svg`,
        );
    }
    const brand = providerType ? BRAND_SLUGS[providerType] : undefined;
    if (brand) list.push(`${DASHBOARD_ICONS_CDN}/${brand}.svg`);
    for (const u of faviconUrls) {
      if (typeof u === "string" && /^https?:\/\//i.test(u)) {
        list.push(`/api/favicon?url=${encodeURIComponent(u)}`);
      }
    }
    return [...new Set(list)];
  }, [icon, providerType, faviconUrls]);

  // Number of candidates already failed (0 = try the first)
  const [failedCount, setFailedCount] = useState(0);
  useEffect(() => {
    setFailedCount(0);
  }, [candidates]);

  const style: React.CSSProperties = {
    width: size,
    height: size,
    objectFit: "contain",
    display: "inline-block",
  };

  if (failedCount < candidates.length) {
    // eslint-disable-next-line @next/next/no-img-element
    return (
      <img
        src={candidates[failedCount]}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        onError={() => setFailedCount((c) => c + 1)}
        className={`rounded-sm shrink-0 ${className ?? ""}`}
        style={style}
      />
    );
  }

  // All image candidates exhausted: brand glyph or category Lucide icon
  if (providerType === "gpu-node" || category === "gpu") {
    return (
      <span
        className={`shrink-0 inline-flex items-center justify-center ${className ?? ""}`}
        style={{ width: size, height: size, fontSize: size }}
      >
        {NVIDIA_INLINE_SVG}
      </span>
    );
  }

  return (
    <span
      className={`shrink-0 inline-flex items-center justify-center ${className ?? ""}`}
      style={{ width: size, height: size, fontSize: size }}
    >
      {CATEGORY_ICONS[category] ?? CATEGORY_ICONS.generic}
    </span>
  );
}