"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";

/** How much of the window a panel leaves under itself before it flips. */
const AIR = 16;

/** The one popover: a bar button that opens a panel beneath itself. Escape and a click outside close it. */
export function Popover({
  trigger,
  children,
  align = "start",
  width,
  arrow = false,
  open: shown,
  onOpen,
  back,
}: {
  /** rendered with the open state so the trigger can show it */
  trigger: (props: { open: boolean; toggle: () => void }) => ReactNode;
  children: (close: () => void) => ReactNode;
  align?: "start" | "end";
  width?: number;
  /** points the panel back at the control that opened it */
  arrow?: boolean;
  /** whether it is open, where something besides its own button opens it; `onOpen` is then told of every change */
  open?: boolean;
  onOpen?: (open: boolean) => void;
  /** what the focus goes back to, where a key pressed there opened it; its own button otherwise */
  back?: RefObject<HTMLElement | null>;
}) {
  const [own, setOwn] = useState(false);
  const open = shown ?? own;
  const setOpen = onOpen ?? setOwn;
  /** true when the panel would run off the bottom and there is room above */
  const [up, setUp] = useState(false);
  /** which edge of the trigger the panel actually hangs from */
  const [side, setSide] = useState(align);
  /** how far the panel slides to stay on screen when neither edge leaves it room */
  const [shift, setShift] = useState(0);
  const root = useRef<HTMLDivElement>(null);

  /* the panel takes whichever edge it fits against: flips up when it would run
     off the bottom, and over to the other edge when it would run off the side */
  const place = useCallback(
    (el: HTMLDivElement | null) => {
      if (!el) return;
      const panel = el.getBoundingClientRect();
      const trigger = el.parentElement?.getBoundingClientRect();
      if (!trigger) return;
      const below = window.innerHeight - trigger.bottom;
      const above = trigger.top;
      // the clearance keeps a panel that only just fits off the window's edge
      setUp(panel.height + AIR > below && above > below);

      // the width inside a classic scrollbar, which `innerWidth` counts as room
      const wide = document.documentElement.clientWidth;
      const overRight = trigger.left + panel.width + AIR > wide;
      const overLeft = trigger.right - panel.width - AIR < 0;
      const hang =
        align === "end"
          ? overLeft && !overRight ? "start" : "end"
          : overRight && !overLeft ? "end" : "start";
      setSide(hang);

      // On a phone a wide panel can fit against neither edge of a trigger in the
      // middle of the bar; it then slides back inside the window rather than
      // running off it, which `overflow-x: hidden` on the body would cut away.
      const left = hang === "start" ? trigger.left : trigger.right - panel.width;
      const room = wide - AIR;
      let by = 0;
      if (left + panel.width > room) by = room - (left + panel.width);
      if (left + by < AIR) by = AIR - left;
      setShift(Math.round(by));
    },
    [align],
  );

  const close = useCallback(() => {
    setOpen(false);
    setUp(false);
    setSide(align);
    setShift(0);
  }, [align, setOpen]);

  /* focus returns to the trigger; on the way out of open, so every way of dismissing is covered */
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      return;
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    const from = back?.current;
    (from?.isConnected ? from : root.current?.querySelector<HTMLElement>("button, a[href]"))?.focus({ preventScroll: true });
  }, [open, back]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  return (
    <div
      className="pop"
      ref={root}
      /* one Escape puts away one thing: the panel, not also the box or the sheet it is in */
      onKeyDown={(e) => {
        if (!open || e.key !== "Escape" || e.defaultPrevented) return;
        e.preventDefault();
        close();
      }}
    >
      {trigger({ open, toggle: () => (open ? close() : setOpen(true)) })}

      {open && (
        <>
          <div className="pop__scrim" aria-hidden onClick={close} />
          <div
            className="pop__panel"
            data-align={side}
            data-arrow={arrow || undefined}
            data-drop={up ? "up" : undefined}
            ref={place}
            /* a width the panel asks for, still clamped to the window by CSS, and
               any slide that keeps it inside the window */
            style={
              {
                ...(width ? { "--pop-w": `${width}px` } : null),
                ...(shift ? { "--pop-x": `${shift}px` } : null),
              } as CSSProperties
            }
          >
            {children(close)}
          </div>
        </>
      )}
    </div>
  );
}
