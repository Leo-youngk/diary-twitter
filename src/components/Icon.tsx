import type { SVGProps } from 'react';

/**
 * Unified Phosphor-inspired icon system on a 24px optical grid.
 * Consistent 1.65px baseline stroke, balanced corner radii, clean filled
 * active states for primary navigation and bookmark toggles, plus exact
 * brand marks strictly reserved for external platforms.
 */
const PATHS = {
  home: 'M3.5 10.6 12 3.5l8.5 7.1V19.5a1.5 1.5 0 0 1-1.5 1.5h-4.5v-5.75a1 1 0 0 0-1-1h-3a1 1 0 0 0-1 1V21H5a1.5 1.5 0 0 1-1.5-1.5z',
  search: 'M10.75 4.25a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM19.75 19.75l-4.1-4.1',
  pencil: 'M4.5 19.5h3.75L18.75 9a1.5 1.5 0 0 0 0-2.12l-1.63-1.63a1.5 1.5 0 0 0-2.12 0L4.5 15.75zM13.5 6.75l3.75 3.75',
  calendar: 'M4 6.75A1.75 1.75 0 0 1 5.75 5h12.5A1.75 1.75 0 0 1 20 6.75v11.5A1.75 1.75 0 0 1 18.25 20H5.75A1.75 1.75 0 0 1 4 18.25zM4 9.75h16M8.25 3.25v3.25M15.75 3.25v3.25',
  chart: 'M6 19.5v-7.5M12 19.5V5.5M18 19.5v-10',
  trend: 'M3.5 16.5 9.25 10.75l3.75 3.75 7.5-7.5M15.5 7h5v5',
  reply: 'M19.5 11.5a7.25 7.25 0 0 1-10.6 6.45L4.5 19.5l1.35-4.15A7.25 7.25 0 1 1 19.5 11.5z',
  heart: 'M12 19.75s-6.8-4.2-8.4-8.35C2.45 8.15 4.55 5.25 7.65 5.25c1.85 0 3.25.95 4.35 2.35 1.1-1.4 2.5-2.35 4.35-2.35 3.1 0 5.2 2.9 4.05 6.15-1.6 4.15-8.4 8.35-8.4 8.35z',
  bookmark: 'M6.5 4.25h11a.75.75 0 0 1 .75.75v14.75L12 15.75l-6.25 4V5a.75.75 0 0 1 .75-.75z',
  share: 'M12 14.75V4.25M8.25 8 12 4.25 15.75 8M5.25 13.5v4.75A1.75 1.75 0 0 0 7 20h10a1.75 1.75 0 0 0 1.75-1.75V13.5',
  dots: 'M5.5 12h.01M12 12h.01M18.5 12h.01',
  back: 'M14.75 5.5 8.25 12l6.5 6.5',
  close: 'M6.5 6.5 17.5 17.5M17.5 6.5 6.5 17.5',
  image: 'M4.25 5.75A1.5 1.5 0 0 1 5.75 4.25h12.5a1.5 1.5 0 0 1 1.5 1.5v12.5a1.5 1.5 0 0 1-1.5 1.5H5.75a1.5 1.5 0 0 1-1.5-1.5zM4.25 16l4.75-4.75 3.75 3.75 2.75-2.75 4.25 4.25M15.25 9.25h.01',
  gear: 'M12 9.25a2.75 2.75 0 1 0 0 5.5 2.75 2.75 0 0 0 0-5.5zM19.1 14.8a1.65 1.65 0 0 0 .33 1.82l.06.06a1.95 1.95 0 1 1-2.76 2.76l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V20.8a1.95 1.95 0 1 1-3.9 0v-.09a1.65 1.65 0 0 0-1.08-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a1.95 1.95 0 1 1-2.76-2.76l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3.2a1.95 1.95 0 1 1 0-3.9h.09a1.65 1.65 0 0 0 1.51-1.08 1.65 1.65 0 0 0-.33-1.82l-.06-.06a1.95 1.95 0 1 1 2.76-2.76l.06.06a1.65 1.65 0 0 0 1.82.33H9.2a1.65 1.65 0 0 0 1-1.51V3.2a1.95 1.95 0 1 1 3.9 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a1.95 1.95 0 1 1 2.76 2.76l-.06.06a1.65 1.65 0 0 0-.33 1.82v.15a1.65 1.65 0 0 0 1.51 1h.24a1.95 1.95 0 1 1 0 3.9h-.09a1.65 1.65 0 0 0-1.51 1z',
  download: 'M12 4.25v10.5M8.25 11.25 12 15l3.75-3.75M5 19.75h14',
  edit: 'M4.5 19.5h3.75L18.75 9l-3.75-3.75L4.5 15.75z',
  copy: 'M9 9h10.5v10.5H9zM5.25 15V5.25H15',
  trash: 'M4.5 7h15M9.25 7V4.5h5.5V7M6.5 7l.9 12.25a1.25 1.25 0 0 0 1.25 1.15h6.7a1.25 1.25 0 0 0 1.25-1.15L17.5 7',
  eye: 'M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12zM12 9.25a2.75 2.75 0 1 0 0 5.5 2.75 2.75 0 0 0 0-5.5z',
  repost: 'M7 7h10.5l-3-3M17 17H6.5l3 3M17.5 7v4M6.5 17v-4',
  cloudOff: 'M3.5 3.5l17 17M8.25 8.25A4.8 4.8 0 0 0 6.75 17.5H17M19.75 16.4A3.8 3.8 0 0 0 16.9 10h-1.15A5.75 5.75 0 0 0 10.6 6.3',
  chevronRight: 'M9.5 5.5 16 12l-6.5 6.5',
  chevronLeft: 'M14.5 5.5 8 12l6.5 6.5',
  link: 'M10.25 13.75a3.75 3.75 0 0 0 5.3 0l2.8-2.8a3.75 3.75 0 0 0-5.3-5.3l-1.1 1.1M13.75 10.25a3.75 3.75 0 0 0-5.3 0l-2.8 2.8a3.75 3.75 0 0 0 5.3 5.3l1.1-1.1',
  target: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.75a4.25 4.25 0 1 0 0 8.5 4.25 4.25 0 0 0 0-8.5zM12 11.2a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6z',
  check: 'M5.25 12.5 9.75 17 18.75 7.5',
  plus: 'M12 5.25v13.5M5.25 12h13.5',
  refresh: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4.75h-4.75',
  user: 'M12 11.75a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.5zM4.75 19.75c.6-3.3 3.55-5.5 7.25-5.5s6.65 2.2 7.25 5.5',
  bookOpen: 'M3.75 6.5A2.25 2.25 0 0 1 6 4.25h3.5A2.5 2.5 0 0 1 12 6.75v12.5a2 2 0 0 0-2-2H6a2.25 2.25 0 0 1-2.25-2.25zM20.25 6.5A2.25 2.25 0 0 0 18 4.25h-3.5A2.5 2.5 0 0 0 12 6.75v12.5a2 2 0 0 1 2-2h4a2.25 2.25 0 0 0 2.25-2.25z',
  lock: 'M7 10.5V7.75a5 5 0 0 1 10 0v2.75M5.75 10.5h12.5a1.25 1.25 0 0 1 1.25 1.25v7A1.75 1.75 0 0 1 17.75 20.5H6.25a1.75 1.75 0 0 1-1.75-1.75v-7A1.25 1.25 0 0 1 5.75 10.5z',
  globe: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM3.8 12h16.4M12 3.5c2.3 2.4 3.5 5.3 3.5 8.5s-1.2 6.1-3.5 8.5c-2.3-2.4-3.5-5.3-3.5-8.5S9.7 5.9 12 3.5z',
  arrowUp: 'M12 19V5M6.5 10.5 12 5l5.5 5.5',
} as const;

