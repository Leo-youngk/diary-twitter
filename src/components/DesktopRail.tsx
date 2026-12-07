import { actions } from '@/app/stack';
import { acquireNavigation } from '@/app/nav';
import { openComposer } from '@/app/keyboard';
import { isWideDesktop, returnToDesktopMain, writeOnDesktop } from '@/app/desktopPanel';
import { setMainTab, useMainTab, type MainTab } from '@/app/mainTab';
import { useProfileIdentity } from '@/data/hooks';
import { cn } from '@/lib/utils';
import Avatar from './Avatar';
import { MAIN_TABS } from './BottomNav';
import Icon, { JournalMark } from './Icon';

const TAB_KEYS: Record<MainTab, string> = {
  home: '1',
  goals: '2',
  analysis: '3',
  stats: '4',
};

/** Wide screens: Linear × Notion restraint — crisp left navigation rail with subtle keyboard hints. */
export default function DesktopRail() {
  const current = useMainTab();
  const profile = useProfileIdentity();

  const goMain = (tab: MainTab) => {
    setMainTab(tab);
    if (location.pathname !== '/' && !returnToDesktopMain()) actions.replace('Main', {}, { animate: false });
  };

  const write = () => {
    if (isWideDesktop()) {
      if (writeOnDesktop() && location.pathname !== '/' && !returnToDesktopMain()) actions.replace('Main', {}, { animate: false });
    } else if (acquireNavigation(150)) {
      openComposer(() => actions.push('Compose', {}, { animate: false }));
    }
  };

  const navRow = (active: boolean) => cn(
    'group flex items-center justify-center gap-3 rounded-xl px-3 py-2.5 text-[14.5px] transition-colors lg:justify-start',
    active
      ? 'bg-x-darker font-semibold text-x-fg'
      : 'text-x-gray hover:bg-x-hover hover:text-x-fg',
  );

  return (
    <aside
      aria-label="主导航"
      className="hidden w-[72px] shrink-0 flex-col items-center gap-1 py-5 pr-3 md:flex lg:w-[212px] lg:items-stretch lg:pr-4 xl:w-[220px]"
    >
      {/* Brand lockup */}
      <button
        type="button"
        onClick={() => goMain('home')}
        className="mb-4 flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left transition-colors hover:bg-x-hover"
      >
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-x-border bg-x-darker text-x-fg">
          <JournalMark size={16} />
        </div>
        <div className="hidden min-w-0 lg:block">
          <p className="text-[16px] font-semibold leading-tight tracking-tight text-x-fg">随想</p>
          <p className="mt-0.5 text-[11px] leading-none text-x-gray">私人思想记录</p>
        </div>
      </button>

      {/* Primary tabs */}
      <div className="flex flex-col gap-0.5">
        {MAIN_TABS.map(({ tab, label, icon }) => {
          const active = current === tab;
          return (
            <button
              key={tab}
              type="button"
              aria-label={label}
              aria-current={active ? 'page' : undefined}
              onClick={() => goMain(tab)}
              className={navRow(active)}
            >
              <Icon name={icon} size={19} filled={active && tab === 'home'} strokeWidth={active ? 2 : 1.65} />
              <span className="hidden flex-1 text-left lg:inline">{label}</span>
              <kbd className="hidden font-mono text-[11px] text-x-gray/50 opacity-0 transition-opacity group-hover:opacity-100 lg:inline">
                {TAB_KEYS[tab]}
              </kbd>
            </button>
          );
        })}
      </div>

      <div className="my-2.5 border-t border-x-border/60" />

      {/* Secondary destinations */}
      <div className="flex flex-col gap-0.5">
        <button
          type="button"
          aria-label="日历"
          onClick={() => { if (acquireNavigation()) actions.push('Calendar', {}); }}
          className={navRow(false)}
        >
          <Icon name="calendar" size={19} />
          <span className="hidden flex-1 text-left lg:inline">日历</span>
          <kbd className="hidden font-mono text-[11px] text-x-gray/50 opacity-0 transition-opacity group-hover:opacity-100 lg:inline">C</kbd>
        </button>
        <button
          type="button"
          aria-label="设置"
          onClick={() => { if (acquireNavigation()) actions.push('Settings', {}); }}
          className={navRow(false)}
        >
          <Icon name="gear" size={19} />
          <span className="hidden flex-1 text-left lg:inline">设置</span>
          <kbd className="hidden font-mono text-[11px] text-x-gray/50 opacity-0 transition-opacity group-hover:opacity-100 lg:inline">,</kbd>
        </button>
      </div>

      {/* Primary compose CTA — high-contrast ink button, calmer than loud blue */}
      <button
        type="button"
        aria-label="写随想"
        onClick={write}
        className="pressable mt-4 flex h-10 w-10 items-center justify-center gap-2 rounded-xl bg-x-fg px-3 text-[14px] font-semibold text-x-dark transition-opacity hover:opacity-90 lg:w-full lg:justify-between"
      >
        <span className="flex items-center gap-2">
          <Icon name="pencil" size={16} strokeWidth={1.9} />
          <span className="hidden lg:inline">写随想</span>
        </span>
        <kbd className="hidden rounded bg-x-dark/15 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-x-dark/75 lg:inline">N</kbd>
      </button>

      {/* Profile anchor */}
      <button
        type="button"
        onClick={() => { if (acquireNavigation()) actions.push('Profile', {}); }}
        className="mt-auto flex items-center justify-center gap-2.5 rounded-xl p-2 text-left transition-colors hover:bg-x-hover lg:justify-start"
      >
        <Avatar src={profile.avatar} name={profile.displayName} size={34} />
        <span className="hidden min-w-0 flex-1 lg:block">
          <span className="block truncate text-[13.5px] font-semibold leading-tight text-x-fg">{profile.displayName}</span>
          <span className="mt-0.5 block truncate text-[12px] leading-tight text-x-gray">@{profile.username}</span>
        </span>
      </button>
    </aside>
  );
}
