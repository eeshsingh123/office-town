import { FileText, MessageSquare } from "lucide-react";
import { Avatar } from "../../ui/Avatar.tsx";
import { type GuideNote, type GuideStep, guideParts } from "../../ui/Guide.tsx";

const BLUE = "#3A6EA5";
const GREEN = "#5E8C61";
const SAND = "#B08850";

// Shown beside one drawn example of the whole way, so the steps need no pictures of their own.
export const CHIEF_STEPS: GuideNote[] = [
  {
    title: "You give one goal",
    text: "Best for a goal that needs more than one department.",
  },
  {
    title: "The chief makes a plan",
    text: "One part per department, and which part waits for which. Nothing starts until you approve it.",
  },
  {
    title: "Departments do their parts",
    text: "Each lead shares the part among its people. Parts that don't wait run at the same time.",
  },
  {
    title: "You review the result",
    text: "The goal comes back to you with every part's result.",
  },
];

export const DEPARTMENT_STEPS: GuideStep[] = [
  {
    title: "You give a task",
    text: "Give it to the department from New task, Home, or the chief's plan.",
    picture: (
      <span className={guideParts.chip}>
        <MessageSquare size={12} aria-hidden />
        Build the pricing page
      </span>
    ),
  },
  {
    title: "The lead splits it",
    text: "The lead reads its instructions and gives each member a part that fits their role.",
    picture: <Avatar name="Lead" colour={BLUE} size={34} />,
  },
  {
    title: "Members do their parts",
    text: "Each member follows their own instructions and the team rules, on their own model.",
    picture: (
      <span className={guideParts.row}>
        <Avatar name="Writer" colour={SAND} size={28} />
        <Avatar name="Developer" colour={GREEN} size={28} />
        <Avatar name="Reviewer" colour={BLUE} size={28} />
      </span>
    ),
  },
  {
    title: "The lead hands it back",
    text: "The lead checks and joins the parts, then the task comes back to you to review.",
    picture: (
      <span className={guideParts.chip}>
        <FileText size={12} aria-hidden />
        Result ready
      </span>
    ),
  },
];
