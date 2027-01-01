/** A single transport for server rendering and the browser. Only the server supplies a cookie. */
import { longerThan } from "../bytes";
import { documents, type Variables } from "./documents";
import type { AlertPage, Chat, ChatPage, Draft, HandleCheck, MailLink, Message, Unread, Waiting, Who } from "../api";
import type { Comment, FullProblem, Post, PostLink, PostPage, Problem, ProblemPage, ProblemState, Profile, Tally } from "../content";
import type { CaseData, RunResult, Submission, SubmissionReport, SubmissionSummary } from "../judge";
import type { Build, Readiness, Standing, Stored, Summary } from "../projects/api";
import type { ProjectFile } from "../files";
import type { Template } from "../templates";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** What the API answered a failed call with: 0 where it was not reached, and nothing where it was no call that failed. */
export const statusOf = (e: unknown) => (e instanceof ApiError ? e.status : undefined);

/** Bind the schema to the narrower domain types consumed by the UI. */
export type Result = {
  me: Profile | null;
  viewer: Pick<Profile, "username"> | null;
  profile: Profile & { isSelf: boolean };
  homeIndex: { items: Pick<Post, "code" | "title">[] };
  homeSummary: { authored: boolean; pending: boolean; unsolved: string | null; draft: boolean };
  problemStates: ProblemState[];
  blogPage: PostPage & { linked: Post[] };
  buildProgress: Omit<Build, "tests">;
  handleCheck: HandleCheck;
  mailLink: MailLink;
  users: Who[];
  posts: PostPage;
  post: Post;
  draft: Draft;
  comments: Comment[];
  commentDetail: Comment;
  commentPage: { items: Omit<Comment, "replies">[]; next: string | null; total: number };
  alerts: AlertPage;
  unread: Unread;
  chats: Chat[];
  problems: Problem[];
  problemset: ProblemPage;
  problemFacets: { name: string; count: number }[];
  problem: FullProblem;
  approvals: Waiting[];
  approvalPage: { items: Waiting[]; page: number; pages: number; total: number };
  authoredProblems: { items: Problem[]; page: number; pages: number; total: number };
  myProblems: ProblemState[];
  problemPosts: PostLink[];
  status: { judge: boolean; labs: boolean };
  templates: Template[];
  profileSubmissions: { items: SubmissionSummary[]; page: number; pages: number; total: number };
  mySubmissions: { items: SubmissionSummary[]; next: string | null };
  submission: Submission;
  submissionByRequest: Submission;
  submissionReport: SubmissionReport;
  submissionSource: string;
  submissionCase: CaseData;
  runResult: RunResult;
  projects: Summary[];
  projectPage: { items: Summary[]; page: number; pages: number; total: number; drafts: number; published: number; withdrawn: number };
  project: Stored;
  projectBuild: Build;
  projectStanding: Standing;
  projectReadiness: Readiness;
  signUp: Profile;
  signIn: Profile;
  signOut: boolean;
  changePassword: boolean;
  changeEmail: Profile;
  sendConfirmation: boolean;
  confirmEmail: boolean;
  askReset: boolean;
  resetPassword: Profile;
  saveProfile: Profile;
  setAvatar: Profile;
  dropAvatar: Profile;
  banUser: Profile;
  liftBan: Profile;
  publishPost: Post;
  editPost: Post;
  deletePost: boolean;
  placePost: Post;
  votePost: Tally;
  saveDraft: Draft;
  dropDraft: boolean;
  problemProject: string;
  addComment: Comment;
  editComment: Comment;
  deleteComment: boolean;
  voteComment: Tally;
  readAlerts: boolean;
  openChat: ChatPage;
  sendMessage: Message;
  approveProblem: FullProblem;
  addTemplate: Template;
  removeTemplate: boolean;
  run: RunResult;
  submit: Submission;
  createProject: Stored;
  patchProject: { revision: number; updated: string };
  duplicateProject: Stored;
  removeProject: boolean;
  uploadProjectFile: ProjectFile & { revision: number };
  dropProjectFile: number;
  buildProject: Build;
  publishProject: FullProblem;
  unpublishProject: boolean;
};

const offline = "could not reach the server; try again";
const slow = "the server took too long to answer; try again";

/** How long an answer may take. On a line that hangs none ever comes, and nothing else would say so. */
const WAIT_MS = 30_000;
/** Past the longest the site itself waits for Labs, or for a file to go up. */
const LONG_WAIT_MS = 75_000;
const LONG = /project|setAvatar/i;
type Options = { keepalive?: boolean; origin?: string; cookie?: string; address?: string };

export async function graph<K extends keyof Variables>(
  operationName: K,
  variables: Variables[K],
  options: Options = {},
): Promise<Result[K]> {
  const body = JSON.stringify({ query: documents[operationName], operationName, variables });
  // a browser refuses outright to keep more than 64 kB going after its page is gone
  const keepalive = options.keepalive && !longerThan(body, 60 * 1024);
  let res: Response;
  try {
    res = await fetch(`${options.origin ?? "/api"}/graphql`, {
      method: "POST",
      cache: "no-store",
      headers: {
        "content-type": "application/json",
        ...(options.cookie ? { cookie: options.cookie } : {}),
        ...(options.address ? { "x-forwarded-for": options.address } : {}),
      },
      ...(keepalive && { keepalive: true }),
      signal: AbortSignal.timeout(LONG.test(operationName) ? LONG_WAIT_MS : WAIT_MS),
      body,
    });
  } catch (e) {
    throw new ApiError(0, (e as Error | null)?.name === "TimeoutError" ? slow : offline);
  }
  const payload = await res.json().catch(() => null);
  const error = payload?.errors?.[0];
  if (error || !res.ok) {
    const status = error?.extensions?.status;
    const detail = error?.message ?? payload?.detail;
    throw new ApiError(
      typeof status === "number" ? status : res.ok ? 500 : res.status,
      typeof detail === "string" ? detail : offline,
    );
  }
  if (!payload?.data || !Object.hasOwn(payload.data, operationName)) throw new ApiError(502, offline);
  return payload.data[operationName];
}

/** Preserve the void command contract for forms and React Query callbacks. */
export async function command<
  K extends { [P in keyof Result]: Result[P] extends boolean ? P : never }[keyof Result],
>(name: K, variables: Variables[K]): Promise<void> {
  await graph(name, variables);
}
