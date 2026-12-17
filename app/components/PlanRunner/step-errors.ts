// What the user can do about each kind of step failure. The route's message says
// what happened; this says what to try next.
const ADVICE: Record<string, string> = {
  refusal: "The AI declined this brief. Check that the brief and notes are about the school project, remove anything unrelated, and try again.",
  max_tokens: "The answer was too long. Shorten the brief or the testing checklist, or split the project, and try again.",
  invalid_output: "The AI's answer did not have the expected shape, even after one fix. Retry: it usually works the second time.",
  timeout: "The step took longer than the time limit. Retry; if it keeps happening, shorten the brief.",
  rate_limited: "The AI service is limiting requests for this account. Wait a minute, then retry.",
  overloaded: "The AI service is busy. Wait a minute, then retry.",
  auth: "The server's API key was rejected. The site owner needs to check ANTHROPIC_API_KEY in the server's environment.",
  api: "The AI service returned an error. Retry in a moment.",
  bad_request: "Some input was invalid. Check the form fields and try again.",
  too_large: "The input is too large. Shorten the brief, the checklist or the notes.",
  internal: "Something went wrong on the server. Retry; if it keeps happening, check the server logs.",
  network: "The connection was lost. Check your internet connection, then retry.",
  http: "The server did not answer normally, for example because the request ran past its time limit. Retry in a moment.",
};

export function adviceFor(kind: string): string {
  return ADVICE[kind] ?? "Retry in a moment.";
}
