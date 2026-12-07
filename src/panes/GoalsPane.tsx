import { memo, useCallback, useMemo, useRef, useState } from 'react';
import TextareaAutosize from 'react-textarea-autosize';
import { haptic } from '@/app/haptics';
import { useMainTab } from '@/app/mainTab';
import { toast } from '@/app/toast';
import { useScrollChrome } from '@/app/scrollChrome';
import Icon from '@/components/Icon';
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
// iOS zooms into text fields under 16px; goal text follows the font-size setting above that.
const GOAL_FONT = { fontSize: 'max(16px, calc(16.5px * var(--font-scale)))' };

/** Return confirms, except while an input method is still composing (拼音 uses Return to commit). */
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
          small ? 'h-[18px] w-[18px]' : 'h-[21px] w-[21px]',
          goal.done ? 'border-x-blue bg-x-blue text-white' : 'border-x-gray/55 hover:border-x-fg/60',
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
  return (
    <li className={cn('flex items-start gap-3 py-2.5 transition-opacity duration-200', goal.done && 'opacity-65')}>
      <span className="-mt-1.5"><CheckButton goal={goal} remaining={remaining} /></span>
      {editing ? (
        <GoalEditor goal={goal} onDone={() => setEditing(false)} />
      ) : (
        <p
          onClick={() => setEditing(true)}
          style={GOAL_FONT}
          className={cn(
            'min-w-0 flex-1 cursor-text whitespace-pre-wrap break-words leading-[1.55] transition-colors',
            goal.done ? 'text-x-gray line-through decoration-x-gray/55' : 'text-x-fg',
          )}
        >
          {goal.text}
        </p>
      )}
    </li>
  );
}

function AddGoal({ day, placeholder }: { day: string; placeholder: string }) {
  const [text, setText] = useState('');
  const commit = () => { if (addGoal(day, text)) { haptic('light'); setText(''); } };
  return (
    <div className="flex items-start gap-3 py-2.5">
      <span className="-mt-1.5 flex h-[40px] w-[40px] -m-2 shrink-0 items-center justify-center text-x-gray/75" aria-hidden="true">
        <span className="flex h-[21px] w-[21px] items-center justify-center rounded-full border-[1.5px] border-dashed border-x-gray/45">
          <Icon name="plus" size={11} strokeWidth={2.6} />
        </span>
      </span>
      <TextareaAutosize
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
        className="min-w-0 flex-1 resize-none bg-transparent leading-[1.55] text-x-fg outline-none placeholder:text-x-gray/75"
      />
    </div>
  );
}

/** Offers the last day's unfinished goals while today's list is still empty. */
function CarryOver({ today, progress }: { today: string; progress: ReadonlyMap<string, DayProgress> }) {
  const from = lastUnfinishedDay(progress, today);
  const ids = useGoalIds(from ?? '');
  if (!from) return null;
  const pending = ids.filter((id) => store.getCell('goals', id, 'done') !== true);
  if (pending.length === 0) return null;
  return (
    <div className="mt-3 flex items-center gap-3 rounded-xl border border-x-border/80 bg-x-darker/40 px-3.5 py-2.5">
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
        className="pressable shrink-0 whitespace-nowrap rounded-lg bg-x-fg px-3 py-1.5 text-[13px] font-medium text-x-dark"
      >
        带到今天
      </button>
    </div>
  );
}

/** Compact 7-day Apple Health–style ring strip showing personal weekly momentum. */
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
    <div className="mt-5 grid grid-cols-7 gap-1 border-y border-x-border/70 py-3" aria-label="近 7 天完成节奏">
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
              active ? 'bg-x-darker' : (!isToday && total > 0 && 'hover:bg-x-hover'),
            )}
          >
            <span className={cn('text-[11px]', isToday ? 'font-semibold text-x-fg' : 'text-x-gray')}>
              {isToday ? '今天' : weekday}
            </span>
            <span className="relative flex h-7 w-7 items-center justify-center">
              <ProgressRing total={total} done={done} size={26} stroke={2.6} showEmpty />
              {complete && <Icon name="check" size={11} strokeWidth={2.8} className="text-x-blue" />}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Today: calm personal daily focus list. */
