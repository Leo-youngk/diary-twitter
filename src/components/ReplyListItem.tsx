import { memo } from 'react';
import { useNav } from '@/app/nav';
import { usePreferences } from '@/app/preferences';
import { usePost, useReply, useXPost } from '@/data/hooks';
import { formatClockTime } from '@/lib/utils';
import PostTime from './PostTime';
import { ChannelMarks, ChannelStatuses } from './ChannelDelivery';
import XMark from './XMark';
import XDeliveryStatus from './XDeliveryStatus';

/**
 * A 追加 on its own in the private thought stream, aligned to the same quiet
 * left time-gutter rhythm as PostRow without repeated avatars or usernames.
 */
function ReplyListItem({ id, grouped = false }: { id: string; grouped?: boolean }) {
  const reply = useReply(id);
  const post = usePost(reply?.postId ?? '');
  const { readingMode } = usePreferences();
  const x = useXPost(id);
  const { push } = useNav();
  if (!reply) return null;

  const focus = readingMode === 'focus';
  const timeLabel = grouped ? formatClockTime(reply.createdAt) : <PostTime date={reply.createdAt} />;

  return (
    <article
      onClick={() => post && push('Post', { postId: post.id, focusReply: id })}
      className={focus
        ? 'cursor-pointer border-b border-x-border/60 px-5 py-5 transition-colors duration-150 active:bg-x-hover/80 md:px-7 md:py-6 md:hover:bg-x-hover/60'
        : 'flex cursor-pointer items-start gap-2.5 border-b border-x-border/60 px-4 py-4 transition-colors duration-150 active:bg-x-hover/80 md:gap-3.5 md:px-6 md:py-5 md:hover:bg-x-hover/60'}
    >
      {!focus && (
        <div className="flex w-10 shrink-0 flex-col items-start pt-[3px] md:w-12">
          <span className="text-[12px] leading-5 tabular-nums text-x-gray/80">{timeLabel}</span>
          <span className="mt-0.5 text-[11px] text-x-gray/65">追加</span>
          <span className="mt-1 inline-flex items-center gap-1 opacity-70">
            <XMark x={x} size={10} />
            <ChannelMarks id={id} size={10} />
          </span>
        </div>
      )}

      <div className="min-w-0 flex-1">
        {focus && (
          <div className="mb-1 flex items-center gap-1.5 text-[12.5px] text-x-gray/80">
            <span className="tabular-nums">{timeLabel}</span>
            <span>· 追加</span>
            <span className="inline-flex items-center gap-1 opacity-75">
              <XMark x={x} size={10} />
              <ChannelMarks id={id} size={10} />
            </span>
          </div>
        )}
        <p className="whitespace-pre-wrap break-words text-[calc(15.5px*var(--font-scale))] leading-[1.72] text-x-fg md:text-[calc(16px*var(--font-scale))] md:leading-[1.8]">
          {reply.content}
        </p>
        <XDeliveryStatus id={id} requested={reply.xSync} x={x} />
        <ChannelStatuses id={id} />
        {!reply.thread && (
          <div className="mt-2.5 rounded-xl bg-x-darker/55 px-3.5 py-2.5 ring-1 ring-inset ring-x-border/60">
            {post ? (
              <>
                <div className="flex items-center gap-1.5 text-[12px] tabular-nums text-x-gray/80">
                  <PostTime date={post.createdAt} />
                  {post.title && <span className="truncate font-medium text-x-fg/85">· {post.title}</span>}
                </div>
                <p className="mt-0.5 line-clamp-3 whitespace-pre-wrap break-words text-[calc(13.5px*var(--font-scale))] leading-[1.6] text-x-fg/80">
                  {post.content}
                </p>
              </>
            ) : (
              <p className="text-[13px] text-x-gray">原帖已删除</p>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

export default memo(ReplyListItem);
