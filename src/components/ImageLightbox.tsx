import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { imageSrc } from '@/data/blobs';
import { backdropOpacityForDrag, shouldDismissSheet } from '@/lib/sheetPhysics';
import { cn } from '@/lib/utils';
import Icon from './Icon';

interface ImageLightboxProps {
  images: string[];
  initialIndex: number;
  onClose: () => void;
}

/**
 * Full-screen image viewer rendered in a top-level portal.
 * Supports keyboard navigation, swipe-down-to-dismiss, horizontal swipe
 * between photos, and tap-to-zoom toggle.
 */
export default function ImageLightbox({ images, initialIndex, onClose }: ImageLightboxProps) {
  const [index, setIndex] = useState(initialIndex);
  const [zoomed, setZoomed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const bgRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ x: number; y: number; time: number; axis: 'x' | 'y' | null; dx: number; dy: number } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') { setZoomed(false); setIndex((i) => (i - 1 + images.length) % images.length); }
      else if (e.key === 'ArrowRight') { setZoomed(false); setIndex((i) => (i + 1) % images.length); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [images.length, onClose]);

  const step = (delta: number) => (e: React.MouseEvent) => {
    e.stopPropagation();
    setZoomed(false);
    setIndex((i) => (i + delta + images.length) % images.length);
  };

  const resetGestureStyle = () => {
    if (imgRef.current) {
      imgRef.current.style.transition = '';
      imgRef.current.style.transform = '';
    }
    if (bgRef.current) {
      bgRef.current.style.transition = '';
      bgRef.current.style.opacity = '';
    }
  };

  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1 || zoomed) return;
    gesture.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, time: performance.now(), axis: null, dx: 0, dy: 0 };
  };

  const onTouchMove = (e: React.TouchEvent) => {
    const g = gesture.current;
    if (!g || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - g.x;
    const dy = e.touches[0].clientY - g.y;
    if (!g.axis && Math.abs(dx) + Math.abs(dy) > 10) {
      g.axis = Math.abs(dy) >= Math.abs(dx) ? 'y' : 'x';
    }
    g.dx = dx;
    g.dy = dy;
    if (g.axis === 'y' && imgRef.current && bgRef.current) {
      imgRef.current.style.transition = 'none';
      imgRef.current.style.transform = `translate3d(0, ${dy}px, 0) scale(${Math.max(0.86, 1 - Math.abs(dy) / 1400)})`;
      bgRef.current.style.transition = 'none';
      bgRef.current.style.opacity = String(backdropOpacityForDrag(Math.abs(dy), 360));
    }
  };

  const onTouchEnd = () => {
    const g = gesture.current;
    gesture.current = null;
    if (!g?.axis) return;
    const dt = performance.now() - g.time;
    resetGestureStyle();
    if (g.axis === 'y' && shouldDismissSheet(Math.abs(g.dy), dt, 340)) {
      onClose();
    } else if (g.axis === 'x' && images.length > 1 && Math.abs(g.dx) > 48) {
      setIndex((i) => (i + (g.dx < 0 ? 1 : -1) + images.length) % images.length);
    }
  };

  return createPortal(
    <div
      ref={bgRef}
      role="dialog"
      aria-modal="true"
      aria-label="图片预览"
      className="fixed inset-0 z-[100] touch-none overflow-hidden bg-black/95 transition-opacity duration-200"
      onClick={(e) => { e.stopPropagation(); onClose(); }}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
    >
      <img
        ref={imgRef}
        src={imageSrc(images[index])}
        alt=""
        referrerPolicy="no-referrer"
        onClick={(e) => { e.stopPropagation(); setZoomed((z) => !z); }}
        className={cn(
          'absolute inset-0 m-auto max-h-full max-w-full select-none object-contain transition-transform duration-200 ease-out',
          zoomed ? 'scale-150 cursor-zoom-out' : 'cursor-zoom-in',
        )}
        draggable={false}
      />
      {images.length > 1 && (
        <span
          className="absolute left-4 z-10 text-[13px] font-medium tabular-nums text-white/80"
          style={{ top: 'max(1.25rem, env(safe-area-inset-top))' }}
        >
          {index + 1} / {images.length}
        </span>
      )}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onClose(); }}
        className="pressable absolute right-4 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md hover:bg-white/20"
        style={{ top: 'max(1rem, env(safe-area-inset-top))' }}
        aria-label="关闭"
      >
        <Icon name="close" size={20} />
      </button>
      {images.length > 1 && (
        <>
          <button
            type="button"
            onClick={step(-1)}
            className="pressable absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md hover:bg-white/20"
            aria-label="上一张"
          >
            <Icon name="chevronLeft" size={20} />
          </button>
          <button
            type="button"
            onClick={step(1)}
            className="pressable absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md hover:bg-white/20"
            aria-label="下一张"
          >
            <Icon name="chevronRight" size={20} />
          </button>
          <div className="absolute left-1/2 flex -translate-x-1/2 gap-1.5" style={{ bottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}>
            {images.map((_, i) => (
              <span key={i} className={cn('h-1.5 rounded-full transition-all duration-200', i === index ? 'w-4 bg-white' : 'w-1.5 bg-white/35')} />
            ))}
          </div>
        </>
      )}
    </div>,
    document.body,
  );
}
