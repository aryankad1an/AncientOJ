/** Pictures made small enough to send and to read, in the browser, before they are uploaded. */

export type Fit = {
  /** the bytes to come under, where the picture allows it */
  aim: number;
  /** the most pixels along the longer side */
  side: number;
};

/** The largest picture worth decoding: past this a phone's tab runs out of memory. */
export const LARGEST = 25 * 1024 * 1024;

/** The kinds a canvas can draw and write again. An SVG is drawn from its source, and a GIF would lose its motion. */
const REDRAWN = new Set(["image/png", "image/jpeg", "image/webp"]);

const QUALITIES = [0.85, 0.7];

type Encode = (w: number, h: number, quality: number) => Promise<Blob | null>;

/**
 * The first try that comes under `aim`: at the size it is to be shown at most,
 * then at less quality, then smaller. The smallest of them if none does.
 */
export async function squeeze(w: number, h: number, { aim, side }: Fit, encode: Encode): Promise<Blob | null> {
  let best: Blob | null = null;
  let scale = Math.min(1, side / Math.max(w, h));
  for (let step = 0; step < 6; step++, scale *= 0.75) {
    for (const quality of QUALITIES) {
      const made = await encode(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)), quality);
      if (!made) return best;
      if (!best || made.size < best.size) best = made;
      if (made.size <= aim) return made;
      // a PNG has no quality to give up, only size
      if (made.type === "image/png") break;
    }
  }
  return best;
}

/** Does it move? Drawing one of its frames would stop it. */
async function moves(file: File): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
  if (file.type === "image/webp") return (head[20] & 2) !== 0 && String.fromCharCode(...head.slice(12, 16)) === "VP8X";
  return file.type === "image/png" && new TextDecoder("latin1").decode(head).includes("acTL");
}

const written = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((done) => canvas.toBlob(done, type, quality));

/** Draws the picture at a size and writes it as WebP, or, in a browser that cannot, as a JPEG, or a PNG if it is see-through. */
function encoder(pic: ImageBitmap): Encode {
  const canvas = document.createElement("canvas");
  let webp = true;
  return async (w, h, quality) => {
    canvas.width = w;
    canvas.height = h;
    const ink = canvas.getContext("2d");
    if (!ink) return null;
    ink.imageSmoothingQuality = "high";
    ink.drawImage(pic, 0, 0, w, h);
    if (webp) {
      const made = await written(canvas, "image/webp", quality);
      if (made?.type === "image/webp") return made;
      webp = false;
    }
    const { data } = ink.getImageData(0, 0, w, h);
    let solid = true;
    for (let i = 3; solid && i < data.length; i += 4) solid = data[i] === 255;
    return written(canvas, solid ? "image/jpeg" : "image/png", quality);
  };
}

const ENDING: Record<string, string> = { "image/webp": ".webp", "image/jpeg": ".jpg", "image/png": ".png" };

/** The picture, made smaller where that is worth doing, and otherwise as it came. */
export async function shrink(file: File, fit: Fit): Promise<File> {
  if (!REDRAWN.has(file.type) || typeof createImageBitmap !== "function") return file;
  let pic: ImageBitmap | null = null;
  try {
    if (await moves(file)) return file;
    pic = await createImageBitmap(file);
    if (file.size <= fit.aim && Math.max(pic.width, pic.height) <= fit.side) return file;
    const made = await squeeze(pic.width, pic.height, fit, encoder(pic));
    if (!made || made.size >= file.size) return file;
    return new File([made], file.name.replace(/\.[^.]*$/, "") + (ENDING[made.type] ?? ""), { type: made.type });
  } catch {
    // one it cannot read goes on as it is, to be refused where the reason is known
    return file;
  } finally {
    pic?.close();
  }
}
