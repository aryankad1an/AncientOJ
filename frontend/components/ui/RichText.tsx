import { Art } from "./Art";
import { Math } from "./Math";
import { Tints } from "./Tints";
import { UserLink } from "./UserLink";
import { WrittenLink } from "./WrittenLink";
import { memo } from "react";
import { type Align, type Block, type List, type Span } from "@/lib/content";
import { tinted } from "@/lib/snippet";

/** The handles a text mentions that belong to somebody. Without it nobody has been asked, as in a preview. */
type Known = { known?: readonly string[] };

/** A mention, as far as it is known to lead somewhere. */
function Mention({ handle, known }: { handle: string } & Known) {
  // marked, but not a link until it is known to lead somewhere
  if (!known) return <span className="mention">@{handle}</span>;
  // a handle nobody holds is only text: a link to a missing page is worse than none
  return known.includes(handle) ? <UserLink className="mention" handle={handle} at /> : <>@{handle}</>;
}

function Inline({ s, known }: { s: Span } & Known) {
  let node: React.ReactNode = s.t;
  if (s.m) node = <Mention handle={s.m} known={known} />;
  if (s.a) node = <WrittenLink href={s.a}>{s.t}</WrittenLink>;
  if (s.x) node = <Math src={s.t} />;
  if (s.c) node = <code className="code-in">{node}</code>;
  if (s.hl) node = <mark className="hl">{node}</mark>;
  if (s.i) node = <em>{node}</em>;
  if (s.b) node = <strong>{node}</strong>;
  return <>{node}</>;
}

function Spans({ spans, known }: { spans: Span[] } & Known) {
  return (
    <>
      {spans.map((s, i) => (
        <Inline key={i} s={s} known={known} />
      ))}
    </>
  );
}

/** Code, in colour. It is worked out again only when the code itself changes. */
const Snippet = memo(function Snippet({ text, lang }: { text: string; lang?: string }) {
  return <code><Tints of={tinted(text, lang)} /></code>;
});

/** Renders the block model used by posts and comments. */
export function RichText({ blocks, known }: { blocks: Block[] } & Known) {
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
                <Snippet text={b.t} lang={b.lang} />
              </pre>
            );
          case "quote":
            return (
              <blockquote key={i} className="rt__quote">
                <Spans spans={b.s} known={known} />
              </blockquote>
            );
          case "list":
            return <Items key={i} list={b} known={known} />;
          case "table":
            return <Table key={i} block={b} known={known} />;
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
                <Spans spans={b.s} known={known} />
              </p>
            );
        }
      })}
    </div>
  );
}

/** A list, with the lists inside its items. */
function Items({ list, known }: { list: List } & Known) {
  const L = list.n ? "ol" : "ul";
  return (
    <L className="rt__list" data-n={list.n || undefined} data-in={list.in || undefined}>
      {list.items.map((item, j) => (
        <li key={j}>
          <Spans spans={item} known={known} />
          {list.sub?.[j]?.map((inner, k) => <Items key={k} list={inner} known={known} />)}
        </li>
      ))}
    </L>
  );
}

/** A table. Scrolls inside its own frame rather than widening the page. */
function Table({ block, known }: { block: Extract<Block, { k: "table" }> } & Known) {
  const at = (j: number): Align => block.align[j] ?? "l";

  return (
    <div className="rt__tw">
      <table className="rt__t">
        {block.head && (
          <thead>
            <tr>
              {block.head.map((cell, j) => (
                <th key={j} data-at={at(j)} scope="col">
                  <Spans spans={cell} known={known} />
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
                  <Spans spans={cell} known={known} />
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
 * held before decode. One given a size is drawn at that size, or, where the
 * column is narrower, at that shape. A missing file says so where the picture would have been.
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
        data-sized={block.sized}
        style={block.sized
          ? { width: block.w, height: block.w ? undefined : block.h, aspectRatio: block.w && block.h ? `${block.w} / ${block.h}` : undefined }
          : undefined}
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
