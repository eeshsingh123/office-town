// What an app watch can look for, per app (D-144). A suggestion fills the Look for box and the
// user adds the details. Any app not listed gets the general ones.
export interface LookFor {
  // What one thing found is called, and many.
  noun: readonly [string, string];
  suggestions: readonly { label: string; text: string }[];
}

const GENERAL: LookFor = {
  noun: ["item", "items"],
  suggestions: [
    { label: "New items", text: "New items" },
    { label: "Items that mention me", text: "New items that mention me" },
    { label: "Items with a word", text: "New items that mention " },
  ],
};

const EMAIL: LookFor = {
  noun: ["email", "emails"],
  suggestions: [
    { label: "Emails from a person", text: "New emails from " },
    { label: "Emails with a label", text: "New emails with the label " },
    { label: "Emails with an attachment", text: "New emails with an attachment" },
    { label: "Unread emails that mention me", text: "Unread emails that mention me" },
  ],
};

const ISSUES: LookFor = {
  noun: ["issue", "issues"],
  suggestions: [
    { label: "Issues assigned to me", text: "New issues assigned to me" },
    { label: "Issues with a label", text: "New issues with the label " },
    { label: "Issues in a project", text: "New issues in the project " },
    { label: "Comments that mention me", text: "New comments that mention me" },
  ],
};

// By the app's key, as Connectors groups it.
const APPS: Record<string, LookFor> = {
  gmail: EMAIL,
  outlook: EMAIL,
  microsoftoutlook: EMAIL,
  slack: {
    noun: ["message", "messages"],
    suggestions: [
      { label: "Messages that mention me", text: "New messages that mention me" },
      { label: "Messages in a channel", text: "New messages in #" },
      { label: "Direct messages", text: "New direct messages to me" },
      { label: "Messages with a word", text: "New messages that mention " },
    ],
  },
  googlecalendar: {
    noun: ["event", "events"],
    suggestions: [
      { label: "New invitations", text: "New meeting invitations" },
      { label: "Changed or cancelled events", text: "Events that were moved or cancelled" },
      { label: "Events with a person", text: "New events with " },
    ],
  },
  googledrive: {
    noun: ["file", "files"],
    suggestions: [
      { label: "Files shared with me", text: "New files shared with me" },
      { label: "Files in a folder", text: "New files in the folder " },
      { label: "Comments that mention me", text: "New comments that mention me" },
    ],
  },
  notion: {
    noun: ["page", "pages"],
    suggestions: [
      { label: "Pages in a database", text: "New pages in the database " },
      { label: "Pages that mention me", text: "New pages or comments that mention me" },
      { label: "Changed pages", text: "Pages changed in " },
    ],
  },
  linear: ISSUES,
  atlassian: ISSUES,
  jira: ISSUES,
  intercom: {
    noun: ["conversation", "conversations"],
    suggestions: [
      { label: "New conversations", text: "New conversations" },
      { label: "Unassigned conversations", text: "New conversations no one is assigned to" },
      { label: "Conversations with a tag", text: "New conversations with the tag " },
    ],
  },
  stripe: {
    noun: ["payment", "payments"],
    suggestions: [
      { label: "Failed payments", text: "New failed payments" },
      { label: "New customers", text: "New customers" },
      { label: "Disputes", text: "New disputes" },
      { label: "Large payments", text: "New payments over " },
    ],
  },
  airtable: {
    noun: ["record", "records"],
    suggestions: [
      { label: "Records in a table", text: "New records in the table " },
      { label: "Changed records", text: "Records changed in " },
    ],
  },
};

export const lookForOf = (appKey: string | undefined): LookFor =>
  (appKey === undefined ? undefined : APPS[appKey]) ?? GENERAL;

export const countText = (appKey: string | undefined, count: number): string => {
  const [one, many] = lookForOf(appKey).noun;
  return count === 1 ? `1 ${one}` : `${count} ${many}`;
};
