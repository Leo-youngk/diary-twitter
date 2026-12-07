import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { haptic } from '@/app/haptics';
import { backdropOpacityForDrag, dampedSheetOffset, shouldDismissSheet } from '@/lib/sheetPhysics';
import { cn } from '@/lib/utils';

export interface SheetAction {
  label: string;
  onSelect: () => void;
  danger?: boolean;
}

interface ActionSheetProps {
  open: boolean;
  title?: string;
  actions: SheetAction[];
  onClose: () => void;
}

/**
 * Unified iOS-style ActionSheet with Vaul-inspired 1:1 drag-to-dismiss physics,
 * keyboard Escape dismissal, and visibility-based hiding so closed sheets never
 * steal focus or shift scroll position.
 */
export default function ActionSheet({ open, title, actions, onClose }: ActionSheetProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ startY: number; startTime: number; dy: number; active: boolean } | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const resetTransforms = () => {
    if (sheetRef.current) {
      sheetRef.current.style.transition = '';
      sheetRef.current.style.transform = '';
    }
    if (backdropRef.current) {
      backdropRef.current.style.transition = '';
      backdropRef.current.style.opacity = '';
    }
  };

  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    drag.current = { startY: e.touches[0].clientY, startTime: performance.now(), dy: 0, active: false };
  };

  const onTouchMove = (e: React.TouchEvent) => {
    const state = drag.current;
    if (!state || e.touches.length !== 1) return;
    const rawDy = e.touches[0].clientY - state.startY;
    if (!state.active && Math.abs(rawDy) > 6) state.active = true;
    if (!state.active) return;
    state.dy = rawDy;
    const offset = dampedSheetOffset(rawDy);
    const height = sheetRef.current?.offsetHeight ?? 300;
    if (sheetRef.current) {
      sheetRef.current.style.transition = 'none';
      sheetRef.current.style.transform = `translate3d(0, ${offset}px, 0)`;
    }
    if (backdropRef.current) {
      backdropRef.current.style.transition = 'none';
      backdropRef.current.style.opacity = String(backdropOpacityForDrag(rawDy, height));
    }
  };

  const onTouchEnd = () => {
    const state = drag.current;
    drag.current = null;
    if (!state?.active) return;
    const elapsed = performance.now() - state.startTime;
    const height = sheetRef.current?.offsetHeight ?? 300;
    resetTransforms();
    if (shouldDismissSheet(state.dy, elapsed, height)) {
      haptic('light');
      onClose();
    }
  };

  return createPortal(
    <div
      ref={backdropRef}
      role="dialog"
      aria-modal={open ? 'true' : undefined}
      aria-hidden={!open}
      className={cn('overlay fixed inset-0 z-[80] flex items-end justify-center bg-black/40 backdrop-blur-[2px] md:items-center', open && 'open')}
      onClick={(e) => { e.stopPropagation(); onClose(); }}
    >
      <div
        ref={sheetRef}
        className="sheet w-full max-w-[440px] px-3 md:px-0"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
        onClick={(e) => e.stopPropagation()}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        <div
          className="overflow-hidden rounded-2xl border border-x-border/90 bg-x-dark"
          style={{ boxShadow: 'var(--sheet-shadow)' }}
        >
          <div className="flex justify-center py-2 md:hidden" aria-hidden="true">
            <span className="h-1 w-9 rounded-full bg-x-gray/30" />
          </div>
          {title && (
            <p className="border-b border-x-border/80 px-4 py-3 text-center text-[13px] leading-relaxed text-x-gray">
              {title}
            </p>
          )}
          {actions.map((action, i) => (
            <button
              key={action.label}
              type="button"
              onClick={() => {
                haptic('light');
                onClose();
                action.onSelect();
              }}
              className={cn(
                'block min-h-[48px] w-full px-4 py-3 text-center text-[15.5px] transition-colors active:bg-x-hover hover:bg-x-hover/70',
                i > 0 && 'border-t border-x-border/80',
                action.danger ? 'font-medium text-x-danger' : 'text-x-fg',
              )}
            >
              {action.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="mt-2 block min-h-[48px] w-full rounded-2xl border border-x-border/90 bg-x-dark py-3 text-center text-[15.5px] font-semibold text-x-fg transition-colors active:bg-x-hover hover:bg-x-hover/70"
          style={{ boxShadow: 'var(--sheet-shadow)' }}
        >
          取消
        </button>
      </div>
    </div>,
    document.body,
  );
}
