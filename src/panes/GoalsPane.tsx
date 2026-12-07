import { memo, useCallback, useMemo, useRef, useState, type RefObject } from 'react';
import TextareaAutosize from 'react-textarea-autosize';
import { haptic } from '@/app/haptics';
import { useMainTab } from '@/app/mainTab';
import { toast } from '@/app/toast';
import { useScrollChrome } from '@/app/scrollChrome';
import Icon from '@/components/Icon';
import PaneHeader from '@/components/PaneHeader';
import PaneLayout from '@/components/PaneLayout';
import ProgressRing from '@/components/ProgressRing';
import {
  addGoal, carryOverGoals, deleteGoal, MAX_GOAL_LENGTH, renameGoal, restoreGoal, toggleGoal,
} from '@/data/actions';
import { useGoal, useGoalIds, useGoalProgress, useToday, type Goal } from '@/data/hooks';
import { store } from '@/data/store';
import { isComplete, lastUnfinishedDay, perfectStreak, type DayProgress } from '@/lib/goals';
import { addDays, cn, formatDayCN, parseDateKey, relativeDayName } from '@/lib/utils';

const HISTORY_PAGE = 60;
const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
const GOAL_GREEN = '#34a853';
const GOAL_FONT = { fontSize: 'max(15.5px, calc(16px * var(--font-scale)))' };

function isEnter(e: React.KeyboardEvent): boolean {
  return e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229;
}

function removeGoal(id: string): void {
  const row = deleteGoal(id);
  if (row) toast('已删除目标', 'info', { label: '撤销', run: () => restoreGoal(id, row) });
}

function CheckButton({ goal, small = false, remaining = 0 }: { goal: Goal; small?: boolean; remaining?: number }) {
  const [tapped, setTapped] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        setTapped(true);
        haptic(!goal.done && remaining === 1 ? 'success' : 'light');
        toggleGoal(goal.id);
      }}
      aria-pressed={goal.done}
      aria-label={goal.done ? `取消完成：${goal.text}` : `完成：${goal.text}`}
      className="-m-2 flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center p-2"
    >
      <span
        className={cn(
          'flex items-center justify-center rounded-full border-[1.75px] transition-all duration-150',
          small ? 'h-[18px] w-[18px]' : 'h-[22px] w-[22px]',
          goal.done
            ? 'border-emerald-500 bg-emerald-500 text-white'
            : 'border-emerald-600/55 hover:border-emerald-500 dark:border-emerald-400/55',
          goal.done && tapped && 'check-pop',
        )}
      >
        {goal.done && <Icon name="check" size={small ? 11 : 12} strokeWidth={3} />}
      </span>
    </button>
  );
}

function GoalEditor({ goal, onDone }: { goal: Goal; onDone: () => void }) {
  const [text, setText] = useState(goal.text);
  const skipSave = useRef(false);
  const finish = () => {
    if (!skipSave.current) {
      if (text.trim()) renameGoal(goal.id, text);
      else removeGoal(goal.id);
    }
    onDone();
  };
  return (
    <div className="flex min-w-0 flex-1 items-start gap-2">
      <TextareaAutosize
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        onFocus={(e) => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)}
        onBlur={finish}
        onKeyDown={(e) => {
          if (isEnter(e)) { e.preventDefault(); e.currentTarget.blur(); }
          if (e.key === 'Escape') { skipSave.current = true; e.currentTarget.blur(); }
        }}
        enterKeyHint="done"
        maxLength={MAX_GOAL_LENGTH}
        style={GOAL_FONT}
        className="min-w-0 flex-1 resize-none bg-transparent leading-[1.55] text-x-fg outline-none"
      />
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => { skipSave.current = true; removeGoal(goal.id); onDone(); }}
        className="-m-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-x-gray hover:bg-x-hover hover:text-x-danger"
        aria-label="删除目标"
      >
        <Icon name="trash" size={17} />
      </button>
    </div>
  );
}

