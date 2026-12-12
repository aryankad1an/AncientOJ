/** Reading the API while a page is built, on behalf of whoever asked for the page. */
import { cookies } from "next/headers";
import { API_ORIGIN } from "./origin";
import type { PostPage, Profile } from "./content";

const COOKIE = "aoj_session";

/** What came back: the thing, `null` where there is no such thing, or `undefined` if nothing answered. */
export async function read<T>(path: string): Promise<T | null | undefined> {
  const session = (await cookies()).get(COOKIE);
  try {
    const res = await fetch(`${API_ORIGIN}${path}`, {
      cache: "no-store",
      headers: session ? { cookie: `${COOKIE}=${session.value}` } : {},
    });
    if (res.status === 404) return null;
    return res.ok ? ((await res.json()) as T) : undefined;
  } catch {
    return undefined;
  }
}

/** Whoever is signed in, if anyone. */
export const readMe = () => read<Profile>("/auth/me");

/** Somebody's latest entries. */
export const readWriting = (handle: string) =>
  read<PostPage>(`/posts?author=${encodeURIComponent(handle)}&per=10`);
