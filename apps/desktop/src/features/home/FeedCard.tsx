import type { FeedPost } from "@office-town/contract";
import { useMemo } from "react";
import { navigate, useApp } from "../../store/app-store.ts";
import card from "../../ui/Card.module.css";
import { Card } from "../../ui/Card.tsx";
import { ago } from "../../ui/format.ts";
import feed from "../feed/Feed.module.css";
import { POST_KINDS, useAuthor } from "../feed/FeedItem.tsx";
import { isShown, newestFirst } from "../feed/feed.ts";
import { Exchange } from "../requests/Exchange.tsx";
import styles from "./Home.module.css";

const SHOWN = 4;

function Post({ post, now }: { post: FeedPost; now: number }) {
  const author = useAuthor(post);
  const answered = post.kind === "needs-you" && post.state !== "open";
  const kind = POST_KINDS[post.kind];
  const [first] = post.exchange ?? [];
  return (
    <li className={`${card.row} ${styles.post}`}>
      <span className={styles.postHead}>
        {answered ? (
          <span className={feed.answered}>Answered</span>
        ) : (
          <span className={`${feed.kind} ${kind.tone ?? ""}`}>{kind.label}</span>
        )}
        <span className={card.rowLine}>
          {author.name} · {ago(post.createdAt, now)}
        </span>
      </span>
      <button
        type="button"
        className={styles.postTitle}
        onClick={() =>
          post.taskId === undefined
            ? navigate({ name: "feed" })
            : navigate({ name: "task", taskId: post.taskId })
        }
      >
        {post.title}
      </button>
      {first === undefined ? null : <Exchange lines={[first]} size="compact" />}
    </li>
  );
}

// Home: the newest posts, as read at launch and since; the rest are in Feed.
export function FeedCard({ now }: { now: number }) {
  const all = useApp((state) => state.feed);
  const posts = useMemo(
    () => Object.values(all).filter(isShown).sort(newestFirst).slice(0, SHOWN),
    [all],
  );
  if (posts.length === 0) return null;
  return (
    <Card
      id="home-feed-title"
      title="Latest in Feed"
      link={{ label: "Open Feed", open: () => navigate({ name: "feed" }) }}
    >
      <ul className={card.rows}>
        {posts.map((post) => (
          <Post key={post.id} post={post} now={now} />
        ))}
      </ul>
    </Card>
  );
}
