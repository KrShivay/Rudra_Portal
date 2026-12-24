import { randomInt } from "node:crypto";
import { deflateSync } from "node:zlib";

const WIDTH = 160;
const HEIGHT = 52;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// 5x7 bitmap font for digits 0-9 (each row is 5 bits, MSB on the left).
const DIGIT_FONT: Record<string, readonly number[]> = {
  "0": [0b01110, 0b10001, 0b10011, 0b10101, 0b11001, 0b10001, 0b01110],
  "1": [0b00100, 0b01100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
  "2": [0b01110, 0b10001, 0b00001, 0b00110, 0b01000, 0b10000, 0b11111],
  "3": [0b11110, 0b00001, 0b00001, 0b01110, 0b00001, 0b00001, 0b11110],
  "4": [0b00010, 0b00110, 0b01010, 0b10010, 0b11111, 0b00010, 0b00010],
  "5": [0b11111, 0b10000, 0b11110, 0b00001, 0b00001, 0b10001, 0b01110],
  "6": [0b01110, 0b10000, 0b10000, 0b11110, 0b10001, 0b10001, 0b01110],
  "7": [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b01000, 0b01000],
  "8": [0b01110, 0b10001, 0b10001, 0b01110, 0b10001, 0b10001, 0b01110],
  "9": [0b01110, 0b10001, 0b10001, 0b01111, 0b00001, 0b00001, 0b01110],
};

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

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePngRgb(width: number, height: number, rgb: Uint8Array): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0; // deflate
  ihdr[11] = 0; // standard filtering
  ihdr[12] = 0; // non-interlaced

  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type None
    raw.set(rgb.subarray(y * stride, (y + 1) * stride), rowStart + 1);
  }

  const compressed = deflateSync(raw);
  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", compressed),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function setPixel(rgb: Uint8Array, x: number, y: number, r: number, g: number, b: number) {
  if (x < 0 || x >= WIDTH || y < 0 || y >= HEIGHT) return;
  const idx = (y * WIDTH + x) * 3;
  rgb[idx] = r;
  rgb[idx + 1] = g;
  rgb[idx + 2] = b;
}

function drawLine(
  rgb: Uint8Array,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number,
  g: number,
  b: number,
) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    setPixel(rgb, Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t), r, g, b);
  }
}

function drawDigit(rgb: Uint8Array, digit: string, cx: number, cy: number) {
  const glyph = DIGIT_FONT[digit];
  if (!glyph) return;
  const scale = 3.2 + randomInt(0, 11) * 0.1;
  const angle = ((randomInt(-20, 21) * Math.PI) / 180) as number;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const r = randomInt(15, 55);
  const g = randomInt(25, 70);
  const b = randomInt(50, 115);

  const halfW = Math.ceil(3.5 * scale) + 2;
  const halfH = Math.ceil(4.5 * scale) + 2;

  for (let dy = -halfH; dy <= halfH; dy++) {
    for (let dx = -halfW; dx <= halfW; dx++) {
      // Inverse rotation + scale back into 5x7 glyph space (centered at 2, 3)
      const gx = (dx * cos + dy * sin) / scale + 2;
      const gy = (-dx * sin + dy * cos) / scale + 3;
      const col = Math.round(gx);
      const row = Math.round(gy);
      if (row >= 0 && row < 7 && col >= 0 && col < 5 && (glyph[row]! & (1 << (4 - col))) !== 0) {
        setPixel(rgb, cx + dx, cy + dy, r, g, b);
      }
    }
  }
}

/** Render a PNG buffer showing the given digits with per-digit jitter and noise. */
export function renderCaptchaPng(digits: string): Buffer {
  const rgb = new Uint8Array(WIDTH * HEIGHT * 3);
  const bgR = 242 + randomInt(0, 8);
  const bgG = 244 + randomInt(0, 8);
  const bgB = 248 + randomInt(0, 6);
  for (let i = 0; i < WIDTH * HEIGHT; i++) {
    rgb[i * 3] = bgR;
    rgb[i * 3 + 1] = bgG;
    rgb[i * 3 + 2] = bgB;
  }

  // Background noise lines
  const lineCount = randomInt(4, 7);
  for (let i = 0; i < lineCount; i++) {
    drawLine(
      rgb,
      randomInt(0, WIDTH),
      randomInt(0, HEIGHT),
      randomInt(0, WIDTH),
      randomInt(0, HEIGHT),
      randomInt(150, 205),
      randomInt(155, 210),
      randomInt(165, 215),
    );
  }

  const slot = (WIDTH - 24) / Math.max(digits.length, 1);
  for (let i = 0; i < digits.length; i++) {
    const cx = Math.round(12 + slot * (i + 0.5) + randomInt(-3, 4));
    const cy = Math.round(HEIGHT / 2 + randomInt(-4, 5));
    drawDigit(rgb, digits[i]!, cx, cy);
  }

  // Foreground noise dots
  const dotCount = randomInt(60, 95);
  for (let i = 0; i < dotCount; i++) {
    setPixel(
      rgb,
      randomInt(0, WIDTH),
      randomInt(0, HEIGHT),
      randomInt(110, 190),
      randomInt(110, 190),
      randomInt(120, 200),
    );
  }

  return encodePngRgb(WIDTH, HEIGHT, rgb);
}

/** Render the captcha digits as a PNG data URI. */
export function renderCaptchaDataUri(digits: string): string {
  return `data:image/png;base64,${renderCaptchaPng(digits).toString("base64")}`;
}
