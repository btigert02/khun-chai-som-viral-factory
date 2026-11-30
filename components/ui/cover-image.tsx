"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

interface CoverImageProps {
  src: string | null | undefined;
  fallbackSrc?: string | null;
  alt?: string;
  placeholder?: string;
  className?: string;
}

/**
 * แสดงภาพปกที่ทนต่อลิงก์ CDN ของ Instagram หมดอายุ (HTTP 403 / DNS ล่ม)
 * หากโหลด src หลักไม่สำเร็จ จะสลับไปใช้ fallbackSrc (เช่น รูปต้นแบบคุณชายส้ม) หรือแสดงไอคอนแทนทันทีโดยไม่ขึ้นรูปแตก
 */
export function CoverImage({
  src,
  fallbackSrc,
  alt = "",
  placeholder = "🐱",
  className,
}: CoverImageProps) {
  const candidates = [src, fallbackSrc].filter((u): u is string => Boolean(u && u.trim()));
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [src, fallbackSrc]);

  const currentSrc = candidates[index];

  if (!currentSrc) {
    return (
      <div className={cn("grid size-full place-items-center bg-muted text-3xl select-none", className)} aria-hidden="true">
        {placeholder}
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={currentSrc}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setIndex((prev) => prev + 1)}
      className={cn("size-full object-cover", className)}
    />
  );
}
