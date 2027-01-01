"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { entrySlug, fullName, problemHref, problemNo, profileHref, SITE, type PostPage } from "@/lib/content";
import { graph } from "@/lib/graphql/client";
import { ASK_AFTER } from "@/lib/mentions";
import { hasLocalPostDraft, useKeptDraft } from "@/lib/posts";
import { useMe } from "@/lib/session";
import { useSeenWalkthrough } from "./help/ProblemWalkthrough";
import { entryAnchor } from "./PostRow";
import { BarButton } from "./ui/BarButton";
import { Glyph } from "./ui/Glyph";
import { TabGlyph, type TabIcon } from "./ui/TabBar";
import { tip } from "./ui/Tip";
import s from "./HomeSidebar.module.css";

function FeaturedIndex({ posts: { items, page, total } }: { posts: PostPage }) {
  const size = SITE.home.perPage;
  const [current, setCurrent] = useState(0);
  useEffect(() => {
    const rows = items.map(p => document.getElementById(entryAnchor(entrySlug(p.code))));
    const track = () => {
      if (window.scrollY <= 0) return setCurrent(0);
      const tops = rows.map(row => row?.getBoundingClientRect().top ?? Infinity);
      const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1;
      // Several short entries can share the last screen. Respect the one clicked.
      if (atEnd) {
        const target = rows.findIndex((row, i) => row && "#" + row.id === location.hash && tops[i] >= 60);
        setCurrent(target >= 0 ? target : rows.length - 1);
      } else {
        setCurrent(Math.max(0, tops.findLastIndex(top => top <= 95)));
      }
    };
    track();
    window.addEventListener("scroll", track, { passive: true });
    window.addEventListener("hashchange", track);
    window.addEventListener("resize", track);
    return () => {
      window.removeEventListener("scroll", track);
      window.removeEventListener("hashchange", track);
      window.removeEventListener("resize", track);
    };
  }, [items]);

  const count = Math.min(5, total);
  const pageStart = (page - 1) * size;
  const active = pageStart + (current < items.length ? current : 0);
  // Keep the selection centered until the list reaches either end.
  const firstVisible = (index: number) => Math.max(0, Math.min(index - Math.floor(count / 2), total - count));
  const start = firstVisible(active);

  // Keep every title that can slide into view on this page on the same track.
  const first = firstVisible(pageStart);
  const end = firstVisible(pageStart + items.length - 1) + count;
  const slots = Array.from({ length: end - first }, (_, i) => {
    const index = first + i;
    return { index, source: Math.floor(index / size) + 1 };
  });
  const otherPages = [...new Set(slots.map(slot => slot.source))].filter(n => n !== page);
  const queries = useQueries({
    queries: otherPages.map(n => ({ queryKey: ["home", "index", n], queryFn: () => api.homeIndex(n) })),
  });
  const failed = queries.find(query => query.isError);

  return (
    <nav aria-label="Featured posts" className={s.index}>
      <h2 className="mono">Featured posts <span>{String(total).padStart(2, "0")}</span></h2>
      <div className={s.window} style={{ gridTemplateRows: `repeat(${count}, var(--row))` }}
        aria-busy={queries.some(q => q.isPending)}>
        <span className={s.marker} style={{ transform: `translateY(calc(${active - start} * var(--row)))` }} aria-hidden />
        <div className={s.track} style={{ transform: `translateY(calc(-${start - first} * var(--row)))` }}>
          {slots.map(({ index, source }) => {
            const pageItems = source === page ? items : queries[otherPages.indexOf(source)].data?.items;
            const post = pageItems?.[index % size];
            const visible = index >= start && index < start + count;
            const path = source === page ? "" : source === 1 ? "/" : `/?page=${source}`;
            const href = post && visible ? `${path}#${entryAnchor(entrySlug(post.code))}` : undefined;
            return (
              <a key={index} href={href} aria-hidden={!visible || undefined}
                aria-current={index === active ? "location" : undefined}
                {...tip(visible && post && post.title.length > 35 && post.title, true)}>
                <small aria-hidden>{String(index + 1).padStart(2, "0")}</small>
                <span>{post?.title ?? "…"}</span>
              </a>
            );
          })}
        </div>
      </div>
      {failed && <BarButton onClick={() => failed.refetch()}>Retry loading posts</BarButton>}
    </nav>
  );
}

