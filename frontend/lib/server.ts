/** GraphQL for server-rendered pages. Only forward the viewer's session cookie. */
import { cookies } from "next/headers";
import { API_ORIGIN } from "./origin";
import { ApiError, graph, type Result } from "./graphql/client";
import type { Variables } from "./graphql/documents";

const COOKIE = "aoj_session";

/** Null means signed out for inbox lists or missing for public resources. Undefined means unreachable. */
export async function read<K extends keyof Variables>(
  name: K,
  variables: Variables[K],
): Promise<Result[K] | null | undefined> {
  const session = (await cookies()).get(COOKIE);
  try {
    return await graph(name, variables, {
      origin: API_ORIGIN,
      cookie: session ? `${COOKIE}=${session.value}` : undefined,
    });
  } catch (e) {
    const absent = name === "alerts" || name === "chats" ? 401 : 404;
    return e instanceof ApiError && e.status === absent ? null : undefined;
  }
}

export const readViewer = () => read("viewer", {});
export const readWriting = (handle: string) => read("posts", { author: handle, per: 10 });
