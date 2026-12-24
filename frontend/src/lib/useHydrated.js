import { useSyncExternalStore } from 'react';

const subscribe = () => () => {};

/**
 * False while a component takes over the server's HTML, true right after. Anything read from the
 * browser (saved user, saved clinic) must wait for it, or the first render would not match the HTML.
 */
export const useHydrated = () => useSyncExternalStore(subscribe, () => true, () => false);