function SuggestedActions() {
  const me = useMe();
  const migrateDraft = !!me && hasLocalPostDraft();
  const { draft: localDraft } = useKeptDraft(migrateDraft);
  const seenWalkthrough = useSeenWalkthrough();
  const summary = useQuery({
    queryKey: ["home-summary", me?.username],
    queryFn: () => graph("homeSummary", {}),
    enabled: !!me,
    staleTime: 0,
  });
  const draft = summary.data?.draft || (!!me && !!localDraft);
  const isSetter = !!summary.data?.authored;
  const pending = summary.data?.pending;
  const unsolved = summary.data?.unsolved;
  const actions: { icon: TabIcon | "picture"; href: string; label: string }[] = [];
  if (draft) {
    actions.push({ icon: "blog", href: "/blog/new", label: "Continue your draft" });
  }
  if (pending) {
    actions.push({ icon: "labs", href: "/profile?tab=problems", label: "Check problems awaiting approval" });
  }
  if (me && !me.avatar) {
    actions.push({ icon: "picture", href: "/profile?edit=1", label: "Set a profile picture" });
  }
  // Only suggest the guide to guests and confirmed first-time setters.
  if (!seenWalkthrough && (me === null || (summary.isSuccess && !isSetter))) {
    actions.push({ icon: "labs", href: "/help/problems#walkthrough", label: "Problemsetting walkthrough" });
  }
  if (unsolved) {
    actions.push({ icon: "problems", href: problemHref(unsolved), label: `Try ${problemNo(unsolved)} again` });
  } else {
    actions.push({ icon: "problems", href: "/problemset?sort=solved", label: "Browse popular problems" });
  }
  if (isSetter && !pending) {
    actions.push({ icon: "labs", href: "/profile?tab=problems", label: "View your problems" });
  } else if (me && seenWalkthrough && !isSetter) {
    actions.push({ icon: "labs", href: "/labs", label: "Set a problem in Labs" });
  }
  if (!draft) {
    actions.push(me
      ? { icon: "blog", href: "/blog/new", label: "Write a blog entry" }
      : { icon: "blog", href: "/blog?sort=top", label: "Read top blog entries" });
  }

  return (
    <nav className={s.actions} aria-label="Suggested actions">
      <h2 className="mono">Suggested actions</h2>
      {actions.slice(0, 3).map(({ icon, href, label }) => (
        <Link key={icon} href={href}>
          {icon === "picture" ? (
            <Glyph size={17} weight={1.2} strokeLinejoin="round">
              <rect x="1.5" y="2.5" width="13" height="11" />
              <circle cx="5" cy="6" r="1.2" />
              <path d="M2 13l4-4 2 2 3-4 3 4" />
            </Glyph>
          ) : <TabGlyph icon={icon} size={17} />}
          {label}
          <Glyph size={16} weight={1.2}><path d="M2 8h12m-5-5 5 5-5 5" /></Glyph>
        </Link>
      ))}
    </nav>
  );
}

const USER_LIMIT = 20;

