import { createElement, lazy, Suspense, type ComponentType } from 'react';
import { defineConfig } from '@stackflow/config';
import { stackflow, type ActivityComponentType } from '@stackflow/react';
import { immediateRendererPlugin } from './immediateRendererPlugin';
import { basicUIPlugin } from '@stackflow/plugin-basic-ui';
import { historySyncPlugin } from '@stackflow/plugin-history-sync';
import MainActivity from '@/activities/MainActivity';
import PostActivity from '@/activities/PostActivity';
import ComposeActivity from '@/activities/ComposeActivity';

declare module '@stackflow/config' {
  interface Register {
    Main: Record<string, never>;
    Post: { postId: string; focusReply?: string };
    Compose: { editId?: string; replyTo?: string; writingPrompt?: string };
    Profile: { tab?: 'posts' | 'replies' | 'saved' };
    Settings: Record<string, never>;
    Calendar: Record<string, never>;
  }
}

/** Lazy-load secondary activities so startup only parses Main, Compose, and Post. */
function lazyActivity<K extends 'Profile' | 'Settings' | 'Calendar'>(
  loader: () => Promise<{ default: ActivityComponentType<K> }>,
): ActivityComponentType<K> {
  const Lazy = lazy(loader as unknown as () => Promise<{ default: ComponentType<{ params: unknown }> }>);
  const Wrapped: ActivityComponentType<K> = (props) =>
    createElement(Suspense, { fallback: null }, createElement(Lazy, props as { params: unknown }));
  return Wrapped;
}

const ProfileActivity = lazyActivity<'Profile'>(() => import('@/activities/ProfileActivity'));
const SettingsActivity = lazyActivity<'Settings'>(() => import('@/activities/SettingsActivity'));
const CalendarActivity = lazyActivity<'Calendar'>(() => import('@/activities/CalendarActivity'));

export const config = defineConfig({
  activities: [
    { name: 'Main', route: '/' },
    { name: 'Post', route: '/post/:postId' },
    { name: 'Compose', route: '/compose' },
    { name: 'Profile', route: '/me' },
    { name: 'Settings', route: '/settings' },
    { name: 'Calendar', route: '/calendar' },
  ],
  transitionDuration: 320,
});

export const { Stack, actions } = stackflow({
  config,
  components: {
    Main: MainActivity,
    Post: PostActivity,
    Compose: ComposeActivity,
    Profile: ProfileActivity,
    Settings: SettingsActivity,
    Calendar: CalendarActivity,
  },
  plugins: [
    immediateRendererPlugin(),
    basicUIPlugin({
      theme: 'cupertino',
      backgroundColor: 'var(--color-x-dark)',
      dimBackgroundColor: 'rgba(0, 0, 0, 0.25)',
    }),
    historySyncPlugin({ config, fallbackActivity: () => 'Main' }),
  ],
});
