// Helper: turn a React component into MiniGame.mount(). The component receives the mount options plus
// `paused` (true while the host shows the pause overlay).
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { useSyncExternalStore, type ComponentType } from 'react';
import i18n from '@/i18n';
import type { MountOptions, Unmount } from '../types';

export interface GameProps extends MountOptions {
  paused: boolean;
}

export function mountReact(Comp: ComponentType<GameProps>) {
  return (el: HTMLElement, opts: MountOptions): Unmount => {
    let paused = false;
    const subs = new Set<() => void>();
    const set = (p: boolean) => {
      paused = p;
      subs.forEach((f) => f());
    };
    const Wrapper = () => {
      const p = useSyncExternalStore(
        (f) => {
          subs.add(f);
          return () => subs.delete(f);
        },
        () => paused,
      );
      return <Comp {...opts} paused={p} />;
    };
    const root = createRoot(el);
    root.render(
      <I18nextProvider i18n={i18n}>
        <Wrapper />
      </I18nextProvider>,
    );
    const un = (() => setTimeout(() => root.unmount(), 0)) as Unmount;
    un.pause = () => set(true);
    un.resume = () => set(false);
    return un;
  };
}