function FindUser() {
  const router = useRouter();
  const me = useMe();
  const list = useId();
  const results = useRef<HTMLUListElement>(null);
  const [typed, setTyped] = useState("");
  const [prefix, setPrefix] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [pick, setPick] = useState(0);
  const [open, setOpen] = useState(false);
  const input = typed.trim().replace(/^@/, "").toLowerCase();
  const valid = /^[a-z0-9_.-]{1,24}$/.test(input);
  useEffect(() => {
    if (!valid || !open) return;
    const timer = setTimeout(() => setPrefix(input), ASK_AFTER);
    return () => clearTimeout(timer);
  }, [input, valid, open]);

  const ready = valid && open && input === prefix;
  const query = useQuery({
    queryKey: ["find-user", me?.username, prefix],
    queryFn: () => api.users(prefix, USER_LIMIT),
    enabled: ready,
    retry: false,
  });
  // Mention suggestions omit the viewer. A profile lookup can include them.
  const people = ready ? [...(query.data ?? [])] : [];
  if (ready && me?.username.toLowerCase().startsWith(input) && !people.some(p => p.handle === me.username)) {
    const self = { ...me, handle: me.username };
    if (input === me.username.toLowerCase()) {
      people.unshift(self);
      if (people.length > USER_LIMIT) people.pop();
    } else if (people.length < USER_LIMIT) people.push(self);
  }
  const selected = Math.min(pick, people.length - 1);
  // Move only the results, even when the selected match is off screen.
  useEffect(() => {
    const panel = results.current;
    const option = panel?.children[selected] as HTMLElement | undefined;
    if (!panel || !option) return;
    if (option.offsetTop < panel.scrollTop) panel.scrollTop = option.offsetTop;
    const bottom = option.offsetTop + option.offsetHeight;
    if (bottom > panel.scrollTop + panel.clientHeight) panel.scrollTop = bottom - panel.clientHeight;
  }, [selected, prefix, people.length]);

  const href = (handle: string) => handle === me?.username ? "/profile" : profileHref(handle);
  const destination = selected >= 0 ? href(people[selected].handle) : null;

  // Enter can arrive before the debounced lookup. Only follow the submitted search.
  useEffect(() => {
    if (submitted && ready && query.isSuccess && destination) router.push(destination);
  }, [submitted, ready, query.isSuccess, destination, router]);

  return (
    <section className={s.find} onBlur={e => {
      if (!e.currentTarget.contains(e.relatedTarget)) {
        setOpen(false);
        setSubmitted(false);
      }
    }}>
      <h2 className="mono">
        Find user
        {people.length > 0 && <span>{people.length} {people.length === 1 ? "match" : "matches"}</span>}
      </h2>
      <div className={s.lookup}>
        <form className={s.search} onSubmit={e => {
          e.preventDefault();
          if (!valid) return;
          if (destination && query.isSuccess) router.push(destination);
          else {
            setOpen(true);
            setPrefix(input);
            setSubmitted(true);
            if (ready && query.isError) void query.refetch();
          }
        }}>
          <input className="frm__in frm__in--mono" placeholder="@handle" aria-label="Find user"
            role="combobox" aria-expanded={people.length > 0} aria-autocomplete="list"
            aria-controls={list} aria-activedescendant={selected >= 0 ? list + selected : undefined}
            autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={25}
            value={typed} onChange={e => { setTyped(e.target.value); setSubmitted(false); setPick(0); setOpen(true); }}
            onFocus={() => setOpen(true)}
            onKeyDown={e => {
              if (e.key === "Escape") { setOpen(false); setSubmitted(false); }
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                setOpen(true);
                if (people.length) setPick((selected + (e.key === "ArrowDown" ? 1 : -1) + people.length) % people.length);
              }
            }} />
          <BarButton submit disabled={!valid && "enter a handle first"}>Find</BarButton>
        </form>
        <ul ref={results} id={list} role="listbox" aria-label="Matching users" className={s.results} hidden={!people.length}>
          {people.map((person, i) => (
            <li key={person.handle} id={list + i} role="option" aria-selected={i === selected}
              onMouseDown={e => e.preventDefault()} onClick={() => router.push(href(person.handle))}>
              <span>@{person.handle}</span><small>{fullName(person)}</small>
            </li>
          ))}
        </ul>
        <div role="status" className={s.status}>
          {open && input && !valid ? "Enter a valid handle." :
            ready && !people.length && (query.isPending ? "Searching…" :
              query.isError ? "Search failed. Press Find to retry." : "No matching users.")}
        </div>
      </div>
    </section>
  );
}

export function HomeSidebar({ posts }: { posts: PostPage }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <aside className={s.sidebar} aria-label="Homepage">
      <button className={s.toggle} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <span className="mono">Featured posts · Suggested actions · Find user</span>{expanded ? "−" : "+"}
      </button>
      <div className={s.content} data-open={expanded || undefined}>
        {posts.total > 0 && <FeaturedIndex key={posts.page} posts={posts} />}
        <SuggestedActions />
        <FindUser />
      </div>
    </aside>
  );
}
