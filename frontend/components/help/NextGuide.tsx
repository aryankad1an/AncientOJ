"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Onward } from "../ui";
import { helpHref } from "@/lib/helplinks";

type Page = { id: string; label: string };
type Beside = { prev?: Page; next?: Page };

function Ways({ prev, next, lang }: Beside & { lang?: string | null }) {
  const to = (p?: Page) => p && { href: helpHref(p.id, lang), label: p.label };
  return <Onward label="More help" prev={to(prev)} next={to(next)} />;
}

const FromUrl = (beside: Beside) => <Ways {...beside} lang={useSearchParams().get("lang")} />;

/** The guides before and after this one, opened in the language this one is read in. */
export function NextGuide(beside: Beside) {
  return (
    <Suspense fallback={<Ways {...beside} />}>
      <FromUrl {...beside} />
    </Suspense>
  );
}
