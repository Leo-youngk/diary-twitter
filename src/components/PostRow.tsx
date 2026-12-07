import { memo, useState } from 'react';
import { useNav } from '@/app/nav';
import { useDesktopSelection } from '@/app/desktopPanel';
import { haptic } from '@/app/haptics';
import { sharePost } from '@/app/postOps';
import { usePreferences } from '@/app/preferences';
import { toggleLike } from '@/data/actions';
import { usePost, useProfile, useReply, useReplyIds, useThreadIds, useTweetStats, useXPost } from '@/data/hooks';
import { cn } from '@/lib/utils';
import Avatar from './Avatar';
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
        'pressable -m-2 flex min-h-[40px] min-w-[40px] items-center justify-center gap-1.5 rounded-full p-2 text-[13px] tabular-nums transition-colors duration-150',
        active ? 'text-x-blue' : 'text-x-gray/80 hover:text-x-fg',
      )}
    >
      {children}
    </button>
  );
}

/** A part written with the post (its +), under it as the rest of the thread. */
function ThreadPart({ id, last, focus }: { id: string; last: boolean; focus: boolean }) {
  const reply = useReply(id);
  const profile = useProfile();
  const x = useXPost(id);
  if (!reply) return null;

  if (focus) {
    return (
      <div className="mt-3 pl-4 border-l border-x-border">
        <PostText
          text={reply.content}
          lines={8}
          className="text-[calc(15.5px*var(--font-scale))] leading-[1.78] md:text-[calc(16px*var(--font-scale))] md:leading-[1.85]"
        />
        <XDeliveryStatus id={id} requested={reply.xSync} x={x} table="replies" />
      </div>
    );
  }

  return (
    <div className="flex gap-3">
      <div className="flex w-9 shrink-0 flex-col items-center">
        <Avatar src={profile.avatar} name={profile.displayName} size={34} />
        {!last && <div className="mt-1.5 w-[1.5px] flex-1 rounded-full bg-x-border" />}
      </div>
      <div className={cn('min-w-0 flex-1', !last && 'pb-3.5')}>
        <div className="flex items-center gap-1.5 text-[14px] leading-5">
          <span className="max-w-[65%] shrink-0 truncate font-medium text-x-fg">{profile.displayName}</span>
          <span className="shrink-0 text-[13px] text-x-gray/85">· <PostTime date={reply.createdAt} /></span>
        </div>
        <PostText
          text={reply.content}
          lines={8}
          className="mt-1 text-[calc(15px*var(--font-scale))] leading-[1.7] md:mt-1.5 md:text-[calc(16px*var(--font-scale))] md:leading-[1.82]"
        />
        <XDeliveryStatus id={id} requested={reply.xSync} x={x} table="replies" />
      </div>
    </div>
  );
}

/**
 * One post in a list. Re-renders only when this post, its replies or its delivery state change.
 * Adapts cleanly between standard Twitter flow and quiet immersive Focus reading mode.
 */
