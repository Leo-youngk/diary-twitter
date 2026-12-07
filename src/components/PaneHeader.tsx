import type { Ref } from 'react';

/**
 * The header of a main tab (placed by PaneLayout): a compact frosted mobile
 * bar that tucks smoothly on scroll, and a crisp Linear-proportioned solid
 * header on desktop.
 */
export default function PaneHeader({ title, left, right, children, ref }: {
  title: React.ReactNode;
  left?: React.ReactNode;
  right?: React.ReactNode;
  children?: React.ReactNode;
  ref?: Ref<HTMLElement>;
}) {
  return (
    <header ref={ref} className="frosted absolute inset-x-0 top-0 z-20 border-b border-x-border/60 md:relative md:shrink-0 md:border-x-border/90">
      <div className="grid h-11 grid-cols-[1fr_auto_1fr] items-center px-3.5 md:h-[58px] md:grid-cols-[auto_1fr_auto] md:gap-3 md:px-6">
        <div className="flex min-w-0 items-center justify-start">{left}</div>
        <h1 className="flex items-center text-[16.5px] font-semibold tracking-tight text-x-fg md:text-[18px]">{title}</h1>
        <div className="flex min-w-0 items-center justify-end">{right}</div>
      </div>
      {children}
    </header>
  );
}
