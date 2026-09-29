import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

export function Feed({ children }: { children: ReactNode }) {
  return <div className="feed">{children}</div>;
}

type RowProps = {
  /** extra class on the row, e.g. a per-list title treatment */
  className?: string;
  /** an anchor, so an address can bring the row into view */
  id?: string;
  lead: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  body?: ReactNode;
  right?: ReactNode;
};

/** The three cells every row shares: lead, title block, right-hand meta. */
function RowInner({ lead, title, sub, body, right }: Omit<RowProps, "id">) {
  return (
    <>
      <span className="mono dim row__lead">{lead}</span>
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
const INNER = "a, button, input, textarea, select, label, .row__panel";

/** A row that opens in place. Same cells, plus a panel spanning the full width. */
export function FeedRowExpandable({
  open,
  onToggle,
  children,
  ...rest
}: RowProps & { open: boolean; onToggle: () => void; children: ReactNode }) {
  const { id, ...cells } = rest;
  return (
    <div
      id={id}
      className={cx("row row--x", rest.className)}
      data-open={open || undefined}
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
export function FeedRow({ className, ...rest }: RowProps) {
  return (
    <div className={cx("row row--static", className)}>
      <RowInner {...rest} />
    </div>
  );
}

/** A row that is always open: same cells, no toggle, nothing to collapse. */
export function FeedRowPanel({ children, ...rest }: RowProps & { children: ReactNode }) {
  return (
    <div className={cx("row row--static", rest.className)}>
      <RowInner {...rest} />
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
