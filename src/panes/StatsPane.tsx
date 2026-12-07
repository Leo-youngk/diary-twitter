import { useEffect, useMemo, useRef, useState } from 'react';
import { useMainTab } from '@/app/mainTab';
import { useNav } from '@/app/nav';
import { useScrollChrome } from '@/app/scrollChrome';
import { ChannelLogo } from '@/components/ChannelDelivery';
import ChannelStats from '@/components/ChannelStats';
import Icon, { XLogo } from '@/components/Icon';
import PaneHeader from '@/components/PaneHeader';
import PaneLayout from '@/components/PaneLayout';
import { ActivityHeatmap, Tile, TrendLine } from '@/components/StatsParts';
import { DataDetails, GrowthDashboard } from '@/components/XGrowth';
import { checkX } from '@/data/connection';
import { useMinute, usePosts, useToday, useXAccount, useXFollowers, useXMetrics, useXTweets } from '@/data/hooks';
import { computePersonalDiaryStats } from '@/lib/diaryStats';
import type { Channel } from '@/lib/schema';
import { cn } from '@/lib/utils';
import { followerChange, xInsights } from '@/lib/xInsights';

type StatsSource = 'diary' | 'x' | Channel;

const SOURCES: Array<[StatsSource, string, React.ReactNode]> = [
  ['diary', '我的记录', <Icon key="diary" name="bookOpen" size={13} />],
  ['x', 'X', <XLogo key="x" size={12} />],
  ['substack', 'Substack', <ChannelLogo key="substack" channel="substack" size={12} />],
  ['threads', 'Threads', <ChannelLogo key="threads" channel="threads" size={12} />],
];

const numFmt = new Intl.NumberFormat('zh-CN');

function PersonalDiaryView({ days }: { days: number }) {
  const posts = usePosts();
  const today = useToday();
  const stats = useMemo(() => computePersonalDiaryStats(posts, today, days), [posts, today, days]);
  const delta = stats.periodPosts - stats.prevPeriodPosts;
  const deltaText = stats.prevPeriodPosts > 0
    ? `${delta >= 0 ? '+' : ''}${delta} 较前 ${days} 天`
    : undefined;
  const maxBucket = Math.max(1, ...stats.timeBuckets.map((b) => b.count));

  if (posts.length === 0) {
    return (
      <div className="px-6 py-16 text-center">
        <p className="text-[16px] font-medium text-x-fg">还没有写作记录</p>
        <p className="mt-1.5 text-[14px] text-x-gray">开始写下随想后，这里会安静地呈现你的写作节奏与字数曲线。</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 px-4 py-4 md:px-6">
      <div className="grid grid-cols-2 gap-2.5">
        <Tile
          label={`近 ${days} 天随想`}
          value={numFmt.format(stats.periodPosts)}
          delta={deltaText}
          tone={delta > 0 ? 'positive' : delta < 0 ? 'negative' : 'neutral'}
          note={`累计 ${numFmt.format(stats.totalPosts)} 条`}
        />
        <Tile
          label="连续写作"
          value={`${stats.currentStreak} 天`}
          note={`最长连续 ${stats.longestStreak} 天 · 本期活跃 ${stats.activeDays} 天`}
        />
        <Tile
          label={`近 ${days} 天字数`}
          value={numFmt.format(stats.periodChars)}
          note={stats.avgCharsPerPost > 0 ? `平均每条 ${numFmt.format(stats.avgCharsPerPost)} 字` : '—'}
        />
        <Tile
          label="私人 / 公开"
          value={`${stats.privateCount} / ${stats.publicCount}`}
          note="仅日记本保存 vs 同步到外部平台"
        />
      </div>

      <section className="border-t border-x-border/80 pt-5">
        <h2 className="mb-2.5 text-[15px] font-semibold text-x-fg">写作热力图</h2>
        <ActivityHeatmap cells={stats.heatmap} />
      </section>

      <section className="border-t border-x-border/80 pt-5">
        <h2 className="mb-2.5 text-[15px] font-semibold text-x-fg">每日条数趋势</h2>
        <TrendLine
          data={stats.dailySeries.map((d) => ({ key: d.key, label: d.label, value: d.count }))}
          label={`近 ${days} 天每日写作条数`}
          unit="条"
        />
      </section>

      <section className="border-t border-x-border/80 pt-5">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-[15px] font-semibold text-x-fg">写作时段分布</h2>
          <span className="text-[12px] text-x-gray">近 {days} 天</span>
        </div>
        <div className="space-y-2.5">
          {stats.timeBuckets.map((bucket) => (
            <div key={bucket.key} className="flex items-center gap-3 text-[13px]">
              <span className="w-10 shrink-0 font-medium text-x-fg">{bucket.label}</span>
              <span className="w-11 shrink-0 text-[11.5px] tabular-nums text-x-gray">{bucket.range}</span>
              <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-x-darker">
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
                <strong className="text-[22px] font-semibold tabular-nums text-x-fg">{account.measuredAt > 0 ? account.followers : '—'}</strong> 关注者
                {change && (
                  <span className={cn('ml-2 text-[12.5px] tabular-nums', change.gain > 0 ? 'text-x-blue' : 'text-x-gray')}>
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
          <div className="flex items-center justify-between gap-3 rounded-xl border border-x-border/80 bg-x-darker/40 px-4 py-3">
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
          <div className="px-4 pb-2.5 pt-1 md:px-6">
            <div role="tablist" aria-label="数据来源" className="grid grid-cols-4 rounded-xl bg-x-darker p-0.5">
              {SOURCES.map(([key, label, logo]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={source === key}
                  onClick={() => setSource(key)}
                  className={cn(
                    'flex items-center justify-center gap-1 whitespace-nowrap rounded-[10px] px-1 py-1.5 text-[12.5px] transition-colors',
                    source === key ? 'bg-x-dark font-semibold text-x-fg shadow-sm' : 'text-x-gray hover:text-x-fg',
                  )}
                >
                  {logo}
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </div>
            <div className="mt-2 flex items-center justify-between">
              <div className="flex gap-1.5" role="group" aria-label="时间范围">
                {[7, 30].map((period) => (
                  <button
                    key={period}
                    type="button"
                    onClick={() => setDays(period)}
                    aria-pressed={days === period}
                    className={cn(
                      'pressable whitespace-nowrap rounded-lg px-2.5 py-1 text-[12.5px] font-medium transition-colors',
                      days === period ? 'bg-x-fg text-x-dark' : 'text-x-gray hover:bg-x-hover hover:text-x-fg',
                    )}
                  >
                    近 {period} 天
                  </button>
                ))}
              </div>
              <span className="text-[11.5px] text-x-gray">
                {source === 'diary' ? '私人写作节奏' : '外部公开传播'}
              </span>
            </div>
          </div>
        </PaneHeader>
      )}
    >
      {source === 'diary' ? (
        <PersonalDiaryView days={days} />
      ) : source === 'x' ? (
        <XStatsView days={days} />
      ) : (
        <ChannelStatsView channel={source} days={days} />
      )}
    </PaneLayout>
  );
}
