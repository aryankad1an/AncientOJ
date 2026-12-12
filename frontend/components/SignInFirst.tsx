import { BarLink, FeedEmpty } from "./ui";
import { signInHref, signUpHref } from "@/lib/nav";

/** What a member's page says to somebody who is not signed in. */
export function SignInFirst({ next, children }: { next: string; children: string }) {
  return (
    <FeedEmpty
      action={
        <>
          <BarLink href={signInHref(next)} on>
            sign in
          </BarLink>
          <BarLink href={signUpHref(next)}>create an account</BarLink>
        </>
      }
    >
      {children}
    </FeedEmpty>
  );
}
