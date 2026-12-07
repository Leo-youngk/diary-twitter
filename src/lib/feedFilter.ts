/**
 * Instant client-side filtering for the home timeline.
 * Supports free-text search across post content/title/category and reply text,
 * plus lightweight facet filters (saved, with-images, public).
 */

export type FeedFacet = 'all' | 'saved' | 'images' | 'public';

export interface FeedRecordLookup {
  getPost(id: string): {
    content: string;
    title: string;
    category: string;
    imagesCount: number;
    isLiked: boolean;
    isPublic: boolean;
  } | null;
  getReply(id: string): {
    content: string;
    postId: string;
    isPublic: boolean;
  } | null;
}

export function filterFeedKeys(
  keys: readonly string[],
  query: string,
  facet: FeedFacet,
  lookup: FeedRecordLookup,
): string[] {
  const needle = query.trim().toLowerCase();
  if (!needle && facet === 'all') return keys as string[];

  return keys.filter((key) => {
    const isReply = key.startsWith('r:');
    const id = key.slice(2);

    if (isReply) {
      if (facet === 'saved' || facet === 'images') return false;
      const reply = lookup.getReply(id);
      if (!reply) return false;
      if (facet === 'public' && !reply.isPublic) return false;
      if (!needle) return true;
      if (reply.content.toLowerCase().includes(needle)) return true;
      const parent = lookup.getPost(reply.postId);
      return Boolean(parent && (parent.content.toLowerCase().includes(needle) || parent.title.toLowerCase().includes(needle)));
    }

    const post = lookup.getPost(id);
    if (!post) return false;
    if (facet === 'saved' && !post.isLiked) return false;
    if (facet === 'images' && post.imagesCount === 0) return false;
    if (facet === 'public' && !post.isPublic) return false;
    if (!needle) return true;
    return (
      post.content.toLowerCase().includes(needle)
      || post.title.toLowerCase().includes(needle)
      || post.category.toLowerCase().includes(needle)
    );
  });
}
