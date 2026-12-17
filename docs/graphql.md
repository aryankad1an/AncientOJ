# GraphQL

The [schema](../backend/app/graph/schema.graphql) defines AncientOJ's queries,
mutations and input types. Send JSON by POST to `/api/graphql` on the site.
Next forwards it to the API's `/graphql` route. The server can also call that
route directly. For example, to read the first five blog titles locally, run

```sh
curl http://localhost:3000/api/graphql -H 'Content-Type: application/json' \
  --data '{"query":"query Latest($n: Int!) { posts(per: $n) { total items { code title } } }","operationName":"Latest","variables":{"n":5}}'
```

## Call it from the site

Use `graph("problem", { code })` from `frontend/lib/graphql/client.ts` or
`read("problem", { code })` from `frontend/lib/server.ts` during rendering.
Pass all user input as variables. The browser sends the first-party session
cookie. Server rendering forwards only `aoj_session`. Responses are private and
uncached. React Query still manages local data, invalidation and retries.

Check `errors` even on HTTP 200. A resolver refusal has an
`errors[].extensions.status` such as 401, 404 or 409. The client translates
this into the same `ApiError` forms and retry handlers use. A successful
command without a result returns `true`. Opening a conversation uses the
`openChat` mutation because it can mark messages read.

Queries accept up to eight root fields. Mutations accept one, including
through aliases and fragments. The API limits document size, tokens, depth,
expanded fields and aliases. The request body limit is 2 MiB, or 12 MiB for
`patchProject`, `publishProject` and `uploadProjectFile`. Uploads carry base64
data. Images and full test files keep direct URLs for viewing and downloading.
Existing REST routes remain available for compatibility. The API calls the
private judge and Labs services on their existing internal routes.

## Change the schema

1. Edit the schema and bind the root field in
   [resolvers.py](../backend/app/graph/resolvers.py). Reuse the service's
   validation and permission checks. Keep public profile fields separate from
   the account owner's private fields.
2. From the repository root with the backend dependencies installed, run
   `backend/.venv/bin/python backend/scripts/generate_graphql.py`. Commit the
   generated [documents](../frontend/lib/graphql/documents.ts) with the change.
   The generator validates each named operation against the schema and produces
   its input types and variable map.
3. Update the corresponding domain result type in the client and exercise
   the operation in the API tests. Run the generator with `--check` to check
   for drift. Run `backend/test.sh` and, from `frontend/`, `npm test` and
   `npx tsc --noEmit`.
