"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useApproval } from "./Approvals";
import { BarButton, Confirm, MenuPanel, Popover, Spot, StaffKey, type MenuOption } from "./ui";
import { problemHref, waitingHref, type FullProblem } from "@/lib/content";
import { graph } from "@/lib/graphql/client";
import { useMe } from "@/lib/session";

/** The project behind a problem, for an operator, who can open any; nothing for anybody else. */
export function useProjectOf(code: string): string | null {
  const operator = !!useMe()?.operator;
  const { data } = useQuery({
    queryKey: ["problem-project", code],
    queryFn: () => graph("problemProject", { code }),
    enabled: operator,
  });
  return (operator && data) || null;
}

/** On a phone, what a problem's setters and operators have beside its readers, behind one button. */
export function StaffMenu({ problem }: { problem: FullProblem }) {
  const operator = !!useMe()?.operator;
  const project = useProjectOf(problem.code);
  const approval = useApproval(problem);
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  // the menu had the focus, and the question that takes its place has to be given it
  const focus = useCallback((el: HTMLElement | null) => el?.focus({ preventScroll: true }), []);

  const later = problem.approved === false;
  const options: MenuOption[] = [
    ...(project ? [{ value: "project", label: "project", desc: "Its solution and tests, in Labs." }] : []),
    ...(problem.waiting ? [later
      ? { value: "version", label: "approved version", desc: "The one everybody else sees." }
      : { value: "version", label: "waiting version", desc: "The one that waits for approval." }] : []),
    ...(operator && !problem.withdrawn ? [{
      value: "approval",
      label: approval.approved ? "unapprove" : "approve",
      desc: approval.approved ? "It is in the problemset now." : "It is not in the problemset yet.",
      refused: approval.refused,
    }] : []),
  ];
  if (!options.length) return null;

  return (
    <Spot name={operator && "staff-menu"}>
      <span className="pv__staff">
        <Popover
          align="end"
          width={270}
          trigger={({ open, toggle }) => (
            <BarButton accent={operator} label={operator ? "admin" : undefined} expanded={open} onClick={() => {
              setAsking(false);
              toggle();
            }}>
              {operator ? <StaffKey /> : "version"}
              <span className="menu__caret" data-open={open || undefined} aria-hidden>▾</span>
            </BarButton>
          )}
        >
          {(close) => asking ? (
            <div className="pv__asking" tabIndex={-1} ref={focus}>
              <Confirm {...approval.ask} onConfirm={() => {
                close();
                return approval.turn();
              }} />
            </div>
          ) : (
            <MenuPanel value="" options={options} onChoose={(v) => {
              if (v === "approval") return setAsking(true);
              close();
              router.push(v === "project" ? `/labs?project=${project}` : (later ? problemHref : waitingHref)(problem.code));
            }} />
          )}
        </Popover>
      </span>
    </Spot>
  );
}
