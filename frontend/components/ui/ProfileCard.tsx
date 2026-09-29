import type { ReactNode } from "react";
import { Avatar } from "./Avatar";
import { ago, fmt, initialsOf, type Profile } from "@/lib/content";

/** Identity block: picture, handle, real name, when they joined, and the bio. */
export function ProfileCard({
  profile: p,
  size = 92,
  /** the edit button, or anything else that belongs beside the identity */
  action,
}: {
  profile: Profile;
  size?: number;
  action?: ReactNode;
}) {
  return (
    <div className="pcard">
      <Avatar initials={initialsOf(p)} size={size} src={p.avatar} />
      <div className="pcard__id">
        <h1 className="pcard__name">{p.username}</h1>
        <p className="mono dim">
          {p.firstName} {p.lastName}
        </p>
        <p className="mono dim pcard__meta">
          joined {fmt(p.joined)} · last visit {ago(p.lastVisit)}
        </p>
        <p className="dim pcard__bio">{p.bio}</p>
      </div>
      {action && <div className="pcard__act">{action}</div>}
    </div>
  );
}
