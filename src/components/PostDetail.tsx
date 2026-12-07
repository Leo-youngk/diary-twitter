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
import PostTime from '@/components/PostTime';
import ScreenHeader from '@/components/ScreenHeader';
import { ChannelLinks, ChannelMarks, ChannelStatuses } from '@/components/ChannelDelivery';
import XMark from '@/components/XMark';
import XDeliveryStatus from '@/components/XDeliveryStatus';
import { fitsOnX, toggleLike } from '@/data/actions';
import { usePost, useProfileIdentity, useReply, useReplyIds, useTweetStats, useXPost, useXSyncEnabled } from '@/data/hooks';
import { cn, formatDateCN } from '@/lib/utils';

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
    <div data-reply={id} className="flex gap-3 px-4">
      <div className="flex w-8 shrink-0 flex-col items-center">
        <Avatar src={profile.avatar} name={profile.displayName} size={28} />
        {!last && <div className="mt-1.5 w-[1.5px] flex-1 rounded-full bg-x-border" />}
      </div>
      <div className="min-w-0 flex-1 pb-4">
        <div className="flex items-center gap-1.5 text-[13px]">
          <span className="truncate font-medium text-x-fg">{profile.displayName}</span>
          <span className="shrink-0 text-x-gray">· <PostTime date={reply.createdAt} /></span>
          <XMark x={x} size={11} />
          <ChannelMarks id={id} size={11} />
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
  const profile = useProfileIdentity();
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
        {!embedded && <ScreenHeader title="随想" onBack={back} />}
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

  return (
    <>
      <div ref={hostRef} className="flex h-full flex-col">
        {!embedded ? (
          <ScreenHeader
            title="随想"
            onBack={close}
            right={(
              <button type="button" onClick={() => setMenuOpen(true)} className="pressable flex h-10 w-10 items-center justify-center rounded-full text-x-gray hover:bg-x-hover hover:text-x-fg" aria-label="更多">
                <Icon name="dots" size={19} />
              </button>
            )}
          />
        ) : (
          <div className="flex shrink-0 items-center justify-between border-b border-x-border/80 pb-3">
            <span className="text-[13px] tabular-nums text-x-gray">{formatDateCN(post.createdAt)}</span>
            <button type="button" onClick={() => setMenuOpen(true)} className="pressable -mr-1.5 flex h-8 w-8 items-center justify-center rounded-lg text-x-gray hover:bg-x-hover hover:text-x-fg" aria-label="更多">
              <Icon name="dots" size={18} />
            </button>
          </div>
        )}

        <div ref={scrollRef} data-scroll-root className="relative flex-1 overflow-y-auto">
          <article className={cn(embedded ? 'pt-4' : 'px-4 pt-4')}>
            {!embedded && (
              <div className="flex items-center gap-3">
                <Avatar src={profile.avatar} name={profile.displayName} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold text-x-fg">{profile.displayName}</p>
                  <p className="truncate text-[13px] tabular-nums text-x-gray">{formatDateCN(post.createdAt)}</p>
                </div>
              </div>
            )}
            {post.title && <h2 className={cn('text-[calc(20px*var(--font-scale))] font-semibold leading-snug text-x-fg', !embedded && 'mt-3.5')}>{post.title}</h2>}
            <p className={cn('whitespace-pre-wrap break-words text-[calc(16.5px*var(--font-scale))] leading-[1.82] text-x-fg', !embedded ? 'mt-3' : post.title ? 'mt-2' : '')}>{post.content}</p>
            <PostImages images={post.images} large />

            <div className="mt-3.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] text-x-gray">
              {!embedded && <span>{formatDateCN(post.createdAt)}</span>}
              {post.category && <span>{!embedded && '· '}{post.category}</span>}
              {x && x.state !== 'dismissed' && (
                <>
                  {(!embedded || post.category) && <span>·</span>}
                  {x.state === 'sent' && x.link ? (
                    <a href={x.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-x-blue hover:underline">
                      <XLogo size={11} /> 查看推文
                    </a>
                  ) : (
                    <span className={cn('inline-flex items-center gap-1', x.state === 'unknown' ? 'text-amber-600 dark:text-amber-400' : x.state === 'failed' && 'text-x-danger')}>
                      <XLogo size={11} /> {x.state === 'unknown' ? 'X 结果未知，请先确认' : x.state === 'failed' ? 'X 同步失败' : x.state === 'publishing' ? '正在核对发布结果' : '等待发到 X'}
                    </span>
                  )}
                </>
              )}
              <ChannelLinks id={post.id} />
            </div>
            <XDeliveryStatus id={post.id} requested={post.xSync} x={x} canSync={post.entryType === 'thought'} showUnsynced />
            <ChannelStatuses id={post.id} />
            {tweet && (
              <p className="mt-3 border-t border-x-border/80 pt-2.5 text-[13px] tabular-nums text-x-gray">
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

            <div className="mt-3 flex items-center justify-around border-y border-x-border/80 py-1.5 text-x-gray">
              <button type="button" onClick={() => push('Compose', { replyTo: post.id })} className="pressable flex h-10 w-10 items-center justify-center rounded-full hover:bg-x-hover hover:text-x-fg" aria-label="追加"><Icon name="reply" size={19} /></button>
              <button type="button" onClick={() => { haptic('light'); toggleLike(post.id); }} className={cn('pressable flex h-10 w-10 items-center justify-center rounded-full hover:bg-x-hover', post.isLiked ? 'text-x-blue' : 'hover:text-x-fg')} aria-label={post.isLiked ? '取消收藏' : '收藏'}>
                <Icon name="bookmark" size={19} filled={post.isLiked} />
              </button>
              <button type="button" onClick={() => void sharePost(post)} className="pressable flex h-10 w-10 items-center justify-center rounded-full hover:bg-x-hover hover:text-x-fg" aria-label="分享"><Icon name="share" size={19} /></button>
              <button type="button" onClick={() => push('Compose', { editId: post.id })} className="pressable flex h-10 w-10 items-center justify-center rounded-full hover:bg-x-hover hover:text-x-fg" aria-label="编辑"><Icon name="edit" size={19} /></button>
            </div>
          </article>

          <div className="pb-6 pt-4">
            {replyIds.length === 0
              ? <p className="px-4 py-6 text-center text-[13.5px] text-x-gray">还没有追加。有新念头时，接着写在下面。</p>
              : replyIds.map((id, i) => <ReplyItem key={id} id={id} last={i === replyIds.length - 1} />)}
          </div>
        </div>

        <div className={cn('dock shrink-0 border-t border-x-border/80 bg-x-dark pt-2.5', embedded ? 'pb-0' : 'px-3')}>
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
              placeholder="追加想法…"
              className="min-w-0 flex-1 resize-none rounded-xl border border-x-border/80 bg-x-darker/70 px-3.5 py-2 text-[15px] leading-6 text-x-fg outline-none transition-colors placeholder:text-x-gray focus:border-x-blue focus:bg-x-dark"
            />
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={send}
              disabled={!text}
              className="pressable mb-0.5 shrink-0 whitespace-nowrap rounded-xl bg-x-fg px-4 py-2 text-[14px] font-medium text-x-dark disabled:opacity-35"
            >
              追加
            </button>
          </div>
        </div>
      </div>
      <PostMenu post={post} open={menuOpen} onClose={() => setMenuOpen(false)} onDeleted={back} />
    </>
  );
}
