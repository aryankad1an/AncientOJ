/** How the reader stands with a problem, drawn like `ReviewMark`: an icon on the 16px grid and the word beside it. */
export function SolveMark({ solved }: { solved: boolean }) {
  return (
    <span className="solvemark mono" data-solved={solved || undefined}>
      <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        {solved ? <path d="m3 8.5 3.25 3.25L13 4.75" /> : <path d="M8 2.25a5.75 5.75 0 1 0 5.75 5.75" />}
      </svg>
      <span>{solved ? "solved" : "tried"}</span>
    </span>
  );
}
