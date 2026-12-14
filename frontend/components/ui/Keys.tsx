"use client";

import { useHydrated } from "@/lib/drafts";

/**
 * ⌘ on a Mac, ctrl elsewhere. Asked only once the browser has taken over, so
 * the server's answer — ctrl — is what the first paint matches.
 */
export const useModKey = () =>
  useHydrated() && /Mac|iP(hone|ad)/.test(navigator.platform) ? "⌘" : "ctrl";

/**
 * A key, or keys pressed together, as caps. `mod` stands for ⌘ or ctrl,
 * whichever this reader's keyboard has; anything else is printed as given.
 */
export function Keys({ keys }: { keys: string[] }) {
  const mod = useModKey();
  return (
    <kbd className="keys">
      {keys.map((k, i) => (
        <kbd key={i} className="keys__k">
          {k === "mod" ? mod : k}
        </kbd>
      ))}
    </kbd>
  );
}
