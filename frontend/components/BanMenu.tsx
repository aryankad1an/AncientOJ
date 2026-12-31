"use client";

import { useState } from "react";
import { BarButton, Confirm, MenuCaret, MenuPanel, Popover, Spot, StaffKey, toast, type MenuOption } from "./ui";
import { api } from "@/lib/api";
import type { Profile } from "@/lib/content";
import { takeFocus } from "@/lib/focus";
import { useRefresh } from "@/lib/refresh";
import { useMe, useSend } from "@/lib/session";

const GONE =
  "Their entries, comments, messages, votes, picture and bio are deleted, and their problems leave the problemset. Submissions stay. This cannot be undone.";

/** What an operator can do about somebody, on their profile; nothing for anybody else. */
export function BanMenu({ profile }: { profile: Profile }) {
  const operator = !!useMe()?.operator;
  const { username: handle, banned } = profile;
  const [asking, setAsking] = useState<"ban" | "erase" | null>(null);
  const { busy, error, send } = useSend();
  const refresh = useRefresh();
  if (!operator) return null;

  const act = (call: () => Promise<unknown>, said: string) =>
    send(async () => {
      await call();
      toast(said);
      refresh();
    });
  const options: MenuOption[] = banned
    ? [
        { value: "lift", label: "unban", desc: "They can sign in again." },
        { value: "erase", label: "delete everything", desc: "Deletes what they wrote. They stay banned." },
      ]
    : [
        { value: "ban", label: "ban", desc: "Signs them out and keeps them out. What they wrote stays." },
        { value: "erase", label: "ban and delete everything", desc: "Keeps them out, and deletes what they wrote." },
      ];

  return (
    <>
      {error && <span className="mono dim plain">{error}</span>}
      <Spot name="staff-ban">
        <Popover
          align="end"
          width={300}
          trigger={({ open, toggle }) => (
            <BarButton accent label="admin" expanded={open} busy={busy} disabled={busy && "wait for the last change to be saved"}
              onClick={() => {
                setAsking(null);
                toggle();
              }}>
              <StaffKey />
              <MenuCaret open={open} />
            </BarButton>
          )}
        >
          {(close) => asking ? (
            // the menu had the focus, and the question that takes its place has to be given it
            <div className="pv__asking" tabIndex={-1} ref={takeFocus}>
              <Confirm
                question={asking === "ban" ? `Ban ${handle}?` : banned ? `Delete everything ${handle} wrote?` : `Ban ${handle} and delete everything?`}
                detail={asking === "ban" ? "They are signed out everywhere, and cannot sign in until you unban them." : GONE}
                confirm={asking === "ban" ? "ban" : "delete"}
                onConfirm={() => {
                  close();
                  return act(() => api.ban(handle, asking === "erase"),
                    asking === "ban" ? `${handle} is banned` : `${handle} is banned, and what they wrote is deleted`);
                }}
              />
            </div>
          ) : (
            <MenuPanel value="" options={options} onChoose={(v) => {
              if (v !== "lift") return setAsking(v as "ban" | "erase");
              close();
              act(() => api.liftBan(handle), `${handle} can sign in again`);
            }} />
          )}
        </Popover>
      </Spot>
    </>
  );
}