function GoalItem({ id, remaining }: { id: string; remaining: number }) {
  const goal = useGoal(id);
  const [editing, setEditing] = useState(false);
  if (!goal) return null;

  if (goal.done && !editing) {
    return (
      <li className="mt-2.5 flex items-center gap-3 rounded-2xl bg-x-darker/60 px-3.5 py-3 ring-1 ring-inset ring-x-border/50 transition-colors">
        <CheckButton goal={goal} remaining={remaining} />
        <div className="min-w-0 flex-1 cursor-text" onClick={() => setEditing(true)}>
          <p className="truncate text-[15px] font-medium text-x-fg/80">{goal.text}</p>
          <p className="mt-0.5 text-[11.5px] text-x-gray/80">已完成</p>
        </div>
      </li>
    );
  }

  return (
    <li className="flex items-start gap-3 border-b border-x-border/50 py-3.5 last:border-b-0">
      <span className="-mt-1"><CheckButton goal={goal} remaining={remaining} /></span>
      {editing ? (
        <GoalEditor goal={goal} onDone={() => setEditing(false)} />
      ) : (
        <div className="min-w-0 flex-1 cursor-text" onClick={() => setEditing(true)}>
          <p style={GOAL_FONT} className="whitespace-pre-wrap break-words leading-[1.55] text-x-fg">
            {goal.text}
          </p>
        </div>
      )}
    </li>
  );
}

function AddGoal({
  day,
  placeholder,
  inputRef,
}: {
  day: string;
  placeholder: string;
  inputRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const [text, setText] = useState('');
  const commit = () => { if (addGoal(day, text)) { haptic('light'); setText(''); } };
  return (
    <div className="flex items-start gap-3 py-3.5">
      <span className="-m-2 -mt-1 flex h-[40px] w-[40px] shrink-0 items-center justify-center text-x-gray/70" aria-hidden="true">
        <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full border-[1.5px] border-dashed border-x-gray/45">
          <Icon name="plus" size={11} strokeWidth={2.5} />
        </span>
      </span>
      <TextareaAutosize
        ref={inputRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (!isEnter(e)) return;
          e.preventDefault();
          if (text.trim()) commit();
          else e.currentTarget.blur();
        }}
        placeholder={placeholder}
        enterKeyHint="done"
        maxLength={MAX_GOAL_LENGTH}
        style={GOAL_FONT}
        className="min-w-0 flex-1 resize-none bg-transparent leading-[1.55] text-x-fg outline-none placeholder:text-x-gray/70"
      />
    </div>
  );
}

function CarryOver({ today, progress }: { today: string; progress: ReadonlyMap<string, DayProgress> }) {
  const from = lastUnfinishedDay(progress, today);
  const ids = useGoalIds(from ?? '');
  if (!from) return null;
  const pending = ids.filter((id) => store.getCell('goals', id, 'done') !== true);
  if (pending.length === 0) return null;
  return (
    <div className="mt-3 flex items-center gap-3 rounded-2xl bg-x-darker/55 px-4 py-3 ring-1 ring-inset ring-x-border/50">
      <p className="min-w-0 flex-1 text-[13.5px] text-x-gray">
        {relativeDayName(from, today)}还有 <span className="font-medium tabular-nums text-x-fg">{pending.length}</span> 件未完成
      </p>
      <button
        type="button"
        onClick={() => {
          if (carryOverGoals(from, today) > 0) {
            haptic('light');
            toast('已带到今天');
          }
        }}
        className="pressable shrink-0 whitespace-nowrap rounded-full bg-x-fg px-3.5 py-1.5 text-[12.5px] font-medium text-x-dark"
      >
        带到今天
      </button>
    </div>
  );
}

