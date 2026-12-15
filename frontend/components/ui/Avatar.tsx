/** Profile picture. Falls back to initials, so every surface matches either way. */
export function Avatar({
  initials,
  size = 92,
  src,
}: {
  initials: string;
  size?: number;
  /** the address of an uploaded picture */
  src?: string | null;
}) {
  return (
    <span
      className="avatar"
      style={{ width: size, height: size }}
      aria-label={`${initials} avatar`}
    >
      {src ? (
        // small, already sized, and its address changes with it: next/image
        // would only add a loader in front
        // eslint-disable-next-line @next/next/no-img-element
        <img className="avatar__img" src={src} alt="" width={size} height={size} />
      ) : (
        // a small one still has to be read: its letters stop shrinking at 9px
        <span className="avatar__ini" style={{ fontSize: Math.max(9, size * 0.3) }}>
          {initials}
        </span>
      )}
    </span>
  );
}
