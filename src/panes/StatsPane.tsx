import { useEffect, useMemo, useRef, useState } from 'react';
import { useMainTab } from '@/app/mainTab';
import { useNav } from '@/app/nav';
import { useScrollChrome } from '@/app/scrollChrome';
import ChannelStats from '@/components/ChannelStats';
import PaneHeader from '@/components/PaneHeader';
import PaneLayout from '@/components/PaneLayout';
import { ActivityHeatmap, Tile, TrendLine } from '@/components/StatsParts';
import { DataDetails, GrowthDashboard } from '@/components/XGrowth';
import { checkX } from '@/data/connection';
import { useMinute, usePosts, useToday, useXAccount, useXFollowers, useXMetrics, useXTweets } from '@/data/hooks';
import { computePersonalDiaryStats } from '@/lib/diaryStats';
import type { Channel } from '@/lib/schema';
import { cn, parseDateKey } from '@/lib/utils';
import { followerChange, xInsights } from '@/lib/xInsights';

type StatsSource = 'diary' | 'x' | Channel;

const SOURCES: Array<[StatsSource, string]> = [
  ['diary', '写作'],
  ['x', 'X'],
  ['substack', 'Substack'],
  ['threads', 'Threads'],
];

const PERIODS: Array<[number, string]> = [
  [7, '7天'],
  [30, '30天'],
  [90, '90天'],
  [365, '1年'],
];

const WEEKDAY_SHORT = ['日', '一', '二', '三', '四', '五', '六'];
const numFmt = new Intl.NumberFormat('zh-CN');

function pctDelta(current: number, previous: number): { text: string; tone: 'positive' | 'negative' | 'neutral' } | null {
  if (previous <= 0) return null;
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) return { text: '持平', tone: 'neutral' };
  return {
    text: `${pct > 0 ? '↑ +' : '↓ '}${pct}%`,
    tone: pct > 0 ? 'positive' : 'negative',
  };
}

