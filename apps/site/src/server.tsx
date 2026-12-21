import { renderToString } from "react-dom/server";
import { Footer, Header, Page } from "./Page.tsx";
import { Sprite, Use } from "./parts/icons.tsx";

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
          {/* An empty room, drawn as the Office floor draws one. */}
          <div className="room lost-room" aria-hidden="true">
            <div className="sign">
              <Use id="grip" className="grip" />
              <b>Not found</b>
            </div>
            <p className="sub">No task yet</p>
            <div className="pods">
              {[0, 1, 2].map((i) => (
                <span className="pod" key={i}>
                  <span className="plate" />
                </span>
              ))}
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </>,
  );
}
