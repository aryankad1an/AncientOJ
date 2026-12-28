import Link from "next/link";
import { CONTROLS_NOW, DESIGNS, GAPS } from "@/components/prototypes/designs";
import { Sketch } from "@/components/prototypes/Sketch";
import "@/components/prototypes/prototypes.css";

export const metadata = { title: "The Tests page, five ways — AncientOJ", robots: { index: false } };

/** Where the prototypes start from: the five of them, then what is wrong with the page as it is. */
export default function PrototypesPage() {
  return (
    <main className="px pad">
      <header className="px-head">
        <h1>The Tests page, five ways</h1>
        <p>Each one works on made-up tests and saves nothing. The strip at the foot of a prototype goes to the next, or to a set with failures or with 40 tests.</p>
      </header>
      <ol className="px-designs">
        {DESIGNS.map((d) => (
          <li key={d.id}>
            <Link href={`/labs/prototypes/${d.id}`}>
              <Sketch id={d.id} />
              <h2>{d.name}</h2>
              <p className="px-idea">{d.idea}</p>
            </Link>
            <p>{d.how}</p>
            <dl>
              <dt className="mono dim">Controls, of {CONTROLS_NOW} today</dt><dd>{d.controls}</dd>
              <dt className="mono dim">Best for</dt><dd>{d.best}</dd>
              <dt className="mono dim">Costs</dt><dd>{d.cost}</dd>
            </dl>
          </li>
        ))}
      </ol>
      <section className="px-gaps" aria-labelledby="gaps">
        <h2 id="gaps">What is wrong today, and what all five do about it</h2>
        <ul>
          {GAPS.map((g) => (
            <li key={g.gap}><h3>{g.gap}</h3><p>{g.now}</p><p className="px-fix">{g.fix}</p></li>
          ))}
        </ul>
      </section>
    </main>
  );
}
