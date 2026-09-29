import { parseMath, latexToText, type MathNode } from "@/lib/math";

/** A fence grows around anything that is taller than one line. */
const tall = (nodes: MathNode[]): boolean =>
  nodes.some(
    (n) =>
      n.k === "frac" ||
      n.k === "sqrt" ||
      (n.k === "sym" && n.big) ||
      (n.k === "fence" && tall(n.body)) ||
      (n.k === "script" && tall([n.base])),
  );

function Row({ nodes, display }: { nodes: MathNode[]; display: boolean }) {
  return (
    <>
      {nodes.map((n, i) => (
        <Node key={i} n={n} display={display} first={i === 0} />
      ))}
    </>
  );
}

/** One node, set. Inline-level throughout, so a formula wraps with its paragraph. */
function Node({ n, display, first }: { n: MathNode; display: boolean; first: boolean }) {
  switch (n.k) {
    case "var":
      return <span className="mth__v">{n.t}</span>;
    case "num":
      return <span className="mth__n">{n.t}</span>;
    case "txt":
      return <span className="mth__t">{n.t}</span>;
    case "sym":
      return (
        <span
          className="mth__s"
          data-sp={first ? undefined : n.sp}
          data-big={n.big || undefined}
        >
          {n.t}
        </span>
      );
    case "space":
      return <span className="mth__sp" data-wide={n.wide || undefined} />;
    case "frac":
      return (
        <span className="mth__frac">
          <span className="mth__num">
            <Row nodes={n.num} display={false} />
          </span>
          <span className="mth__den">
            <Row nodes={n.den} display={false} />
          </span>
        </span>
      );
    case "sqrt":
      return (
        <span className="mth__sqrt">
          <span className="mth__rad">√</span>
          <span className="mth__under">
            <Row nodes={n.body} display={false} />
          </span>
        </span>
      );
    case "fence":
      return (
        <span className="mth__fen" data-tall={tall(n.body) || undefined}>
          {n.open && <span className="mth__d">{n.open}</span>}
          <Row nodes={n.body} display={display} />
          {n.close && <span className="mth__d">{n.close}</span>}
        </span>
      );
    case "script": {
      const base = <Node n={n.base} display={display} first={first} />;
      // a big operator on its own line carries its limits above and below it,
      // the way it is printed on paper; inline it keeps them at its side
      if (display && n.base.k === "sym" && n.base.big)
        return (
          <span className="mth__lim">
            {n.sup && (
              <span className="mth__edge">
                <Row nodes={n.sup} display={false} />
              </span>
            )}
            {base}
            {n.sub && (
              <span className="mth__edge">
                <Row nodes={n.sub} display={false} />
              </span>
            )}
          </span>
        );
      if (n.sup && n.sub)
        return (
          <>
            {base}
            <span className="mth__ss">
              <span>
                <Row nodes={n.sup} display={false} />
              </span>
              <span>
                <Row nodes={n.sub} display={false} />
              </span>
            </span>
          </>
        );
      return (
        <>
          {base}
          {n.sup && (
            <sup className="mth__up">
              <Row nodes={n.sup} display={false} />
            </sup>
          )}
          {n.sub && (
            <sub className="mth__lo">
              <Row nodes={n.sub} display={false} />
            </sub>
          )}
        </>
      );
    }
  }
}

/** A formula. `display` sets it on its own line. The source doubles as the accessible label. */
export function Math({ src, display = false }: { src: string; display?: boolean }) {
  const nodes = parseMath(src);
  return (
    <span
      className="mth"
      data-display={display || undefined}
      role="math"
      aria-label={latexToText(src)}
    >
      <Row nodes={nodes} display={display} />
    </span>
  );
}
