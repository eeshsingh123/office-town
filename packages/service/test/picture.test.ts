import jpeg from "jpeg-js";
import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import { shrink } from "../src/feed/picture.ts";

// Making and shrinking two 3000 x 2000 pictures takes seconds of CPU, so it has a test of its own
// with room for a busy machine, and blocks no server another test talks to.
const SLOW_MS = 60_000;

const picture = (busy: boolean) => {
  const png = new PNG({ width: 3000, height: 2000 });
  for (let i = 0; i < png.data.length; i++) png.data[i] = busy ? (i * 7919) % 251 : 200;
  return PNG.sync.write(png);
};

describe("feed picture", () => {
  it(
    "keeps a picture small: scaled to fit, as JPEG for a busy one and PNG for a flat one",
    () => {
      const busy = shrink(picture(true), "image/png");
      expect(busy.type).toBe("image/jpeg");
      expect(jpeg.decode(busy.bytes).width).toBe(1400);
      const flat = shrink(picture(false), "image/png");
      expect(flat.type).toBe("image/png");
      expect(PNG.sync.read(Buffer.from(flat.bytes)).width).toBe(1400);
    },
    SLOW_MS,
  );
});
