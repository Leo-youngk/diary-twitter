import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import TextareaAutosize from 'react-textarea-autosize';
import type { InferActivityParams } from '@stackflow/config';
import { guardDesktopPanel } from '@/app/desktopPanel';
import { haptic } from '@/app/haptics';
import { toast } from '@/app/toast';
import { publishPost, publishReply } from '@/app/publish';
import { releaseKeyboard } from '@/app/keyboard';
import { setEditorActive } from '@/app/swUpdate';
import { useKeyboardViewport } from '@/app/useKeyboardViewport';
import PostTime from '@/components/PostTime';
import { ChannelLogo } from '@/components/ChannelDelivery';
import Icon, { XLogo } from '@/components/Icon';
import { fitsOnX, updatePost } from '@/data/actions';
import { imageSrc, storeImage } from '@/data/blobs';
import { useChannelEnabled, usePost, useXPost, useXSyncEnabled } from '@/data/hooks';
import { SUBSTACK_MAX_LENGTH, THREADS_MAX_PARTS, substackNote, threadsParts } from '@/lib/channelText';
import { compressImage, POST_IMAGE_OPTS } from '@/lib/image';
import { cn } from '@/lib/utils';
import { X_MAX_WEIGHT, xWeightedLength } from '@/lib/xText';

const DRAFT_KEY = 'diary-compose-draft';
const MAX_IMAGES = 4;
const MAX_LENGTH = 100_000;

interface Draft { content: string; thread: string[] }

function readDraft(): Draft {
  try {
    const value = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null') as { content?: unknown; thread?: unknown } | null;
    return {
      content: typeof value?.content === 'string' ? value.content : '',
      thread: Array.isArray(value?.thread) ? value.thread.filter((part): part is string => typeof part === 'string') : [],
    };
  } catch {
    return { content: '', thread: [] };
  }
}

interface Part { key: number; text: string }
let partKey = 0;
const toParts = (texts: string[]): Part[] => texts.map((text) => ({ key: ++partKey, text }));

interface ComposerProps {
  params: InferActivityParams<'Compose'>;
  onClose: () => void;
  embedded?: boolean;
  activityId?: string;
  focusRequest?: number;
}

