import { memo } from 'react';
import { useNav } from '@/app/nav';
import { usePreferences } from '@/app/preferences';
import { useMinute, usePost, useProfile, useReply, useXPost } from '@/data/hooks';
import { formatCompactTime } from '@/lib/utils';
import Avatar from './Avatar';
import PostTime from './PostTime';
import { ChannelMarks, ChannelStatuses } from './ChannelDelivery';
import XMark from './XMark';
import XDeliveryStatus from './XDeliveryStatus';

/**
 * A 追加 on its own, quoting its post as a calm inline reference underneath.
 * Adapts to both standard Twitter flow and immersive Focus reading mode.
 */
function ReplyListItem({ id }: { id: string }) {
  const reply = useReply(id);
  const post = usePost(reply?.postId ?? '');
  const profile = useProfile();
  const { readingMode } = usePreferences();
  const x = useXPost(id);
  const { push } = useNav();
  useMinute();
  if (!reply) return null;

  const focus = readingMode === 'focus';

  return (
    <article
      onClick={() => post && push('Post', { postId: post.id, focusReply: id })}
      className={focus
        ? 'cursor-pointer border-b border-x-border/80 px-5 py-5 transition-colors duration-150 active:bg-x-hover md:px-7 md:py-6 md:hover:bg-x-hover/70'
        : 'flex cursor-pointer gap-3 border-b border-x-border/80 px-4 py-3.5 transition-colors duration-150 active:bg-x-hover md:px-6 md:py-5 md:hover:bg-x-hover/70'}
    >
      {!focus && <Avatar src={profile.avatar} name={profile.displayName} size={36} />}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-[14px] leading-5">
          {!focus && <span className="max-w-[58%] shrink-0 truncate font-semibold text-x-fg">{profile.displayName}</span>}
          <span className="shrink-0 text-[13px] text-x-gray">{!focus && '· '}{formatCompactTime(reply.createdAt)}</span>
          <span className="shrink-0 text-[12px] text-x-gray/80">· 追加</span>
          <span className="inline-flex items-center gap-1 opacity-75">
            <XMark x={x} size={11} />
            <ChannelMarks id={id} size={11} />
          </span>
        </div>
        <p className="mt-1 whitespace-pre-wrap break-words text-[calc(15px*var(--font-scale))] leading-[1.72] text-x-fg md:mt-1.5 md:text-[calc(16px*var(--font-scale))] md:leading-[1.82]">
          {reply.content}
        </p>
        <XDeliveryStatus id={id} requested={reply.xSync} x={x} />
        <ChannelStatuses id={id} />
        {!reply.thread && (
          <div className="mt-2.5 rounded-xl border border-x-border/90 bg-x-darker/40 px-3.5 py-2.5">
            {post ? (
              <>
                <div className="flex min-w-0 items-center gap-1.5 text-[12.5px] text-x-gray">
                  {!focus && <Avatar src={profile.avatar} name={profile.displayName} size={16} />}
                  <span className="truncate font-medium text-x-fg/85">{profile.displayName}</span>
                  <span className="shrink-0">· <PostTime date={post.createdAt} /></span>
                </div>
                {post.title && <p className="mt-1 text-[14px] font-semibold text-x-fg">{post.title}</p>}
                <p className="mt-0.5 line-clamp-3 whitespace-pre-wrap break-words text-[calc(14px*var(--font-scale))] leading-[1.6] text-x-fg/85">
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
