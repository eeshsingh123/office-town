import type { OutputRecord } from "@office-town/contract";
import { useEffect } from "react";
import { api } from "../../api/client.ts";
import { shell } from "../../shell.ts";
import { viewKindOf } from "./kinds.ts";

// The width a page is laid out at (page-picture.ts), so a full-width feed tile on a scaled screen
// shrinks the picture rather than stretching it.
export const PICTURE_WIDTH = 1280;
// Pictures were once taken this wide; a stretched one looks soft, so it is taken again.
const OLD_WIDTH = 480;

export const toBlob = (png: Uint8Array) => new Blob([png as BlobPart], { type: "image/png" });

export const pictureIsCurrent = ({ picturedAt, updatedAt }: OutputRecord) =>
  picturedAt !== undefined && picturedAt >= updatedAt;

// Each version once per launch: a stopped site must not be tried at every look.
const asked = new Set<string>();

async function takePicture(output: OutputRecord): Promise<void> {
  const { target, taskId } = output;
  const { url } =
    target.kind === "site" ? target : await api.preview(taskId, { path: target.path });
  const png = await shell?.pictureOfPage(url, PICTURE_WIDTH);
  if (png !== undefined) await api.savePicture(output.id, toBlob(png));
}

// An older, smaller picture of a page is taken again once, when it is first shown.
export function sharpen(output: OutputRecord, image: HTMLImageElement): void {
  const kind = viewKindOf(output.target);
  const version = `${output.id}:${output.updatedAt}:sharp`;
  if (shell === undefined || (kind !== "page" && kind !== "site")) return;
  if (image.naturalWidth > OLD_WIDTH || asked.has(version)) return;
  asked.add(version);
  takePicture(output).catch(() => {
    // The smaller picture stays.
  });
}

// A card shows the page as soon as it appears, with no need to open it first.
export function usePagePicture(output: OutputRecord): void {
  useEffect(() => {
    const kind = viewKindOf(output.target);
    const version = `${output.id}:${output.updatedAt}`;
    if (shell === undefined || (kind !== "page" && kind !== "site")) return;
    if (pictureIsCurrent(output) || asked.has(version)) return;
    asked.add(version);
    takePicture(output).catch(() => {
      // The card keeps the kind's icon, and opening the page takes the picture.
    });
  }, [output]);
}
