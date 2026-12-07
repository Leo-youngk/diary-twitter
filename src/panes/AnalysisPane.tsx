import { useEffect, useMemo, useRef } from 'react';
import { useMainTab } from '@/app/mainTab';
import { useNav } from '@/app/nav';
import { useScrollChrome } from '@/app/scrollChrome';
import PaneHeader from '@/components/PaneHeader';
import PaneLayout from '@/components/PaneLayout';
import { Bars, Tile } from '@/components/StatsParts';
import { checkX } from '@/data/connection';
import { useMinute, useToday, useXFollowers, useXMetrics, useXTweets } from '@/data/hooks';
import {
  followerDays, livePosts, MIN_BASELINE, MIN_GROUP, outliers, patterns, pointsAt, review, WINDOW_DAYS,
  type Group, type Outlier, type Week,
} from '@/lib/analysis';
import { parseDateKey } from '@/lib/utils';

const DAY = 24 * 3600_000;
const number = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 });
const views = (value: number | null) => (value === null ? '—' : number.format(Math.round(value)));
const times = (ratio: number) => (ratio >= 10 ? String(Math.round(ratio)) : ratio.toFixed(1));
const shortDay = (at: number) => `${new Date(at).getMonth() + 1}/${new Date(at).getDate()}`;
const openOnX = (id: string) => window.open(`https://x.com/i/status/${id}`, '_blank', 'noopener');

function followers(week: Week): string {
  if (!week.followers) return '—';
  const { gain } = week.followers;
  return gain > 0 ? `+${gain}` : String(gain);
}

function feedback(week: Week): string {
  return week.known ? `${week.responded}/${week.known}` : '—';
}

function Heading({ title, note }: { title: string; note?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-t border-x-border/80 pt-6 first:border-t-0 first:pt-2">
      <h2 className="text-[15.5px] font-semibold text-x-fg">{title}</h2>
      {note && <span className="shrink-0 text-[12px] text-x-gray">{note}</span>}
    </div>
  );
}

