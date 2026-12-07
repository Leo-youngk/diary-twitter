import { useState } from 'react';
import { imageSrc } from '@/data/blobs';
import { cn } from '@/lib/utils';

interface AvatarProps {
  src: string;
  name: string;
  size?: number;
  className?: string;
}

export default function Avatar({ src, name, size = 44, className }: AvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const style = { width: size, height: size };
  if (!src || failedSrc === src) {
    return (
      <div
        style={{ ...style, fontSize: Math.round(size * 0.4) }}
        className={cn('rounded-full bg-x-search text-x-gray font-bold flex items-center justify-center shrink-0 select-none', className)}
      >
        {name.charAt(0).toUpperCase() || '我'}
      </div>
    );
  }
  return (
    <img
      src={imageSrc(src)}
      alt=""
      loading="lazy"
      decoding="async"
      style={style}
      className={cn('rounded-full object-cover shrink-0 bg-x-darker', className)}
      draggable={false}
      onError={() => setFailedSrc(src)}
    />
  );
}
