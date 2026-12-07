import { useEffect, useRef, useState } from 'react';
import TextareaAutosize from 'react-textarea-autosize';
import type { InferActivityParams } from '@stackflow/config';
import { guardDesktopPanel } from '@/app/desktopPanel';
import { haptic } from '@/app/haptics';
import { useNav } from '@/app/nav';
import { sharePost } from '@/app/postOps';
import { setEditorActive } from '@/app/swUpdate';
import { useBack } from '@/app/useBack';
import { useKeyboardViewport } from '@/app/useKeyboardViewport';
import { publishReply } from '@/app/publish';
import Avatar from '@/components/Avatar';
import Icon, { XLogo } from '@/components/Icon';
import PostImages from '@/components/PostImages';
import PostMenu from '@/components/PostMenu';
import ScreenHeader from '@/components/ScreenHeader';
import { ChannelLinks, ChannelMarks, ChannelStatuses } from '@/components/ChannelDelivery';
import XMark from '@/components/XMark';
import XDeliveryStatus from '@/components/XDeliveryStatus';
import { fitsOnX, toggleLike } from '@/data/actions';
import { usePost, useProfileIdentity, useReply, useReplyIds, useTweetStats, useXPost, useXSyncEnabled } from '@/data/hooks';
import { cn, formatClockTime, formatShortDateTimeCN } from '@/lib/utils';

const REPLY_DRAFT_PREFIX = 'diary-reply-draft:';

function readReplyDraft(postId: string): string {
  try { return sessionStorage.getItem(`${REPLY_DRAFT_PREFIX}${postId}`) ?? ''; } catch { return ''; }
}

function ReplyItem({ id, last }: { id: string; last: boolean }) {
  const reply = useReply(id);
  const profile = useProfileIdentity();
  const x = useXPost(id);
  if (!reply) return null;
  return (
    <div data-reply={id} className="flex gap-3 px-5 md:px-6">
      <div className="flex w-7 shrink-0 flex-col items-center pt-0.5">
        <Avatar src={profile.avatar} name={profile.displayName} size={26} />
        {!last && <div className="mt-1.5 w-[1.5px] flex-1 rounded-full bg-x-border/70" />}
      </div>
      <div className="min-w-0 flex-1 pb-5">
        <div className="flex items-center gap-1.5 text-[12px] tabular-nums text-x-gray/80">
          <span>{formatClockTime(reply.createdAt)}</span>
          <XMark x={x} size={10} />
          <ChannelMarks id={id} size={10} />
        </div>
        <p className="mt-1 whitespace-pre-wrap break-words text-[calc(15px*var(--font-scale))] leading-[1.72] text-x-fg">{reply.content}</p>
        <XDeliveryStatus id={id} requested={reply.xSync} x={x} />
        <ChannelStatuses id={id} />
      </div>
    </div>
  );
}

