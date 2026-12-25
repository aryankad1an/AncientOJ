"use client";

import { ProblemStatement } from "../ProblemStatement";
import { Block, CodePane, DataPane, DefList, FeedEmpty, PageBar, SectionBar, Segmented, TextLink, UserLink, UserList, When } from "../ui";
import { standing } from "./PublishState";
import { size } from "@/lib/bytes";
import { JUDGE, languageById, problemHref, verdictLabel, type VerdictCode } from "@/lib/content";
import { builtinById, checkerLabel, type Test } from "@/lib/labs";
import { ORIGINAL, PREVIEW_CODE, testAnswer, testInput, toChecker, toProblem, useBuild, type Stored, type TestBuild } from "@/lib/projects";
import { useUrlState } from "@/lib/urlstate";

const PARTS = ["problem", "solution", "tests", "checker", "files"] as const;

/**
 * Somebody else's project, for an operator looking over the problem it became:
 * all that its writers keep in it, and nothing that changes it. The service
 * refuses an operator every change, so none is offered.
 */
export function ProjectReading({ project }: { project: Stored }) {
  const { get, set } = useUrlState();
  const { tests: builds } = useBuild(project.id, project.revision);
  const { published, checker, solution, tests, files } = project;
  const code = published?.code ?? PREVIEW_CODE;
  const part = PARTS.find((p) => p === get("tab")) ?? PARTS[0];

  return (
    <main className="lab-project">
      <PageBar
        back={{ href: problemHref(code), label: code.replace("AOJ-", "") }}
        end={<Segmented options={PARTS} value={part} onChange={(p) => set({ tab: p === PARTS[0] ? null : p })}
          label={(p) => (p === "tests" ? `tests · ${tests.length}` : p === "files" ? `files · ${files.length}` : p)} />}
      >
        <h1 className="bar__name">{project.name}</h1>
        <span className="mono dim plain">read only</span>
      </PageBar>

      {part === "problem" && (
        <>
          <Block>
            <DefList termWidth={110} rows={[
              ["owner", <UserLink key="o" handle={project.owner} />],
              ["co-authors", project.meta.coauthors.length ? <UserList key="c" handles={project.meta.coauthors} /> : "nobody"],
              ["source", project.meta.origin.trim() || ORIGINAL],
              ["public page", published && (
                <span key="p">
                  <TextLink href={problemHref(code)}>{code}</TextLink> · {standing(published)}
                  {published.edited && " · this project has edits that are not public"}
                </span>
              )],
              ["saved", <When key="s" iso={project.updated} />],
            ]} />
          </Block>
          <ProblemStatement problem={toProblem(project, code, project.owner, builds)} />
        </>
      )}

      {part === "solution" && (
        <>
          <SectionBar label="Reference solution" meta={languageById(solution.lang).label} />
          <Block><CodePane label="solution" text={solution.code} copy={solution.code} empty="(nothing)" numbered /></Block>
        </>
      )}

      {part === "tests" && (tests.length === 0
        ? <FeedEmpty>This project has no tests.</FeedEmpty>
        : tests.map((t, i) => (
          <ReadTest key={t.id} n={i + 1} test={t} build={builds[t.id]} files={`/api/labs/projects/${project.id}/build/${t.id}`} />
        )))}

      {part === "checker" && (
        <>
          <SectionBar label="Checker" meta={checkerLabel(toChecker(project))} />
          <Block>
            {checker.mode === "custom" ? (
              <CodePane label={languageById(checker.lang).label} text={checker.code} copy={checker.code} numbered />
            ) : (
              <p>{builtinById(checker.builtin).hint}</p>
            )}
          </Block>
        </>
      )}

      {part === "files" && (files.length === 0
        ? <FeedEmpty>This project has no pictures.</FeedEmpty>
        : (
          <ul className="fls__list">
            {files.map((f) => (
              <li key={f.id} className="fls__row">
                <span className="fls__thumb">
                  {/* served by Labs to those who may open the project: next/image cannot fetch it */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={f.url} alt="" width={f.w || undefined} height={f.h || undefined} />
                </span>
                <span className="fls__id">
                  <span className="mono plain fls__name">{f.name}</span>
                  <span className="mono dim plain">{f.w && f.h ? `${f.w}×${f.h} · ` : ""}{size(f.bytes)} · added {f.added}</span>
                </span>
              </li>
            ))}
          </ul>
        ))}
    </main>
  );
}

/** One test: how it is made, the files the last run left, and how the reference solution did on it. */
function ReadTest({ n, test, build, files }: { n: number; test: Test; build: TestBuild | undefined; files: string }) {
  const builds = build ? { [test.id]: build } : {};
  const scripted = test.origin === "script";
  const typedAnswer = test.answer === "custom";
  const about = [
    test.sample && "sample",
    scripted ? "made by a script" : "typed",
    !build ? "not run" : build.stale ? "changed since it was run" : build.verdict ? verdictLabel(build.verdict as VerdictCode).toLowerCase() : "no verdict",
  ].filter(Boolean).join(" · ");
  const said = build?.fault || build?.message;
  return (
    <section aria-label={`Test ${n}`}>
      <SectionBar label={`Test ${String(n).padStart(2, "0")}`} meta={about} />
      <Block>
        <div className="tst__pair">
          <div className="tst__col">
            <DataPane label="input" text={testInput(test, builds)} bytes={scripted ? build?.inputBytes : undefined}
              href={scripted && build?.inputBytes ? `${files}/input` : undefined} limit={JUDGE.sampleBytes} empty="(nothing)" inPage />
          </div>
          <div className="tst__col">
            <DataPane label="expected output" text={testAnswer(test, builds)} bytes={typedAnswer ? undefined : build?.answerBytes}
              href={!typedAnswer && build?.answerBytes ? `${files}/answer` : undefined} limit={JUDGE.sampleBytes} empty="(nothing)" inPage />
          </div>
          {scripted && (
            <div className="tst__col">
              <CodePane label={`script · ${languageById(test.lang).label}${test.seed ? ` · seed ${test.seed}` : ""}`}
                text={test.code} copy={test.code} numbered inPage />
            </div>
          )}
          {said && <div className="tst__col"><CodePane label="from the last run" text={said} error inPage /></div>}
        </div>
        {test.sample && test.note.trim() && <p className="sample__note dim">{test.note}</p>}
      </Block>
    </section>
  );
}
