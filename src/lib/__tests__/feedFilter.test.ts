import { describe, expect, it } from 'vitest';
import { filterFeedKeys, type FeedRecordLookup } from '../feedFilter';

const lookup: FeedRecordLookup = {
  getPost(id) {
    if (id === 'p1') return { content: '今天读完一本关于设计的书', title: '读书笔记', category: '阅读', imagesCount: 1, isLiked: true, isPublic: false };
    if (id === 'p2') return { content: '线性设计注重克制与速度', title: '', category: '', imagesCount: 0, isLiked: false, isPublic: true };
    return null;
  },
  getReply(id) {
    if (id === 'r1') return { content: '补充一个关于排版细节的观察', postId: 'p1', isPublic: false };
    return null;
  },
};

describe('filterFeedKeys', () => {
  const keys = ['p:p1', 'r:r1', 'p:p2'];

  it('returns all keys when query is empty and facet is all', () => {
    expect(filterFeedKeys(keys, '', 'all', lookup)).toEqual(keys);
  });

  it('filters posts and replies by keyword (including parent post match for replies)', () => {
    expect(filterFeedKeys(keys, '设计', 'all', lookup)).toEqual(['p:p1', 'r:r1', 'p:p2']);
    expect(filterFeedKeys(keys, '排版', 'all', lookup)).toEqual(['r:r1']);
    expect(filterFeedKeys(keys, '读书笔记', 'all', lookup)).toEqual(['p:p1', 'r:r1']);
  });

  it('applies saved, images and public facets accurately', () => {
    expect(filterFeedKeys(keys, '', 'saved', lookup)).toEqual(['p:p1']);
    expect(filterFeedKeys(keys, '', 'images', lookup)).toEqual(['p:p1']);
    expect(filterFeedKeys(keys, '', 'public', lookup)).toEqual(['p:p2']);
  });
});
