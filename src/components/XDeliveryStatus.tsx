import { toast } from '@/app/toast';
import { syncPostToX } from '@/app/publish';
import { sendXCommand } from '@/data/actions';
import type { XPostRow } from '@/lib/schema';

/**
 * Honest 6-state inline delivery feedback: local-only, queued, sending,
 * publishing (confirming), failed (safe to retry), or unknown (verify first).
 */
export default function XDeliveryStatus({
  id,
  requested,
  x,
  canSync = false,
  showUnsynced = false,
}: {
  id: string;
  requested: boolean;
  x: XPostRow | null;
  canSync?: boolean;
  showUnsynced?: boolean;
}) {
  if (showUnsynced && canSync && !requested && !x) return (
    <p className="mt-2 text-[12px] text-x-gray" onClick={(event) => event.stopPropagation()}>
      仅保存在日记本
      <button type="button" onClick={() => syncPostToX(id)} className="ml-2 font-medium text-x-blue hover:underline">
        同步到 X
      </button>
    </p>
  );
  if (x?.command === 'send' || (requested && (!x || ['queued', 'sending', 'publishing'].includes(x.state)))) return (
    <p role="status" className="mt-1.5 text-[12px] text-x-gray">
      {x?.command === 'send' ? '正在提交 X 同步请求'
        : x?.state === 'sending' ? '正在发送到 X'
          : x?.state === 'publishing' ? '正在确认 X 发布结果' : '等待同步到 X'}
    </p>
  );
  if (x?.state !== 'failed' && x?.state !== 'unknown') return null;
  const unknown = x.state === 'unknown';
  const retrying = x.command === 'retry';
  return (
    <p
      role="status"
      className={`mt-1.5 break-words text-[12px] leading-relaxed ${unknown ? 'text-amber-600 dark:text-amber-400' : 'text-x-danger'}`}
      onClick={(event) => event.stopPropagation()}
    >
      {unknown ? 'X 发布结果未知' : 'X 发送失败'}{x.error && `：${x.error}`}
      <button
        type="button"
        disabled={retrying}
        onClick={() => { sendXCommand(id, 'retry'); toast('已请求重试 X 同步', 'info'); }}
        className="ml-2 inline-block font-semibold text-x-blue disabled:opacity-50"
      >
        {retrying ? '等待重试' : unknown ? '确认未发后重试' : '重试'}
      </button>
    </p>
  );
}
