/** Files put together in one zip, each as it is: what is in them is saved once and thrown away, so nothing is squeezed. */

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n;
});

const crc32 = (bytes: Uint8Array) => {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return ~c >>> 0;
};

/** Numbers one after another, little-endian, each written as `[value, bytes]`. */
const fields = (...list: [number, 2 | 4][]) => {
  const out = new DataView(new ArrayBuffer(list.reduce((n, [, size]) => n + size, 0)));
  let at = 0;
  for (const [value, size] of list) {
    if (size === 2) out.setUint16(at, value, true);
    else out.setUint32(at, value, true);
    at += size;
  }
  return out.buffer;
};

/** Every size and place in a zip is four bytes long. */
const MOST = 0xffffffff;

/** A zip, built file by file, so that each may be read as it is needed and let go. */
export class Zip {
  private body: BlobPart[] = [];
  private index: BlobPart[] = [];
  private bytes = 0;
  private indexBytes = 0;
  private count = 0;
  private when: [number, 2][];

  constructor(now = new Date()) {
    this.when = [
      [(now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), 2],
      [((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate(), 2],
    ];
  }

  add(name: string, text: string) {
    const path = new TextEncoder().encode(name);
    const data = new TextEncoder().encode(text);
    if (this.bytes + data.length > MOST) throw new Error("These files are too large for one zip. Select fewer tests.");
    // version 2.0, names in UTF-8, stored as it is
    const about: [number, 2 | 4][] = [
      [20, 2], [0x0800, 2], [0, 2], ...this.when, [crc32(data), 4], [data.length, 4], [data.length, 4], [path.length, 2], [0, 2],
    ];
    const head = fields([0x04034b50, 4], ...about);
    const entry = fields([0x02014b50, 4], [20, 2], ...about, [0, 2], [0, 2], [0, 2], [0, 4], [this.bytes, 4]);
    // a Blob may be kept on disk, where the bytes would all stay in memory
    this.body.push(head, path, new Blob([data]));
    this.index.push(entry, path);
    this.bytes += head.byteLength + path.length + data.length;
    this.indexBytes += entry.byteLength + path.length;
    this.count++;
  }

  blob() {
    const end = fields(
      [0x06054b50, 4], [0, 2], [0, 2], [this.count, 2], [this.count, 2], [this.indexBytes, 4], [this.bytes, 4], [0, 2],
    );
    return new Blob([...this.body, ...this.index, end], { type: "application/zip" });
  }
}
