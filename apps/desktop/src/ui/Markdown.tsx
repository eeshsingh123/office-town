import { Children, createContext, Fragment, memo, type ReactNode, useContext } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import styles from "./Markdown.module.css";
import { markdownPieces } from "./markdown-pieces.ts";

// What opens a file named in the text, or nothing when it is not one the app can show.
export type FileOpener = (text: string) => (() => void) | undefined;
export const OpensFiles = createContext<FileOpener>(() => undefined);

function Code({ node: _, children, ...props }: { node?: unknown; children?: ReactNode }) {
  const opens = useContext(OpensFiles);
  const open = typeof children === "string" ? opens(children) : undefined;
  if (open === undefined) return <code {...props}>{children}</code>;
  return (
    <button type="button" className={styles.file} onClick={open}>
      <code>{children}</code>
    </button>
  );
}

// Links leave the app for the user's browser; the shell refuses to navigate the window itself.
const components: Components = {
  a: ({ node: _, ...props }) => <a {...props} target="_blank" rel="noreferrer" />,
  code: Code,
};

const plugins = [remarkGfm];

type RenderText = (text: string) => ReactNode;

// Plain words go through `renderText`, such as to show tags, in bold and headings and tables too;
// code is left as written.
function withText(render: RenderText): Components {
  const each = (children: ReactNode) =>
    Children.map(children, (child) => (typeof child === "string" ? render(child) : child));
  const tags = ["p", "li", "strong", "em", "del", "td", "th", "h1", "h2", "h3", "h4"] as const;
  return {
    ...components,
    ...Object.fromEntries(
      tags.map((Tag) => [
        Tag,
        ({ node: _, children, ...props }: { node?: unknown; children?: ReactNode }) => (
          <Tag {...props}>{each(children)}</Tag>
        ),
      ]),
    ),
  };
}

// Agent text is rendered as markdown, never as raw HTML (D-37).
export const Markdown = memo(function Markdown({
  text,
  renderText,
}: {
  text: string;
  renderText?: RenderText | undefined;
}) {
  return (
    <div className={styles.markdown}>
      <ReactMarkdown
        remarkPlugins={plugins}
        components={renderText === undefined ? components : withText(renderText)}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
});

const Piece = memo(function Piece({ text }: { text: string }) {
  return (
    <ReactMarkdown remarkPlugins={plugins} components={components}>
      {text}
    </ReactMarkdown>
  );
});

// Text still being written, read a piece at a time so each update reads only the piece that
// changed. The line breaks between pieces are the ones the whole text puts between its blocks.
export function StreamedMarkdown({ text }: { text: string }) {
  return (
    <div className={styles.markdown}>
      {markdownPieces(text).map((piece, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a piece's place is its identity
        <Fragment key={index}>
          {index === 0 ? null : "\n"}
          <Piece text={piece} />
        </Fragment>
      ))}
    </div>
  );
}
