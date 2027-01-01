/** GraphQL for server-rendered pages. Forward the viewer's session cookie and address, and nothing else. */
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { API_ORIGIN } from "./origin";
import { graph, statusOf, type Result } from "./graphql/client";
import type { Variables } from "./graphql/documents";

const COOKIE = "aoj_session";

/** What the API said to a page it turned away for asking too much: kept for as long as the page is made. */
const turnedAway = cache(() => ({ why: undefined as string | undefined }));
export const refusal = () => turnedAway().why;

/** Null means signed out for inbox lists or missing for public resources. Undefined means unreachable. */
export async function read<K extends keyof Variables>(
  name: K,
  variables: Variables[K],
): Promise<Result[K] | null | undefined> {
  const session = (await cookies()).get(COOKIE);
  // the API counts what is read at each address, and would take every page to be read at this server's
  const address = (await headers()).get("x-forwarded-for") ?? undefined;
  try {
    return await graph(name, variables, {
      origin: API_ORIGIN,
      cookie: session ? `${COOKIE}=${session.value}` : undefined,
      address,
    });
  } catch (e) {
    if (statusOf(e) === 429) turnedAway().why = (e as Error).message;
    const absent = name === "alerts" || name === "chats" ? 401 : 404;
    return statusOf(e) === absent ? null : undefined;
  }
}

export const readViewer = () => read("viewer", {});
export const readWriting = (handle: string) => read("posts", { author: handle, per: 10, preview: true });
