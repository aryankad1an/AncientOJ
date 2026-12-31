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
cookie. Server rendering forwards only `aoj_session` and the visitor's address,
which the read limits need. Responses are private and uncached. React Query still manages local data, invalidation and retries.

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

The API does not list what it offers. Introspection is refused, and the REST
routes have no `/docs` or `/openapi.json`. The schema in this repository is the
reference.

`run` returns at once with an `id`, the verdict `RUN` and how many runs are
`ahead`. Ask `runResult(id)` until the verdict is another. While the judge is at
work, `progress` has how many tests there are and the verdicts so far, on a run
and on a submission in a list. Only the member who
started a run can ask, for two minutes after it finishes. `submit` also returns
at once, and `submission(id)` has the verdict when there is one.

## Select fields for a screen

The generator creates a default operation for each root field. To select a
smaller response or supply arguments to a nested field, add an operation in
[queries.graphql](../frontend/lib/graphql/queries.graphql). Give it a unique
name and use that name as its root alias. The client reads `data[operationName]`.
The generator validates fragments and derives variable types from the schema.

- `viewer` returns just the signed-in handle. The public profile's `isSelf`
  field tells the page when to redirect to the reader's own profile.
- `blogPage` resolves `linked(codes: …)` in one batch. It skips duplicates,
  deleted entries and entries already on the page, preserving link order.
- `buildProgress` selects the build counters, step, state and message.
  When the selection omits `tests`, Labs skips the test files. The site asks
  for the complete `projectBuild` report when the build stops.
- `submissionCase` answers with the first 256 bytes of the input, the expected
  answer and the output, and the length of each. `downloads` has the URL of
  each whole file. The input and answer are `null` there when the original test
  is unavailable, and the file endpoint checks the test again at download time.
  The output is the submission's own, so it stays: up to 16 MB of each
  test's, and 128 MB of a submission's.

## How much is kept

The numbers live in [limits.json](../frontend/data/limits.json), which the forms
and the API both read, and in `limits` and `files` of
[labs.json](../frontend/data/labs.json), which Labs reads.

| What | Most |
| --- | --- |
| Blog entry | 120 characters of title, 100,000 of body; 10 new ones a day |
| Comment | 10,000 characters; 10 a minute, 300 a day |
| Message | 4,000 characters; 30 a minute, 1,000 a day |
| Bio, profile picture | 400 characters, 512 kB |
| Pictures added, to a profile or to Labs | 60 an hour |
| Code template | 64,000 characters; 10 for solutions, and 30 for Labs' scripts, validators and checkers together |
| Submission | 64 kB; 1 a minute, 300 a day; 128 MB of long outputs kept a day |
| Runs | 3 a member waiting or running at once, 200 for everybody |
| Problem | 5 new ones published a day |
| Alerts sent | 50 people by one text, 500 a day |
| Changes of any kind | 240 a minute |
| Everything asked for, reading too | 1,200 a minute for a member; 3,000 a minute from one address for everybody signed out there |
| New accounts | 500 an hour from one address |
| Mail | 3 links an hour to one address or account; 20 an hour asked for from one address; 60 a day to confirm emails |
| Wrong passwords, in 15 minutes | 10 for one account from one address, 100 for one account from everywhere, 200 from one address |
| Labs project | 50 an account; 20,000 characters in each statement field; 60 tests of 2 MB typed input or answer; 64 kB a program; 30 pictures; 10 co-authors; 8 MB in all |
| Builds | 2 projects of an account at once |
| Built tests | 128 MB a project, 512 MB an account |

- A length is refused with 422 and a rate with 429, in words a form can show.
- `services/pace.py` counts from the tables, over the last minute and the last
  day. Deleting something does not make room for another. Operators are not
  counted.
- Requests, changes, new accounts, mail and wrong passwords are counted in memory, so a
  restart starts them again. A GraphQL query counts once for each root field.
- An address is the last one in `X-Forwarded-For`, which Caddy sets. With no such
  header, nothing is counted by address. An IPv6 address counts as its /64 block,
  which one connection has to itself.
- The limits for one address are high because a whole campus can share one. Signing
  in moves a reader to a count of their own.
- A browser that has signed in keeps an `aoj_device` cookie for a year. Its wrong
  passwords are counted apart, so somebody guessing elsewhere cannot lock the owner
  out. A new password makes the old cookies worthless.
- A form never cuts text short. It says how much room is left near the end, and
  cannot be sent while the text is too long.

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
