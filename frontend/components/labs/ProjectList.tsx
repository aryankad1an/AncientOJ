"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { NewProject } from "./NewProject";
import { standing } from "./PublishState";
import { Start } from "./Start";
import {
  BarButton,
  ConfirmButton,
  Feed,
  FeedEmpty,
  FeedFailed,
  FeedRow,
  Field,
  FilterBar,
  IconButton,
  Loading,
  PageHead,
  Pagination,
  SearchField,
  Segmented,
  SelectField,
  Spot,
  StepMeter,
  TextLink,
  When,
  toast,
} from "../ui";
import { usePhone } from "@/lib/media";
import { useUrlState } from "@/lib/urlstate";
import { duplicateProject, removeProject, labs, type OnShelf, type Stored } from "@/lib/projects";
import { hasDraft } from "@/lib/projects/drafts";
import { reason as why } from "@/lib/api";

const STATES = ["all", "drafts", "published", "withdrawn"] as const;

/** The shelf keeps its filters when the author opens a project and comes back. */
export function ProjectList() {
  const { get, set } = useUrlState();
  const params = useSearchParams();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const query = get("q");
  const needle = query.trim().toLowerCase();
  const filter = STATES.find((s) => s === get("status")) ?? "all";
  const sort = get("sort") === "name" ? "name" : "recent";
  const page = /^[1-9]\d{0,5}$/.test(get("page")) ? Number(get("page")) : 1;
  const [result, setResult] = useState<Awaited<ReturnType<typeof labs.page>> | null>(null);
  const [asked, setAsked] = useState("");
  const [failed, setFailed] = useState("");
  const [retry, setRetry] = useState(0);
  const key = JSON.stringify([page, needle, filter, sort, retry]);
  useEffect(() => {
    let left = false;
    const timer = setTimeout(() => {
      labs.page(page, needle, filter, sort).then(got => {
        if (!left) { setResult(got); setAsked(key); setFailed(""); }
      }, e => { if (!left) { setFailed(why(e)); setAsked(key); } });
    }, needle ? 150 : 0);
    return () => { left = true; clearTimeout(timer); };
  }, [key, page, needle, filter, sort]);
  const reload = () => setRetry(n => n + 1);
  const pending = asked !== key;
  const projects = result?.items ?? [];
  const matches = pending || failed ? [] : projects.map(p => ({ ...p, unsaved: hasDraft(p.id) }));
  const totals = result ? { all: result.drafts + result.published + result.withdrawn, drafts: result.drafts,
    published: result.published, withdrawn: result.withdrawn } : { all: 0, drafts: 0, published: 0, withdrawn: 0 };
  const reset = () => set({ q: null, status: null, sort: null, page: null });

  const href = (id: string) => {
    const next = new URLSearchParams(params);
    next.delete("view");
    next.delete("tab");
    next.set("project", id);
    return `/labs?${next}`;
  };
  const opened = (project: Stored) => router.push(href(project.id));
  const attempt = async (act: () => Promise<void>) => {
    setBusy(true);
    try {
      await act();
    } catch (e) {
      toast(why(e), { error: true });
    } finally {
      setBusy(false);
    }
  };

  if (pending && !result) return <Loading label="Loading your projects" />;
  if (!pending && failed && !result)
    return (
      <FeedEmpty
        action={
          <BarButton on onClick={reload}>
            try again
          </BarButton>
        }
      >
        {`Your projects could not be loaded. ${failed}`}
      </FeedEmpty>
    );

  if (!pending && !failed && !totals.all) return <Start action={<NewProject align="start" onCreated={opened} />} />;

  return (
    <main className="shelf">
      <PageHead scene="rules" section="Labs" title="Projects">
        <NewProject onCreated={opened} />
        <TextLink href="/help/problems">how to create a problem</TextLink>
      </PageHead>
      <div className="subbar">
        <FilterBar
          end={
            <Field label="Sort">
              <SelectField
                options={["recent", "name"]}
                value={sort}
                allowNone={false}
                labels={{ recent: "last saved", name: "name A–Z" }}
                onChange={(v) => set({ sort: v === "recent" ? null : v, page: null })}
              />
            </Field>
          }
          onReset={query || filter !== "all" || sort !== "recent" ? reset : undefined}
        >
          <Segmented
            options={STATES.filter(
              (s) => s !== "withdrawn" || filter === s || totals.withdrawn > 0,
            )}
            value={filter}
            onChange={(s) => set({ status: s === "all" ? null : s, page: null })}
            label={(s) =>
              `${s} · ${totals[s]}`
            }
          />
          <SearchField
            value={query}
            onChange={(v) => set({ q: v || null, page: null })}
            label="Search by project, title, owner or code"
            placeholder="Name, @owner or code"
          />
        </FilterBar>
      </div>
      <span className="sr-only" role="status">
        {pending ? "Searching" : `${result?.total ?? 0} projects found`}
      </span>
      {!pending && failed && (
        <FeedFailed onRetry={reload}>{`Could not load projects. ${failed}`}</FeedFailed>
      )}
      <Feed>
        {matches.map((p, i) => (
          <ProjectRow
            key={p.id}
            project={p}
            n={((result?.page ?? 1) - 1) * 20 + i + 1}
            href={href(p.id)}
            busy={busy}
            onDuplicate={() =>
              attempt(async () => router.push(href((await duplicateProject(p.id)).id)))
            }
            onRemove={() =>
              attempt(async () => {
                await removeProject(p.id);
                reload();
                toast(`Removed ${p.name}`);
              })
            }
          />
        ))}
      </Feed>
      {pending && <Loading label="Loading projects" />}
      {!pending && !failed && result && <Pagination page={result.page} pages={result.pages} onPage={p => set({ page: String(p) })} />}
      {!pending && !failed && !matches.length && (
        <FeedEmpty action={<BarButton onClick={reset}>clear filters</BarButton>}>
          No projects match these filters.
        </FeedEmpty>
      )}
    </main>
  );
}

