"use client";

import { useState } from "react";
import { Avatar, BarButton, FormFoot, FormGrid, FormRow, TextArea, TextField, useFilePicker } from "./ui";
import { useProfile, resetProfile, saveProfile } from "@/lib/profile";
import { initialsOf } from "@/lib/content";

/** A picture is inlined as a data URL, so anything large is refused up front. */
const MAX_AVATAR_BYTES = 512 * 1024;

/** Editing the account. Saves to browser storage — see `lib/profile`. */
export function EditProfile({ onDone }: { onDone: () => void }) {
  const p = useProfile();
  const [username, setUsername] = useState(p.username);
  const [firstName, setFirstName] = useState(p.firstName);
  const [lastName, setLastName] = useState(p.lastName);
  const [bio, setBio] = useState(p.bio);
  const [avatar, setAvatar] = useState(p.avatar);
  const [error, setError] = useState<string | null>(null);

  const initials = initialsOf({ firstName, lastName, username });
  const problem =
    username.trim() === ""
      ? "a handle is required"
      : /\s/.test(username.trim())
        ? "a handle cannot contain spaces"
        : null;

  const pick = (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      setError(`${f.name} is not an image`);
      return;
    }
    if (f.size > MAX_AVATAR_BYTES) {
      setError(
        `${f.name} is ${Math.ceil(f.size / 1024)} kB — the limit is ${MAX_AVATAR_BYTES / 1024} kB`,
      );
      return;
    }
    const r = new FileReader();
    r.onload = () => {
      setError(null);
      setAvatar(String(r.result));
    };
    r.onerror = () => setError(`could not read ${f.name}`);
    r.readAsDataURL(f);
  };
  const picker = useFilePicker({ accept: "image/*", onFiles: ([f]) => pick(f) });

  const save = () => {
    if (problem) return;
    saveProfile({
      username: username.trim(),
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      bio: bio.trim(),
      avatar,
    });
    onDone();
  };

  return (
    <div className="edit">
      <div className="edit__pic">
        <Avatar initials={initials || "?"} size={92} src={avatar} />
        {picker.input}
        <div className="edit__picacts">
          <BarButton onClick={picker.open}>upload picture</BarButton>
          {avatar && <BarButton onClick={() => setAvatar(null)}>use initials</BarButton>}
        </div>
      </div>

      <FormGrid>
        <FormRow label="Handle">
          <TextField value={username} onChange={setUsername} variant="mono" />
        </FormRow>
        <FormRow label="First name">
          <TextField value={firstName} onChange={setFirstName} />
        </FormRow>
        <FormRow label="Last name">
          <TextField value={lastName} onChange={setLastName} />
        </FormRow>
        <FormRow label="Bio">
          <TextArea rows={3} value={bio} onChange={setBio} />
        </FormRow>
      </FormGrid>

      <FormFoot note={error ?? problem ?? "changes save when you are done"}>
        <BarButton
          onClick={() => {
            resetProfile();
            onDone();
          }}
          title="discard every change"
        >
          revert
        </BarButton>
        <BarButton onClick={onDone}>cancel</BarButton>
        <BarButton on onClick={save} disabled={Boolean(problem)}>
          save
        </BarButton>
      </FormFoot>
    </div>
  );
}
