import { useMemo, useState } from 'react';
import type { ActivityComponentType } from '@stackflow/react';
import { AppScreen } from '@stackflow/plugin-basic-ui';
import { haptic } from '@/app/haptics';
import { useNav } from '@/app/nav';
import Icon from '@/components/Icon';
import PostRow from '@/components/PostRow';
import ScreenHeader from '@/components/ScreenHeader';
import { useGoalProgress, usePosts, useProfile, useToday } from '@/data/hooks';
import { isComplete } from '@/lib/goals';
import { cn, formatDayCN, toLocalDateKey } from '@/lib/utils';
import LifeWeeks from '@/panes/LifeWeeks';

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

/** 日历: the diary by month, or a life in weeks. Opened from 首页 (and the desktop rail). */
const CalendarActivity: ActivityComponentType<'Calendar'> = () => {
  const posts = usePosts();
  const profile = useProfile();
  const goals = useGoalProgress();
  const today = useToday();
  const { push } = useNav();
  const [view, setView] = useState<'month' | 'life'>('month');
  const [month, setMonth] = useState(() => new Date());
  const [selected, setSelected] = useState<string | null>(today);

  const byDay = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const post of posts) {
      const key = toLocalDateKey(post.createdAt);
      const ids = map.get(key);
      if (ids) ids.push(post.id);
      else map.set(key, [post.id]);
    }
    return map;
  }, [posts]);

  const year = month.getFullYear();
  const m = month.getMonth();
  const days = new Date(year, m + 1, 0).getDate();
  const blanks = new Date(year, m, 1).getDay();
  const selectedIds = selected ? byDay.get(selected) ?? [] : [];
  const selectedGoals = selected ? goals.get(selected) : undefined;

  const shift = (delta: number) => {
    haptic('light');
    setMonth(new Date(year, m + delta, 1));
    setSelected(null);
  };

  return (
    <AppScreen>
      <div className="flex h-full flex-col">
        <ScreenHeader
          title="日历"
          right={(
            <button
              type="button"
              onClick={() => {
                haptic('light');
                setMonth(new Date());
                setSelected(today);
                setView('month');
              }}
              className="whitespace-nowrap rounded-lg px-2.5 py-1 text-[14px] font-medium text-x-blue transition-colors hover:bg-x-blue/10"
            >
              今天
            </button>
          )}
        />
        <div className="flex border-b border-x-border/80" role="tablist">
          {(['month', 'life'] as const).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={view === key}
              onClick={() => {
                haptic('light');
                setView(key);
              }}
              className={cn(
                'relative flex-1 py-2.5 text-[14.5px] transition-colors',
                view === key ? 'font-semibold text-x-fg' : 'text-x-gray hover:text-x-fg',
              )}
            >
              {key === 'month' ? '月历' : '人生周历'}
              {view === key && <span className="absolute bottom-0 left-1/2 h-[2px] w-10 -translate-x-1/2 rounded-full bg-x-fg" />}
            </button>
          ))}
        </div>

        <div data-scroll-root className="relative flex-1 overflow-y-auto pb-16">
          {view === 'life' ? (
            profile.birthDate ? (
              <LifeWeeks birthDate={profile.birthDate} posts={posts} />
            ) : (
              <div className="px-8 py-16 text-center">
                <p className="text-[14.5px] leading-relaxed text-x-gray">填上出生日期，这里会按 80 岁把一生按周铺开，大约 4160 格。</p>
                <button
                  type="button"
                  onClick={() => push('Settings', {})}
                  className="pressable mt-5 rounded-full bg-x-fg px-5 py-2 text-[14px] font-semibold text-x-dark"
                >
                  去填写
                </button>
              </div>
            )
          ) : (
            <>
              <div className="mx-auto max-w-[560px] px-4 pb-3 pt-4 md:px-6">
                <div className="mb-3 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => shift(-1)}
                    className="pressable flex h-9 w-9 items-center justify-center rounded-full text-x-gray hover:bg-x-hover hover:text-x-fg"
                    aria-label="上个月"
                  >
                    <Icon name="chevronLeft" size={18} />
                  </button>
                  <h2 className="text-[16px] font-semibold tabular-nums tracking-tight text-x-fg">
                    {year} 年 {m + 1} 月
                  </h2>
                  <button
                    type="button"
                    onClick={() => shift(1)}
                    className="pressable flex h-9 w-9 items-center justify-center rounded-full text-x-gray hover:bg-x-hover hover:text-x-fg"
                    aria-label="下个月"
                  >
                    <Icon name="chevronRight" size={18} />
                  </button>
                </div>

                <div className="mb-1.5 grid grid-cols-7 text-center text-[11.5px] font-medium text-x-gray/80">
                  {WEEKDAYS.map((d) => <div key={d} className="py-1">{d}</div>)}
                </div>

                <div className="grid grid-cols-7 gap-1">
                  {Array.from({ length: blanks }, (_, i) => <div key={`b${i}`} />)}
                  {Array.from({ length: days }, (_, i) => {
                    const key = toLocalDateKey(new Date(year, m, i + 1));
                    const count = byDay.get(key)?.length ?? 0;
                    const isSelected = selected === key;
                    const isToday = key === today;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          haptic('light');
                          setSelected(isSelected ? null : key);
                        }}
                        aria-label={`${formatDayCN(key)}，${count} 条`}
                        className={cn(
                          'flex aspect-square flex-col items-center justify-center rounded-xl text-[14px] tabular-nums transition-colors',
                          isSelected
                            ? 'bg-x-fg font-semibold text-x-dark'
                            : isToday
                              ? 'border border-x-blue/50 bg-x-blue/[0.06] font-semibold text-x-blue'
                              : count > 0
                                ? 'font-medium text-x-fg hover:bg-x-hover'
                                : 'text-x-gray/75 hover:bg-x-hover',
                        )}
                      >
                        <span>{i + 1}</span>
                        <span
                          className={cn(
                            'mt-0.5 h-1 w-1 rounded-full',
                            count > 0 ? (isSelected ? 'bg-x-dark' : 'bg-x-blue') : 'bg-transparent',
                          )}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              {selected && (
                <section className="mt-2 border-t border-x-border/80">
                  <div className="flex items-center justify-between px-4 py-2.5 text-[12.5px] tabular-nums text-x-gray md:px-6">
                    <span>{formatDayCN(selected)} · {selectedIds.length} 条</span>
                    {selectedGoals && selectedGoals.total > 0 && (
                      <span className={cn('flex items-center gap-1', isComplete(selectedGoals) && 'font-medium text-x-blue')}>
                        <Icon name="target" size={13} />
                        目标 {selectedGoals.done}/{selectedGoals.total}
                      </span>
                    )}
                  </div>
                  {selectedIds.length === 0
                    ? <p className="px-8 py-12 text-center text-[14px] text-x-gray">这一天没有记录。</p>
                    : selectedIds.map((id) => <PostRow key={id} id={id} />)}
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </AppScreen>
  );
};

export default CalendarActivity;
