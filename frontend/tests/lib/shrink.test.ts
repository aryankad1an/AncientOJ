import { describe, expect, it, vi } from "vitest";
import { shrink, squeeze } from "@/lib/shrink";

/** An encoder whose files weigh so many bytes a pixel, and the tries it was asked for. */
function scale(perPixel: number, type = "image/webp") {
  const tries: string[] = [];
  const encode = async (w: number, h: number, q: number) => {
    tries.push(`${w}x${h}@${q}`);
    return { type, size: Math.round(w * h * perPixel * q) } as Blob;
  };
  return { tries, encode };
}

describe("squeeze", () => {
  it("brings the longer side in first, and stops at the first that fits", async () => {
    const { tries, encode } = scale(0.1);
    const made = await squeeze(4000, 3000, { aim: 200_000, side: 1600 }, encode);
    expect(tries).toEqual(["1600x1200@0.85"]);
    expect(made!.size).toBeLessThanOrEqual(200_000);
  });

  it("gives up quality, then size, and never enlarges", async () => {
    const { tries, encode } = scale(1);
    await squeeze(1000, 500, { aim: 250_000, side: 1600 }, encode);
    expect(tries).toEqual(["1000x500@0.85", "1000x500@0.7", "750x375@0.85"]);
  });

  it("only makes a PNG smaller, as it has no quality to give up, and answers the least where none fits", async () => {
    const { tries, encode } = scale(100, "image/png");
    const made = await squeeze(100, 1, { aim: 1, side: 1600 }, encode);
    expect(tries.map((t) => t.split("@")[0])).toEqual(["100x1", "75x1", "56x1", "42x1", "32x1", "24x1"]);
    expect(made!.size).toBe(Math.round(24 * 100 * 0.85));
  });
});

describe("shrink", () => {
  it("leaves a picture that moves, and one that already fits, as it came", async () => {
    const decode = vi.fn(async () => ({ width: 10, height: 10, close: () => {} }));
    vi.stubGlobal("createImageBitmap", decode);
    const fit = { aim: 100, side: 100 };
    const moving = new File(["\x89PNG....acTL", "x".repeat(200)], "a.png", { type: "image/png" });
    expect(await shrink(moving, fit)).toBe(moving);
    const gif = new File(["x".repeat(200)], "a.gif", { type: "image/gif" });
    expect(await shrink(gif, fit)).toBe(gif);
    expect(decode).not.toHaveBeenCalled();
    const small = new File(["x"], "b.png", { type: "image/png" });
    expect(await shrink(small, fit)).toBe(small);
    expect(decode).toHaveBeenCalledOnce();
    // an animated WebP says so in the flags of its header
    const webp = (flags: number) => new File([new Uint8Array([...new TextEncoder().encode("RIFF....WEBPVP8X...."), flags, ...Array(200).fill(0)])],
      "a.webp", { type: "image/webp" });
    const animated = webp(2);
    expect(await shrink(animated, fit)).toBe(animated);
    expect(decode).toHaveBeenCalledOnce();
    await shrink(webp(0), fit);
    expect(decode).toHaveBeenCalledTimes(2);
  });

  it("lets one the browser cannot read go as it came, to be refused with a reason", async () => {
    vi.stubGlobal("createImageBitmap", async () => { throw new Error("not a picture"); });
    const broken = new File(["x".repeat(200)], "a.png", { type: "image/png" });
    expect(await shrink(broken, { aim: 1, side: 100 })).toBe(broken);
  });

  it.each([[255, "a.b.jpg", "image/jpeg"], [254, "a.b.png", "image/png"]])(
    "keeps what is see-through where the browser writes no WebP: alpha %i", async (alpha, name, type) => {
      const close = vi.fn();
      vi.stubGlobal("createImageBitmap", async () => ({ width: 2, height: 1, close }));
      vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
        drawImage() {}, getImageData: () => ({ data: [0, 0, 0, 255, 0, 0, 0, alpha] }),
      } as unknown as RenderingContext);
      // Safari answers a PNG when asked for a WebP
      vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done, asked) =>
        done(new Blob(["x"], { type: asked === "image/webp" ? "image/png" : asked })));
      const made = await shrink(new File(["x".repeat(200)], "a.b.webp", { type: "image/png" }), { aim: 10, side: 100 });
      expect([made.name, made.type]).toEqual([name, type]);
      expect(close).toHaveBeenCalledOnce();
    });
});
