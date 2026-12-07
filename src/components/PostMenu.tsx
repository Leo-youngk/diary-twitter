import { useNav } from '@/app/nav';
import { syncPostToPlatform } from '@/app/publish';
import { copyPost, exportPost, removePost } from '@/app/postOps';
import { usePlatformPost, type Post } from '@/data/hooks';
import { PLATFORMS, PLATFORM_IDS } from '@/lib/channels';
import ActionSheet, { type SheetAction } from './ActionSheet';

interface PostMenuProps {
  post: Post;
  open: boolean;
  onClose: () => void;
  /** Called after 删除, e.g. to leave the detail screen. */
  onDeleted?: () => void;
}

/** Mounted ONLY while open so closed PostRows hold zero delivery-table subscriptions. */
function PostMenuSheet({ post, onClose, onDeleted }: Omit<PostMenuProps, 'open'>) {
  const { push } = useNav();
  const x = usePlatformPost('x', post.id);
  const substack = usePlatformPost('substack', post.id);
  const threads = usePlatformPost('threads', post.id);
  const rows = { x, substack, threads } as const;

  const syncActions: SheetAction[] = post.entryType === 'thought'
    ? PLATFORM_IDS.flatMap((platform) => {
      const { flag, name } = PLATFORMS[platform];
      return !post[flag] && !rows[platform]
        ? [{ label: `同步到 ${name}`, onSelect: () => syncPostToPlatform(platform, post.id) }]
        : [];
    })
    : [];

  const actions: SheetAction[] = [
    { label: '编辑', onSelect: () => push('Compose', { editId: post.id }) },
    ...syncActions,
    { label: '复制文本', onSelect: () => void copyPost(post) },
    { label: '导出 Markdown', onSelect: () => exportPost(post) },
    { label: '删除', danger: true, onSelect: () => { removePost(post); onDeleted?.(); } },
  ];
  return <ActionSheet open actions={actions} onClose={onClose} />;
}

export default function PostMenu({ post, open, onClose, onDeleted }: PostMenuProps) {
  if (!open) return null;
  return <PostMenuSheet post={post} onClose={onClose} onDeleted={onDeleted} />;
}