export function ProjectRow({
  project,
  n,
  href,
  busy,
  onDuplicate,
  onRemove,
}: {
  project: OnShelf;
  n: number;
  href: string;
  busy?: boolean;
  onDuplicate: () => unknown;
  onRemove: () => unknown;
}) {
  const { done, of, published, name, title, role } = project;
  const live = published && !published.withdrawn;
  const phone = usePhone();
  const wait = busy && "wait for the last change to finish";
  return (
    <FeedRow
      className="prj"
      lead={String(n).padStart(2, "0")}
      title={
        <>
          <Spot name="project-row">
            <Link className="row__link prj__open" href={href}>
              {name}
            </Link>
          </Spot>
          <span className="mono prj__kind" data-live={live || undefined}>
            {live ? "published" : published ? "withdrawn" : "draft"}
          </span>
        </>
      }
      body={title.trim() && title.trim() !== name ? title : undefined}
      sub={
        <>
          {published && (
            <>
              <TextLink href={`/problemset/${published.code}`}>{published.code}</TextLink>
              {` · ${published.withdrawn ? "out of the problemset" : standing(published)}`}
              {live && published.edited && " · edits not published yet"}{" "}
              ·{" "}
            </>
          )}
          {role !== "owner" && `with @${project.owner} · `}saved <When iso={project.updated} />
          {project.unsaved && <span className="acc"> · unsaved edits in this browser</span>}
        </>
      }
      right={
        <span className="prj__end">
          <span className="prj__meter">
            <StepMeter value={done} total={of} label="Sections completed" />
            <span>{done} of {of}<span className="prj__what"> sections</span></span>
          </span>
          <span className="prj__acts">
            {/* a phone has them as marks, on the line that says how far it is */}
            {phone ? <IconButton icon="duplicate" label={`Duplicate ${name}`} disabled={wait} onClick={onDuplicate} /> : (
              <BarButton disabled={wait} onClick={onDuplicate} title={`copy ${name} into a new project`}>
                duplicate
              </BarButton>
            )}
            {role === "owner" && (
              <ConfirmButton
                icon={phone ? "delete" : undefined}
                title={phone ? `Remove ${name}` : undefined}
                onConfirm={onRemove}
                question="Remove this project?"
                detail={name}
                disabled={live ? "unpublish the problem before removing its project"
                  : wait}
              />
            )}
          </span>
        </span>
      }
    />
  );
}
