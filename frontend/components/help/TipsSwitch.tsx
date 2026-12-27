"use client";

import { ToggleChip } from "../ui";
import { keepTips, useTipsOn } from "@/lib/tips";

/** Whether the site shows a tip now and then. */
export function TipsSwitch() {
  const on = useTipsOn();
  return (
    <ToggleChip on={on} onChange={(next) => keepTips({ off: !next })}
      title={on ? "stop showing a tip now and then" : "show a tip now and then"}>
      {on ? "tips on" : "tips off"}
    </ToggleChip>
  );
}
