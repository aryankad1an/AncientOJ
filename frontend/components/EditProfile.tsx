"use client";

import { useState } from "react";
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
import { api, reason, statusOf } from "@/lib/api";
import { tooLarge } from "@/lib/bytes";
import { initialsOf, type Profile } from "@/lib/content";
import { remember, useHandleCheck } from "@/lib/handles";
import { LIMITS } from "@/lib/limits";
import { renameDrafts } from "@/lib/projects/drafts";
import { useRefresh } from "@/lib/refresh";
import { setMe, useSend } from "@/lib/session";
import { LARGEST, shrink, type Fit } from "@/lib/shrink";

/** Shown at 92 pixels, and at three to one on a phone. */
const AVATAR: Fit = { aim: 80_000, side: 400 };
const PICTURES = ["image/png", "image/jpeg", "image/gif", "image/webp"];
/** What the API answers when it is the picture itself that will not do: sending it again changes nothing. */
const REFUSED = [413, 415, 422];

/** Editing your own account. */
export function EditProfile({ profile: p, onDone }: { profile: Profile; onDone: () => void }) {
  const refresh = useRefresh();
  const [username, setUsername] = useState(p.username);
  const [firstName, setFirstName] = useState(p.firstName);
  const [lastName, setLastName] = useState(p.lastName);
  const [bio, setBio] = useState(p.bio);
  /** the picture the account has, which may be newer than the page */
  const [kept, setKept] = useState(p.avatar);
  const [avatar, setAvatar] = useState(p.avatar);
  /** a picture chosen but not sent yet */
  const [picked, setPicked] = useState<File | null>(null);
  const [bad, setBad] = useState<string | null>(null);
  const { busy, error, send } = useSend();

  const initials = initialsOf({ firstName, lastName, username });
  const check = useHandleCheck(username, p.username);
  /** what is wrong, said once in the box; a field it names is edged. Emptying a
   *  field that had something in it is a mistake to say, not a form unfinished. */
  const badHandle = check.state === "empty" ? { on: "Handle", text: "a handle is required" } : handleProblem(check);
  const badName = firstName.trim() === "" ? { on: "First name", text: "a first name is required" } : null;
  const problems = [badHandle, badName, bad && { on: "Picture", text: bad }, error && { text: error }];
  const blocked = (badHandle ?? badName)?.text;

  const pick = async (chosen: File | undefined) => {
    if (!chosen) return;
    if (!PICTURES.includes(chosen.type)) {
      setBad(`${chosen.name} is not a PNG, JPEG, GIF or WebP`);
      return;
    }
    const f = chosen.size > LARGEST ? chosen : await shrink(chosen, AVATAR);
    if (f.size > LIMITS.avatarBytes) {
      setBad(tooLarge(f, LIMITS.avatarBytes));
      return;
    }
    setBad(null);
    setPicked(f);
    setAvatar(URL.createObjectURL(f));
  };
  const picker = useFilePicker({ accept: PICTURES.join(","), onFiles: ([f]) => void pick(f) });

  const save = () => {
    if (blocked) return;
    setBad(null);
    send(async () => {
      // the picture first: it is what may be refused, and then nothing has been saved
      let changed = "";
      if (picked || (kept && !avatar)) {
        let pictured: Profile;
        try {
          pictured = picked ? await api.setAvatar(picked) : await api.dropAvatar();
        } catch (e) {
          if (!picked || !REFUSED.includes(statusOf(e) ?? 0)) throw e;
          setBad(reason(e));
          setPicked(null);
          setAvatar(kept);
          return;
        }
        changed = picked ? "Picture saved" : "Picture removed";
        // it has changed already, whatever becomes of the rest
        setMe(pictured);
        setKept(pictured.avatar);
        setAvatar(pictured.avatar);
        setPicked(null);
      }
      let saved: Profile;
      try {
        saved = await api.saveProfile({
          username: username.trim(),
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          bio: bio.trim(),
        });
      } catch (e) {
        if (changed) {
          toast(changed);
          refresh();
        }
        throw e;
      }
      renameDrafts(p.username, saved.username);
      setMe(saved);
      if (saved.username !== p.username) {
        remember({ handle: p.username, available: true, reason: null });
        remember({ handle: saved.username, available: false, reason: "that handle is taken" });
      }
      toast(changed === "" ? "Profile saved" : picked ? "Profile and picture saved" : "Profile saved, picture removed");
      refresh();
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
          bad={!!badHandle}
        />
        <FormGrid cols>
          <FormRow label="First name" bad={!!badName}>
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
        <BarButton on onClick={save} busy={busy} disabled={busy ? "your profile is being saved" : blocked}>
          save
        </BarButton>
      </FormFoot>
    </div>
  );
}
