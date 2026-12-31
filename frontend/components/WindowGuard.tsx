"use client";

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { BarButton } from "./ui";
import { never } from "@/lib/listeners";
import { USABLE, fitted, isSafe, setSafe, tooSmall, useWindowSize, type Size } from "@/lib/window";

/**
 * Stands between the site and a window too small to use it in. The page stays
 * as it was under the message, so making the window larger goes on with it;
 * safe mode shows the site at the nearest size that works, drawn smaller.
 */
export function WindowGuard({ children }: { children: ReactNode }) {
  const size = useWindowSize();
  const small = !!size && tooSmall(size);
  const safe = useSyncExternalStore(never, isSafe, () => false);
  const framed = useRef(false);

  useEffect(() => {
    if (safe && small) framed.current = true;
    if (!safe || !size || small) return;
    setSafe(false);
    // the frame went on to other pages, and the address with it
    if (framed.current) window.location.reload();
  }, [safe, small, size]);

  if (safe && small) return <SafeMode size={size} />;
  return (
    <>
      <div className="guarded" inert={small}>{children}</div>
      {small && <TooSmall size={size} />}
    </>
  );
}

function TooSmall({ size }: { size: Size }) {
  return (
    <div className="toosmall" role="dialog" aria-modal aria-labelledby="toosmall">
      <div className="toosmall__in">
        <h1 id="toosmall" className="h2">This window is too small</h1>
        <p>
          It is {size.w} × {size.h}. The site needs at least {USABLE.w} × {USABLE.h}.
        </p>
        <BarButton on onClick={() => { setSafe(true); window.location.reload(); }}>open in safe mode</BarButton>
        <p className="toosmall__note">Safe mode shrinks the site to fit. Make the window larger to leave it.</p>
      </div>
    </div>
  );
}

/** how often the address is brought in line with the page in the frame */
const FOLLOW_MS = 300;

function SafeMode({ size }: { size: Size }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const { w, h, scale } = fitted(size);

  useEffect(() => {
    const el = frame.current!;
    el.src = window.location.href;
    const timer = setInterval(() => {
      const page = el.contentWindow;
      const href = page?.location.href;
      if (!page || !href?.startsWith(window.location.origin)) return;
      if (page.document.title) document.title = page.document.title;
      // the browser's own, as Next's would take it for a page to show out here
      if (href !== window.location.href) History.prototype.replaceState.call(window.history, window.history.state, "", href);
    }, FOLLOW_MS);
    return () => clearInterval(timer);
  }, []);

  return (
    <iframe
      ref={frame}
      className="safemode"
      aria-label="The site in safe mode"
      style={{ width: w, height: h, transform: `scale(${scale})` }}
    />
  );
}
