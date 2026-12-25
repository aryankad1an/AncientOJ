import type { ReactNode } from "react";
import { Art, TextLink } from "../ui";
import { SignInFirst } from "../SignInFirst";

/** The same introduction before sign-in and on an empty shelf. */
export function Start({ action, next = "/labs" }: { action?: ReactNode; next?: string }) {
  return (
    <main className="lab-start">
      <div className="lab-start__intro">
        <span className="mono acc">Labs</span>
        <h1 className="pgtitle">Set a problem</h1>
        <p>
          Write a programming challenge, check your solution against test cases and publish it to the
          problemset. <TextLink href="/help/problems">How to create a problem</TextLink>
        </p>
        {action ? (
          <div className="done__acts">{action}</div>
        ) : (
          <SignInFirst next={next}>Sign in to create a project or open a shared draft.</SignInFirst>
        )}
      </div>
      <div aria-hidden="true">
        <Art name="histogram" caption="Largest rectangle in a histogram" />
      </div>
    </main>
  );
}
