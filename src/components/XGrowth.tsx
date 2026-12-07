import { hasMetric, type Metric } from '@/lib/xMetrics';
import { discoveryTakeaway, discussionSearch, writingPrompt, type InsightPost, type xInsights } from '@/lib/xInsights';

const number = new Intl.NumberFormat('zh-CN');
const entryName = { original: '原创', reply: '对外回复', thread: '串文 / 自己的补充' };
const link = (post: InsightPost) => `https://x.com/i/status/${post.id}`;
const metric = (post: InsightPost, key: Metric) => hasMetric(post, key) ? number.format(post[key]) : '—';

function Evidence({ post }: { post: InsightPost }) {
  const labels: Array<[Metric, string]> = [['likes', '赞'], ['replies', '回复'], ['reposts', '转发'], ['quotes', '引用'], ['bookmarks', '收藏']];
  const feedback = labels.filter(([key]) => hasMetric(post, key) && post[key] > 0)
    .map(([key, label]) => `${metric(post, key)} ${label}`).join(' · ');
  return <span className="text-[12px] leading-6 tabular-nums text-x-gray">{metric(post, 'views')} 浏览 · {feedback || (post.reactionsComplete ? '暂无公开互动' : '互动数据不完整')}</span>;
}

export function GrowthDashboard({ insights, handle, onWrite }: {
  insights: ReturnType<typeof xInsights>;
  handle: string;
  onWrite: (prompt: string) => void;
}) {
  const { comparison, seeds } = insights;
  const source = seeds[0];
  const search = discussionSearch(source, handle);
  const takeaway = discoveryTakeaway(comparison);
  const title = !source ? '写一个别人能接话的具体经历'
    : source.entry === 'reply' ? '把收到回应的回复，展开成原创' : '接着有回应的内容，写一个新例子';
  return (
    <div className="px-4 md:px-6">
      <section aria-labelledby="next-action" className="rounded-xl border border-x-border/80 bg-x-darker/40 p-4">
        <p className="text-[12px] font-medium text-x-gray">下一步建议</p>
        <h2 id="next-action" className="mt-1 text-[18px] font-semibold leading-snug text-x-fg">{title}</h2>
        <p className="mt-2 text-[13.5px] leading-relaxed text-x-gray">
          {source
            ? source.entry === 'reply' ? '有人对这段经验作出了反应。补上你怎么做、结果怎样，让同样遇到问题的人能直接用。'
              : '有人回应过这个想法。补一个你亲身经历的例子，比重复同一句观点更值得尝试。'
            : '先写你刚解决的小问题，或改变看法的一件事，再到相关讨论里分享细节。等真实反馈出现，再决定继续写什么。'}
        </p>
        {source && (
          <a href={link(source)} target="_blank" rel="noopener noreferrer" className="mt-3 block rounded-lg border border-x-border/80 bg-x-dark/70 px-3 py-2.5 transition-colors hover:border-x-blue/50">
            <p className="line-clamp-2 whitespace-pre-line text-[13.5px] leading-relaxed text-x-fg">{source.text}</p>
            <Evidence post={source} />
          </a>
        )}
        <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" onClick={() => onWrite(writingPrompt(source))} className="pressable rounded-lg bg-x-fg px-4 py-2 text-[13.5px] font-medium text-x-dark">
            {source ? '展开这条内容' : '写一条'}
          </button>
          {search && <a href={search} target="_blank" rel="noopener noreferrer" className="py-1.5 text-[13.5px] font-medium text-x-blue hover:underline">找相关讨论 ↗</a>}
        </div>
      </section>

      {(comparison.original.count > 0 || comparison.reply.count > 0) && (
        <section aria-labelledby="discovery-evidence" className="mt-6 border-t border-x-border/80 pt-5">
          <h2 id="discovery-evidence" className="text-[15.5px] font-semibold text-x-fg">在哪里被看见</h2>
          {takeaway && <p className="mt-1.5 text-[13.5px] leading-relaxed text-x-fg/90">{takeaway}</p>}
          <table className="mt-2.5 w-full text-left text-[13.5px]">
            <caption className="sr-only">原创与对外回复的浏览和公开互动，不含已识别的自己回复自己</caption>
            <thead className="text-[12px] font-normal text-x-gray">
              <tr>
                <th scope="col" className="py-2 font-normal">入口 / 样本</th>
                <th scope="col" className="py-2 text-right font-normal">浏览中位数</th>
                <th scope="col" className="py-2 text-right font-normal">收到互动</th>
              </tr>
            </thead>
            <tbody>
              {(['original', 'reply'] as const).map((entry) => {
                const group = comparison[entry];
                return (
                  <tr key={entry} className="border-t border-x-border/70">
                    <th scope="row" className="py-3 font-normal text-x-fg">{entryName[entry]}<span className="ml-2 text-[12px] tabular-nums text-x-gray">{group.count} 条</span></th>
                    <td className="py-3 text-right text-[19px] font-semibold tabular-nums text-x-fg">{group.medianViews === null ? '—' : number.format(group.medianViews)}</td>
                    <td className="py-3 text-right tabular-nums text-x-gray">{group.feedbackKnown ? `${group.responded}/${group.feedbackKnown}` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-1 text-[12px] leading-relaxed text-x-gray">{comparison.basis === 'h24' ? '发布 24h 的记录' : '已满 24h，累计数据'} · 互动含赞、他人回复、转发、引用、收藏。</p>
        </section>
      )}

      {seeds.length > 1 && (
        <details className="mt-5 text-[13.5px]">
          <summary className="cursor-pointer text-x-gray hover:text-x-fg">其他写作素材 · {seeds.length - 1} 条</summary>
          {seeds.slice(1).map((post) => (
            <div key={post.id} className="border-b border-x-border/70 py-3 last:border-b-0">
              <a href={link(post)} target="_blank" rel="noopener noreferrer" className="block hover:text-x-blue">
                <p className="line-clamp-2 whitespace-pre-line text-[13.5px] leading-relaxed text-x-fg">{post.text}</p>
              </a>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2">
                <Evidence post={post} />
                <button type="button" onClick={() => onWrite(writingPrompt(post))} className="py-1 text-[12.5px] font-medium text-x-blue hover:underline">接着写</button>
              </div>
            </div>
          ))}
        </details>
      )}
    </div>
  );
}

export function DataDetails({ posts, now }: { posts: InsightPost[]; now: number }) {
  const time = (at: number) => new Date(at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  return (
    <details className="mx-4 mt-6 border-t border-x-border/80 pt-4 md:mx-6">
      <summary className="cursor-pointer text-[13.5px] text-x-gray hover:text-x-fg">帖子明细 · {posts.length} 条</summary>
      {posts.length === 0 && <p className="py-3 text-[13px] text-x-gray">这段时间还没有读到帖子。</p>}
      {posts.map((post) => (
        <a key={post.id} href={link(post)} target="_blank" rel="noopener noreferrer" className="block border-b border-x-border/70 py-3 last:border-b-0 hover:text-x-blue">
          <p className="text-[12px] tabular-nums text-x-gray">{entryName[post.entry]} · {time(post.at)}{now - post.at < 24 * 3600_000 && ' · 未满 24 小时'}</p>
          <p className="mt-1 line-clamp-2 text-[14px] leading-relaxed text-x-fg">{post.text || '（无文字）'}</p>
          <Evidence post={post} />
        </a>
      ))}
      <p className="mt-3 text-[12px] leading-relaxed text-x-gray">明细是每条帖子的最新累计公开数据；浏览不是独立读者，也不能区分推荐、关注流或会话页。缺失项显示 —，自己的补充不计作读者反馈。</p>
    </details>
  );
}

