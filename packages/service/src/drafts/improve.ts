import type { ImproveKind, ImproveTextReply, ImproveTextRequest } from "@office-town/contract";
import { z } from "zod";
import type { TeamContext } from "../team/members.ts";
import { type StepNames, stepsAsk } from "./progress.ts";
import { askForJson } from "./run.ts";
import { asked, writtenReplyShape } from "./written.ts";

// What each kind of text is for and how it is laid out. A new field is one entry here (D-162).
const MARKDOWN =
  "Markdown: a short opening line, then ## headings for its parts and short bullets under them, **bold** only for what must not be missed. A text of a few lines stays a short paragraph or list, with no headings.";
const KINDS: Record<ImproveKind, { what: string; shape: string }> = {
  describe: {
    what: "a description the user gives a drafter, which sets up a team of AI agents, a chief or an automation from it",
    shape: MARKDOWN,
  },
  instructions: {
    what: "standing instructions an AI agent reads before every task it is given",
    shape: MARKDOWN,
  },
  rules: {
    what: "rules AI agents follow on every task, such as a team's rules or a chief's planning rules",
    shape: "One rule per line, plain text: no bullets, numbers or headings.",
  },
  task: {
    what: "a task the user gives AI agents to carry out",
    shape: MARKDOWN,
  },
};

const STEPS: readonly StepNames[] = [
  { todo: "Read your text", now: "Reading your text", done: "Read your text" },
  { todo: "Make it clearer", now: "Making it clearer", done: "Made it clearer" },
  { todo: "Note what is unclear", now: "Noting what is unclear", done: "Noted what is unclear" },
];

const writtenSchema = z.object({
  questions: writtenReplyShape.questions,
  added: z.array(z.string()).default([]),
  text: z.string(),
});

// The user's text made clearer: a suggestion they take or leave, never a change on its own.
export async function improveText(
  context: TeamContext,
  request: ImproveTextRequest,
): Promise<ImproveTextReply> {
  const kind = KINDS[request.kind];
  const about = request.context === undefined ? "" : `\nWhat it belongs to: ${request.context}`;
  const answers =
    request.answers === undefined || request.answers.length === 0
      ? ""
      : `\n\nThe user answered your questions; work the answers in:\n${request.answers.join("\n")}`;
  const prompt = `You help a user of Office Town, an app where teams of AI agents work for them, write clearer text. The text below is ${kind.what}.${about}

Rewrite it so a capable reader can act on it without coming back with questions: clear, complete, well structured and to the point. ${stepsAsk(STEPS)} The JSON object:
{"questions":[{"question":"...","options":["..."]}],"added":["..."],"text":"..."}

- Keep the user's meaning and every fact, name, number and constraint they gave.
- Add what a strong version needs and the user left out, such as a role, a step, a limit or how the result is checked. List each addition in added, in a few words ("a bug report format"). [] when you added nothing.
- Never make up facts only the user knows, such as names, numbers, tools, budgets or deadlines: ask about them in questions.
- ${kind.shape}
- Write in the same language as the text, in plain, direct words. No filler, no restating the obvious.
- Anything unclear that would change the text goes in questions, at most 3, each with up to 4 short options. No questions when nothing is unclear.

The text:
"""
${request.text}
"""${answers}`;
  const written = await askForJson(context, request.drafter, prompt, writtenSchema, [], [], {
    draftId: request.draftId,
    steps: STEPS,
  });
  const { questions } = asked({ questions: written.questions, suggestions: [] });
  const added = written.added
    .map((one) => one.trim())
    .filter((one) => one !== "")
    .slice(0, 6);
  return { text: written.text.trim(), questions, added };
}
