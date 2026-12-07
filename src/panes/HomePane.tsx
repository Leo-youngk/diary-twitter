import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { setProfileOpen } from '@/app/profilePanel';
import { useNav } from '@/app/nav';
import { useMainTab } from '@/app/mainTab';
import { setPreference, usePreferences } from '@/app/preferences';
import { useScrollChrome } from '@/app/scrollChrome';
import Avatar from '@/components/Avatar';
import FeedSkeleton from '@/components/FeedSkeleton';
import Icon from '@/components/Icon';
import PaneHeader from '@/components/PaneHeader';
import PaneLayout from '@/components/PaneLayout';
import Timeline from '@/components/Timeline';
import PostRow from '@/components/PostRow';
import ReplyListItem from '@/components/ReplyListItem';
import { useAwaitingFirstSync, useConnectionState } from '@/data/connection';
import { useFeedIds, useProfileIdentity } from '@/data/hooks';
import { store } from '@/data/store';
import { filterFeedKeys, type FeedFacet, type FeedRecordLookup } from '@/lib/feedFilter';
import { cn } from '@/lib/utils';

const FACETS: Array<{ key: FeedFacet; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'saved', label: '收藏' },
  { key: 'images', label: '有图' },
  { key: 'public', label: '已同步' },
];

const FEED_LOOKUP: FeedRecordLookup = {
  getPost(id) {
    if (!store.getCell('posts', id, 'createdAt')) return null;
    return {
      get content() { return String(store.getCell('posts', id, 'content') ?? ''); },
      get title() { return String(store.getCell('posts', id, 'title') ?? ''); },
      get category() { return String(store.getCell('posts', id, 'category') ?? ''); },
      get imagesCount() {
        const raw = store.getCell('posts', id, 'images');
        return typeof raw === 'string' && raw.length > 2 && raw !== '[]' ? 1 : 0;
      },
      get isLiked() { return store.getCell('posts', id, 'isLiked') === true; },
      get isPublic() {
        return store.getCell('posts', id, 'xSync') === true
          || store.getCell('posts', id, 'substackSync') === true
          || store.getCell('posts', id, 'threadsSync') === true;
      },
    };
  },
  getReply(id) {
    if (!store.getCell('replies', id, 'createdAt')) return null;
    return {
      get content() { return String(store.getCell('replies', id, 'content') ?? ''); },
      get postId() { return String(store.getCell('replies', id, 'postId') ?? ''); },
      get isPublic() {
        return store.getCell('replies', id, 'xSync') === true
          || store.getCell('replies', id, 'substackSync') === true
          || store.getCell('replies', id, 'threadsSync') === true;
      },
    };
  },
};

function ProfileButton() {
  const profile = useProfileIdentity();
  return (
    <button type="button" onClick={() => setProfileOpen(true)} className="pressable rounded-full md:hidden" aria-label="我的">
      <Avatar src={profile.avatar} name={profile.displayName} size={30} />
    </button>
  );
}

function OfflineBadge() {
  const state = useConnectionState();
  const { push } = useNav();
  if (state !== 'offline') return null;
  return (
    <button type="button" onClick={() => push('Settings', {})} className="pressable flex h-9 w-9 items-center justify-center rounded-full text-x-gray hover:bg-x-hover hover:text-x-fg" aria-label="离线，点此查看同步状态">
      <Icon name="cloudOff" size={18} />
    </button>
  );
}

/** The diary by day lives behind this on mobile; desktop has Calendar in the left rail. */
function CalendarButton() {
  const { push } = useNav();
  return (
    <button type="button" onClick={() => push('Calendar', {})} className="pressable flex h-9 w-9 items-center justify-center rounded-full text-x-gray hover:bg-x-hover hover:text-x-fg md:hidden" aria-label="日历">
      <Icon name="calendar" size={19} />
    </button>
  );
}

// A post, or a 追加 on its own quoting its post, as on X.
const renderFeedRow = (key: string) => (key.startsWith('r:') ? <ReplyListItem id={key.slice(2)} /> : <PostRow id={key.slice(2)} />);

