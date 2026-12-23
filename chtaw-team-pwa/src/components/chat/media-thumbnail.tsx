"use client";
import { ImageOff } from "lucide-react";
import { PrivateImage } from "@/components/private-image";
import styles from "./shared-media.module.css";

export function MediaThumbnail({ src }: { src: string }) {
  return <PrivateImage src={src} alt="" loading="lazy" pendingFallback={<span className={styles.skeleton} />}
    fallback={<ImageOff size={24} aria-hidden="true" />} />;
}