function WeekStrip({
  today,
  progress,
  selectedDay,
  onSelectDay,
}: {
  today: string;
  progress: ReadonlyMap<string, DayProgress>;
  selectedDay: string | null;
  onSelectDay: (day: string) => void;
}) {
  const days = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)),
    [today],
  );
  return (
    <div className="mt-7 grid grid-cols-7 gap-1 rounded-2xl bg-x-darker/45 px-2 py-3 ring-1 ring-inset ring-x-border/50" aria-label="近 7 天完成节奏">
      {days.map((day) => {
        const entry = progress.get(day);
        const isToday = day === today;
        const done = entry?.done ?? 0;
        const total = entry?.total ?? 0;
        const complete = isComplete(entry);
        const weekday = WEEKDAYS[parseDateKey(day).getDay()];
        const active = selectedDay === day;
        return (
          <button
            key={day}
            type="button"
            disabled={isToday || total === 0}
            onClick={() => onSelectDay(day)}
            aria-label={`${formatDayCN(day)}${total > 0 ? `，完成 ${done}/${total}` : '，无记录'}`}
            className={cn(
              'flex flex-col items-center gap-1.5 rounded-xl py-1.5 transition-colors disabled:cursor-default',
              active ? 'bg-x-dark shadow-sm' : (!isToday && total > 0 && 'hover:bg-x-hover'),
            )}
          >
            <span className={cn('text-[11px]', isToday ? 'font-semibold text-x-fg' : 'text-x-gray')}>
              {isToday ? '今天' : weekday}
            </span>
            <span className="relative flex h-7 w-7 items-center justify-center">
              <ProgressRing total={total} done={done} size={26} stroke={2.6} color={GOAL_GREEN} showEmpty />
              {complete && <Icon name="check" size={11} strokeWidth={2.8} className="text-emerald-600 dark:text-emerald-400" />}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Today({
  today,
  progress,
  selectedDay,
  onSelectDay,
  addInputRef,
}: {
  today: string;
  progress: ReadonlyMap<string, DayProgress>;
  selectedDay: string | null;
  onSelectDay: (day: string) => void;
  addInputRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const ids = useGoalIds(today);
  const entry = progress.get(today);
  const total = entry?.total ?? 0;
  const done = entry?.done ?? 0;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const streak = perfectStreak(progress, today);
  const remaining = total - done;

  return (
    <section className="px-5 pt-5 md:px-7">
      <div className="flex flex-col items-center pb-5 pt-2">
        <div className="relative flex h-[144px] w-[144px] items-center justify-center" aria-label={`今日进度 ${pct}%，完成 ${done}/${total}`}>
          <ProgressRing total={total} done={done} size={144} stroke={10} color={GOAL_GREEN} showEmpty className="absolute inset-0" />
          <div className="flex flex-col items-center text-center">
            <span className="text-[11.5px] text-x-gray">今日进度</span>
            <span className="mt-0.5 text-[34px] font-bold leading-none tracking-tight tabular-nums text-x-fg">{pct}%</span>
            <span className="mt-1 text-[12px] tabular-nums text-x-gray">{done} / {total}</span>
          </div>
        </div>
        <p className="mt-3 text-[12.5px] text-x-gray">
          {formatDayCN(today)}
          {streak >= 2 && <span className="tabular-nums text-emerald-600 dark:text-emerald-400"> · 连续 {streak} 天完成</span>}
        </p>
      </div>

      <ul className="mt-2">
        {ids.map((id) => <GoalItem key={id} id={id} remaining={remaining} />)}
      </ul>

      <div className={cn(ids.length > 0 && 'mt-1 border-t border-x-border/50')}>
        <AddGoal
          key={today}
          day={today}
          inputRef={addInputRef}
          placeholder={ids.length === 0 ? '写下今天想完成的一件小事…' : '添加目标…'}
        />
      </div>

      {ids.length === 0 && <CarryOver today={today} progress={progress} />}

      <WeekStrip today={today} progress={progress} selectedDay={selectedDay} onSelectDay={onSelectDay} />
    </section>
  );
}

const HistoryGoal = memo(function HistoryGoal({ id }: { id: string }) {
  const goal = useGoal(id);
  if (!goal) return null;
  return (
    <li className={cn('flex items-start gap-2.5 py-1.5', goal.done && 'opacity-70')}>
      <span className="-mt-1.5"><CheckButton goal={goal} small /></span>
      <p className={cn('min-w-0 flex-1 whitespace-pre-wrap break-words text-[14.5px] leading-[1.55]', goal.done ? 'text-x-gray line-through decoration-x-gray/60' : 'text-x-fg')}>
        {goal.text}
      </p>
    </li>
  );
});

function HistoryGoalList({ day }: { day: string }) {
  const ids = useGoalIds(day);
  return (
    <ul className="px-5 pb-3.5 pl-12 md:px-7 md:pl-14">
      {ids.map((id) => <HistoryGoal key={id} id={id} />)}
    </ul>
  );
}

const HistoryDay = memo(function HistoryDay({
  day,
  today,
  entry,
  expanded,
  onToggle,
}: {
  day: string;
  today: string;
  entry: DayProgress;
  expanded: boolean;
  onToggle: (day: string) => void;
}) {
  const name = relativeDayName(day, today);
  return (
    <li className="border-b border-x-border/60 last:border-b-0">
      <button
        type="button"
        onClick={() => onToggle(day)}
        aria-expanded={expanded}
        className="flex min-h-[48px] w-full items-center gap-3 px-5 py-3 text-left transition-colors active:bg-x-hover hover:bg-x-hover/60 md:px-7"
      >
        <ProgressRing total={entry.total} done={entry.done} size={18} stroke={2.4} color={GOAL_GREEN} className="shrink-0" />
        <span className="shrink-0 text-[14.5px] text-x-fg">{name === '昨天' ? '昨天' : formatDayCN(day)}</span>
        <span className={cn('ml-auto shrink-0 text-[13px] tabular-nums', isComplete(entry) ? 'font-medium text-emerald-600 dark:text-emerald-400' : 'text-x-gray')}>
          {entry.done}/{entry.total}
        </span>
        <Icon name="chevronRight" size={14} className={cn('shrink-0 text-x-gray transition-transform duration-150', expanded && 'rotate-90')} />
      </button>
      {expanded && <HistoryGoalList day={day} />}
    </li>
  );
});

export default function GoalsPane() {
  const today = useToday();
  const progress = useGoalProgress();
  const scrollRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const addInputRef = useRef<HTMLTextAreaElement>(null);
  useScrollChrome(scrollRef, headerRef, useMainTab() === 'goals');
  const [shown, setShown] = useState(HISTORY_PAGE);
  const [openDays, setOpenDays] = useState<Record<string, boolean>>({});
  const past = useMemo(
    () => [...progress.keys()].filter((day) => day < today && progress.get(day)!.total > 0).sort().reverse(),
    [progress, today],
  );

  const toggleDay = useCallback((day: string) => {
    setOpenDays((prev) => ({ ...prev, [day]: !prev[day] }));
  }, []);

  const focusAddGoal = () => {
    addInputRef.current?.focus();
    addInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <PaneLayout
      scrollRef={scrollRef}
      headerRef={headerRef}
      className="pb-28 md:pb-12"
      header={(
        <PaneHeader
          title="目标"
          ref={headerRef}
          right={(
            <button
              type="button"
              onClick={focusAddGoal}
              aria-label="添加今日目标"
              className="pressable flex h-9 w-9 items-center justify-center rounded-full text-x-fg hover:bg-x-hover"
            >
              <Icon name="plus" size={20} strokeWidth={2} />
            </button>
          )}
        />
      )}
    >
      <Today
        today={today}
        progress={progress}
        selectedDay={past.find((d) => openDays[d]) ?? null}
        onSelectDay={(day) => setOpenDays((prev) => ({ ...prev, [day]: true }))}
        addInputRef={addInputRef}
      />
      {past.length > 0 && (
        <section className="mt-8">
          <h2 className="px-5 pb-2 text-[12.5px] font-medium text-x-gray md:px-7">往日回顾</h2>
          <ul className="border-t border-x-border/60">
            {past.slice(0, shown).map((day) => (
              <HistoryDay
                key={day}
                day={day}
                today={today}
                entry={progress.get(day)!}
                expanded={Boolean(openDays[day])}
                onToggle={toggleDay}
              />
            ))}
            {past.length > shown && (
              <li>
                <button type="button" onClick={() => setShown(shown + HISTORY_PAGE)} className="w-full py-3.5 text-[13.5px] text-x-gray hover:text-x-fg">
                  展开更早的 {past.length - shown} 天
                </button>
              </li>
            )}
          </ul>
        </section>
      )}
    </PaneLayout>
  );
}
