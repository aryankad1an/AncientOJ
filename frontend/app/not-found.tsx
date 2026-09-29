import { BarLink } from "@/components/ui";

export const metadata = { title: "Not found — AncientOJ" };

/** Any address nothing answers to: a handle nobody holds, a problem that was never set. */
export default function NotFound() {
  return (
    <div className="done">
      <span className="mono dim">404 · nothing at this address</span>
      <h1 className="pgtitle">Not in the archive</h1>
      <p className="pcard__bio">
        The link may be mistyped, or what it pointed at was renamed. These always exist.
      </p>
      <div className="done__acts">
        <BarLink href="/" on>
          home
        </BarLink>
        <BarLink href="/problemset">problemset</BarLink>
        <BarLink href="/blog">blog</BarLink>
        <BarLink href="/help">help</BarLink>
      </div>
    </div>
  );
}
