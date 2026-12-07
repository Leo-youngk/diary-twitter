import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { setProfileOpen } from '@/app/profilePanel';
import { useNav } from '@/app/nav';
import { useMainTab } from '@/app/mainTab';
import { setPreference, usePreferences } from '@/app/preferences';
import { useScrollChrome } from '@/app/scrollChrome';
import ActionSheet from '@/components/ActionSheet';
import Avatar from '@/components/Avatar';
import FeedSkeleton from '@/components/FeedSkeleton';
import Icon from '@/components/Icon';
import PaneHeader from '@/components/PaneHeader';
import PaneLayout from '@/components/PaneLayout';
import Timeline from '@/components/Timeline';
import PostRow from '@/components/PostRow';
import ReplyListItem from '@/components/ReplyListItem';
import { useAwaitingFirstSync, useConnectionState } from '@/data/connection';
import { useFeedIds, useProfileIdentity, useToday } from '@/data/hooks';
import { store } from '@/data/store';
import { filterFeedKeys, type FeedFacet, type FeedRecordLookup } from '@/lib/feedFilter';
import { cn, relativeDayName, toLocalDateKey } from '@/lib/utils';

const FACETS: Array<{ key: FeedFacet; label: string; title: string }> = [
  { key: 'all', label: '全部随想', title: '随想' },
  { key: 'saved', label: '收藏', title: '收藏' },
  { key: 'images', label: '有图', title: '有图' },
  { key: 'public', label: '已同步', title: '已同步' },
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

function getFeedKeyDay(key: string): string {
  const isReply = key.startsWith('r:');
  const raw = store.getCell(isReply ? 'replies' : 'posts', key.slice(2), 'createdAt');
  if (typeof raw !== 'string' || !raw) return '';
  return toLocalDateKey(raw);
}

function ProfileButton() {
  const profile = useProfileIdentity();
  return (
    <button type="button" onClick={() => setProfileOpen(true)} className="pressable rounded-full md:hidden" aria-label="我的">
      <Avatar src={profile.avatar} name={profile.displayName} size={28} />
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

// A post, or a 追加 on its own quoting its post, aligned to the day-grouped thought stream.
const renderFeedRow = (key: string) => (key.startsWith('r:') ? <ReplyListItem id={key.slice(2)} grouped /> : <PostRow id={key.slice(2)} grouped />);

/** Day-grouped private thought stream with minimal header chrome and instant search. */
export default function HomePane() {
  const ids = useFeedIds();
  const today = useToday();
  const { readingMode } = usePreferences();
  const awaitingFirstSync = useAwaitingFirstSync();
  const offline = useConnectionState() === 'offline';
  const { push } = useNav();
  const scrollRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const active = useMainTab() === 'home';
  useScrollChrome(scrollRef, headerRef, active);

  const [searchOpen, setSearchOpen] = useState(false);
  const [facetMenuOpen, setFacetMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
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
    } else {
      setFacetMenuOpen(false);
      setSearchOpen(true);
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  };

  const toggleReadingMode = () => {
    setPreference('readingMode', readingMode === 'focus' ? 'twitter' : 'focus');
  };

  const renderDayHeader = useCallback((day: string, count: number, isFirst: boolean) => (
    <div className={cn('flex items-baseline gap-1.5 px-4 pb-1 md:px-6', isFirst ? 'pt-4 md:pt-5' : 'pt-6 md:pt-7')}>
      <span className="text-[14px] font-semibold tracking-tight text-x-fg">{relativeDayName(day, today)}</span>
      <span className="text-[12px] tabular-nums text-x-gray/80">· {count} 条</span>
    </div>
  ), [today]);

  const currentFacet = FACETS.find((f) => f.key === facet) ?? FACETS[0];

  let empty: React.ReactNode;
  if (filtering) {
    empty = (
      <div className="px-8 py-20 text-center">
        <p className="text-[16px] font-medium text-x-fg">没有找到匹配的随想</p>
        <p className="mt-1.5 text-[14px] text-x-gray">试试更换关键词或切换筛选范围。</p>
        <button
          type="button"
          onClick={() => { setQuery(''); setFacet('all'); }}
          className="pressable mt-4 rounded-xl border border-x-border px-3.5 py-1.5 text-[13px] font-medium text-x-fg hover:bg-x-hover"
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
        <p className="mt-2 text-[14px] leading-relaxed text-x-gray">点下方中间的加号，留住今天的一个念头。</p>
      </div>
    );
  }

  return (
    <>
      <PaneLayout
        scrollRef={scrollRef}
        headerRef={headerRef}
        className="pb-24 md:pb-10"
        header={(
          <PaneHeader
            title={(
              <div className="relative flex items-center">
                <button
                  type="button"
                  onClick={() => setFacetMenuOpen((v) => !v)}
                  aria-expanded={facetMenuOpen}
                  aria-label="切换随想筛选"
                  className="pressable inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-[16.5px] font-semibold tracking-tight text-x-fg hover:bg-x-hover md:text-[18px]"
                >
                  <span>{currentFacet.title}</span>
                  <Icon name="chevronRight" size={13} className={cn('text-x-gray transition-transform duration-150', facetMenuOpen ? '-rotate-90' : 'rotate-90')} />
                  {ids.length > 0 && (
                    <span className="ml-1 hidden text-[13px] font-normal tabular-nums text-x-gray md:inline">
                      {filtering ? `${filteredIds.length} / ${ids.length}` : `${ids.length} 条`}
                    </span>
                  )}
                </button>
                {facetMenuOpen && (
                  <>
                    <div className="fixed inset-0 z-30" onClick={() => setFacetMenuOpen(false)} aria-hidden="true" />
                    <div
                      role="menu"
                      className="absolute left-1/2 top-full z-40 mt-1.5 w-36 -translate-x-1/2 overflow-hidden rounded-2xl border border-x-border/90 bg-x-dark p-1 md:left-0 md:translate-x-0"
                      style={{ boxShadow: 'var(--sheet-shadow)' }}
                    >
                      {FACETS.map(({ key, label }) => (
                        <button
                          key={key}
                          type="button"
                          role="menuitemradio"
                          aria-checked={facet === key}
                          onClick={() => { setFacet(key); setFacetMenuOpen(false); }}
                          className={cn(
                            'flex w-full items-center justify-between rounded-xl px-3 py-2 text-[14px] transition-colors',
                            facet === key ? 'bg-x-darker font-medium text-x-fg' : 'text-x-gray hover:bg-x-hover hover:text-x-fg',
                          )}
                        >
                          <span>{label}</span>
                          {facet === key && <Icon name="check" size={14} className="text-x-blue" strokeWidth={2.4} />}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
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
                    searchOpen || query ? 'bg-x-darker text-x-fg' : 'text-x-gray hover:bg-x-hover hover:text-x-fg',
                  )}
                >
                  <Icon name="search" size={18} />
                </button>
                <button
                  type="button"
                  onClick={() => setMoreOpen(true)}
                  aria-label="更多视图选项"
                  className="pressable flex h-9 w-9 items-center justify-center rounded-full text-x-gray transition-colors hover:bg-x-hover hover:text-x-fg"
                >
                  <Icon name="dots" size={18} />
                </button>
              </span>
            )}
            ref={headerRef}
          >
            {searchOpen && (
              <div className="border-t border-x-border/60 px-4 py-2.5 md:px-6">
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
                {filtering && (
                  <p className="mt-1.5 px-1 text-[12px] tabular-nums text-x-gray">
                    找到 {filteredIds.length} 条结果
                  </p>
                )}
              </div>
            )}
          </PaneHeader>
        )}
      >
        <Timeline
          ids={filteredIds}
          scrollRef={scrollRef}
          empty={empty}
          renderRow={renderFeedRow}
          getDay={getFeedKeyDay}
          renderDayHeader={renderDayHeader}
        />
      </PaneLayout>

      <ActionSheet
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        actions={[
          { label: '按日历浏览', onSelect: () => push('Calendar', {}) },
          {
            label: readingMode === 'focus' ? '切换为时间轴视图' : '切换为纯文本沉浸模式',
            onSelect: toggleReadingMode,
          },
          ...(facet !== 'all' ? [{ label: '重置筛选为全部', onSelect: () => setFacet('all') }] : []),
        ]}
      />
    </>
  );
}
