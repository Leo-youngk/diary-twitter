import { useNav } from '@/app/nav';
import { haptic } from '@/app/haptics';
import { scrollPaneToTop, setMainTab, useMainTab, type MainTab } from '@/app/mainTab';
import { setNavElement } from '@/app/scrollChrome';
import { cn } from '@/lib/utils';
import Icon, { type IconName } from './Icon';

export const MAIN_TABS: Array<{ tab: MainTab; label: string; icon: IconName }> = [
  { tab: 'home', label: '随想', icon: 'home' },
  { tab: 'goals', label: '目标', icon: 'target' },
  { tab: 'analysis', label: '分析', icon: 'trend' },
  { tab: 'stats', label: '统计', icon: 'chart' },
];

/**
 * Clean iOS-native edge-to-edge bottom navigation bar with a calm centered
 * compose trigger and zero floating obstruction over timeline content.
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
        aria-label={label}
        className={cn(
          'pressable flex h-[48px] flex-1 flex-col items-center justify-center gap-0.5 transition-colors duration-150',
          active ? 'text-x-fg' : 'text-x-gray/75',
        )}
      >
        <Icon name={icon} size={21} filled={active && tab === 'home'} strokeWidth={active ? 2.05 : 1.65} />
        <span className={cn('text-[10px] leading-none', active ? 'font-semibold' : 'font-normal')}>{label}</span>
      </button>
    );
  };

  return (
    <nav
      ref={setNavElement}
      aria-label="底部导航"
      className="frosted absolute inset-x-0 bottom-0 z-30 border-t border-x-border/70 will-change-transform md:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="flex h-[54px] items-center justify-around px-2">
        {MAIN_TABS.slice(0, 2).map(item)}
        <div className="flex flex-1 items-center justify-center">
          <button
            type="button"
            onClick={() => { haptic('medium'); push('Compose', {}); }}
            className="pressable flex h-10 w-10 items-center justify-center rounded-full bg-x-darker text-x-fg ring-1 ring-inset ring-x-border/80 transition-colors active:bg-x-hover"
            aria-label="写随想"
          >
            <Icon name="plus" size={20} strokeWidth={2} />
          </button>
        </div>
        {MAIN_TABS.slice(2).map(item)}
      </div>
    </nav>
  );
}
