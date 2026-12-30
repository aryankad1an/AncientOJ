"use client";

import { useState } from "react";
import { useRefresh } from "@/lib/refresh";
import {
  Avatar,
  BarButton,
  ErrorBox,
  FormFoot,
  FormGrid,
  FormRow,
  TextArea,
  TextField,
  toast,
  useFilePicker,
} from "./ui";
import { HandleRow, handleProblem } from "./AccountFields";
import { api } from "@/lib/api";
import { initialsOf, type Profile } from "@/lib/content";
import { remember, useHandleCheck } from "@/lib/handles";
import { LIMITS } from "@/lib/limits";
import { renameDrafts } from "@/lib/projects/drafts";
import { setMe, useSend } from "@/lib/session";
import { LARGEST, shrink, type Fit } from "@/lib/shrink";

/** Shown at 92 pixels, and at three to one on a phone. */
const AVATAR: Fit = { aim: 80_000, side: 400 };
const PICTURES = ["image/png", "image/jpeg", "image/gif", "image/webp"];

/** Editing your own account. */
export function EditProfile({ profile: p, onDone }: { profile: Profile; onDone: () => void }) {
  const refresh = useRefresh();
  const [username, setUsername] = useState(p.username);
  const [firstName, setFirstName] = useState(p.firstName);
  const [lastName, setLastName] = useState(p.lastName);
  const [bio, setBio] = useState(p.bio);
  const [avatar, setAvatar] = useState(p.avatar);
  /** a picture chosen but not sent yet */
  const [picked, setPicked] = useState<File | null>(null);
  const [bad, setBad] = useState<string | null>(null);
  const { busy, error, send } = useSend();

  const initials = initialsOf({ firstName, lastName, username });
  const check = useHandleCheck(username, p.username);
  /** what is wrong, said once in the box; a field it names is edged. Emptying a
   *  field that had something in it is a mistake to say, not a form unfinished. */
  const problems = [
    check.state === "empty" ? { on: "Handle", text: "a handle is required" } : handleProblem(check),
    firstName.trim() === "" && { on: "First name", text: "a first name is required" },
    bad && { on: "Picture", text: bad },
    error && { text: error },
  ];
  const blocked = check.state === "empty" ? "a handle is required"
    : handleProblem(check)?.text ?? (firstName.trim() === "" && "a first name is required");

  const pick = async (chosen: File | undefined) => {
    if (!chosen) return;
    if (!PICTURES.includes(chosen.type)) {
      setBad(`${chosen.name} is not a PNG, JPEG, GIF or WebP`);
      return;
    }
    const f = chosen.size > LARGEST ? chosen : await shrink(chosen, AVATAR);
    if (f.size > LIMITS.avatarBytes) {
      setBad(
        `${f.name} is ${Math.ceil(f.size / 1024)} kB — the limit is ${LIMITS.avatarBytes / 1024} kB`,
      );
      return;
    }
    setBad(null);
    setPicked(f);
    setAvatar(URL.createObjectURL(f));
  };
  const picker = useFilePicker({ accept: PICTURES.join(","), onFiles: ([f]) => void pick(f) });

  const save = () => {
    if (blocked) return;
    send(async () => {
      let saved = await api.saveProfile({
        username: username.trim(),
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        bio: bio.trim(),
      });
      renameDrafts(p.username, saved.username);
      // the name has changed already, whatever becomes of the picture
      setMe(saved);
      if (saved.username !== p.username) {
        remember({ handle: p.username, available: true, reason: null });
        remember({ handle: saved.username, available: false, reason: "that handle is taken" });
      }
      // one line for one press, saying as much as was saved
      let said = "Profile saved";
      try {
        if (picked) {
          saved = await api.setAvatar(picked);
          said = "Profile and picture saved";
        } else if (p.avatar && !avatar) {
          saved = await api.dropAvatar();
          said = "Profile saved, picture removed";
        }
        setMe(saved);
      } finally {
        toast(said);
        refresh();
      }
      onDone();
    });
  };

  return (
    <div className="edit">
      <div className="edit__pic">
        <Avatar initials={initials || "?"} size={92} src={avatar} />
        {picker.input}
        <div className="edit__picacts">
          <BarButton onClick={picker.open}>upload picture</BarButton>
          {avatar && (
            <BarButton
              onClick={() => {
                setAvatar(null);
                setPicked(null);
              }}
            >
              use initials
            </BarButton>
          )}
        </div>
      </div>

      <FormGrid>
        <HandleRow
          value={username}
          onChange={setUsername}
          check={check}
          hint="what you sign in with"
          bad={check.state === "empty"}
        />
        <FormGrid cols>
          <FormRow label="First name" bad={firstName.trim() === ""}>
            <TextField value={firstName} onChange={setFirstName} maxLength={40} />
          </FormRow>
          <FormRow label="Last name">
            <TextField value={lastName} onChange={setLastName} maxLength={40} />
          </FormRow>
        </FormGrid>
        <FormRow label="Bio">
          <TextArea rows={3} value={bio} onChange={setBio} maxLength={LIMITS.bio} />
        </FormRow>
      </FormGrid>

      <ErrorBox problems={problems} />
      <FormFoot note="changes save when you are done">
        <BarButton onClick={onDone}>cancel</BarButton>
        <BarButton on onClick={save} disabled={busy ? "your profile is being saved" : blocked}>
          {busy ? "saving…" : "save"}
        </BarButton>
      </FormFoot>
    </div>
  );
}