function GroupTable({ label, groups }: { label: string; groups: Group[] }) {
  if (groups.length === 0) return null;
  const best = groups.reduce((a, b) => (b.medianViews > a.medianViews ? b : a));
  const maxViews = Math.max(1, best.medianViews);
  return (
    <table className="mt-2.5 w-full text-left text-[13.5px]">
      <thead className="text-[12px] text-x-gray">
        <tr>
          <th scope="col" className="py-1.5 font-normal">{label}</th>
          <th scope="col" className="py-1.5 text-right font-normal">24h 浏览中位数</th>
          <th scope="col" className="py-1.5 text-right font-normal">收到互动</th>
        </tr>
      </thead>
      <tbody>
        {groups.map((group) => {
          const pct = Math.max(4, (group.medianViews / maxViews) * 100);
          return (
            <tr key={group.key} className="border-t border-x-border/70">
              <th scope="row" className="py-2.5 pr-3 font-normal text-x-fg">
                <div className="flex items-baseline gap-1.5">
                  <span>{group.key}</span>
                  <span className="text-[11.5px] tabular-nums text-x-gray">{group.posts} 条</span>
                </div>
                <div className="mt-1.5 h-1 w-full max-w-[140px] overflow-hidden rounded-full bg-x-darker">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${pct}%`, background: group === best ? 'var(--chart-bar)' : 'var(--color-x-border)' }}
                  />
                </div>
              </th>
              <td className={`py-2.5 text-right tabular-nums ${group === best ? 'font-semibold text-x-fg' : 'text-x-fg/85'}`}>{views(group.medianViews)}</td>
              <td className="py-2.5 text-right tabular-nums text-x-gray">{group.known ? `${group.responded}/${group.known}` : '—'}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function expandPrompt(post: Outlier): string {
  const text = post.text.trim();
  return `参考你之前的原创：\n${text.slice(0, 140)}${text.length > 140 ? '…' : ''}\n\n它发布 24 小时的浏览是平常的 ${times(post.ratio)} 倍，说明这个题目有人看。接着写：补一个新的例子、做法、结果或反例。`;
}

/** 分析: how posts did at the same age, against the account's own earlier posts. */
export default function AnalysisPane() {
  const tweets = useXTweets();
  const metrics = useXMetrics();
  const followerRows = useXFollowers();
  const today = useToday();
  const now = useMinute() * 60_000;
  const { push } = useNav();
  const scrollRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const active = useMainTab() === 'analysis';
  useScrollChrome(scrollRef, headerRef, active);
  useEffect(() => { if (active) checkX(); }, [active]);

  const data = useMemo(() => {
    const points24 = pointsAt(tweets, metrics, 'h24', now);
    const from = now - WINDOW_DAYS * DAY;
    return {
      week: review(tweets, metrics, followerRows, now),
      live: livePosts(tweets, metrics, now),
      standouts: outliers(points24, from),
      found: patterns(points24, from),
      days: followerDays(followerRows, today, now),
    };
  }, [tweets, metrics, followerRows, today, now]);
  const { week, live, standouts, found, days } = data;
  const { thisWeek, lastWeek } = week;

  const pending = [
    standouts.length === 0 && `超出平常要先有 ${MIN_BASELINE} 条带 24 小时记录的原创`,
    found.formats.length + found.hours.length === 0 && `形式和时段每组要 ${MIN_GROUP} 条`,
    found.targets.length + found.delays.length === 0 && '回复对象从这次更新后开始记录',
  ].filter(Boolean);
  const dayLabel = (key: string) => `${parseDateKey(key).getMonth() + 1}月${parseDateKey(key).getDate()}日`;

  return (
    <PaneLayout
      scrollRef={scrollRef}
      headerRef={headerRef}
      className="pb-28 md:pb-12"
      header={<PaneHeader title="分析" ref={headerRef} right={<button type="button" onClick={() => checkX()} className="py-1.5 text-[13px] font-medium text-x-blue">更新</button>} />}
    >
      <div className="space-y-6 px-4 py-4 md:px-6">
        <p className="text-[13px] leading-relaxed text-x-gray">只比较发布后同一时点的数据，而且只和你自己之前的帖子对比。</p>

        <div>
          <Heading title="近 7 天概览" note="括号为前 7 天" />
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <Tile label="原创 / 回复" value={`${thisWeek.originals} / ${thisWeek.replies}`} note={`前 7 天 ${lastWeek.originals} / ${lastWeek.replies}`} />
            <Tile
              label="关注者净变化"
              value={followers(thisWeek)}
              tone={(thisWeek.followers?.gain ?? 0) > 0 ? 'positive' : (thisWeek.followers?.gain ?? 0) < 0 ? 'negative' : 'neutral'}
              note={thisWeek.followers?.since ? `自 ${shortDay(thisWeek.followers.since)} 有记录` : `前 7 天 ${followers(lastWeek)}`}
            />
            <Tile label="24h 浏览中位数" value={views(thisWeek.medianViews)} note={`前 7 天 ${views(lastWeek.medianViews)}`} />
            <Tile label="收到他人互动" value={feedback(thisWeek)} note={`前 7 天 ${feedback(lastWeek)} · 24h 口径`} />
          </div>
          {week.actions.length > 0 && (
            <ol className="mt-3.5 space-y-2 rounded-xl border border-x-border/80 bg-x-darker/35 px-4 py-3 text-[13.5px] leading-relaxed text-x-fg">
              {week.actions.map((action, i) => (
                <li key={action} className="flex gap-2">
                  <span className="shrink-0 tabular-nums text-x-gray">{i + 1}.</span>
                  <span>{action}</span>
                </li>
              ))}
            </ol>
          )}
        </div>

        {live.length > 0 && (
          <div>
            <Heading title="近 48 小时原创" note="实时追踪" />
            <div className="mt-1">
              {live.map((post) => (
                <button key={post.id} type="button" onClick={() => openOnX(post.id)} className="block w-full border-b border-x-border/70 py-3 text-left transition-colors active:bg-x-hover hover:bg-x-hover/50 last:border-b-0">
                  <p className="truncate text-[14.5px] text-x-fg">{post.text || '（无文字）'}</p>
                  <p className="mt-1 text-[12px] tabular-nums text-x-gray">
                    {post.stage} · <span className="font-medium text-x-fg">{views(post.views)}</span> 浏览
                    {post.usual !== null && ` · 平常 ${views(post.usual)} · 近 ${post.of} 条中第 ${post.rank}`}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}

        {standouts.length > 0 && (
          <div>
            <Heading title="超出平常的表达" note={`近 ${WINDOW_DAYS} 天`} />
            <div className="mt-1">
              {standouts.map((post) => (
                <div key={post.id} className="flex items-center gap-3 border-b border-x-border/70 py-3 last:border-b-0">
                  <button type="button" onClick={() => openOnX(post.id)} className="min-w-0 flex-1 text-left">
                    <p className="truncate text-[14.5px] text-x-fg">{post.text || '（无文字）'}</p>
                    <p className="mt-1 text-[12px] tabular-nums text-x-gray">
                      24h <span className="font-medium text-x-fg">{views(post.views)}</span> 浏览 · 平常的 <span className="font-medium text-x-blue">{times(post.ratio)}×</span>
                    </p>
                  </button>
                  <button type="button" onClick={() => push('Compose', { writingPrompt: expandPrompt(post) })} className="pressable shrink-0 rounded-lg border border-x-border px-2.5 py-1 text-[12.5px] font-medium text-x-blue hover:bg-x-hover">
                    接着写
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {found.formats.length + found.hours.length > 0 && (
          <div>
            <Heading title="形式与时段规律" note={`近 ${WINDOW_DAYS} 天原创`} />
            <GroupTable label="形式" groups={found.formats} />
            <GroupTable label="发帖时段" groups={found.hours} />
          </div>
        )}

        {found.targets.length + found.delays.length > 0 && (
          <div>
            <Heading title="回复对象与时机" note={`近 ${WINDOW_DAYS} 天对外回复`} />
            <GroupTable label="对方粉丝数" groups={found.targets} />
            <GroupTable label="对方发帖后多久" groups={found.delays} />
          </div>
        )}

        {days.some((day) => day.gain !== null) && (
          <div>
            <Heading title="关注者净变化" note="近 14 天 · 零基准线" />
            <div className="mt-3">
              <Bars bars={days.map(({ key, gain }) => ({ key, label: dayLabel(key), count: gain }))} label="每天关注者净变化" unit="人" signed />
            </div>
          </div>
        )}

        {pending.length > 0 && (
          <p className="border-t border-x-border/70 pt-4 text-[12px] leading-relaxed text-x-gray">还在积累：{pending.join('；')}。</p>
        )}

        <details className="text-[12px] leading-relaxed text-x-gray">
          <summary className="cursor-pointer py-1 font-medium hover:text-x-fg">计算口径说明</summary>
          <p className="mt-2">每条帖子在发布后 30 分钟、2 小时、24 小时、48 小时各记一次，比较只用同一时点的记录。「平常」是它之前最多 10 条原创在同一时点的浏览中位数，至少要有 {MIN_BASELINE} 条才比；形式、时段、回复对象每组至少 {MIN_GROUP} 条，并且至少有两组才比。</p>
          <p className="mt-2">「收到他人互动」指赞、他人回复、转发、引用、收藏中至少一项，已扣除自己的补充；没报全的记录不计入分母。浏览不是独立读者，也不是推荐分。关注者只看净变化，不归到某一条帖子。</p>
          <p className="mt-2">这些是你自己账号里的规律，样本小，只说明值得多试，不证明因果。</p>
          <a href="https://github.com/Leo-youngk/diary-twitter/blob/master/docs/2026-10-05-creator-data-practices.md" target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-x-blue hover:underline">别人怎么用数据养号 ↗</a>
        </details>
      </div>
    </PaneLayout>
  );
}
