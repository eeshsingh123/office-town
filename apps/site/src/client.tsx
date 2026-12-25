import "@fontsource-variable/google-sans-flex";
import "@fontsource-variable/geist-mono";
import "../../desktop/src/styles/tokens.css";
import "./site.css";
import type { ComponentType } from "react";
import { hydrateRoot } from "react-dom/client";
import { enhance } from "./enhance.ts";
import { AgentShow } from "./islands/AgentShow.tsx";
import { AutoShow } from "./islands/AutoShow.tsx";
import { BuilderShow } from "./islands/BuilderShow.tsx";
import { FeedShow } from "./islands/FeedShow.tsx";
import { HeroShow } from "./islands/HeroShow.tsx";
import { NeedsYouShow } from "./islands/NeedsYouShow.tsx";
import { OneJob } from "./islands/OneJob.tsx";
import { TeamTabs } from "./islands/TeamTabs.tsx";

// The page arrives as finished HTML. Only these pieces come alive, each in its own container.
const ISLANDS: Record<string, ComponentType> = {
  hero: HeroShow,
  job: OneJob,
  teams: TeamTabs,
  agent: AgentShow,
  feed: FeedShow,
  needs: NeedsYouShow,
  builder: BuilderShow,
  auto: AutoShow,
};

for (const el of document.querySelectorAll<HTMLElement>("[data-island]")) {
  const Island = ISLANDS[el.dataset.island ?? ""];
  if (Island) hydrateRoot(el, <Island />);
}

enhance();
