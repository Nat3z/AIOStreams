/**
 * EBML (Matroska) primitives the keyframe index reads. Each element is
 * `ID vint + size vint + payload`; a vint's length comes from its first
 * byte's leading-bit mask, so a 0x00 first byte is invalid.
 */

export const EBML_HEADER_ID = 0x1a45dfa3;
export const SEGMENT_ID = 0x18538067;

/** Length (1..maxLen) of a vint from its first byte; -1 when no mask bit set. */
function vintLen(firstByte: number, maxLen: number): number {
  for (let len = 1; len <= maxLen; len++) {
    if (firstByte & (0x80 >> (len - 1))) return len;
  }
  return -1;
}

/**
 * Element ID at `pos`, keeping its length-descriptor prefix (Cluster reads
 * back as 0x1f43b675). Null on an invalid 1..4-byte vint or short buffer.
 */
export function readElementId(
  buf: Buffer,
  pos: number
): { id: number; len: number } | null {
  if (pos >= buf.length) return null;
  const len = vintLen(buf[pos], 4);
  if (len < 0 || pos + len > buf.length) return null;
  let id = 0;
  for (let i = 0; i < len; i++) id = id * 256 + buf[pos + i];
  return { id, len };
}

/**
 * Element size vint at `pos`, marker bit stripped. `unknown` is set for the
 * reserved all-value-bits-1 ("unknown size") encoding. Null on an invalid
 * 1..8-byte vint or short buffer.
 */
export function readElementSize(
  buf: Buffer,
  pos: number
): { size: number; len: number; unknown: boolean } | null {
  if (pos >= buf.length) return null;
  const len = vintLen(buf[pos], 8);
  if (len < 0 || pos + len > buf.length) return null;
  let size = buf[pos] & (0xff >> len);
  let allOnes = size === 0xff >> len;
  for (let i = 1; i < len; i++) {
    const b = buf[pos + i];
    size = size * 256 + b;
    if (b !== 0xff) allOnes = false;
  }
  return { size, len, unknown: allOnes };
}
