import { useNav } from '@/app/nav';
import { haptic } from '@/app/haptics';
import { scrollPaneToTop, setMainTab, useMainTab, type MainTab } from '@/app/mainTab';
import { setNavElement } from '@/app/scrollChrome';
import { cn } from '@/lib/utils';
import Icon, { type IconName } from './Icon';

export const MAIN_TABS: Array<{ tab: MainTab; label: string; icon: IconName }> = [
  { tab: 'home', label: '首页', icon: 'home' },
  { tab: 'goals', label: '目标', icon: 'target' },
  { tab: 'analysis', label: '分析', icon: 'trend' },
  { tab: 'stats', label: '统计', icon: 'chart' },
];

/**
 * Refined iOS floating translucent navigation bar.
 * Keeps compose integrated inside the bar silhouette without a protruding orb,
 * maintaining mobile sticky chrome comfortably under 15% of viewport height.
 */
export default function BottomNav() {
  const current = useMainTab();
  const { push } = useNav();

  const item = ({ tab, label, icon }: (typeof MAIN_TABS)[number]) => {
    const active = current === tab;
    return (
      <button
        key={tab}
        type="button"
        onClick={() => {
          haptic('light');
          if (active) scrollPaneToTop(tab);
          else setMainTab(tab);
        }}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'pressable flex min-h-[44px] w-14 flex-col items-center justify-center gap-0.5 text-[10.5px] transition-colors duration-150',
          active ? 'text-x-fg' : 'text-x-gray/85',
        )}
      >
        <Icon name={icon} size={21} filled={active && tab === 'home'} strokeWidth={active ? 2.1 : 1.65} />
        <span className={cn('leading-none', active ? 'font-semibold' : 'font-normal')}>{label}</span>
      </button>
    );
  };

  return (
    <nav
      ref={setNavElement}
      aria-label="底部导航"
      className="absolute inset-x-3.5 z-30 flex h-[56px] items-center justify-around rounded-[24px] border px-1 backdrop-blur-2xl will-change-transform md:hidden"
      style={{
        bottom: 'max(10px, calc(env(safe-area-inset-bottom) - 4px))',
        background: 'var(--nav-bg)',
        borderColor: 'var(--nav-border)',
        boxShadow: 'var(--nav-shadow)',
      }}
    >
      {MAIN_TABS.slice(0, 2).map(item)}
      <button
        type="button"
        onClick={() => { haptic('medium'); push('Compose', {}); }}
        className="pressable flex h-10 w-10 items-center justify-center rounded-full bg-x-fg text-x-dark shadow-sm transition-transform"
        aria-label="写随想"
      >
        <Icon name="pencil" size={18} strokeWidth={1.9} />
      </button>
      {MAIN_TABS.slice(2).map(item)}
    </nav>
  );
}
