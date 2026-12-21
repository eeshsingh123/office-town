import type { ImproveKind, ImproveTextReply, ImproveTextRequest } from "@office-town/contract";
import { z } from "zod";
import type { TeamContext } from "../team/members.ts";
import { type StepNames, stepsAsk } from "./progress.ts";
import { askForJson } from "./run.ts";
import { asked, writtenReplyShape } from "./written.ts";

// What each kind of text is for and how it is laid out. A new field is one entry here (D-162).
const KINDS: Record<ImproveKind, { what: string; shape: string }> = {
  describe: {
    what: "a description the user gives a drafter, which writes a team of AI agents, a chief or an automation from it",
    shape: "Plain sentences, no headings.",
  },
  instructions: {
    what: "standing instructions an AI agent reads before every task it is given",
    shape:
      "Markdown: short headings and bullets only where they help; a short text stays a paragraph.",
  },
  rules: {
    what: "rules AI agents follow on every task, such as a team's rules or a chief's planning rules",
    shape: "One rule per line, plain text: no bullets, numbers or headings.",
  },
  task: {
    what: "a task the user gives AI agents to carry out",
    shape:
      "Markdown: short headings and bullets only where they help; a short text stays a paragraph.",
  },
};

const STEPS: readonly StepNames[] = [
  { todo: "Read your text", now: "Reading your text", done: "Read your text" },
  { todo: "Make it clearer", now: "Making it clearer", done: "Made it clearer" },
  { todo: "Note what is unclear", now: "Noting what is unclear", done: "Noted what is unclear" },
];

const writtenSchema = z.object({
  questions: writtenReplyShape.questions,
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

Rewrite it so it is clear, complete and easy to follow. ${stepsAsk(STEPS)} The JSON object:
{"questions":[{"question":"...","options":["..."]}],"text":"..."}

- Keep the user's meaning and every fact, name, number and constraint they gave.
- Never invent requirements, names, numbers, tools or steps the user did not give.
- ${kind.shape}
- Write in the same language as the text, in plain words.
- Anything unclear that would change the text goes in questions, at most 3, each with up to 4 short options; never guess it. No questions when nothing is unclear.

The text:
"""
${request.text}
"""${answers}`;
  const written = await askForJson(context, request.drafter, prompt, writtenSchema, [], [], {
    draftId: request.draftId,
    steps: STEPS,
  });
  const { questions } = asked({ questions: written.questions, suggestions: [] });
  return { text: written.text.trim(), questions };
}
