"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api } from "@/services/api-client";
import { useCopy } from "@/lib/i18n";
import { useCommunity } from "@/stores/community";
import { acquirePrivateImage } from "@/services/private-image-cache";
export function PrivateImage({
  src,
  alt,
  fallback,
  pendingFallback,
  onError,
  loading,
  ...props
}: Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src"> & { src?: string; fallback?: React.ReactNode; pendingFallback?: React.ReactNode }) {
  const { t } = useCopy();
  const owner = useCommunity((s) => s.session?.userId);
  const version = useSyncExternalStore(api.onClear, api.getSessionVersion, () => 0);
  const target = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(loading !== "lazy");
  useEffect(() => {
    if (loading !== "lazy" || visible || !target.current) return;
    if (!window.IntersectionObserver) { queueMicrotask(() => setVisible(true)); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setVisible(true); observer.disconnect(); }
    }, { rootMargin: "200px" });
    observer.observe(target.current);
    return () => observer.disconnect();
  }, [loading, visible]);
  const [image, setImage] = useState<{ source: string; owner?: string; url: string; version: number }>();
  const [failed, setFailed] = useState<string>();
  useEffect(() => {
    if (!src || !owner || !visible || !(src.startsWith("/api/v1/uploads/") || src.startsWith("/api/v1/profile-photos/") || /^\/api\/v1\/groups\/directory\/[a-f0-9-]{36}\/image\/[a-f0-9-]{36}$/i.test(src))) return;
    let alive = true;
    const lease = acquirePrivateImage(src, owner);
    void lease.promise
      .then((url) => {
        if (alive) { setImage({ source: src, owner, url, version }); setFailed(undefined); }
      })
      .catch(() => {
        if (alive) setFailed(src);
      });
    return () => {
      alive = false;
      lease.release();
    };
  }, [src, owner, visible, version]);
  if (!src) return null;
  if (!visible) return <span ref={target} aria-hidden="true" style={{ display: "block", width: "100%", height: "100%" }}>{pendingFallback ?? fallback}</span>;
  if (failed === src && fallback !== undefined) return <>{fallback}</>;
  const failedImage: React.ReactEventHandler<HTMLImageElement> = event => { setFailed(src); onError?.(event); };
  if (src.startsWith("blob:")) return <img src={src} alt={alt} {...props} onError={failedImage} />;
  if (image?.source === src && image.owner === owner && image.version === version)
    return <img src={image.url} alt={alt} {...props} onError={failedImage} />;
  if (pendingFallback !== undefined || fallback !== undefined) return <>{pendingFallback ?? fallback}</>;
  return (
    <span
      className="image-loading"
      role="img"
      aria-label={failed === src ? t("Image indisponible") : alt}
    >
      {failed === src ? t("Image indisponible") : t("Chargement de l’image…")}
    </span>
  );
}