export default function Composer({ params, onClose, embedded = false, activityId, focusRequest = 0 }: ComposerProps) {
  const editing = usePost(params.editId ?? '');
  const replyingTo = usePost(params.replyTo ?? '');
  const editingX = useXPost(params.editId ?? '');
  const xEnabled = useXSyncEnabled();
  const substackEnabled = useChannelEnabled('substack');
  const threadsEnabled = useChannelEnabled('threads');
  const mode: 'new' | 'edit' | 'reply' = params.editId ? 'edit' : params.replyTo ? 'reply' : 'new';

  const [initial] = useState(() => (mode === 'edit' && editing
    ? { content: editing.content, title: editing.title, images: editing.images, thread: [] as string[] }
    : { ...(mode === 'new' ? readDraft() : { content: '', thread: [] }), title: '', images: [] as string[] }));
  const [content, setContent] = useState(initial.content);
  const [parts, setParts] = useState<Part[]>(() => toParts(initial.thread));
  const [activeKey, setActiveKey] = useState(-1);
  const partRefs = useRef(new Map<number, HTMLTextAreaElement>());
  const [title, setTitle] = useState(initial.title);
  const [images, setImages] = useState<string[]>(initial.images);
  const [xOverride, setXOverride] = useState<boolean | null>(null);
  const toX = xOverride ?? xEnabled;
  const [substackOverride, setSubstackOverride] = useState<boolean | null>(null);
  const toSubstack = substackOverride ?? substackEnabled;
  const [threadsOverride, setThreadsOverride] = useState<boolean | null>(null);
  const toThreads = threadsOverride ?? threadsEnabled;
  const toAny = toX || toSubstack || toThreads;
  const [targetMenuOpen, setTargetMenuOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  useKeyboardViewport(hostRef, !embedded);

  useEffect(() => { if (embedded && focusRequest) fieldRef.current?.focus(); }, [embedded, focusRequest]);
  useEffect(() => {
    if (embedded) return;
    const field = fieldRef.current;
    return () => releaseKeyboard(field);
  }, [embedded]);

  // Debounced draft save + immediate flush on app background/unmount so killing the app mid-sentence loses zero text.
  useEffect(() => {
    if (mode !== 'new') return;
    const saveNow = () => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ content, thread: parts.map((part) => part.text) }));
      } catch { /* storage blocked */ }
    };
    const timer = setTimeout(saveNow, 250);
    const onHidden = () => { if (document.visibilityState === 'hidden') saveNow(); };
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('pagehide', saveNow);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('pagehide', saveNow);
    };
  }, [mode, content, parts]);

  const text = content.trim();
  const thread = useMemo(() => parts.map((part) => part.text.trim()).filter(Boolean), [parts]);
  const target = mode === 'edit' ? editing : mode === 'reply' ? replyingTo : null;
  const missing = mode !== 'new' && !target;

  const xBound = text.length > 0 && (mode === 'new' ? toX : mode === 'reply' && Boolean(replyingTo?.xSync) && xEnabled);
  const xFits = useMemo(() => (!xBound ? true : fitsOnX(text) && thread.every(fitsOnX)), [xBound, text, thread]);
  let xNote: { text: string; warn: boolean } | null = null;
  if (xBound && !xFits) {
    xNote = { text: '超过 X Premium 的 25,000 计数参考，仍会提交同步，结果以 X 返回为准', warn: true };
  } else if (xBound && thread.length > 0) {
    xNote = { text: `将以 ${thread.length + 1} 条串推同步到 X${images.length > 0 ? '（仅文字）' : ''}`, warn: false };
  } else if (xBound && mode === 'reply') {
    xNote = { text: '将以引用原帖的形式同步到 X', warn: false };
  } else if (xBound && images.length > 0) {
    xNote = { text: '图片仅保留在日记本，同步到 X 时只发文字', warn: false };
  } else if (mode === 'edit' && editingX?.state === 'sent') {
    xNote = { text: '编辑只影响日记本，X 上已发出的内容不会改动', warn: false };
  }

  const written = useMemo(() => (mode === 'new' ? [text, ...thread] : [text]), [mode, text, thread]);
  const threadsBound = text.length > 0 && (mode === 'new' ? toThreads : mode === 'reply' && Boolean(replyingTo?.threadsSync) && threadsEnabled);
  const threadsCount = useMemo(() => (threadsBound ? threadsParts(written).length : 0), [threadsBound, written]);
  let threadsNote: { text: string; warn: boolean } | null = null;
  if (threadsCount > THREADS_MAX_PARTS) {
    threadsNote = { text: `拆成 Threads 的串有 ${threadsCount} 条，超过一串最多 ${THREADS_MAX_PARTS} 条，发到 Threads 会失败`, warn: true };
  } else if (threadsCount > written.length) {
    threadsNote = { text: `将在句末拆成 ${threadsCount} 条串文发到 Threads`, warn: false };
  } else if (threadsCount > 1) {
    threadsNote = { text: `将以 ${threadsCount} 条串文发到 Threads`, warn: false };
  }

  const substackBound = text.length > 0 && (mode === 'new' ? toSubstack : mode === 'reply' && Boolean(replyingTo?.substackSync) && substackEnabled);
  const substackOver = useMemo(() => substackBound && substackNote(written).length > SUBSTACK_MAX_LENGTH, [substackBound, written]);

  const canPublish = text.length > 0 && content.length <= MAX_LENGTH && !uploading && !missing;
  const changed = content !== initial.content || title !== initial.title || images.join() !== initial.images.join();

  const hasUnsavedWork = changed || text.length > 0;
  useEffect(() => {
    if (!hasUnsavedWork) return;
    setEditorActive(true);
    return () => setEditorActive(false);
  }, [hasUnsavedWork]);

  useEffect(() => {
    if (!embedded || mode === 'new') return;
    return guardDesktopPanel(() => !changed || window.confirm(mode === 'edit' ? '放弃这次的修改？' : '放弃这条追加？'));
  }, [embedded, mode, changed]);

  const close = () => {
    if (mode !== 'new' && changed && !window.confirm(mode === 'edit' ? '放弃这次的修改？' : '放弃这条追加？')) return;
    onClose();
  };

  const publish = () => {
    if (!canPublish) return;
    if (mode === 'reply' && replyingTo) {
      if (!publishReply(replyingTo.id, text)) return;
    } else if (mode === 'edit' && editing) {
      const saved = updatePost(editing.id, { content: text, images, title: initial.title ? title : undefined });
      if (!saved) { toast('这条已被删除', 'error'); return; }
      toast('已保存');
    } else {
      if (!publishPost({ content: text, images, toX, toSubstack, toThreads, thread })) return;
      try { localStorage.removeItem(DRAFT_KEY); } catch { /* nothing to clear */ }
    }
    haptic('success');
    if (embedded && mode === 'new') { setContent(''); setParts([]); setImages([]); setXOverride(null); setSubstackOverride(null); setThreadsOverride(null); }
    onClose();
  };

  const addImages = async (files: File[]) => {
    const room = MAX_IMAGES - images.length;
    if (room <= 0) { toast(`最多 ${MAX_IMAGES} 张图片`, 'info'); return; }
    setUploading(true);
    try {
      const refs: string[] = [];
      for (const file of files.slice(0, room)) refs.push(await storeImage(await compressImage(file, POST_IMAGE_OPTS)));
      setImages((current) => [...current, ...refs]);
    } catch {
      toast('图片处理失败', 'error');
    } finally {
      setUploading(false);
    }
  };

  const addPart = () => {
    const part: Part = { key: ++partKey, text: '' };
    flushSync(() => { setParts((current) => [...current, part]); setActiveKey(part.key); });
    partRefs.current.get(part.key)?.focus();
  };
  const removePart = (key: number) => {
    const index = parts.findIndex((part) => part.key === key);
    const before = index > 0 ? parts[index - 1].key : -1;
    flushSync(() => { setParts((current) => current.filter((part) => part.key !== key)); setActiveKey(before); });
    (before === -1 ? fieldRef.current : partRefs.current.get(before))?.focus();
  };

  const lastText = parts.length > 0 ? parts[parts.length - 1].text : content;
  const activeText = (parts.find((part) => part.key === activeKey)?.text ?? content).trim();
  const activeWeight = useMemo(() => (xBound ? xWeightedLength(activeText) : activeText.length), [xBound, activeText]);
  const counterLabel = xBound
    ? `${activeWeight} / ${X_MAX_WEIGHT}`
    : activeText.length > 0
      ? `${activeText.length} 字`
      : '';
  const counterOver = xBound ? !fitsOnX(activeText) : content.length > MAX_LENGTH;

  const activeTargets = [
    toX && 'X',
    toSubstack && 'Substack',
    toThreads && 'Threads',
  ].filter(Boolean) as string[];
  const targetLabel = activeTargets.length === 0 ? '仅私人' : activeTargets.join(' · ');

  const targetSelector = mode === 'new' && (
    <div className="relative">
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setTargetMenuOpen((v) => !v)}
        aria-expanded={targetMenuOpen}
        aria-label="选择同步范围"
        className={cn(
          'pressable inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-medium transition-colors',
          toAny ? 'bg-x-blue/10 text-x-blue' : 'bg-x-darker text-x-gray hover:text-x-fg',
        )}
      >
        <Icon name={toAny ? 'globe' : 'lock'} size={12} />
        <span className="max-w-[140px] truncate">{targetLabel}</span>
        <Icon name="chevronRight" size={11} className={cn('transition-transform duration-150', targetMenuOpen ? '-rotate-90' : 'rotate-90')} />
      </button>
      {targetMenuOpen && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setTargetMenuOpen(false)} aria-hidden="true" />
          <div
            role="group"
            aria-label="同步平台选择"
            className={cn(
              'absolute z-40 w-52 overflow-hidden rounded-2xl border border-x-border/90 bg-x-dark p-1.5',
              embedded ? 'bottom-full left-0 mb-2' : 'left-1/2 top-full mt-1.5 -translate-x-1/2',
            )}
            style={{ boxShadow: 'var(--sheet-shadow)' }}
          >
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                haptic('light');
                setXOverride(false);
                setSubstackOverride(false);
                setThreadsOverride(false);
                setTargetMenuOpen(false);
              }}
              className={cn(
                'flex w-full items-center justify-between rounded-xl px-3 py-2 text-[13.5px] transition-colors',
                !toAny ? 'bg-x-darker font-medium text-x-fg' : 'text-x-gray hover:bg-x-hover hover:text-x-fg',
              )}
            >
              <span className="flex items-center gap-2"><Icon name="lock" size={13} /> 仅私人日记</span>
              {!toAny && <Icon name="check" size={14} className="text-x-blue" strokeWidth={2.4} />}
            </button>
            <div className="my-1 border-t border-x-border/60" />
            {([
              ['X', toX, setXOverride, <XLogo key="x" size={12} />],
              ['Substack', toSubstack, setSubstackOverride, <ChannelLogo key="substack" channel="substack" size={12} />],
              ['Threads', toThreads, setThreadsOverride, <ChannelLogo key="threads" channel="threads" size={12} />],
            ] as const).map(([name, on, set, logo]) => (
              <button
                key={name}
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={`同步到 ${name}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => { haptic('light'); set(!on); }}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-[13.5px] text-x-fg transition-colors hover:bg-x-hover"
              >
                <span className="flex items-center gap-2 text-x-fg">{logo}<span>同步到 {name}</span></span>
                <span className={cn('flex h-4 w-4 items-center justify-center rounded-full border transition-colors', on ? 'border-x-blue bg-x-blue text-white' : 'border-x-border')}>
                  {on && <Icon name="check" size={10} strokeWidth={3} />}
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );

  const publishButton = (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={publish}
      disabled={!canPublish}
      className={cn(
        'pressable shrink-0 whitespace-nowrap rounded-full px-4 py-1.5 text-[14px] font-medium transition-opacity disabled:opacity-30',
        toAny && mode === 'new' ? 'bg-x-blue text-white' : 'bg-x-fg text-x-dark',
      )}
    >
      {mode === 'edit' ? '保存' : '发布'}
    </button>
  );

  return (
    <div
      ref={hostRef}
      data-compose-activity={activityId}
      className={cn('flex flex-col bg-x-dark', embedded ? 'max-h-full min-h-0 flex-1 overflow-hidden rounded-2xl border border-x-border/80' : 'h-full')}
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); publish(); }
        if (e.key === 'Escape') close();
      }}
    >
      {!embedded && (
        <header className="grid h-12 shrink-0 grid-cols-[1fr_auto_1fr] items-center border-b border-x-border/50 px-4">
          <button type="button" onClick={close} className="justify-self-start py-1.5 text-[15px] text-x-gray hover:text-x-fg">
            取消
          </button>
          <div className="justify-self-center">
            {mode === 'new' ? targetSelector : (
              <h1 className="text-[15.5px] font-semibold text-x-fg">{mode === 'reply' ? '追加' : '编辑'}</h1>
            )}
          </div>
          <div className="justify-self-end">{publishButton}</div>
        </header>
      )}

      {missing ? (
        <p className="flex-1 px-8 py-20 text-center text-[15px] text-x-gray">这条记录不存在，或已经删除。</p>
      ) : (
        <div data-scroll-root className={cn('relative min-h-0 flex-1 overflow-y-auto px-5 pb-6', embedded ? 'pt-4' : 'pt-4')}>
          {mode === 'new' && params.writingPrompt && (
            <aside aria-label="写作参考" className="mb-3.5 rounded-2xl bg-x-darker/60 px-4 py-3">
              <p className="text-[11.5px] font-medium text-x-gray">写作参考</p>
              <p className="mt-1 whitespace-pre-line text-[13px] leading-relaxed text-x-fg/85">{params.writingPrompt}</p>
            </aside>
          )}

          {initial.title && (
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="标题"
              className="mb-2 w-full bg-transparent text-[18px] font-semibold text-x-fg outline-none placeholder:text-x-gray/70"
            />
          )}

          <TextareaAutosize
            ref={fieldRef}
            data-compose-input
            value={content}
            onChange={(e) => setContent(e.target.value)}
            onFocus={() => setActiveKey(-1)}
            onPaste={(e) => {
              const files = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith('image/'));
              if (files.length > 0 && mode !== 'reply') { e.preventDefault(); void addImages(files); }
            }}
            minRows={parts.length > 0 ? 2 : embedded ? 6 : 6}
            maxRows={embedded ? 14 : undefined}
            placeholder={mode === 'reply' ? '接着写下新的想法…' : '写下此刻的想法…'}
            className="w-full resize-none bg-transparent text-[calc(16.5px*var(--font-scale))] leading-[1.78] text-x-fg outline-none placeholder:text-x-gray/65"
          />

          {images.length > 0 && (
            <div className={cn('mt-3 grid gap-1.5', images.length === 1 ? 'grid-cols-1' : images.length === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
              {images.map((ref, i) => (
                <div
                  key={`${ref}-${i}`}
                  className={cn(
                    'relative overflow-hidden rounded-xl bg-x-darker ring-1 ring-inset ring-x-border/60',
                    images.length === 1 ? 'aspect-[16/10] rounded-2xl' : 'aspect-square',
                  )}
                >
                  <img src={imageSrc(ref)} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setImages((current) => current.filter((_, j) => j !== i))}
                    className="pressable absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm"
                    aria-label="移除图片"
                  >
                    <Icon name="close" size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {parts.map((part) => (
            <div key={part.key} className="mt-3.5 flex items-start gap-2 border-l-[1.5px] border-x-border/80 pl-3.5">
              <TextareaAutosize
                ref={(el) => { if (el) partRefs.current.set(part.key, el); else partRefs.current.delete(part.key); }}
                value={part.text}
                onChange={(e) => {
                  const value = e.target.value;
                  setParts((current) => current.map((p) => (p.key === part.key ? { ...p, text: value } : p)));
                }}
                onFocus={() => setActiveKey(part.key)}
                minRows={1}
                placeholder="继续写下一段…"
                className="min-w-0 flex-1 resize-none bg-transparent text-[calc(16px*var(--font-scale))] leading-[1.75] text-x-fg outline-none placeholder:text-x-gray/65"
              />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => removePart(part.key)}
                className="pressable -m-1 mt-0.5 flex h-7 w-7 items-center justify-center rounded-full text-x-gray hover:bg-x-hover hover:text-x-fg"
                aria-label="删除这一条"
              >
                <Icon name="close" size={14} />
              </button>
            </div>
          ))}

          {mode === 'reply' && replyingTo && (
            <div className="mt-4 rounded-2xl bg-x-darker/55 px-4 py-3 ring-1 ring-inset ring-x-border/60">
              <p className="text-[12px] tabular-nums text-x-gray"><PostTime date={replyingTo.createdAt} /></p>
              <p className="mt-1 line-clamp-4 whitespace-pre-wrap break-words text-[calc(14px*var(--font-scale))] leading-[1.6] text-x-fg/85">{replyingTo.content}</p>
            </div>
          )}

          {xNote && (
            <p className={cn('mt-3 flex items-start gap-1.5 text-[12px] leading-snug', xNote.warn ? 'text-x-danger' : 'text-x-gray')}>
              <XLogo size={11} className="mt-0.5 shrink-0" />
              <span>{xNote.text}</span>
            </p>
          )}
          {threadsNote && (
            <p className={cn('mt-2 flex items-start gap-1.5 text-[12px] leading-snug', threadsNote.warn ? 'text-x-danger' : 'text-x-gray')}>
              <ChannelLogo channel="threads" size={11} className="mt-0.5 shrink-0" />
              <span>{threadsNote.text}</span>
            </p>
          )}
          {substackOver && (
            <p className="mt-2 flex items-start gap-1.5 text-[12px] leading-snug text-x-danger">
              <ChannelLogo channel="substack" size={11} className="mt-0.5 shrink-0" />
              <span>超过 Substack 一条 Note 最多 10,000 字的上限，发到 Substack 会失败</span>
            </p>
          )}
        </div>
      )}

      {/* Minimal toolbar anchored above keyboard (mobile) or at base of embedded panel (desktop). */}
      {!missing && (
        <div className={cn('dock shrink-0 border-t border-x-border/60 bg-x-dark px-4 pt-2', embedded && 'pb-3')}>
          <div className="flex items-center gap-1.5">
            {mode !== 'reply' && (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={uploading || images.length >= MAX_IMAGES}
                className="pressable flex h-9 w-9 items-center justify-center rounded-lg text-x-gray hover:bg-x-hover hover:text-x-fg disabled:opacity-35"
                aria-label="添加图片"
              >
                <Icon name="image" size={19} />
              </button>
            )}
            {mode === 'new' && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={addPart}
                disabled={!lastText.trim()}
                className="pressable flex h-9 w-9 items-center justify-center rounded-lg text-x-gray hover:bg-x-hover hover:text-x-fg disabled:opacity-35"
                aria-label="再写一条，作为串推"
              >
                <Icon name="plus" size={19} />
              </button>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = '';
                if (files.length > 0) void addImages(files);
              }}
            />
            {embedded && targetSelector}
            <div className="ml-auto flex items-center gap-3">
              {counterLabel && (
                <span className={cn('text-[12px] tabular-nums', counterOver ? 'font-semibold text-x-danger' : 'text-x-gray/80')}>
                  {counterLabel}
                </span>
              )}
              {embedded && publishButton}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
