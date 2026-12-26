"use client";

import { useQuery } from "@tanstack/react-query";
import { ProblemStatement } from "../ProblemStatement";
import { BarButton, Block, DataPane, DefList, FeedEmpty, Loading, PageBar, SectionBar, Segmented, TextLink, UserLink } from "../ui";
import { reason } from "@/lib/api";
import { JUDGE, problemHref } from "@/lib/content";
import { graph } from "@/lib/graphql/client";
import { BUILTINS, checkerLabel } from "@/lib/labs";
import { useUrlState } from "@/lib/urlstate";

const PARTS = ["problem", "tests", "checker"] as const;

/**
 * A problem with no Labs project behind it, for an operator looking it over: it
 * came with the site, so what there is to see is what it is judged by. Laid out
 * as `ProjectReading` is, and like it with nothing that changes anything.
 */
export function ProblemReading({ code }: { code: string }) {
  const { get, set } = useUrlState();
  const problem = useQuery({ queryKey: ["problem-inside", code], queryFn: () => graph("problem", { code }), retry: false });
  const tests = useQuery({ queryKey: ["problem-tests", code], queryFn: () => graph("problemTests", { code }), retry: false });
  const part = PARTS.find((p) => p === get("tab")) ?? PARTS[0];

  const failed = problem.error ?? tests.error;
  if (failed)
    return (
      <FeedEmpty action={<BarButton onClick={() => { void problem.refetch(); void tests.refetch(); }}>try again</BarButton>}>
        {`The problem could not be opened: ${reason(failed)}`}
      </FeedEmpty>
    );
  if (!problem.data || !tests.data) return <Loading label="Opening the problem" />;

  const p = problem.data;
  const all = tests.data;
  return (
    <main className="lab-project">
      <PageBar
        back={{ href: problemHref(p.code), label: p.code.replace("AOJ-", "") }}
        end={<Segmented options={PARTS} value={part} onChange={(v) => set({ tab: v === PARTS[0] ? null : v })}
          label={(v) => (v === "tests" ? `tests · ${all.length}` : v)} />}
      >
        <h1 className="bar__name">{p.title}</h1>
        <span className="mono dim plain">read only</span>
      </PageBar>

      {part === "problem" && (
        <>
          <Block>
            <DefList termWidth={110} rows={[
              ["owner", <UserLink key="o" handle={p.author} />],
              ["public page", <TextLink key="p" href={problemHref(p.code)}>{p.code}</TextLink>],
              ["project", "none: it came with the site, not from Labs"],
              ["solution", "none is kept"],
            ]} />
          </Block>
          <ProblemStatement problem={p} />
        </>
      )}

      {part === "tests" && (all.length === 0
        ? <FeedEmpty>This problem has no tests.</FeedEmpty>
        : all.map((t) => (
          <section key={t.n} aria-label={`Test ${t.n}`}>
            <SectionBar label={`Test ${String(t.n).padStart(2, "0")}`} meta={t.sample ? "sample" : "hidden"} />
            <Block>
              <div className="tst__pair">
                {([["input", t.input, t.inputBytes, "input"], ["expected output", t.answer, t.answerBytes, "answer"]] as const)
                  .map(([label, text, bytes, file]) => (
                    <div className="tst__col" key={file}>
                      <DataPane label={label} text={text} bytes={bytes} limit={JUDGE.sampleBytes} empty="(nothing)" inPage
                        href={`/api/problems/${p.code}/tests/${t.n}/${file}`} />
                    </div>
                  ))}
              </div>
              {t.note && <p className="sample__note dim">{t.note}</p>}
            </Block>
          </section>
        )))}

      {part === "checker" && (
        <>
          <SectionBar label="Checker" meta={checkerLabel(p.checker)} />
          <Block>
            <p>{BUILTINS.find((b) => b.compare === p.checker.kind)?.hint ?? "The judge compares answers by this rule itself."}</p>
          </Block>
        </>
      )}
    </main>
  );
}
