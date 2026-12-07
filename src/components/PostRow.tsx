import { memo, useState } from 'react';
import { useNav } from '@/app/nav';
import { useDesktopSelection } from '@/app/desktopPanel';
import { haptic } from '@/app/haptics';
import { usePreferences } from '@/app/preferences';
import { toggleLike } from '@/data/actions';
import { usePost, useReply, useReplyIds, useThreadIds, useTweetStats, useXPost } from '@/data/hooks';
import { cn, formatClockTime } from '@/lib/utils';
import Icon from './Icon';
import PostImages from './PostImages';
import PostMenu from './PostMenu';
import PostText from './PostText';
import PostTime from './PostTime';
import { ChannelMarks, ChannelStatuses } from './ChannelDelivery';
import XMark from './XMark';
import XDeliveryStatus from './XDeliveryStatus';

function Action({ label, onClick, active, children }: { label: string; onClick: () => void; active?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      className={cn(
        'pressable -m-2 flex min-h-[38px] min-w-[38px] items-center justify-center gap-1.5 rounded-full p-2 text-[12.5px] tabular-nums transition-colors duration-150',
        active ? 'text-x-blue' : 'text-x-gray/75 hover:text-x-fg',
      )}
    >
      {children}
    </button>
  );
}

/** A thread continuation written with +, connected by a quiet vertical hairline. */
function ThreadPart({ id, focus }: { id: string; focus: boolean }) {
  const reply = useReply(id);
  const x = useXPost(id);
  if (!reply) return null;

  return (
    <div className="mt-3 border-l-[1.5px] border-x-border/80 pl-3.5">
      <PostText
        text={reply.content}
        lines={8}
        className={focus
          ? 'text-[calc(15.5px*var(--font-scale))] leading-[1.78] text-x-fg md:text-[calc(16px*var(--font-scale))] md:leading-[1.85]'
          : 'text-[calc(15px*var(--font-scale))] leading-[1.72] text-x-fg md:text-[calc(15.5px*var(--font-scale))] md:leading-[1.8]'}
      />
      <XDeliveryStatus id={id} requested={reply.xSync} x={x} />
    </div>
  );
}

/**
 * Private thought-stream entry: quiet time anchor on the left gutter, generous
 * breathing room for body text and media, restrained bottom actions with low-
 * frequency operations tucked inside the ··· menu. No repeated avatar or handle.
 */
