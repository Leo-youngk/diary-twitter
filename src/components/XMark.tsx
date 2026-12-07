import type { XPostRow } from '@/lib/schema';
import { cn } from '@/lib/utils';
import { XLogo } from './Icon';

/** Where this post stands on X: grey when published, faint on its way, amber when unknown, red when failed. */
export default function XMark({ x, size = 12 }: { x: XPostRow | null; size?: number }) {
  if (!x || x.state === 'dismissed') return null;
  const failed = x.state === 'failed';
  const unknown = x.state === 'unknown';
  const pending = x.state === 'queued' || x.state === 'sending' || x.state === 'publishing';
  const title = unknown ? `X 发布结果未知，请先确认：${x.error}`
    : failed ? `X 同步失败：${x.error}`
      : pending ? (x.error || (x.state === 'publishing' ? 'Buffer 已接收，正在核对 X 发布状态' : '等待发到 X'))
        : '已发到 X';
  return (
    <span title={title} className={cn('inline-flex items-center', unknown ? 'text-amber-500' : failed ? 'text-x-danger' : 'text-x-gray', pending && 'opacity-50')}>
      <XLogo size={size} />
    </span>
  );
}
