import { LEVELS, type Difficulty } from "@/lib/content";

/** Difficulty as the word alone; the top two tiers carry the accent. */
export function LevelMark({ level }: { level: Difficulty }) {
  return (
    <span className="lvl mono" data-hot={LEVELS.indexOf(level) >= 4 || undefined}>
      {level}
    </span>
  );
}
