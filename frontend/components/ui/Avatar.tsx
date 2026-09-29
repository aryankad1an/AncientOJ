/** Profile picture. Falls back to initials, so every surface matches either way. */
export function Avatar({
  initials,
  size = 92,
  src,
}: {
  initials: string;
  size?: number;
  /** an uploaded picture, as a data URL */
  src?: string | null;
}) {
  return (
    <span
      className="avatar"
      style={{ width: size, height: size }}
      aria-label={`${initials} avatar`}
    >
      {src ? (
        // a data URL from the user's own disk: next/image would only add a
        // loader in front of bytes that are already here
        // eslint-disable-next-line @next/next/no-img-element
        <img className="avatar__img" src={src} alt="" width={size} height={size} />
      ) : (
        <span className="avatar__ini" style={{ fontSize: size * 0.3 }}>
          {initials}
        </span>
      )}
    </span>
  );
}
