import { Children, Fragment, memo, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import styles from "./Markdown.module.css";
import { markdownPieces } from "./markdown-pieces.ts";

// Links leave the app for the user's browser; the shell refuses to navigate the window itself.
const components: Components = {
  a: ({ node: _, ...props }) => <a {...props} target="_blank" rel="noreferrer" />,
};

const plugins = [remarkGfm];

type RenderText = (text: string) => ReactNode;

// Plain words in paragraphs and list items go through `renderText`, such as to show app tags;
// code is left as written.
function withText(render: RenderText): Components {
  const each = (children: ReactNode) =>
    Children.map(children, (child) => (typeof child === "string" ? render(child) : child));
  return {
    ...components,
    p: ({ node: _, children, ...props }) => <p {...props}>{each(children)}</p>,
    li: ({ node: _, children, ...props }) => <li {...props}>{each(children)}</li>,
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
