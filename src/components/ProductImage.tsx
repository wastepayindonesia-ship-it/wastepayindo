"use client";

import { useState } from "react";
import { getBrandConfig } from "@/lib/brand";

export default function ProductImage({
  src,
  alt,
  className = "w-full h-full object-cover",
  fallbackSrc,
}: {
  src: string;
  alt: string;
  className?: string;
  fallbackSrc?: string;
}) {
  const effectiveFallback = fallbackSrc ?? getBrandConfig().productFallbackUrl;
  const [imgSrc, setImgSrc] = useState(src);

  return (
    <img
      src={imgSrc}
      alt={alt}
      className={className}
      onError={() => {
        setImgSrc(effectiveFallback);
      }}
    />
  );
}
