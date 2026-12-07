import { useBack } from '@/app/useBack';
import Icon from './Icon';

/** Back button, a title and an optional action on the right. `onBack` replaces going back in the page stack. */
export default function ScreenHeader({ title, right, onBack }: { title: string; right?: React.ReactNode; onBack?: () => void }) {
  const back = useBack();
  return (
    <header className="frosted sticky top-0 z-20 flex h-12 shrink-0 items-center gap-1.5 border-b border-x-border/70 px-2 md:px-4">
      <button
        type="button"
        onClick={onBack ?? back}
        className="pressable flex h-10 w-10 items-center justify-center rounded-full text-x-fg transition-colors hover:bg-x-hover"
        aria-label="返回"
      >
        <Icon name="back" size={20} />
      </button>
      <h1 className="flex-1 truncate text-[16px] font-semibold tracking-tight text-x-fg">{title}</h1>
      <div className="flex items-center">{right}</div>
    </header>
  );
}
