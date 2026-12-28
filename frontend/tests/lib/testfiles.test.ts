/** The zip that several tests are downloaded as. */
import { crc32 } from "node:zlib";
import { afterEach, expect, it, vi } from "vitest";
import { test as newTest } from "@/lib/labs";
import { zipTests, type TestBuild } from "@/lib/projects";

afterEach(() => vi.unstubAllGlobals());

const read = (blob: Blob) =>
  new Promise<Buffer>((done) => {
    const r = new FileReader();
    r.onload = () => done(Buffer.from(r.result as ArrayBuffer));
    r.readAsArrayBuffer(blob);
  });

/** Every file in a zip, found from the index at its end as an unzipper does. */
async function unzip(blob: Blob) {
  const b = await read(blob);
  const end = b.length - 22;
  expect(b.readUInt32LE(end)).toBe(0x06054b50);
  const files: Record<string, string> = {};
  let at = b.readUInt32LE(end + 16);
  for (let i = 0; i < b.readUInt16LE(end + 10); i++) {
    const [crc, size, name, head] = [b.readUInt32LE(at + 16), b.readUInt32LE(at + 24), b.readUInt16LE(at + 28), b.readUInt32LE(at + 42)];
    expect(b.readUInt32LE(head)).toBe(0x04034b50);
    const from = head + 30 + b.readUInt16LE(head + 26);
    const data = b.subarray(from, from + size);
    expect(crc32(data)).toBe(crc);
    files[b.toString("utf8", at + 46, at + 46 + name)] = data.toString();
    at += 46 + name;
  }
  expect(at).toBe(end);
  return files;
}

const built = (id: string, more: Partial<TestBuild> = {}): TestBuild => ({
  id, stale: false, staleValid: false, staleVerdict: false, input: "", inputBytes: 0, answer: "9\n", answerBytes: 2, output: "9\n", outputBytes: 2,
  valid: true, fault: null, verdict: "AC", message: null, ms: 1, memoryKb: 1, ...more,
});

it("holds each test's files whole, and says which tests are short of one", async () => {
  const long = "7 ".repeat(5000);
  const get = vi.fn<(url: string) => Promise<Response>>(async () => new Response(long));
  vi.stubGlobal("fetch", get);
  const { zip, short } = await zipTests("p", [
    { name: "S1", test: newTest({ id: "a", input: "é 3\n", answer: "custom", expected: "4\n" }), build: undefined },
    // the page has only the start of this one
    { name: "T1", test: newTest({ id: "b", origin: "script" }), build: built("b", { input: "7 7", inputBytes: long.length }) },
    // its answer is from before a change
    { name: "T2", test: newTest({ id: "c", input: "5" }), build: built("c", { stale: true }) },
    { name: "T3", test: newTest({ id: "d", origin: "script" }), build: undefined },
    // Labs has the file of a later run, not the rest of this start
    { name: "T4", test: newTest({ id: "e", origin: "script" }), build: built("e", { kept: true, input: "7 7", inputBytes: long.length }) },
  ]);
  expect(await unzip(zip!)).toEqual({ "S1.in": "é 3\n", "S1.out": "4\n", "T1.in": long, "T1.out": "9\n", "T2.in": "5", "T4.out": "9\n" });
  expect(short).toEqual(["T2", "T3", "T4"]);
  expect(get.mock.calls).toEqual([["/api/labs/projects/p/build/b/input"]]);
});

it("gives no zip that is missing a file the service would not hand over", async () => {
  vi.stubGlobal("fetch", async () => new Response("", { status: 502 }));
  const test = newTest({ id: "b", origin: "script" });
  await expect(zipTests("p", [{ name: "T1", test, build: built("b", { inputBytes: 900 }) }])).rejects.toThrow("T1 could not be read");
});