export default function PostDetail({ params, onBack, embedded = false }: {
  params: InferActivityParams<'Post'>;
  onBack?: () => void;
  embedded?: boolean;
}) {
  const post = usePost(params.postId);
  const replyIds = useReplyIds(params.postId);
  const x = useXPost(params.postId);
  const tweet = useTweetStats(x?.state === 'sent' ? x.link : undefined);
  const xEnabled = useXSyncEnabled();
  const { push } = useNav();
  const fallbackBack = useBack();
  const back = onBack ?? fallbackBack;
  const [draftState, setDraftState] = useState<{ postId: string; text: string }>(() => ({
    postId: params.postId,
    text: readReplyDraft(params.postId),
  }));
  const draft = draftState.postId === params.postId ? draftState.text : readReplyDraft(params.postId);
  const setDraft = (next: string) => setDraftState({ postId: params.postId, text: next });
  const [menuOpen, setMenuOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  useKeyboardViewport(hostRef, !embedded);

  useEffect(() => {
    try {
      const key = `${REPLY_DRAFT_PREFIX}${params.postId}`;
      if (draft) sessionStorage.setItem(key, draft);
      else sessionStorage.removeItem(key);
    } catch { /* ignore */ }
  }, [params.postId, draft]);

  const hasDraft = draft.trim().length > 0;
  useEffect(() => {
    if (!hasDraft) return;
    setEditorActive(true);
    return () => setEditorActive(false);
  }, [hasDraft]);

  useEffect(() => {
    if (!embedded) return;
    return guardDesktopPanel(() => !draft.trim() || window.confirm('放弃这条追加？'));
  }, [embedded, draft]);

  const close = () => {
    if (embedded && draft.trim() && !window.confirm('放弃这条追加？')) return;
    back();
  };

  useEffect(() => {
    if (!params.focusReply) return;
    scrollRef.current?.querySelector(`[data-reply="${params.focusReply}"]`)?.scrollIntoView({ block: 'center' });
  }, [params.focusReply]);

  if (!post) {
    return (
      <div className="flex h-full flex-col">
        {!embedded && <ScreenHeader title="" onBack={back} />}
        <p className="px-8 py-20 text-center text-[15px] text-x-gray">这条记录不存在，或已经删除。</p>
      </div>
    );
  }

  const text = draft.trim();
  const replyToX = xEnabled && post.xSync && text.length > 0;
  const tooLongForX = replyToX && !fitsOnX(text);
  const send = () => {
    if (!text) return;
    if (!publishReply(post.id, text)) return;
    try { sessionStorage.removeItem(`${REPLY_DRAFT_PREFIX}${post.id}`); } catch { /* ignore */ }
    haptic('success');
    setDraft('');
  };

  const dateText = formatShortDateTimeCN(post.createdAt);

  return (
    <>
      <div ref={hostRef} className="flex h-full flex-col">
        {!embedded ? (
          <ScreenHeader
            title=""
            onBack={close}
            right={(
              <button type="button" onClick={() => setMenuOpen(true)} className="pressable flex h-9 w-9 items-center justify-center rounded-full text-x-gray hover:bg-x-hover hover:text-x-fg" aria-label="更多">
                <Icon name="dots" size={19} />
              </button>
            )}
          />
        ) : (
          <div className="flex shrink-0 items-center justify-between border-b border-x-border/60 pb-3">
            <span className="text-[13px] tabular-nums text-x-gray">{dateText}</span>
            <button type="button" onClick={() => setMenuOpen(true)} className="pressable -mr-1.5 flex h-8 w-8 items-center justify-center rounded-lg text-x-gray hover:bg-x-hover hover:text-x-fg" aria-label="更多">
              <Icon name="dots" size={18} />
            </button>
          </div>
        )}

        <div ref={scrollRef} data-scroll-root className="relative flex-1 overflow-y-auto">
          <article className={cn(embedded ? 'pt-4' : 'px-5 pt-4 md:px-6')}>
            {!embedded && (
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] tabular-nums text-x-gray/85">
                <span>{dateText}</span>
                {post.category && <span>· {post.category}</span>}
              </div>
            )}

            {post.title && (
              <h2 className="mt-2.5 text-[calc(20px*var(--font-scale))] font-semibold leading-snug text-x-fg">
                {post.title}
              </h2>
            )}
            <p className={cn(
              'whitespace-pre-wrap break-words text-[calc(17px*var(--font-scale))] leading-[1.82] text-x-fg',
              post.title ? 'mt-2' : !embedded ? 'mt-2.5' : '',
            )}>
              {post.content}
            </p>
            <PostImages images={post.images} large />

            {((x && x.state !== 'dismissed') || post.substackSync || post.threadsSync) && (
              <div className="mt-3.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-x-gray">
                {x && x.state !== 'dismissed' && (
                  x.state === 'sent' && x.link ? (
                    <a href={x.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-x-blue hover:underline">
                      <XLogo size={11} /> 查看推文
                    </a>
                  ) : (
                    <span className={cn('inline-flex items-center gap-1', x.state === 'unknown' ? 'text-amber-600 dark:text-amber-400' : x.state === 'failed' && 'text-x-danger')}>
                      <XLogo size={11} /> {x.state === 'unknown' ? 'X 结果未知，请先确认' : x.state === 'failed' ? 'X 同步失败' : x.state === 'publishing' ? '正在核对发布结果' : '等待发到 X'}
                    </span>
                  )
                )}
                <ChannelLinks id={post.id} />
              </div>
            )}
            <XDeliveryStatus id={post.id} requested={post.xSync} x={x} canSync={post.entryType === 'thought'} showUnsynced />
            <ChannelStatuses id={post.id} />
            {tweet && (
              <p className="mt-3 border-t border-x-border/60 pt-2.5 text-[12.5px] tabular-nums text-x-gray">
                {tweet.gone ? '这条在 X 上已删除' : (
                  <>
                    <span className="font-semibold text-x-fg">{tweet.views}</span> 浏览 ·{' '}
                    <span className="font-semibold text-x-fg">{tweet.likes}</span> 赞 ·{' '}
                    <span className="font-semibold text-x-fg">{tweet.replies}</span> 回复 ·{' '}
                    <span className="font-semibold text-x-fg">{tweet.reposts + tweet.quotes}</span> 转发
                  </>
                )}
              </p>
            )}

            <div className="mt-4 flex items-center justify-between border-y border-x-border/60 py-1.5 text-x-gray">
              <button
                type="button"
                onClick={() => push('Compose', { replyTo: post.id })}
                className="pressable flex h-9 items-center gap-1.5 rounded-full px-2.5 text-[13px] tabular-nums hover:bg-x-hover hover:text-x-fg"
                aria-label="追加"
              >
                <Icon name="reply" size={18} />
                {replyIds.length > 0 && <span>{replyIds.length}</span>}
              </button>
              <button
                type="button"
                onClick={() => { haptic('light'); toggleLike(post.id); }}
                className={cn('pressable flex h-9 w-9 items-center justify-center rounded-full hover:bg-x-hover', post.isLiked ? 'text-x-blue' : 'hover:text-x-fg')}
                aria-label={post.isLiked ? '取消收藏' : '收藏'}
              >
                <Icon name="bookmark" size={18} filled={post.isLiked} />
              </button>
              <button
                type="button"
                onClick={() => push('Compose', { editId: post.id })}
                className="pressable flex h-9 w-9 items-center justify-center rounded-full hover:bg-x-hover hover:text-x-fg"
                aria-label="编辑"
              >
                <Icon name="edit" size={18} />
              </button>
              <button
                type="button"
                onClick={() => void sharePost(post)}
                className="pressable flex h-9 w-9 items-center justify-center rounded-full hover:bg-x-hover hover:text-x-fg"
                aria-label="分享"
              >
                <Icon name="share" size={18} />
              </button>
            </div>
          </article>

          <section className="pb-6 pt-4">
            {replyIds.length > 0 ? (
              <>
                <h3 className={cn('mb-3 text-[13px] font-medium text-x-gray', embedded ? 'px-0' : 'px-5 md:px-6')}>
                  对话 <span className="tabular-nums">{replyIds.length}</span>
                </h3>
                {replyIds.map((id, i) => <ReplyItem key={id} id={id} last={i === replyIds.length - 1} />)}
              </>
            ) : (
              <p className="px-5 py-8 text-center text-[13px] text-x-gray/75">有新念头时，接着写在下方。</p>
            )}
          </section>
        </div>

        <div className={cn('dock shrink-0 border-t border-x-border/60 bg-x-dark pt-2.5', embedded ? 'pb-0' : 'px-4')}>
          {replyToX && (
            <p className={cn('mb-1.5 flex items-center gap-1 px-1 text-[12px]', tooLongForX ? 'text-x-danger' : 'text-x-gray')}>
              <XLogo size={11} /> {tooLongForX ? '超过 X Premium 的 25,000 计数参考，仍会提交同步，结果以 X 返回为准' : '将以引用原帖的形式同步到 X'}
            </p>
          )}
          <div className="flex items-end gap-2">
            <TextareaAutosize
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
              }}
              minRows={1}
              maxRows={5}
              placeholder="写下回复…"
              className="min-w-0 flex-1 resize-none rounded-2xl bg-x-darker/80 px-4 py-2 text-[15px] leading-6 text-x-fg outline-none transition-colors placeholder:text-x-gray/75 focus:ring-1 focus:ring-x-border"
            />
            {text && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={send}
                className="pressable mb-0.5 shrink-0 whitespace-nowrap rounded-full bg-x-fg px-4 py-2 text-[13.5px] font-medium text-x-dark"
              >
                发送
              </button>
            )}
          </div>
        </div>
      </div>
      <PostMenu post={post} open={menuOpen} onClose={() => setMenuOpen(false)} onDeleted={back} />
    </>
  );
}
