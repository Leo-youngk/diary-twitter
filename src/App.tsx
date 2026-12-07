import { Provider } from 'tinybase/ui-react';
import { useDesktopShortcuts } from '@/app/shortcuts';
import { Stack } from '@/app/stack';
import DesktopRail from '@/components/DesktopRail';
import ErrorBoundary from '@/components/ErrorBoundary';
import LockScreen from '@/components/LockScreen';
import PublishingBar from '@/components/PublishingBar';
import Toasts from '@/components/Toasts';
import { useSignedIn } from '@/data/auth';
import { indexes, store } from '@/data/store';

function SignedInShell() {
  useDesktopShortcuts();

  return (
    <Provider store={store as never} indexes={indexes as never}>
      <div className="mx-auto flex h-full max-w-[1380px] justify-center md:px-4">
        <DesktopRail />
        <main className="relative h-full w-full min-w-0 md:max-w-[640px] md:border-x md:border-x-border/80 lg:max-w-[820px] xl:max-w-[1120px] xl:border-r-0">
          <ErrorBoundary>
            <Stack />
          </ErrorBoundary>
          <PublishingBar />
        </main>
      </div>
      <Toasts />
    </Provider>
  );
}

/**
 * Phone: the page stack fills the screen. Wide screens: a quiet navigation rail on
 * the left, the central timeline, and a persistent writing/detail workspace on the right.
 * A device that has not been let in yet sees only the passphrase screen.
 */
export default function App() {
  if (!useSignedIn()) return <LockScreen />;
  return <SignedInShell />;
}
