import { useCallback, useEffect, useRef } from 'react';
import { useBlocker, useLocation } from 'react-router-dom';

const MESSAGE = 'You have unsaved changes. Leave without saving?';

// The mounted page's check, for actions that aren't navigations (signing out).
let pending = null;

/** True if it's fine to throw away whatever is on the page, asking first when unsaved. */
export const confirmLeave = () => (pending ? pending() : true);

/**
 * Warns before in-app navigation, reload or closing the tab loses unsaved changes.
 * Returns a function to call before navigating once the work is saved or deleted.
 */
export function useUnsavedWarning(isDirty) {
  const dirty = useRef(isDirty);
  const released = useRef(false);
  const { pathname } = useLocation();
  dirty.current = isDirty;

  // A new page starts guarded again, even when it reuses the same component.
  useEffect(() => { released.current = false; }, [pathname]);

  const unsaved = () => dirty.current && !released.current;

  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    unsaved() && currentLocation.pathname !== nextLocation.pathname);

  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (window.confirm(MESSAGE)) blocker.proceed();
    else blocker.reset();
  }, [blocker]);

  useEffect(() => {
    const onBeforeUnload = (event) => {
      if (!unsaved()) return;
      event.preventDefault();
      event.returnValue = '';
    };
    pending = () => {
      if (!unsaved()) return true;
      if (!window.confirm(MESSAGE)) return false;
      released.current = true;
      return true;
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      pending = null;
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, []);

  return useCallback(() => { released.current = true; }, []);
}
