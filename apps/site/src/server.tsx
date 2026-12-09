import { renderToString } from "react-dom/server";
import { Footer, Header, Page } from "./Page.tsx";
import { Sprite } from "./parts/icons.tsx";

// Build time only: scripts/prerender.ts turns these into dist/index.html and dist/404.html.
export function renderPage(): string {
  return renderToString(<Page />);
}

export function renderNotFound(): string {
  return renderToString(
    <>
      <Sprite />
      <Header />
      <main className="lost">
        <div className="wrap">
          <span className="kick">
            <b>404</b>Not found
          </span>
          <h1>This room is empty.</h1>
          <p className="lede">The page you asked for isn't here. The rest of the office is.</p>
          <a className="btn pri" href={import.meta.env.BASE_URL}>
            Back to Office Town
          </a>
        </div>
      </main>
      <Footer />
    </>,
  );
}
