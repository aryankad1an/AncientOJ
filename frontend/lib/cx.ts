/** Join class names, dropping anything absent. Keeps optional modifiers out of template noise. */
export const cx = (...parts: (string | false | null | undefined)[]) =>
  parts.filter(Boolean).join(" ");
