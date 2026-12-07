import { lazy, Suspense, useEffect, type ComponentType } from 'react';
import { useActivity, useFlow, useStack, type ActivityComponentType } from '@stackflow/react';
import { AppScreen } from '@stackflow/plugin-basic-ui';
import { useMainTab, useVisitedTabs, type MainTab } from '@/app/mainTab';
import { registerDesktopMainReturn } from '@/app/desktopPanel';
import BottomNav from '@/components/BottomNav';
import DesktopPanel from '@/components/DesktopPanel';
import ProfilePanel from '@/components/ProfilePanel';
import UpdatePrompt from '@/components/UpdatePrompt';
import { cn } from '@/lib/utils';
import HomePane from '@/panes/HomePane';

const GoalsPane = lazy(() => import('@/panes/GoalsPane'));
const AnalysisPane = lazy(() => import('@/panes/AnalysisPane'));
const StatsPane = lazy(() => import('@/panes/StatsPane'));

const PANES: Array<[MainTab, ComponentType<{ active?: boolean }>, boolean]> = [
  // [tabKey, Component, keepMountedWhenHidden]
  // Home & Goals stay mounted to preserve scroll position; heavy analytics unmount when hidden so they cost 0 CPU on Home.
  ['home', HomePane, true],
  ['goals', GoalsPane, true],
  ['analysis', AnalysisPane, false],
  ['stats', StatsPane, false],
];

const MainActivity: ActivityComponentType<'Main'> = () => {
  const tab = useMainTab();
  const opened = useVisitedTabs();
  const activity = useActivity();
  const stack = useStack();
  const flow = useFlow();
  useEffect(() => registerDesktopMainReturn(() => {
    const active = stack.activities.filter((item) => item.transitionState === 'enter-active' || item.transitionState === 'enter-done');
    const index = active.findIndex((item) => item.id === activity.id);
    if (index >= 0 && active.length > index + 1) flow.pop(active.length - index - 1, { animate: false });
  }), [activity.id, stack.activities, flow]);

  return (
    <AppScreen>
      <div className="relative flex h-full">
        <div className="relative h-full min-w-0 flex-1">
          {PANES.filter(([key, , keepMounted]) => (keepMounted ? opened.includes(key) || tab === key : tab === key)).map(([key, Pane]) => (
            <div
              key={key}
              data-pane={key}
              className={cn('absolute inset-0', tab === key ? 'visible' : 'invisible pointer-events-none')}
              aria-hidden={tab !== key}
            >
              <Suspense fallback={null}>
                <Pane active={tab === key} />
              </Suspense>
            </div>
          ))}
          <BottomNav />
          <UpdatePrompt />
          <ProfilePanel />
        </div>
        <DesktopPanel />
      </div>
    </AppScreen>
  );
};

export default MainActivity;
