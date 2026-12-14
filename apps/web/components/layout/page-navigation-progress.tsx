'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

/** Progression des navigations de page. Les appels API ne sont pas observés. */
export function PageNavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const [active, setActive] = useState(false);
  const [progress, setProgress] = useState(0);
  const pendingRef = useRef(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const start = useCallback(() => {
    const wasPending = pendingRef.current;
    pendingRef.current = true;
    if (!wasPending) setProgress(12);
    setActive(true);
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => {
      pendingRef.current = false;
      setProgress(100);
      setTimeout(() => {
        setActive(false);
        setProgress(0);
      }, 220);
    }, 12_000);
  }, []);

  useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest<HTMLAnchorElement>('a[href]');
      if (!anchor || anchor.target || anchor.hasAttribute('download')) return;

      const destination = new URL(anchor.href, window.location.href);
      if (destination.origin !== window.location.origin) return;
      if (
        destination.pathname === window.location.pathname &&
        destination.search === window.location.search
      ) {
        return;
      }

      start();
    };

    const handlePopState = () => start();
    document.addEventListener('click', handleClick, true);
    window.addEventListener('popstate', handlePopState);
    return () => {
      document.removeEventListener('click', handleClick, true);
      window.removeEventListener('popstate', handlePopState);
    };
  }, [start]);

  useEffect(() => {
    if (!active) return;
    const interval = setInterval(() => {
      setProgress((current) => Math.min(current + Math.max(1, (90 - current) * 0.08), 90));
    }, 180);
    return () => clearInterval(interval);
  }, [active]);

  useEffect(() => {
    if (!pendingRef.current) return;
    pendingRef.current = false;
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    setProgress(100);
    const hideTimeout = setTimeout(() => {
      setActive(false);
      setProgress(0);
    }, 240);
    return () => clearTimeout(hideTimeout);
  }, [pathname, search]);

  useEffect(
    () => () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    },
    [],
  );

  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-0.5 bg-sky-400/20"
    >
      <div
        className="h-full bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.8)] transition-[width] duration-200 ease-out motion-reduce:transition-none"
        style={{ width: `${progress}%` }}
      />
    </div>
  );
}