/** Every post and 追加, newest first — with progressive search and Focus reading mode. */
export default function HomePane() {
  const ids = useFeedIds();
  const { readingMode } = usePreferences();
  const awaitingFirstSync = useAwaitingFirstSync();
  const offline = useConnectionState() === 'offline';
  const scrollRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const active = useMainTab() === 'home';
  useScrollChrome(scrollRef, headerRef, active);

  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [facet, setFacet] = useState<FeedFacet>('all');

  const filtering = deferredQuery.trim().length > 0 || facet !== 'all';
  const filteredIds = useMemo(
    () => (filtering ? filterFeedKeys(ids, deferredQuery, facet, FEED_LOOKUP) : ids),
    [ids, deferredQuery, facet, filtering],
  );

  // Allow desktop `/` shortcut to reveal & focus timeline search immediately.
  useEffect(() => {
    const onOpenSearch = () => {
      setSearchOpen(true);
      requestAnimationFrame(() => searchInputRef.current?.focus());
    };
    window.addEventListener('diary:open-search', onOpenSearch);
    return () => window.removeEventListener('diary:open-search', onOpenSearch);
  }, []);

  const toggleSearch = () => {
    if (searchOpen) {
      setSearchOpen(false);
      setQuery('');
      setFacet('all');
    } else {
      setSearchOpen(true);
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  };

  const toggleReadingMode = () => {
    setPreference('readingMode', readingMode === 'focus' ? 'twitter' : 'focus');
  };

  let empty: React.ReactNode;
  if (filtering) {
    empty = (
      <div className="px-8 py-20 text-center">
        <p className="text-[16px] font-medium text-x-fg">没有找到匹配的随想</p>
        <p className="mt-1.5 text-[14px] text-x-gray">试试更换关键词或清除筛选条件。</p>
        <button
          type="button"
          onClick={() => { setQuery(''); setFacet('all'); }}
          className="pressable mt-4 rounded-lg border border-x-border px-3.5 py-1.5 text-[13px] font-medium text-x-fg hover:bg-x-hover"
        >
          显示全部
        </button>
      </div>
    );
  } else if (awaitingFirstSync) {
    empty = <FeedSkeleton />;
  } else if (offline) {
    empty = (
      <div className="px-8 py-24 text-center">
        <p className="text-[17px] font-semibold text-x-fg">当前离线</p>
        <p className="mt-2 text-[14px] leading-relaxed text-x-gray">联网后会自动同步你的记录；现在也可以直接写下想法。</p>
      </div>
    );
  } else {
    empty = (
      <div className="px-8 py-24 text-center">
        <p className="text-[19px] font-semibold tracking-tight text-x-fg">写下此刻的想法</p>
        <p className="mt-2 text-[14px] leading-relaxed text-x-gray">点下方的写作入口，留住今天的一个念头。</p>
      </div>
    );
  }

  return (
    <PaneLayout
      scrollRef={scrollRef}
      headerRef={headerRef}
      className="pb-24 md:pb-10"
      header={(
        <PaneHeader
          title={(
            <>
              <span className="text-[17px] font-semibold tracking-tight md:hidden">随想</span>
              <span className="hidden items-baseline gap-2.5 md:flex">
                <span>全部随想</span>
                {ids.length > 0 && (
                  <span className="text-[13px] font-normal tabular-nums text-x-gray">
                    {filtering ? `${filteredIds.length} / ${ids.length}` : `${ids.length} 条`}
                  </span>
                )}
              </span>
            </>
          )}
          left={<ProfileButton />}
          right={(
            <span className="flex items-center gap-0.5">
              <OfflineBadge />
              <button
                type="button"
                onClick={toggleSearch}
                aria-label={searchOpen ? '关闭搜索' : '搜索随想'}
                aria-expanded={searchOpen}
                className={cn(
                  'pressable flex h-9 w-9 items-center justify-center rounded-full transition-colors',
                  searchOpen || filtering ? 'bg-x-darker text-x-fg' : 'text-x-gray hover:bg-x-hover hover:text-x-fg',
                )}
              >
                <Icon name="search" size={18} />
              </button>
              <button
                type="button"
                onClick={toggleReadingMode}
                aria-label={readingMode === 'focus' ? '切换回时间流模式' : '开启沉浸阅读模式'}
                aria-pressed={readingMode === 'focus'}
                title={readingMode === 'focus' ? '沉浸阅读已开启' : '沉浸阅读'}
                className={cn(
                  'pressable flex h-9 w-9 items-center justify-center rounded-full transition-colors',
                  readingMode === 'focus' ? 'bg-x-blue/10 text-x-blue' : 'text-x-gray hover:bg-x-hover hover:text-x-fg',
                )}
              >
                <Icon name="bookOpen" size={18} />
              </button>
              <CalendarButton />
            </span>
          )}
          ref={headerRef}
        >
          {searchOpen && (
            <div className="border-t border-x-border/80 px-4 py-2.5 md:px-6">
              <div className="flex items-center gap-2 rounded-xl bg-x-darker px-3 py-1.5">
                <Icon name="search" size={15} className="shrink-0 text-x-gray" />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.stopPropagation();
                      toggleSearch();
                    }
                  }}
                  placeholder="搜索随想、标题或追加…"
                  aria-label="搜索随想"
                  className="min-w-0 flex-1 bg-transparent text-[14px] text-x-fg outline-none placeholder:text-x-gray"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="清空搜索词"
                    className="pressable rounded-full p-1 text-x-gray hover:text-x-fg"
                  >
                    <Icon name="close" size={14} />
                  </button>
                )}
              </div>
              <div className="mt-2 flex items-center gap-1.5" role="group" aria-label="按类型筛选">
                {FACETS.map(({ key, label }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFacet(key)}
                    aria-pressed={facet === key}
                    className={cn(
                      'pressable rounded-lg px-2.5 py-1 text-[12.5px] font-medium transition-colors whitespace-nowrap shrink-0',
                      facet === key
                        ? 'bg-x-fg text-x-dark'
                        : 'text-x-gray hover:bg-x-hover hover:text-x-fg',
                    )}
                  >
                    {label}
                  </button>
                ))}
                {filtering && (
                  <span className="ml-auto text-[12px] tabular-nums text-x-gray">
                    {filteredIds.length} 条结果
                  </span>
                )}
              </div>
            </div>
          )}
        </PaneHeader>
      )}
    >
      <Timeline ids={filteredIds} scrollRef={scrollRef} empty={empty} renderRow={renderFeedRow} />
    </PaneLayout>
  );
}