function PostRow({ id, grouped = false }: { id: string; grouped?: boolean }) {
  const post = usePost(id);
  const selected = useDesktopSelection(id);
  const { readingMode } = usePreferences();
  const replyIds = useReplyIds(id);
  const threadIds = useThreadIds(id);
  const x = useXPost(id);
  const tweet = useTweetStats(x?.state === 'sent' ? x.link : undefined);
  const { push } = useNav();
  const [menuOpen, setMenuOpen] = useState(false);
  if (!post) return null;

  const open = () => {
    if (window.getSelection()?.toString()) return;
    push('Post', { postId: id });
  };
  const onBookmark = () => {
    haptic('light');
    toggleLike(id);
  };

  const longForm = post.entryType !== 'thought';
  const onX = x?.state === 'sent';
  const focus = readingMode === 'focus';
  const timeLabel = grouped ? formatClockTime(post.createdAt) : <PostTime date={post.createdAt} />;

  return (
    <article
      data-post-id={id}
      aria-current={selected ? 'true' : undefined}
      onClick={open}
      className={cn(
        'group cursor-pointer border-b border-x-border/60 transition-colors duration-150 active:bg-x-hover/80 md:hover:bg-x-hover/60',
        focus ? 'px-5 py-5 md:px-7 md:py-6' : 'px-4 py-4 md:px-6 md:py-5',
        selected && 'xl:bg-x-darker/60',
      )}
    >
      <div className={focus ? undefined : 'flex items-start gap-2.5 md:gap-3.5'}>
        {!focus && (
          <div className="flex w-10 shrink-0 flex-col items-start pt-[3px] md:w-12">
            <span className="text-[12px] leading-5 tabular-nums text-x-gray/80">{timeLabel}</span>
            <span className="mt-1 inline-flex items-center gap-1 opacity-70">
              <XMark x={x} size={10} />
              <ChannelMarks id={id} size={10} />
            </span>
          </div>
        )}

        <div className="min-w-0 flex-1">
          {(focus || post.category) && (
            <div className="mb-1 flex items-center gap-1.5 text-[12.5px] leading-5 text-x-gray/80">
              {focus && <span className="tabular-nums">{timeLabel}</span>}
              {post.category && <span className="min-w-0 truncate">{focus && '· '}{post.category}</span>}
              {focus && (
                <span className="inline-flex items-center gap-1 opacity-75">
                  <XMark x={x} size={10} />
                  <ChannelMarks id={id} size={10} />
                </span>
              )}
              {focus && (
                <div className="ml-auto flex shrink-0 items-center gap-1">
                  {post.isLiked && (
                    <button
                      type="button"
                      aria-label="取消收藏"
                      onClick={(e) => { e.stopPropagation(); onBookmark(); }}
                      className="pressable -m-1.5 p-1.5 text-x-blue"
                    >
                      <Icon name="bookmark" size={15} filled />
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="更多"
                    onClick={(e) => { e.stopPropagation(); setMenuOpen(true); }}
                    className="pressable -my-2 -mr-2 p-2 text-x-gray/75 hover:text-x-fg md:opacity-0 md:transition-opacity md:group-hover:opacity-100 md:focus-visible:opacity-100"
                  >
                    <Icon name="dots" size={16} />
                  </button>
                </div>
              )}
            </div>
          )}

          {post.title && (
            <h3 className={cn('mb-1 font-semibold leading-snug text-x-fg', focus ? 'text-[calc(17px*var(--font-scale))]' : 'text-[calc(16px*var(--font-scale))]')}>
              {post.title}
            </h3>
          )}

          <PostText
            text={post.content}
            lines={longForm ? (focus ? 5 : 4) : (focus ? 10 : 8)}
            moreLabel={longForm ? '阅读全文' : undefined}
            className={focus
              ? 'text-[calc(15.5px*var(--font-scale))] leading-[1.78] text-x-fg md:text-[calc(16.5px*var(--font-scale))] md:leading-[1.86]'
              : 'text-[calc(15.5px*var(--font-scale))] leading-[1.72] text-x-fg md:text-[calc(16px*var(--font-scale))] md:leading-[1.8]'}
          />

          <PostImages images={post.images} />
          <XDeliveryStatus id={id} requested={post.xSync} x={x} canSync={post.entryType === 'thought'} />
          <ChannelStatuses id={id} />

          {threadIds.map((replyId) => <ThreadPart key={replyId} id={replyId} focus={focus} />)}

          {focus ? (
            (replyIds.length > 0 || (onX && tweet && tweet.likes > 0)) && (
              <div className="mt-3 flex items-center gap-4 text-[12px] tabular-nums text-x-gray/80">
                {replyIds.length > 0 && <span>{replyIds.length} 条追加</span>}
                {onX && tweet && tweet.likes > 0 && <span>{tweet.likes} 赞</span>}
              </div>
            )
          ) : (
            <div className="mt-3 flex items-center gap-6 md:gap-8">
              <Action label="追加" onClick={() => push('Compose', { replyTo: id })}>
                <Icon name="reply" size={16} />
                {replyIds.length > 0 && <span>{replyIds.length}</span>}
              </Action>
              {onX && (
                <Action label="X 上的点赞" onClick={() => (x?.link ? window.open(x.link, '_blank', 'noopener') : open())}>
                  <Icon name="heart" size={16} />
                  {tweet && <span>{tweet.likes}</span>}
                </Action>
              )}
              <Action label={post.isLiked ? '取消收藏' : '收藏'} active={post.isLiked} onClick={onBookmark}>
                <Icon name="bookmark" size={16} filled={post.isLiked} />
              </Action>
              <button
                type="button"
                aria-label="更多"
                onClick={(e) => { e.stopPropagation(); setMenuOpen(true); }}
                className="pressable -my-2 -mr-2 ml-auto flex min-h-[38px] min-w-[38px] items-center justify-center rounded-full p-2 text-x-gray/70 transition-colors hover:text-x-fg"
              >
                <Icon name="dots" size={16} />
              </button>
            </div>
          )}
        </div>
      </div>
      <PostMenu post={post} open={menuOpen} onClose={() => setMenuOpen(false)} />
    </article>
  );
}

export default memo(PostRow);
