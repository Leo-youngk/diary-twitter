import { toast } from '@/app/toast';
import { sendChannelCommand } from '@/data/actions';
import { useChannelPost } from '@/data/hooks';
import { CHANNEL_IDS, CHANNELS } from '@/lib/channels';
import type { Channel, ChannelPostRow } from '@/lib/schema';
import { cn } from '@/lib/utils';
import { SubstackLogo, ThreadsLogo } from './Icon';

export function ChannelLogo({ channel, size = 12, className }: { channel: Channel; size?: number; className?: string }) {
  return channel === 'substack' ? <SubstackLogo size={size} className={className} /> : <ThreadsLogo size={size} className={className} />;
}

/** Where a post stands on one platform: grey when published, faint on its way, amber when unknown, red when failed. */
function ChannelMark({ channel, row, size }: { channel: Channel; row: ChannelPostRow | null; size: number }) {
  if (!row || row.state === 'dismissed') return null;
  const { name } = CHANNELS[channel];
  const failed = row.state === 'failed';
  const unknown = row.state === 'unknown';
  const pending = row.state === 'queued' || row.state === 'sending' || row.state === 'publishing';
  const title = unknown ? `${name} 发布结果未知，请先确认：${row.error}`
    : failed ? `${name} 同步失败：${row.error}`
      : pending ? (row.error || (row.state === 'publishing' ? `Buffer 已接收，正在核对 ${name} 发布状态` : `等待发到 ${name}`))
        : `已发到 ${name}`;
  return (
    <span title={title} className={cn('inline-flex items-center', unknown ? 'text-amber-500' : failed ? 'text-x-danger' : 'text-x-gray', pending && 'opacity-50')}>
      <ChannelLogo channel={channel} size={size} />
    </span>
  );
}

/** Failed or unknown delivery stays on its post with an honest retry action. */
function ChannelStatus({ channel, id, row }: { channel: Channel; id: string; row: ChannelPostRow | null }) {
  if (row?.state !== 'failed' && row?.state !== 'unknown') return null;
  const { name } = CHANNELS[channel];
  const unknown = row.state === 'unknown';
  const retrying = row.command === 'retry';
  return (
    <p
      role="status"
      className={cn('mt-1.5 break-words text-[12px] leading-relaxed', unknown ? 'text-amber-600 dark:text-amber-400' : 'text-x-danger')}
      onClick={(event) => event.stopPropagation()}
    >
      {name} {unknown ? '发布结果未知' : '发送失败'}{row.error && `：${row.error}`}
      <button
        type="button"
        disabled={retrying}
        onClick={() => { sendChannelCommand(channel, id, 'retry'); toast(`已请求重试 ${name} 同步`, 'info'); }}
        className="ml-2 inline-block font-semibold text-x-blue disabled:opacity-50"
      >
        {retrying ? '等待重试' : unknown ? '确认未发后重试' : '重试'}
      </button>
    </p>
  );
}

function Mark({ channel, id, size }: { channel: Channel; id: string; size: number }) {
  return <ChannelMark channel={channel} row={useChannelPost(channel, id)} size={size} />;
}

function Status({ channel, id }: { channel: Channel; id: string }) {
  return <ChannelStatus channel={channel} id={id} row={useChannelPost(channel, id)} />;
}

export function ChannelMarks({ id, size = 12 }: { id: string; size?: number }) {
  return <>{CHANNEL_IDS.map((channel) => <Mark key={channel} channel={channel} id={id} size={size} />)}</>;
}

export function ChannelStatuses({ id }: { id: string }) {
  return <>{CHANNEL_IDS.map((channel) => <Status key={channel} channel={channel} id={id} />)}</>;
}

function Link({ channel, id }: { channel: Channel; id: string }) {
  const row = useChannelPost(channel, id);
  if (!row || row.state === 'dismissed') return null;
  const { name, item } = CHANNELS[channel];
  return (
    <>
      <span>·</span>
      {row.state === 'sent' && row.link ? (
        <a href={row.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-x-blue">
          <ChannelLogo channel={channel} /> 查看 {item === 'Note' ? 'Note' : name}
        </a>
      ) : (
        <span className={cn('inline-flex items-center gap-1', row.state === 'unknown' ? 'text-amber-600 dark:text-amber-400' : row.state === 'failed' && 'text-x-danger')}>
          <ChannelLogo channel={channel} /> {row.state === 'unknown' ? `${name} 结果未知，请先确认`
            : row.state === 'failed' ? `${name} 同步失败`
              : row.state === 'sent' ? `已发到 ${name}`
                : row.state === 'publishing' ? `Buffer 已接收，正在核对 ${name} 发布结果` : `等待发到 ${name}`}
        </span>
      )}
    </>
  );
}

export function ChannelLinks({ id }: { id: string }) {
  return <>{CHANNEL_IDS.map((channel) => <Link key={channel} channel={channel} id={id} />)}</>;
}