/** Crisp 7-day vertical bar chart with weekday labels underneath. */
function SevenDayBars({ data }: { data: ReadonlyArray<{ key: string; label: string; count: number }> }) {
  const [picked, setPicked] = useState<string | null>(null);
  const max = Math.max(1, ...data.map((d) => d.count));
  const peakKey = data.reduce((best, item) => (item.count > best.count ? item : best), data[0])?.key;
  const active = data.find((d) => d.key === picked);

  return (
    <div className="mt-4">
      {active && (
        <p className="mb-1 text-[12px] tabular-nums text-x-gray">
          {active.label} · <strong className="font-semibold text-x-fg">{active.count}</strong> 条
        </p>
      )}
      <div className="flex h-28 items-end gap-2.5 px-1" role="img" aria-label="近 7 天每日记录柱状图">
        {data.map((d) => {
          const pct = d.count === 0 ? 6 : Math.max(14, Math.round((d.count / max) * 100));
          const highlight = picked ? d.key === picked : d.count > 0 && d.key === peakKey;
          const weekday = WEEKDAY_SHORT[parseDateKey(d.key).getDay()];
          return (
            <button
              key={d.key}
              type="button"
              onClick={() => setPicked((cur) => (cur === d.key ? null : d.key))}
              onPointerEnter={() => setPicked(d.key)}
              onPointerLeave={() => setPicked(null)}
              aria-label={`${d.label} ${d.count} 条`}
              className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2 focus-visible:outline-none"
            >
              <span
                className="w-full max-w-[20px] rounded-t-md transition-all duration-200"
                style={{
                  height: `${pct}%`,
                  background: d.count === 0 ? 'var(--color-x-border)' : 'var(--chart-bar)',
                  opacity: d.count === 0 ? 0.5 : highlight ? 0.92 : 0.34,
                }}
              />
              <span className={cn('text-[11.5px] leading-none', highlight ? 'font-medium text-x-fg' : 'text-x-gray/80')}>
                {weekday}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PersonalDiaryView({ days }: { days: number }) {
  const posts = usePosts();
  const today = useToday();
  const stats = useMemo(() => computePersonalDiaryStats(posts, today, days), [posts, today, days]);
  const periodLabel = PERIODS.find(([d]) => d === days)?.[1] ?? `${days}天`;
  const postDelta = pctDelta(stats.periodPosts, stats.prevPeriodPosts);
  const charDelta = pctDelta(stats.periodChars, stats.prevPeriodChars);
  const avgDelta = pctDelta(stats.avgCharsPerPost, stats.prevAvgCharsPerPost);
  const maxBucket = Math.max(1, ...stats.timeBuckets.map((b) => b.count));

  if (posts.length === 0) {
    return (
      <div className="px-6 py-20 text-center">
        <p className="text-[16px] font-medium text-x-fg">还没有写作记录</p>
        <p className="mt-1.5 text-[14px] text-x-gray">写下第一条随想后，这里会安静呈现你的写作节律。</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 px-4 py-5 md:px-6">
      <section>
        <p className="text-[12.5px] text-x-gray">近 {periodLabel}记录</p>
        <div className="mt-1 flex items-baseline gap-2.5">
          <p className="text-[32px] font-semibold leading-none tracking-tight tabular-nums text-x-fg">
            {numFmt.format(stats.periodPosts)}
            <span className="ml-1 text-[14px] font-normal text-x-gray">条</span>
          </p>
          {postDelta && (
            <span
              className={cn(
                'text-[12.5px] font-medium tabular-nums',
                postDelta.tone === 'positive'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : postDelta.tone === 'negative'
                    ? 'text-x-danger'
                    : 'text-x-gray',
              )}
            >
              {postDelta.text}
            </span>
          )}
        </div>
        {days === 7 ? (
          <SevenDayBars data={stats.dailySeries} />
        ) : (
          <div className="mt-4">
            <TrendLine
              data={stats.dailySeries.map((d) => ({ key: d.key, label: d.label, value: d.count }))}
              label={`近 ${periodLabel}每日写作条数`}
              unit="条"
            />
          </div>
        )}
      </section>

      <div className="grid grid-cols-2 gap-3">
        <Tile
          label={`近 ${periodLabel}字数`}
          value={numFmt.format(stats.periodChars)}
          delta={charDelta?.text}
          tone={charDelta?.tone ?? 'neutral'}
          note={`累计 ${numFmt.format(stats.totalPosts)} 条`}
        />
        <Tile
          label="平均字数/条"
          value={stats.avgCharsPerPost > 0 ? numFmt.format(stats.avgCharsPerPost) : '—'}
          delta={avgDelta?.text}
          tone={avgDelta?.tone ?? 'neutral'}
          note={`本期活跃 ${stats.activeDays} 天`}
        />
        <Tile
          label="连续写作"
          value={`${stats.currentStreak} 天`}
          note={`最长连续 ${stats.longestStreak} 天`}
        />
        <Tile
          label="私人 / 公开"
          value={`${stats.privateCount} / ${stats.publicCount}`}
          note="仅本地日记 vs 已同步"
        />
      </div>

      <section className="pt-1">
        <h2 className="mb-3 text-[15px] font-semibold text-x-fg">写作节律</h2>
        <ActivityHeatmap cells={stats.heatmap} />
      </section>

      <section className="pt-1">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-[15px] font-semibold text-x-fg">时段分布</h2>
          <span className="text-[12px] text-x-gray">近 {periodLabel}</span>
        </div>
        <div className="space-y-2.5 rounded-2xl bg-x-darker/45 p-4 ring-1 ring-inset ring-x-border/50">
          {stats.timeBuckets.map((bucket) => (
            <div key={bucket.key} className="flex items-center gap-3 text-[13px]">
              <span className="w-10 shrink-0 font-medium text-x-fg">{bucket.label}</span>
              <span className="w-11 shrink-0 text-[11.5px] tabular-nums text-x-gray">{bucket.range}</span>
              <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-x-border/60">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: bucket.count === 0 ? '0%' : `${Math.max(4, (bucket.count / maxBucket) * 100)}%`,
                    background: 'var(--chart-bar)',
                  }}
                />
              </div>
              <span className="w-9 shrink-0 text-right tabular-nums text-x-gray">{bucket.count}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function XStatsView({ days }: { days: number }) {
  const tweets = useXTweets();
  const metrics = useXMetrics();
  const account = useXAccount();
  const followerRows = useXFollowers();
  const now = useMinute() * 60_000;
  const { push } = useNav();
  const insights = useMemo(() => xInsights(tweets, metrics, days, now), [tweets, metrics, days, now]);
  const change = useMemo(() => followerChange(followerRows, days, now), [followerRows, days, now]);
  const time = (at: number) => new Date(at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const onWrite = (writingPrompt: string) => push('Compose', { writingPrompt });

  return (
    <>
      <div className="px-4 py-4 md:px-6">
        {account?.handle ? (
          <>
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
              <a href={`https://x.com/${account.handle}`} target="_blank" rel="noopener noreferrer" className="text-[13px] text-x-gray hover:text-x-fg">@{account.handle}</a>
              <p className="text-[14.5px]">
                <strong className="text-[24px] font-semibold tabular-nums text-x-fg">{account.measuredAt > 0 ? account.followers : '—'}</strong> 关注者
                {change && (
                  <span className={cn('ml-2 text-[12.5px] font-medium tabular-nums', change.gain > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-x-gray')}>
                    {change.gain > 0 ? '+' : ''}{change.gain} · 自 {time(change.from)}
                  </span>
                )}
              </p>
            </div>
            <p className="mt-1 text-[12px] text-x-gray">
              {insights.originalCount} 条原创 · {insights.replyCount} 条对外回复{account.measuredAt > 0 && ` · 更新于 ${time(account.measuredAt)}`}
            </p>
          </>
        ) : (
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-x-darker/55 px-4 py-3.5 ring-1 ring-inset ring-x-border/50">
            <p className="text-[13.5px] text-x-gray">连接 X 后，在这里查看公开内容反馈。</p>
            <button type="button" onClick={() => push('Settings', {})} className="shrink-0 text-[13.5px] font-medium text-x-blue">去设置</button>
          </div>
        )}
        {account?.error && <p role="status" className="mt-2 text-[12.5px] text-x-danger">更新失败，下面保留上次数据：{account.error}</p>}
      </div>
      <GrowthDashboard insights={insights} handle={account?.handle ?? ''} onWrite={onWrite} />
      <DataDetails posts={insights.posts} now={now} />
    </>
  );
}

function ChannelStatsView({ channel, days }: { channel: Channel; days: number }) {
  const now = useMinute() * 60_000;
  return <ChannelStats channel={channel} days={days} now={now} />;
}

export default function StatsPane() {
  const [days, setDays] = useState(7);
  const [source, setSource] = useState<StatsSource>('diary');
  const scrollRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const active = useMainTab() === 'stats';
  useScrollChrome(scrollRef, headerRef, active);
  useEffect(() => { if (active && source === 'x') checkX(); }, [active, source]);

  const availablePeriods = source === 'diary' ? PERIODS : PERIODS.slice(0, 2);
  const effectiveDays = source === 'diary' ? days : (days > 30 ? 30 : days);

  return (
    <PaneLayout
      scrollRef={scrollRef}
      headerRef={headerRef}
      className="pb-28 md:pb-12"
      header={(
        <PaneHeader
          title="统计"
          ref={headerRef}
          right={source === 'x' ? <button type="button" onClick={() => checkX()} className="py-1.5 text-[13px] font-medium text-x-blue">更新</button> : undefined}
        >
          <div className="px-4 pb-3 pt-1 md:px-6">
            <div role="tablist" aria-label="数据来源" className="grid grid-cols-4 rounded-xl bg-x-darker/80 p-0.5">
              {SOURCES.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={source === key}
                  onClick={() => setSource(key)}
                  className={cn(
                    'whitespace-nowrap rounded-[10px] py-1.5 text-[13px] transition-colors',
                    source === key ? 'bg-x-dark font-semibold text-x-fg shadow-sm' : 'text-x-gray hover:text-x-fg',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="mt-2.5 flex items-center justify-center gap-1.5 md:justify-start" role="group" aria-label="时间范围">
              {availablePeriods.map(([period, label]) => (
                <button
                  key={period}
                  type="button"
                  onClick={() => setDays(period)}
                  aria-pressed={effectiveDays === period}
                  className={cn(
                    'pressable whitespace-nowrap rounded-full px-3 py-1 text-[12.5px] font-medium transition-colors',
                    effectiveDays === period
                      ? 'bg-x-darker text-x-fg ring-1 ring-inset ring-x-border/80'
                      : 'text-x-gray hover:bg-x-hover hover:text-x-fg',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </PaneHeader>
      )}
    >
      {source === 'diary' ? (
        <PersonalDiaryView days={effectiveDays} />
      ) : source === 'x' ? (
        <XStatsView days={effectiveDays} />
      ) : (
        <ChannelStatsView channel={source} days={effectiveDays} />
      )}
    </PaneLayout>
  );
}
