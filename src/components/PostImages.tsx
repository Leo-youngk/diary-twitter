import { useState } from 'react';
import { imageSrc } from '@/data/blobs';
import { cn } from '@/lib/utils';
import Icon from './Icon';
import ImageLightbox from './ImageLightbox';

function ImageTile({
  src,
  className,
  onClick,
}: {
  src: string;
  className?: string;
  onClick: (e: React.MouseEvent) => void;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn('group relative block overflow-hidden bg-x-darker text-left', className)}
      aria-label="查看大图"
    >
      {failed ? (
        <div className="flex h-full w-full items-center justify-center text-x-gray/60">
          <Icon name="image" size={22} />
        </div>
      ) : (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.015]"
          draggable={false}
        />
      )}
    </button>
  );
}

/**
 * Editorial photo mosaic with zero-CLS aspect boxes:
 * 1 wide, 2 side-by-side, 3 asymmetric (1 tall left + 2 stacked right), 4 in 2x2.
 * Outer container clips with a single unified radius and hairline border.
 */
export default function PostImages({ images, large = false }: { images: string[]; large?: boolean }) {
  const [open, setOpen] = useState<number | null>(null);
  if (images.length === 0) return null;
  const shown = images.slice(0, 4);

  return (
    <>
      <div
        className={cn(
          'mt-2.5 grid gap-[2px] overflow-hidden rounded-2xl border border-x-border/80 bg-x-border/50',
          shown.length === 1 ? 'grid-cols-1' : 'grid-cols-2',
          shown.length === 3 && 'grid-rows-2',
        )}
      >
        {shown.map((ref, i) => {
          const tileClass = shown.length === 1
            ? (large ? 'aspect-[4/3]' : 'aspect-[16/10]')
            : shown.length === 3 && i === 0
              ? 'row-span-2 h-full min-h-[180px]'
              : 'aspect-[4/3]';
          return (
            <ImageTile
              key={`${ref}-${i}`}
              src={imageSrc(ref)}
              className={tileClass}
              onClick={(e) => { e.stopPropagation(); setOpen(i); }}
            />
          );
        })}
      </div>
      {open !== null && <ImageLightbox images={images} initialIndex={open} onClose={() => setOpen(null)} />}
    </>
  );
}
