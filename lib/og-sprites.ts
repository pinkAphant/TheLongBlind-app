import { readFileSync } from "node:fs";
import { join } from "node:path";
import { inflateSync, deflateSync } from "node:zlib";
import type { SpriteSlice } from "./sprites";

interface DecodedRgbaSheet {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8Array;
}

const sheetCache = new Map<string, DecodedRgbaSheet>();
const cropUriCache = new Map<string, string>();

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePngToRgba(buf: Buffer): DecodedRgbaSheet {
  let offset = 8; // skip PNG magic
  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 6;
  let palette: Uint8Array | null = null;
  let trns: Uint8Array | null = null;
  const idatChunks: Buffer[] = [];

  while (offset + 8 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString("ascii", offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (type === "IHDR") {
      width = buf.readUInt32BE(dataStart);
      height = buf.readUInt32BE(dataStart + 4);
      bitDepth = buf[dataStart + 8]!;
      colorType = buf[dataStart + 9]!;
    } else if (type === "PLTE") {
      palette = buf.subarray(dataStart, dataEnd);
    } else if (type === "tRNS") {
      trns = buf.subarray(dataStart, dataEnd);
    } else if (type === "IDAT") {
      idatChunks.push(buf.subarray(dataStart, dataEnd));
    } else if (type === "IEND") {
      break;
    }
    offset = dataEnd + 4;
  }

  if (bitDepth !== 8) {
    throw new Error(`Unsupported PNG bitDepth=${bitDepth}`);
  }

  const channels =
    colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 3 ? 1 : 4;
  const bpp = channels;
  const stride = width * bpp;
  const raw = inflateSync(Buffer.concat(idatChunks));
  const recon = new Uint8Array(width * height * bpp);

  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    const filter = raw[rowStart]!;
    const outRow = y * stride;
    const prevRow = (y - 1) * stride;

    for (let x = 0; x < stride; x++) {
      const byte = raw[rowStart + 1 + x]!;
      const left = x >= bpp ? recon[outRow + x - bpp]! : 0;
      const up = y > 0 ? recon[prevRow + x]! : 0;
      const upLeft = y > 0 && x >= bpp ? recon[prevRow + x - bpp]! : 0;

      let val = byte;
      if (filter === 1) val = (byte + left) & 0xff;
      else if (filter === 2) val = (byte + up) & 0xff;
      else if (filter === 3) val = (byte + ((left + up) >> 1)) & 0xff;
      else if (filter === 4) val = (byte + paethPredictor(left, up, upLeft)) & 0xff;

      recon[outRow + x] = val;
    }
  }

  const rgba = new Uint8Array(width * height * 4);
  if (colorType === 6) {
    rgba.set(recon);
  } else if (colorType === 2) {
    for (let i = 0, j = 0; i < recon.length; i += 3, j += 4) {
      rgba[j] = recon[i]!;
      rgba[j + 1] = recon[i + 1]!;
      rgba[j + 2] = recon[i + 2]!;
      rgba[j + 3] = 255;
    }
  } else if (colorType === 3 && palette) {
    for (let i = 0, j = 0; i < recon.length; i++, j += 4) {
      const idx = recon[i]!;
      rgba[j] = palette[idx * 3] ?? 0;
      rgba[j + 1] = palette[idx * 3 + 1] ?? 0;
      rgba[j + 2] = palette[idx * 3 + 2] ?? 0;
      rgba[j + 3] = trns && idx < trns.length ? trns[idx]! : 255;
    }
  }

  return { width, height, rgba };
}

function makeChunk(type: string, data: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 4, "ascii");
  Buffer.from(data.buffer, data.byteOffset, data.byteLength).copy(out, 8);
  const crc = crc32(out.subarray(4, 8 + data.length));
  out.writeUInt32BE(crc, 8 + data.length);
  return out;
}

function encodeRgbaPng(width: number, height: number, rgba: Uint8Array): Buffer {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8-bit
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const scanlines = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    const outRow = y * (stride + 1);
    scanlines[outRow] = 0; // filter None
    Buffer.from(
      rgba.buffer,
      rgba.byteOffset + y * stride,
      stride,
    ).copy(scanlines, outRow + 1);
  }
  const idat = deflateSync(scanlines, { level: 6 });

  return Buffer.concat([
    sig,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", idat),
    makeChunk("IEND", new Uint8Array(0)),
  ]);
}

function loadSheetRgba(fileName: string): DecodedRgbaSheet {
  const hit = sheetCache.get(fileName);
  if (hit) return hit;

  const publicPath = join(process.cwd(), "public", "sprites", fileName);
  const buf = readFileSync(publicPath);
  const decoded = decodePngToRgba(buf);
  sheetCache.set(fileName, decoded);
  return decoded;
}

/**
 * Crops a single sprite cell from `public/sprites/<sheet>.png` and nearest-neighbor
 * integer-upscales (`scale`x) into a crisp base64 `data:image/png;base64,...` URI
 * so Satori (`next/og` `ImageResponse`) renders pixel-sharp Balatro cards with zero blur.
 */
export function cropSpriteDataUri(slice: SpriteSlice, scale = 2): string {
  const cacheKey = `${slice.sheet.fileName}:${slice.col}:${slice.row}:${scale}`;
  const cached = cropUriCache.get(cacheKey);
  if (cached) return cached;

  const sheet = loadSheetRgba(slice.sheet.fileName);
  const cw = slice.sheet.cellWidth;
  const ch = slice.sheet.cellHeight;
  const srcX0 = Math.min(Math.max(0, slice.col * cw), Math.max(0, sheet.width - cw));
  const srcY0 = Math.min(Math.max(0, slice.row * ch), Math.max(0, sheet.height - ch));

  const outW = cw * scale;
  const outH = ch * scale;
  const outRgba = new Uint8Array(outW * outH * 4);

  for (let y = 0; y < outH; y++) {
    const sy = srcY0 + Math.floor(y / scale);
    for (let x = 0; x < outW; x++) {
      const sx = srcX0 + Math.floor(x / scale);
      const srcIdx = (sy * sheet.width + sx) * 4;
      const dstIdx = (y * outW + x) * 4;
      outRgba[dstIdx] = sheet.rgba[srcIdx]!;
      outRgba[dstIdx + 1] = sheet.rgba[srcIdx + 1]!;
      outRgba[dstIdx + 2] = sheet.rgba[srcIdx + 2]!;
      outRgba[dstIdx + 3] = sheet.rgba[srcIdx + 3]!;
    }
  }

  const png = encodeRgbaPng(outW, outH, outRgba);
  const uri = `data:image/png;base64,${png.toString("base64")}`;
  cropUriCache.set(cacheKey, uri);
  return uri;
}
