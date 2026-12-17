import type { Variables } from "@/lib/graphql/documents";

export type Request = {
  [K in keyof Variables]: { operationName: K; variables: Variables[K] };
}[keyof Variables];

/** Exercise the actual transport, with an in-memory resolver for each test. */
export function graphFetch(reply: (request: Request) => Promise<Response> | Response) {
  return async (_url: string, init: RequestInit) => {
    const request: Request = JSON.parse(String(init.body));
    const response = await reply(request);
    if (!response.ok) return response;
    const value = response.status === 204 ? true : await response.json();
    return Response.json({ data: { [request.operationName]: value } });
  };
}
