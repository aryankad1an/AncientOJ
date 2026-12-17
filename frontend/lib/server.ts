/** GraphQL for server-rendered pages. Only forward the viewer's session cookie. */
import { cookies } from "next/headers";
import { API_ORIGIN } from "./origin";
import { ApiError, graph, type Result } from "./graphql/client";
import type { Variables } from "./graphql/documents";

const COOKIE = "aoj_session";

/** Missing is null. Unreachable is undefined. */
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
    return e instanceof ApiError && e.status === 404 ? null : undefined;
  }
}

export const readMe = () => read("me", {});
export const readWriting = (handle: string) => read("posts", { author: handle, per: 10 });