function Today({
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
  const ids = useGoalIds(today);
  const entry = progress.get(today);
  const streak = perfectStreak(progress, today);
  const complete = isComplete(entry);
  const remaining = entry ? entry.total - entry.done : 0;

  return (
    <section className="px-5 pt-7 md:px-7">
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[13px] text-x-gray">
            {formatDayCN(today)}
            {streak >= 2 && <span className="tabular-nums"> · 连续 {streak} 天完成</span>}
          </p>
          <h1 className="mt-0.5 text-[28px] font-semibold leading-tight tracking-tight text-x-fg">今天</h1>
        </div>
        {entry && entry.total > 0 && (
          <div className="relative mb-0.5 flex h-12 w-12 shrink-0 items-center justify-center" aria-label={`完成 ${entry.done}/${entry.total}`}>
            <ProgressRing total={entry.total} done={entry.done} size={48} stroke={3.5} className="absolute inset-0" />
            {complete
              ? <Icon name="check" size={20} strokeWidth={2.6} className="text-x-blue" />
              : <span className="text-[13px] font-semibold tabular-nums text-x-fg">{entry.done}/{entry.total}</span>}
          </div>
        )}
      </div>

      <WeekStrip today={today} progress={progress} selectedDay={selectedDay} onSelectDay={onSelectDay} />

      <ul className="mt-4 divide-y divide-x-border/50">
        {ids.map((id) => <GoalItem key={id} id={id} remaining={remaining} />)}
      </ul>
      <div className={cn(ids.length > 0 && 'border-t border-x-border/50')}>
        <AddGoal key={today} day={today} placeholder={ids.length === 0 ? '写下今天想完成的一件小事…' : '再加一条…'} />
      </div>
      {ids.length === 0 && <CarryOver today={today} progress={progress} />}
      {complete && entry && entry.total > 0 && (
        <p className="mt-4 text-[13px] text-x-blue">今天的目标已全部完成。</p>
      )}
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

/** One past day on a single quiet line; tap it to see (and still tick off) its goals. */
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
    <li className="border-b border-x-border/70 last:border-b-0">
      <button
        type="button"
        onClick={() => onToggle(day)}
        aria-expanded={expanded}
        className="flex min-h-[48px] w-full items-center gap-3 px-5 py-3 text-left transition-colors active:bg-x-hover hover:bg-x-hover/60 md:px-7"
      >
        <ProgressRing total={entry.total} done={entry.done} size={18} stroke={2.4} className="shrink-0" />
        <span className="shrink-0 text-[14.5px] text-x-fg">{name === '昨天' ? '昨天' : formatDayCN(day)}</span>
        <span className={cn('ml-auto shrink-0 text-[13px] tabular-nums', isComplete(entry) ? 'font-medium text-x-blue' : 'text-x-gray')}>
          {entry.done}/{entry.total}
        </span>
        <Icon name="chevronRight" size={14} className={cn('shrink-0 text-x-gray transition-transform duration-150', expanded && 'rotate-90')} />
      </button>
      {expanded && <HistoryGoalList day={day} />}
    </li>
  );
});

/** 每日目标: today's calm list + 7-day rhythm strip + past days kept quietly underneath. */
export default function GoalsPane() {
  const today = useToday();
  const progress = useGoalProgress();
  const scrollRef = useRef<HTMLDivElement>(null);
  useScrollChrome(scrollRef, null, useMainTab() === 'goals');
  const [shown, setShown] = useState(HISTORY_PAGE);
  const [openDays, setOpenDays] = useState<Record<string, boolean>>({});
  const past = useMemo(
    () => [...progress.keys()].filter((day) => day < today && progress.get(day)!.total > 0).sort().reverse(),
    [progress, today],
  );

  const toggleDay = useCallback((day: string) => {
    setOpenDays((prev) => ({ ...prev, [day]: !prev[day] }));
  }, []);

  return (
    <div ref={scrollRef} data-scroll-root className="relative h-full overflow-y-auto pb-28 md:pb-12">
      <Today
        today={today}
        progress={progress}
        selectedDay={past.find((d) => openDays[d]) ?? null}
        onSelectDay={(day) => setOpenDays((prev) => ({ ...prev, [day]: true }))}
      />
      {past.length > 0 && (
        <section className="mt-9">
          <h2 className="px-5 pb-2 text-[12.5px] font-medium text-x-gray md:px-7">往日回顾</h2>
          <ul className="border-t border-x-border/80">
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
    </div>
  );
}
