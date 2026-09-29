import Link from "next/link";
import { Art } from "./Art";
import { Math } from "./Math";
import { UserLink } from "./UserLink";
import { personByHandle, type Align, type Block, type Span } from "@/lib/content";

function Inline({ s }: { s: Span }) {
  // a handle nobody holds is only text: a link to a missing page is worse than none
  if (s.m) return personByHandle(s.m) ? <UserLink className="mention" handle={s.m} at /> : <>@{s.m}</>;
  if (s.a)
    return s.a.startsWith("/") ? (
      <Link className="link-u" href={s.a}>
        {s.t}
      </Link>
    ) : (
      <a className="link-u" href={s.a} target="_blank" rel="noreferrer">
        {s.t}
      </a>
    );

  let node: React.ReactNode = s.t;
  if (s.x) node = <Math src={s.t} />;
  if (s.c) node = <code className="code-in">{node}</code>;
  if (s.hl) node = <mark className="hl">{node}</mark>;
  if (s.i) node = <em>{node}</em>;
  if (s.b) node = <strong>{node}</strong>;
  return <>{node}</>;
}

function Spans({ spans }: { spans: Span[] }) {
  return (
    <>
      {spans.map((s, i) => (
        <Inline key={i} s={s} />
      ))}
    </>
  );
}

/** Renders the block model used by posts and comments. */
export function RichText({ blocks }: { blocks: Block[] }) {
  return (
    <div className="rt">
      {blocks.map((b, i) => {
        switch (b.k) {
          case "h": {
            /* the depth is the source's, so heading navigation keeps the statement's shape */
            const H = b.lvl === 2 ? "h2" : b.lvl === 4 ? "h4" : "h3";
            return (
              <H key={i} className="rt__h" data-lvl={b.lvl ?? 3}>
                {b.t}
              </H>
            );
          }
          case "code":
            return (
              <pre key={i} className="rt__code">
                <code>{b.t}</code>
              </pre>
            );
          case "quote":
            return (
              <blockquote key={i} className="rt__quote">
                <Spans spans={b.s} />
              </blockquote>
            );
          case "list": {
            const L = b.n ? "ol" : "ul";
            return (
              <L key={i} className="rt__list" data-n={b.n || undefined}>
                {b.items.map((item, j) => (
                  <li key={j}>
                    <Spans spans={item} />
                  </li>
                ))}
              </L>
            );
          }
          case "table":
            return <Table key={i} block={b} />;
          case "art":
            return <Art key={i} name={b.name} caption={b.cap} />;
          case "math":
            return (
              <p key={i} className="rt__math">
                <Math src={b.t} display />
              </p>
            );
          case "img":
            return <Figure key={i} block={b} />;
          default:
            return (
              <p key={i}>
                <Spans spans={b.s} />
              </p>
            );
        }
      })}
    </div>
  );
}

/** A table. Scrolls inside its own frame rather than widening the page. */
function Table({ block }: { block: Extract<Block, { k: "table" }> }) {
  const at = (j: number): Align => block.align[j] ?? "l";

  return (
    <div className="rt__tw">
      <table className="rt__t">
        {block.head && (
          <thead>
            <tr>
              {block.head.map((cell, j) => (
                <th key={j} data-at={at(j)} scope="col">
                  <Spans spans={cell} />
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {block.rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j} data-at={at(j)}>
                  <Spans spans={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * A picture in a statement. The intrinsic size is in the source, so the space is
 * held before decode. A missing file says so where the picture would have been.
 */
function Figure({ block }: { block: Extract<Block, { k: "img" }> }) {
  if (!block.src)
    return (
      <figure className="fig fig--gone">
        <span className="mono dim">no file named {block.name} in this project</span>
      </figure>
    );

  return (
    <figure className="fig">
      {/* the source is a data URL held with the project, so next/image has nothing to optimise */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className="fig__img"
        src={block.src}
        alt={block.alt}
        width={block.w}
        height={block.h}
      />
      {block.cap && <figcaption className="mono dim">{block.cap}</figcaption>}
    </figure>
  );
}

/** Comment bodies are a single run of spans. */
export function RichLine({ spans }: { spans: Span[] }) {
  return (
    <span className="rt">
      <Spans spans={spans} />
    </span>
  );
}
