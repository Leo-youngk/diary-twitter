import { showDesktopPanel, useDesktopPanel, useWideDesktop } from '@/app/desktopPanel';
import { cn } from '@/lib/utils';
import Composer from './Composer';
import PostDetail from './PostDetail';

/**
 * Wide desktop right-hand workspace: keeps the new-post composer mounted (via Tailwind
 * `hidden` rather than HTML `hidden` + `.flex` collision) while inspecting a post detail
 * or appending a thought, preserving draft state seamlessly.
 */
export default function DesktopPanel() {
  const panel = useDesktopPanel();
  const wide = useWideDesktop();
  const newPost = panel.kind === 'compose' && !panel.params.editId && !panel.params.replyTo;
  if (!wide) return null;

  const write = () => showDesktopPanel({ kind: 'compose', params: {}, focus: 0 }, true);
  const returnToPost = () => {
    const id = panel.kind === 'compose' && (panel.params.editId || panel.params.replyTo);
    if (id) showDesktopPanel({ kind: 'post', params: { postId: id } }, true);
    else write();
  };

  const heading = panel.kind === 'post'
    ? '随想详情'
    : panel.params.editId
      ? '编辑随想'
      : panel.params.replyTo
        ? '追加想法'
        : '写随想';

  return (
    <aside aria-label="随想工作区" className="flex h-full w-[380px] shrink-0 flex-col border-l border-x-border/80">
      <div className="flex h-[58px] shrink-0 items-center justify-between gap-2 border-b border-x-border/80 px-5">
        <h2 className="text-[15.5px] font-semibold tracking-tight text-x-fg">{heading}</h2>
        {!newPost && (
          <button
            type="button"
            onClick={() => showDesktopPanel({ kind: 'compose', params: {}, focus: Date.now() })}
            className="whitespace-nowrap rounded-lg px-2 py-1 text-[13px] font-medium text-x-blue transition-colors hover:bg-x-blue/10"
          >
            回到写作
          </button>
        )}
      </div>

      <div className={cn('min-h-0 flex-1 flex-col px-5 py-5', newPost ? 'flex' : 'hidden')}>
        <div className="flex max-h-[420px] min-h-[250px] flex-1 flex-col">
          <Composer params={newPost ? panel.params : {}} embedded onClose={write} focusRequest={newPost ? panel.focus : 0} />
        </div>
        <p className="mt-3 flex items-center justify-between px-1 text-[11.5px] text-x-gray/75">
          <span>草稿自动保留</span>
          <span className="font-mono">⌘↵ 保存</span>
        </p>
      </div>

      {panel.kind === 'post' && (
        <div className="min-h-0 flex-1 px-5 py-4">
          <PostDetail key={panel.params.postId} params={panel.params} embedded onBack={write} />
        </div>
      )}

      {panel.kind === 'compose' && !newPost && (
        <div className="flex min-h-0 flex-1 flex-col px-5 py-5">
          <div className="flex max-h-[460px] min-h-[250px] flex-1 flex-col">
            <Composer
              key={panel.params.editId ?? panel.params.replyTo}
              params={panel.params}
              embedded
              onClose={returnToPost}
              focusRequest={panel.focus}
            />
          </div>
        </div>
      )}
    </aside>
  );
}
