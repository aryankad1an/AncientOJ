import type { ReactNode } from "react";

/** no input · an input that is not valid · no output yet · a program that stopped before it printed any · turned down · accepted */
export type Tone = "none" | "refused" | "waiting" | "stopped" | "wrong" | "right";

const MARKS: Record<Tone, ReactNode> = {
  none: <path d="M3 3h10v10H3zM3 13 13 3" />,
  refused: <path d="M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM4.2 4.2l7.6 7.6" />,
  waiting: <path d="M3 4.5 6.5 8 3 11.5" />,
  stopped: <path d="M5.5 2.5h5l3 3v5l-3 3h-5l-3-3v-5zM8 5v3.5M8 10.6v.6" />,
  wrong: <path d="m3.5 3.5 9 9M12.5 3.5l-9 9" />,
  right: <path d="m2.5 8.5 3.5 3.5 7.5-8" />,
};

/**
 * How a thing stands, told by the shape of its box as well as its colour: dotted
 * and hatched for nothing there, hatched in a firm edge for what may not be there, dashed for not yet, a filled head for wrong, a
 * ruled edge for right. Without a `tone` it is not a box at all, so a field
 * inside one keeps its caret as the box comes and goes; `foot` then puts the
 * words under the field, where their coming moves nothing being typed in.
 */
export function StateBox({ tone, title, said, act, foot = false, children }: {
  tone?: Tone;
  title: string;
  said?: ReactNode;
  act?: ReactNode;
  foot?: boolean;
  children?: ReactNode;
}) {
  const line = tone && (
    <div className="sbox__line" role="status">
      <svg className="sbox__mark" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
        {MARKS[tone]}
        {tone === "waiting" && <path className="sbox__caret" d="M8.5 11.5h5" />}
      </svg>
      <strong className="mono sbox__title">{title}</strong>
      {said && <span className="mono plain sbox__said">{said}</span>}
      {act && <span className="sbox__act">{act}</span>}
    </div>
  );
  return (
    <div className="sbox" data-tone={tone} data-foot={foot || undefined}>
      {!foot && line}
      {children}
      {foot && line}
    </div>
  );
}
