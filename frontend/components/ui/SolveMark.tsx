import { Glyph } from "./Glyph";

/** How the reader stands with a problem, drawn like `ReviewMark`: an icon, and the word beside it. */
export function SolveMark({ solved }: { solved: boolean }) {
  return (
    <span className="solvemark mono" data-solved={solved || undefined}>
      <Glyph size={13} weight={1.5} round>
        {solved ? <path d="m3 8.5 3.25 3.25L13 4.75" /> : <path d="M8 2.25a5.75 5.75 0 1 0 5.75 5.75" />}
      </Glyph>
      <span>{solved ? "solved" : "tried"}</span>
    </span>
  );
}
