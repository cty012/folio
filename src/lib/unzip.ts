// Reads files out of a zip archive, in the browser or in Node, for importing Word documents.

const u16 = (bytes: Uint8Array, at: number) => bytes[at] | (bytes[at + 1] << 8);
const u32 = (bytes: Uint8Array, at: number) => (bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24)) >>> 0;

async function inflateRaw(data: Uint8Array) {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The named files of a zip archive, decompressed. Throws on anything that is not a readable zip. */
export async function unzip(bytes: Uint8Array, wanted: (name: string) => boolean): Promise<Map<string, Uint8Array>> {
  let end = -1;
  for (let at = bytes.length - 22; at >= Math.max(0, bytes.length - 65_557); at--) if (u32(bytes, at) === 0x06054b50) { end = at; break; }
  if (end < 0) throw new Error("This file is not a Word document (.docx).");
  const files = new Map<string, Uint8Array>();
  let at = u32(bytes, end + 16);
  for (let index = 0, count = u16(bytes, end + 10); index < count; index++) {
    if (u32(bytes, at) !== 0x02014b50) throw new Error("The Word document is damaged.");
    const method = u16(bytes, at + 10), size = u32(bytes, at + 20), nameLength = u16(bytes, at + 28);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    const local = u32(bytes, at + 42);
    at += 46 + nameLength + u16(bytes, at + 30) + u16(bytes, at + 32);
    if (!wanted(name)) continue;
    const start = local + 30 + u16(bytes, local + 26) + u16(bytes, local + 28), data = bytes.subarray(start, start + size);
    if (method === 0) files.set(name, data.slice());
    else if (method === 8) files.set(name, await inflateRaw(data));
    else throw new Error("The Word document uses an unsupported compression method.");
  }
  return files;
}