function PostRow({ id }: { id: string }) {
  const post = usePost(id);
  const selected = useDesktopSelection(id);
  const { readingMode } = usePreferences();
  const profile = useProfile();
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

  // 日记 and 英文 posts from before the app became 随想-only are long; they open to read in full.
  const longForm = post.entryType !== 'thought';
  const onX = x?.state === 'sent';
  const focus = readingMode === 'focus';

  if (focus) {
    return (
      <article
        data-post-id={id}
        aria-current={selected ? 'true' : undefined}
        onClick={open}
        className={cn(
          'group cursor-pointer border-b border-x-border/80 px-5 py-5 transition-colors duration-150 active:bg-x-hover md:px-7 md:py-6 md:hover:bg-x-hover/70',
          selected && 'xl:bg-x-darker/60',
        )}
      >
        <div className="flex items-center gap-2 text-[13px] text-x-gray">
          <PostTime date={post.createdAt} />
          {post.category && <span className="truncate">· {post.category}</span>}
          <span className="inline-flex items-center gap-1.5 opacity-75">
            <XMark x={x} size={11} />
            <ChannelMarks id={id} size={11} />
          </span>
          <div className="ml-auto flex items-center gap-1">
            {post.isLiked && (
              <button
                type="button"
                aria-label="取消收藏"
                onClick={(e) => { e.stopPropagation(); onBookmark(); }}
                className="pressable -m-1.5 p-1.5 text-x-blue"
              >
                <Icon name="bookmark" size={16} filled />
              </button>
            )}
            <button
              type="button"
              aria-label="更多"
              onClick={(e) => { e.stopPropagation(); setMenuOpen(true); }}
              className="pressable -my-2 -mr-2 p-2 text-x-gray/70 transition-opacity hover:text-x-fg md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
            >
              <Icon name="dots" size={17} />
            </button>
          </div>
        </div>

        {post.title && <h3 className="mt-2 text-[calc(17px*var(--font-scale))] font-semibold leading-snug text-x-fg">{post.title}</h3>}
        <PostText
          text={post.content}
          lines={longForm ? 5 : 10}
          moreLabel={longForm ? '阅读全文' : undefined}
          className="mt-1.5 text-[calc(15.5px*var(--font-scale))] leading-[1.78] text-x-fg md:text-[calc(16.5px*var(--font-scale))] md:leading-[1.86]"
        />
        <PostImages images={post.images} />
        <XDeliveryStatus id={id} requested={post.xSync} x={x} canSync={post.entryType === 'thought'} />
        <ChannelStatuses id={id} />
        {threadIds.map((replyId, i) => <ThreadPart key={replyId} id={replyId} last={i === threadIds.length - 1} focus />)}

        {(replyIds.length > 0 || (onX && tweet && tweet.likes > 0)) && (
          <div className="mt-3 flex items-center gap-4 text-[12px] tabular-nums text-x-gray/85">
            {replyIds.length > 0 && <span>{replyIds.length} 条追加</span>}
            {onX && tweet && tweet.likes > 0 && <span>{tweet.likes} 赞</span>}
          </div>
        )}
        <PostMenu post={post} open={menuOpen} onClose={() => setMenuOpen(false)} />
      </article>
    );
  }

  return (
    <article
      data-post-id={id}
      aria-current={selected ? 'true' : undefined}
      onClick={open}
      className={cn(
        'group cursor-pointer border-b border-x-border/80 px-4 pb-3 pt-3.5 transition-colors duration-150 active:bg-x-hover md:px-6 md:py-5 md:hover:bg-x-hover/70',
        selected && 'xl:bg-x-darker/60',
      )}
    >
      <div className="flex gap-3">
        <div className="flex w-9 shrink-0 flex-col items-center">
          <Avatar src={profile.avatar} name={profile.displayName} size={36} />
          {threadIds.length > 0 && <div className="mt-1.5 w-[1.5px] flex-1 rounded-full bg-x-border" />}
        </div>
        <div className={cn('min-w-0 flex-1', threadIds.length > 0 && 'pb-3.5')}>
          <div className="flex items-center gap-1.5 text-[14.5px] leading-5">
            <span className="max-w-[58%] shrink-0 truncate font-semibold text-x-fg">{profile.displayName}</span>
            <span className="shrink-0 text-[13px] text-x-gray">· <PostTime date={post.createdAt} /></span>
            {post.category && <span className="min-w-0 shrink truncate text-[13px] text-x-gray">· {post.category}</span>}
            <span className="inline-flex items-center gap-1 opacity-75">
              <XMark x={x} size={11} />
              <ChannelMarks id={id} size={11} />
            </span>
            <button
              type="button"
              aria-label="更多"
              onClick={(e) => { e.stopPropagation(); setMenuOpen(true); }}
              className="pressable -my-2 -mr-2 ml-auto shrink-0 p-2 text-x-gray/75 hover:text-x-fg"
            >
              <Icon name="dots" size={17} />
            </button>
          </div>

          {post.title && <h3 className="mt-1.5 text-[calc(16.5px*var(--font-scale))] font-semibold leading-snug text-x-fg">{post.title}</h3>}
          <PostText
            text={post.content}
            lines={longForm ? 4 : 8}
            moreLabel={longForm ? '阅读全文' : undefined}
            className="mt-1 text-[calc(15px*var(--font-scale))] leading-[1.7] text-x-fg md:mt-1.5 md:text-[calc(16px*var(--font-scale))] md:leading-[1.82]"
          />
          <PostImages images={post.images} />
          <XDeliveryStatus id={id} requested={post.xSync} x={x} canSync={post.entryType === 'thought'} />
          <ChannelStatuses id={id} />

          <div className="mt-2.5 flex items-center gap-7 md:gap-9">
            <Action label="追加" onClick={() => push('Compose', { replyTo: id })}>
              <Icon name="reply" size={17} />
              {replyIds.length > 0 && <span>{replyIds.length}</span>}
            </Action>
            {onX && (
              <Action label="X 上的点赞" onClick={() => (x?.link ? window.open(x.link, '_blank', 'noopener') : open())}>
                <Icon name="heart" size={17} />
                {tweet && <span>{tweet.likes}</span>}
              </Action>
            )}
            <Action label={post.isLiked ? '取消收藏' : '收藏'} active={post.isLiked} onClick={onBookmark}>
              <Icon name="bookmark" size={17} filled={post.isLiked} />
            </Action>
            <Action label="分享" onClick={() => void sharePost(post)}>
              <Icon name="share" size={17} />
            </Action>
          </div>
        </div>
      </div>
      {threadIds.map((replyId, i) => <ThreadPart key={replyId} id={replyId} last={i === threadIds.length - 1} focus={false} />)}
      <PostMenu post={post} open={menuOpen} onClose={() => setMenuOpen(false)} />
    </article>
  );
}

export default memo(PostRow);
