import type { ReactNode } from "react";
import { cx } from "@/lib/cx";
import { BarButton } from "./BarButton";

export function Feed({ children }: { children: ReactNode }) {
  return <div className="feed">{children}</div>;
}

/** The three cells every row shares: lead, title block, right-hand meta. */
type Cells = {
  /** left out where a row has nothing to lead with */
  lead?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  body?: ReactNode;
  right?: ReactNode;
};

type RowProps = Cells & {
  /** extra class on the row, e.g. a per-list title treatment */
  className?: string;
  /** this one wants attention, e.g. not yet read: an accent edge is drawn down its side */
  marked?: boolean;
};

function RowInner({ lead, title, sub, body, right }: Cells) {
  return (
    <>
      {lead !== undefined && <span className="mono dim row__lead">{lead}</span>}
      <span className="row__main">
        <span className="row__title">{title}</span>
        {body && <span className="row__body">{body}</span>}
        {sub && <span className="mono dim row__sub">{sub}</span>}
      </span>
      {right !== undefined && <span className="mono row__go">{right}</span>}
    </>
  );
}

/** A link or a control inside the row answers for itself; the row only toggles on its own surface. */
const INNER = "a, button, input, textarea, select, label, .row__panel, .pop";

/** A row that opens in place. Same cells, plus a panel spanning the full width. */
export function FeedRowExpandable({
  id,
  className,
  marked = false,
  open,
  onToggle,
  children,
  ...cells
}: RowProps & {
  /** an anchor, so an address can bring the row into view */
  id?: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div
      id={id}
      className={cx("row row--x", className)}
      data-open={open || undefined}
      data-marked={marked || undefined}
      role="button"
      tabIndex={0}
      aria-expanded={open}
      onClick={(e) => {
        if (!(e.target as Element).closest(INNER)) onToggle();
      }}
      onKeyDown={(e) => {
        // keys typed into a comment box bubble up here too; only the row's own focus toggles it
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onToggle();
        }
      }}
    >
      <RowInner {...cells} />
      <div className="row__panel">{children}</div>
    </div>
  );
}

/** A plain row: three cells and nothing else. */
export function FeedRow({ id, className, marked = false, ...cells }: RowProps & { id?: string }) {
  return (
    <div id={id} className={cx("row row--static", className)} data-marked={marked || undefined}>
      <RowInner {...cells} />
    </div>
  );
}

/** A row that is always open: same cells, no toggle, nothing to collapse. */
export function FeedRowPanel({ id, className, children, ...cells }: RowProps & { id?: string; children: ReactNode }) {
  return (
    <div id={id} className={cx("row row--static", className)}>
      <RowInner {...cells} />
      <div className="row__panel">{children}</div>
    </div>
  );
}

/** What a list says when it has nothing to show. A filtered list hands back the way out. */
export function FeedEmpty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <span className="mono dim">{children}</span>
      {action}
    </div>
  );
}

/** What stands where something could not be fetched, and the way to ask for it again. */
export function FeedFailed({
  onRetry,
  retry = "try again",
  busy,
  children,
}: {
  /** hands back a promise, or `busy` says it, while it is asked for again */
  onRetry: () => unknown;
  /** the button's word, where those around it begin with a capital */
  retry?: string;
  busy?: boolean;
  children: ReactNode;
}) {
  return <FeedEmpty action={<BarButton onClick={onRetry} busy={busy}>{retry}</BarButton>}>{children}</FeedEmpty>;
}

/**
 * The way to the rest of a list that pages by "before", under it or above it:
 * one button, and why it did not work if it did not.
 */
export function FeedMore({
  more,
  busy,
  error,
  onMore,
  children = "older",
}: {
  more: boolean;
  busy: boolean;
  error: string | null;
  onMore: () => unknown;
  children?: string;
}) {
  if (!more && !error) return null;
  return (
    <div className="feed__more">
      {more && (
        <BarButton onClick={onMore} busy={busy} disabled={busy && "more is on its way"}>
          {children}
        </BarButton>
      )}
      {error && <span className="mono dim plain">{error}</span>}
    </div>
  );
}
