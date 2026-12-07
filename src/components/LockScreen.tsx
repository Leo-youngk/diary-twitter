import { useState } from 'react';
import { signIn, type SignInResult } from '@/data/auth';
import { JournalMark } from './Icon';

const MESSAGES: Partial<Record<SignInResult, string>> = {
  wrong: '口令不对，再试一次',
  unreachable: '连不上服务器，联网后再试',
  unavailable: '服务器暂时不可用，稍后再试',
};

/**
 * Shown on a device that has never been let in. One passphrase for the whole
 * app; the device keeps its token afterwards and syncs on its own.
 */
export default function LockScreen() {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!value.trim() || busy) return;
    setBusy(true);
    setError('');
    const { result, minutes } = await signIn(value);
    setBusy(false);
    if (result === 'locked') setError(`输错太多次，${minutes ?? 15} 分钟后再试`);
    else if (result !== 'ok') setError(MESSAGES[result] ?? '');
  };

  return (
    <div className="flex h-full items-center justify-center bg-x-dark px-8">
      <form onSubmit={(event) => { void submit(event); }} className="-mt-12 w-full max-w-[320px]">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-x-border bg-x-darker text-x-fg">
          <JournalMark size={24} />
        </div>
        <h1 className="mt-6 text-center text-[22px] font-semibold tracking-tight text-x-fg">随想</h1>
        <p className="mt-1.5 text-center text-[14px] leading-relaxed text-x-gray">每台设备输入一次口令，之后自动同步</p>
        {/* Lets iCloud Keychain / the browser save the passphrase and fill it on the next device. */}
        <input type="text" name="username" autoComplete="username" value="随想" readOnly tabIndex={-1} aria-hidden="true" className="sr-only" />
        <input
          type="password"
          name="password"
          autoComplete="current-password"
          value={value}
          onChange={(event) => { setValue(event.target.value); setError(''); }}
          placeholder="输入口令"
          aria-label="口令"
          className="mt-7 h-11 w-full rounded-xl border border-x-border bg-x-darker/70 px-3.5 text-[16px] text-x-fg outline-none transition-colors placeholder:text-x-gray/75 focus:border-x-blue focus:bg-x-dark"
        />
        <p className="mt-2 min-h-[20px] text-[13px] text-x-danger" role="alert">{error}</p>
        <button
          type="submit"
          disabled={!value.trim() || busy}
          className="pressable mt-1.5 h-11 w-full rounded-xl bg-x-fg text-[15px] font-medium text-x-dark transition-opacity disabled:opacity-35"
        >
          {busy ? '正在验证…' : '解锁进入'}
        </button>
      </form>
    </div>
  );
}
