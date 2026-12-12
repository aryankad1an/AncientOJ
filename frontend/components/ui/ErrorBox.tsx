/** One thing wrong with a form: what it is, and the field it is about, if any. */
export type Problem = { on?: string; text: string };

/** a list may hold what is not a problem yet, as `cond && {…}` gives */
type Maybe = Problem | false | null | undefined | "";

/**
 * Everything wrong with a form, in one box above its buttons. A field it names
 * is edged in the accent; the box is the only place the words are. Nothing is
 * drawn when nothing is wrong. Each field is named once, with all that is wrong
 * with it under the name, and the same words are said once.
 */
export function ErrorBox({ problems }: { problems: Maybe[] }) {
  const said = new Set<string>();
  /** field → its problems, in the order the fields first come up */
  const fields = new Map<string, string[]>();
  for (const p of problems) {
    if (!p || said.has(p.text)) continue;
    said.add(p.text);
    const on = p.on ?? "";
    fields.set(on, [...(fields.get(on) ?? []), p.text]);
  }
  if (fields.size === 0) return null;

  return (
    <div className="errbox" role="alert">
      <ul className="errbox__list">
        {[...fields].map(([on, texts]) => (
          <li key={on} className="errbox__item">
            {on && <span className="mono dim">{on}</span>}
            {texts.map((t) => (
              <span key={t} className="mono errbox__text">
                {t}
              </span>
            ))}
          </li>
        ))}
      </ul>
    </div>
  );
}
