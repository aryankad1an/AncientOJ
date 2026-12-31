import { refusal } from "@/lib/server";
import { AskAgain } from "./AskAgain";

/** What a page says when the API did not answer, or would not. */
export function Unreachable() {
  return <AskAgain>{refusal() ?? "The server could not be reached."}</AskAgain>;
}