export type IconName = keyof typeof PATHS;

interface IconProps extends SVGProps<SVGSVGElement> {
  name: IconName;
  size?: number;
  filled?: boolean;
}

export default function Icon({ name, size = 20, filled = false, strokeWidth = 1.65, ...rest }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={name === 'dots' ? 2.8 : strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

/** Minimal geometric monogram for the personal diary ("随想"): quiet ink nib & page. */
export function JournalMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={className} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="3.5" width="16" height="17" rx="3.5" />
      <path d="M8.5 8.5h7M8.5 12.5h5M8.5 16.5h3" />
    </svg>
  );
}

/** The X logo, filled. Strictly reserved for X platform syndication & analytics. */
export function XLogo({ size = 14, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={className} fill="currentColor" aria-hidden="true">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

/** The Threads logo, filled. */
export function ThreadsLogo({ size = 14, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={className} fill="currentColor" aria-hidden="true">
      <path d="M12.186 24h-.007c-3.581-.024-6.334-1.205-8.184-3.509C2.35 18.44 1.5 15.586 1.472 12.01v-.017c.03-3.579.879-6.43 2.525-8.482C5.845 1.205 8.6.024 12.18 0h.014c2.746.02 5.043.725 6.826 2.098 1.677 1.29 2.858 3.13 3.509 5.467l-2.04.569c-1.104-3.96-3.898-5.984-8.304-6.015-2.91.022-5.11.936-6.54 2.717C4.307 6.504 3.616 8.914 3.589 12c.027 3.086.718 5.496 2.057 7.164 1.43 1.783 3.631 2.698 6.54 2.717 2.623-.02 4.358-.631 5.8-2.045 1.647-1.613 1.618-3.593 1.09-4.798-.31-.71-.873-1.3-1.634-1.75-.192 1.352-.622 2.446-1.284 3.272-.886 1.102-2.14 1.704-3.73 1.79-1.202.065-2.361-.218-3.259-.801-1.063-.689-1.685-1.74-1.752-2.964-.065-1.19.408-2.285 1.33-3.082.88-.76 2.119-1.207 3.583-1.291a13.853 13.853 0 0 1 3.02.142c-.126-.742-.375-1.332-.75-1.757-.513-.586-1.308-.883-2.359-.89h-.029c-.844 0-1.992.232-2.721 1.32L7.734 7.847c.98-1.454 2.568-2.256 4.478-2.256h.044c3.194.02 5.097 1.975 5.287 5.388.108.046.216.094.321.142 1.49.7 2.58 1.761 3.154 3.07.797 1.82.871 4.79-1.548 7.158-1.85 1.81-4.094 2.628-7.277 2.65Zm1.003-11.69c-.242 0-.487.007-.739.021-1.836.103-2.98.946-2.916 2.143.067 1.256 1.452 1.839 2.784 1.767 1.224-.065 2.818-.543 3.086-3.71a10.5 10.5 0 0 0-2.215-.221z" />
    </svg>
  );
}

/** The Substack logo (two bars over a ribbon), filled. */
export function SubstackLogo({ size = 14, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={className} fill="currentColor" aria-hidden="true">
      <path d="M22.539 8.242H1.46V5.406h21.08v2.836zM1.46 10.812V24L12 18.11 22.54 24V10.812H1.46zM22.54 0H1.46v2.836h21.08V0z" />
    </svg>
  );
}
