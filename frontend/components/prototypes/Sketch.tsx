import type { DesignId } from "./designs";

/** A layout in a few strokes: `f` is filled, `l` a line, `b` a box. One accent mark is where "run" is. */
const DRAWN: Record<DesignId, React.ReactNode> = {
  tidied: (
    <>
      <path d="M0 20h240M10 10h50M196 10h34M26 20v130M0 34h26M0 48h26M0 62h26M0 76h26M26 38h214M54 38v112M54 54h186M148 54v96" />
      <path className="px-words" d="M34 29h30" />
      <path className="px-bold" d="M34 48h12M34 58h12M34 68h12M34 78h12M62 46h10M78 46h38" />
      <path d="M200 25h32v8h-32zM62 62h30M156 62h30M62 104h30" />
      <path className="px-run" d="M214 42h18v8h-18z" />
      <path className="px-area" d="M62 68h78v28H62zM62 110h78v28H62zM156 68h76v74h-76z" />
    </>
  ),
  ledger: (
    <>
      <path d="M0 26h240M12 13h40M150 13h24M184 13h24" />
      <path d="M0 44h240M0 58h240M0 118h240M0 132h240" />
      <path className="px-bold" d="M12 35h60M12 51h48M12 67h70M12 125h54" />
      <path className="px-area" d="M12 76h68v34H12zM86 76h68v34H86zM160 76h68v34h-68z" />
      <path className="px-run" d="M208 63h20v8h-20z" />
    </>
  ),
  pipeline: (
    <>
      <path d="M44 0v150M8 14h26M8 28h20M8 38h24M8 48h18M8 58h22M44 22h196" />
      <path className="px-bold" d="M54 11h8M68 11h8M82 11h8M96 11h8M110 11h8" />
      <path className="px-run" d="M54 34h20v8H54z" />
      <path d="M74 38h146M214 34l6 4-6 4M116 56v94M178 56v94M44 56h196" />
      <path className="px-area" d="M52 66h56v76H52zM124 66h46v40h-46zM186 66h46v28h-46z" />
    </>
  ),
  sentence: (
    <>
      <path d="M58 0v150M10 14h32M10 32h24M10 44h28M10 56h20M10 98h24" />
      <path className="px-bold" d="M10 68h6M20 68h6M30 68h6M10 78h6M20 78h6" />
      <path className="px-words" d="M74 20h146M74 34h132M74 48h98" />
      <path className="px-run" d="M74 60h24v8H74z" />
      <path className="px-area" d="M74 80h70v28H74zM150 80h70v28h-70zM74 116h146v34H74z" />
    </>
  ),
  focus: (
    <>
      <path d="M0 22h240M0 136h240M10 11h34M50 11h16M72 11h26M10 143h20M36 143h20M62 143h30M190 143h40" />
      <path d="M112 6h16v10h-16zM128 6h16v10h-16zM144 6h16v10h-16z" />
      <path className="px-run" d="M208 7h22v8h-22z" />
      <path className="px-area" d="M0 22h240v114H0z" />
      <path className="px-bold" d="M22 36h70M32 46h48M32 56h64M42 66h80M42 76h56M32 86h20M22 96h10" />
    </>
  ),
  wall: (
    <>
      <path d="M0 18h240M10 9h30M56 9h70" />
      <path className="px-words" d="M10 34h60" />
      <path d="M10 50h38v40H10zM54 50h38v40H54zM10 96h38v40H10zM54 96h38v40H54z" />
      <path className="px-sheet" d="M80 0h160v150H80z" />
      <path className="px-words" d="M90 22h36" />
      <path className="px-run" d="M90 34h22v8H90z" />
      <path d="M90 56h34M90 68h34M90 80h34M90 92h34" />
      <path className="px-area" d="M136 14h94v66h-94zM136 88h44v50h-44zM186 88h44v50h-44z" />
    </>
  ),
};

export const Sketch = ({ id }: { id: DesignId }) => (
  <svg className="px-sketch" viewBox="0 0 240 150" fill="none" stroke="currentColor" aria-hidden>{DRAWN[id]}</svg>
);
