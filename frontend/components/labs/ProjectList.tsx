"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { NewProject } from "./NewProject";
import { standing } from "./PublishState";
import { Start } from "./Start";
import {
  BarButton,
  ConfirmButton,
  Feed,
  FeedEmpty,
  FeedRow,
  Field,
  FilterBar,
  IconButton,
  Loading,
  PageHead,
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
import { duplicateProject, removeProject, useProjects, type OnShelf, type Stored, type Summary } from "@/lib/projects";
import { reason as why } from "@/lib/api";

const STATES = ["all", "drafts", "published", "withdrawn"] as const;
const status = (p: Summary) => (!p.published ? "drafts" : p.published.withdrawn ? "withdrawn" : "published");

/** The shelf keeps its filters when the author opens a project and comes back. */
export function ProjectList() {
  const { items: projects, state, reason, reload } = useProjects();
  const { get, set, setAll } = useUrlState();
  const params = useSearchParams();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const query = get("q");
  const needle = query.trim().toLowerCase();
  const filter = STATES.find((s) => s === get("status")) ?? "all";
  const sort = get("sort") === "name" ? "name" : "recent";
  const reset = () => set({ q: null, status: null, sort: null });
  const matches = projects
    .filter(
      (p) =>
        (filter === "all" || status(p) === filter) &&
        [p.name, p.title, "@" + p.owner, p.published?.code].some((v) => v?.toLowerCase().includes(needle)),
    )
    .sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })
        : Date.parse(b.updated) - Date.parse(a.updated),
    );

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
      toast(why(e));
    } finally {
      setBusy(false);
    }
  };

  if (state === "loading" && !projects.length) return <Loading label="Loading your projects" />;
  if (state === "failed" && !projects.length)
    return (
      <FeedEmpty
        action={
          <BarButton on onClick={reload}>
            try again
          </BarButton>
        }
      >
        {`Your projects could not be loaded. ${reason}`}
      </FeedEmpty>
    );

  return (
    <>
      {!projects.length ? (
        <Start action={<NewProject align="start" onCreated={opened} />} />
      ) : (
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
                    onChange={(v) => set({ sort: v === "recent" ? null : v })}
                  />
                </Field>
              }
              onReset={query || filter !== "all" || sort !== "recent" ? reset : undefined}
            >
              <Segmented
                options={STATES.filter(
                  (s) => s !== "withdrawn" || filter === s || projects.some((p) => status(p) === s),
                )}
                value={filter}
                onChange={(s) => set({ status: s === "all" ? null : s })}
                label={(s) =>
                  `${s} · ${s === "all" ? projects.length : projects.filter((p) => status(p) === s).length}`
                }
              />
              <SearchField
                value={query}
                onChange={(v) => setAll("q", v ? [v] : [], true)}
                label="Search by project, title, owner or code"
                placeholder="Name, @owner or code"
              />
            </FilterBar>
          </div>
          <span className="sr-only" role="status">
            {matches.length} projects found
          </span>
          {state === "failed" && (
            <FeedEmpty action={<BarButton onClick={reload}>try again</BarButton>}>
              {`Showing the last project list. ${reason}`}
            </FeedEmpty>
          )}
          <Feed>
            {matches.map((p, i) => (
              <ProjectRow
                key={p.id}
                project={p}
                n={i + 1}
                href={href(p.id)}
                busy={busy}
                onDuplicate={() =>
                  attempt(async () => router.push(href((await duplicateProject(p.id)).id)))
                }
                onRemove={() =>
                  attempt(async () => {
                    await removeProject(p.id);
                    toast(`Removed ${p.name}`);
                  })
                }
              />
            ))}
          </Feed>
          {!matches.length && (
            <FeedEmpty action={<BarButton onClick={reset}>clear filters</BarButton>}>
              No projects match these filters.
            </FeedEmpty>
          )}
        </main>
      )}
    </>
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
