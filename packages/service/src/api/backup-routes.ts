import type { DailyBackups } from "../store/daily-backups.ts";
import type { Route } from "./routes.ts";

export function backupRoutes(backups: DailyBackups): Route[] {
  return [
    {
      method: "GET",
      path: "/backups",
      reply: () => ({ status: 200, json: backups.list() }),
    },
    {
      method: "POST",
      path: "/backups",
      reply: async () => {
        await backups.now();
        return { status: 201, json: backups.list() };
      },
    },
    {
      method: "POST",
      path: "/backups/:name/restore",
      // The core ends after this reply, and the app starts it again on the copy.
      reply: async ({ param }) => {
        await backups.restore(param("name"));
        return { status: 204 };
      },
    },
  ];
}
