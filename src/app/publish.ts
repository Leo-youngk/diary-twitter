import { addPost, addReply, replyWillSyncTo, requestPostPlatformSync, type NewPost } from '@/data/actions';
import { CHANNEL_IDS, PLATFORMS } from '@/lib/channels';
import type { Channel, Platform } from '@/lib/schema';
import { toast } from './toast';
import { trackPublication } from './publications';

export function publishPost(input: NewPost): string | null {
  try {
    const id = addPost(input);
    const channels = CHANNEL_IDS.filter((channel) => (channel === 'substack' ? input.toSubstack : input.toThreads) === true);
    trackPublication({ id, table: 'posts', requestedX: input.toX, skippedX: false, channels });
    return id;
  } catch (error) {
    console.error('[post] save failed', error);
    toast('发布失败，内容仍保留在输入框，请重试', 'error');
    return null;
  }
}

export function publishReply(postId: string, content: string): string | null {
  try {
    const sending = replyWillSyncTo('x', postId);
    const channels = CHANNEL_IDS.filter((channel) => replyWillSyncTo(channel, postId));
    const id = addReply(postId, content);
    if (!id) { toast('原帖已被删除，追加没有保存', 'error'); return null; }
    trackPublication({ id, table: 'replies', requestedX: sending, skippedX: false, channels });
    return id;
  } catch (error) {
    console.error('[reply] save failed', error);
    toast('追加失败，内容仍保留在输入框，请重试', 'error');
    return null;
  }
}

/** Send a saved post to any platform (X, Substack, Threads) through the durable outbox. */
export function syncPostToPlatform(platform: Platform, id: string): void {
  const { name } = PLATFORMS[platform];
  const result = requestPostPlatformSync(platform, id);
  if (result === 'requested') {
    trackPublication({
      id,
      table: 'posts',
      requestedX: platform === 'x',
      skippedX: false,
      channels: platform === 'x' ? [] : [platform],
    });
  }
  const messages = {
    requested: `已请求同步到 ${name}`,
    'already-requested': '这条已请求同步，请查看同步状态',
    missing: '这条已被删除',
    unsupported: `只有随想可以同步到 ${name}`,
    empty: `内容为空，无法同步到 ${name}`,
  };
  toast(messages[result], 'info');
}

export function syncPostToX(id: string): void { syncPostToPlatform('x', id); }
export function syncPostToChannel(channel: Channel, id: string): void { syncPostToPlatform(channel, id); }
