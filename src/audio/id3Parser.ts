export interface ParsedAudioMeta {
  title: string;
  artist: string;
  album: string;
  trackNumber: number;
  format: string;
  coverUrl?: string;
}

function parseLeadingTrackNum(raw: string): number {
  const m = raw.trim().match(/^(\d{1,3})/);
  if (!m) return 0;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function cleanBaseName(fileName: string): {
  title: string;
  artist: string;
  trackNumber: number;
  format: string;
} {
  const dotIdx = fileName.lastIndexOf('.');
  const format = dotIdx > 0 ? fileName.slice(dotIdx + 1).toUpperCase() : 'AUDIO';
  let base = (dotIdx > 0 ? fileName.slice(0, dotIdx) : fileName).trim();
  let trackNumber = 0;

  const numMatch = base.match(/^(\d{1,3})[\s._-]+(.+)$/);
  if (numMatch) {
    trackNumber = Number(numMatch[1]) || 0;
    base = numMatch[2].trim();
  }

  const dashParts = base.split(' - ');
  if (dashParts.length >= 2) {
    return {
      artist: dashParts[0].trim(),
      title: dashParts.slice(1).join(' - ').trim(),
      trackNumber,
      format,
    };
  }
  return {
    title: base || fileName,
    artist: 'Local Library',
    trackNumber,
    format,
  };
}

function decodeTextFrame(bytes: Uint8Array): string {
  if (bytes.length < 2) return '';
  const encoding = bytes[0];
  const payload = bytes.subarray(1);
  try {
    if (encoding === 0) {
      return new TextDecoder('iso-8859-1').decode(payload).replace(/\0+$/g, '').trim();
    }
    if (encoding === 1 || encoding === 2) {
      const isLittle =
        payload.length >= 2 && payload[0] === 0xff && payload[1] === 0xfe;
      const start =
        payload.length >= 2 &&
        ((payload[0] === 0xff && payload[1] === 0xfe) ||
          (payload[0] === 0xfe && payload[1] === 0xff))
          ? 2
          : 0;
      return new TextDecoder(isLittle || encoding === 1 ? 'utf-16le' : 'utf-16be')
        .decode(payload.subarray(start))
        .replace(/\0+$/g, '')
        .trim();
    }
    return new TextDecoder('utf-8').decode(payload).replace(/\0+$/g, '').trim();
  } catch {
    return '';
  }
}

function decodeApicFrame(bytes: Uint8Array): string | undefined {
  if (bytes.length < 10) return undefined;
  const encoding = bytes[0];
  let idx = 1;

  // Read MIME type (null-terminated ASCII)
  let mimeEnd = idx;
  while (mimeEnd < bytes.length && bytes[mimeEnd] !== 0) mimeEnd++;
  const mimeRaw = new TextDecoder('ascii').decode(bytes.subarray(idx, mimeEnd)).toLowerCase();
  const mime = mimeRaw.includes('/') ? mimeRaw : mimeRaw === 'png' ? 'image/png' : 'image/jpeg';
  idx = mimeEnd + 1;
  if (idx >= bytes.length) return undefined;

  // Picture type byte
  idx += 1;
  if (idx >= bytes.length) return undefined;

  // Description (null-terminated, 1 or 2 zero bytes depending on encoding)
  if (encoding === 1 || encoding === 2) {
    while (idx + 1 < bytes.length && !(bytes[idx] === 0 && bytes[idx + 1] === 0)) {
      idx += 2;
    }
    idx += 2;
  } else {
    while (idx < bytes.length && bytes[idx] !== 0) idx++;
    idx += 1;
  }

  if (idx >= bytes.length) return undefined;
  const imgSlice = bytes.subarray(idx);
  if (imgSlice.length < 32) return undefined;
  const copy = new Uint8Array(new ArrayBuffer(imgSlice.length));
  copy.set(imgSlice);
  return URL.createObjectURL(new Blob([copy], { type: mime }));
}

function readU32LE(view: Uint8Array, pos: number): number {
  return (
    (view[pos] |
      (view[pos + 1] << 8) |
      (view[pos + 2] << 16) |
      (view[pos + 3] << 24)) >>>
    0
  );
}

function readU32BE(view: Uint8Array, pos: number): number {
  return (
    ((view[pos] << 24) |
      (view[pos + 1] << 16) |
      (view[pos + 2] << 8) |
      view[pos + 3]) >>>
    0
  );
}

function parseFlacHeader(view: Uint8Array, result: ParsedAudioMeta): void {
  if (
    view.length < 8 ||
    view[0] !== 0x66 ||
    view[1] !== 0x4c ||
    view[2] !== 0x61 ||
    view[3] !== 0x43
  ) {
    return;
  }

  let pos = 4;
  const decoder = new TextDecoder('utf-8');

  while (pos + 4 <= view.length) {
    const header = view[pos];
    const isLast = (header & 0x80) !== 0;
    const blockType = header & 0x7f;
    const blockLen = (view[pos + 1] << 16) | (view[pos + 2] << 8) | view[pos + 3];
    pos += 4;
    if (blockLen < 0 || pos + blockLen > view.length) break;

    if (blockType === 4) {
      // VORBIS_COMMENT
      let p = pos;
      const end = pos + blockLen;
      if (p + 4 <= end) {
        const vendorLen = readU32LE(view, p);
        p += 4 + vendorLen;
        if (p + 4 <= end) {
          const count = Math.min(256, readU32LE(view, p));
          p += 4;
          for (let i = 0; i < count && p + 4 <= end; i++) {
            const len = readU32LE(view, p);
            p += 4;
            if (p + len > end) break;
            const entry = decoder.decode(view.subarray(p, p + len));
            const eq = entry.indexOf('=');
            if (eq > 0) {
              const key = entry.slice(0, eq).toUpperCase();
              const val = entry.slice(eq + 1).trim();
              if (val) {
                if (key === 'TITLE') result.title = val;
                else if (key === 'ARTIST') result.artist = val;
                else if (key === 'ALBUM') result.album = val;
                else if ((key === 'TRACKNUMBER' || key === 'TRACK') && result.trackNumber === 0) {
                  result.trackNumber = parseLeadingTrackNum(val);
                }
              }
            }
            p += len;
          }
        }
      }
    } else if (blockType === 6 && !result.coverUrl) {
      // PICTURE
      let p = pos;
      const end = pos + blockLen;
      if (p + 8 <= end) {
        p += 4;
        const mimeLen = readU32BE(view, p);
        p += 4;
        const mime =
          p + mimeLen <= end
            ? new TextDecoder('ascii').decode(view.subarray(p, p + mimeLen))
            : 'image/jpeg';
        p += mimeLen;
        if (p + 4 <= end) {
          const descLen = readU32BE(view, p);
          p += 4 + descLen + 16;
          if (p + 4 <= end) {
            const dataLen = readU32BE(view, p);
            p += 4;
            if (dataLen > 16 && p + dataLen <= end) {
              const slice = view.subarray(p, p + dataLen);
              const copy = new Uint8Array(new ArrayBuffer(slice.length));
              copy.set(slice);
              result.coverUrl = URL.createObjectURL(
                new Blob([copy], { type: mime.includes('/') ? mime : 'image/jpeg' })
              );
            }
          }
        }
      }
    }

    pos += blockLen;
    if (isLast) break;
  }
}

export async function parseAudioMetadata(file: File): Promise<ParsedAudioMeta> {
  const fallback = cleanBaseName(file.name);
  const result: ParsedAudioMeta = {
    title: fallback.title,
    artist: fallback.artist,
    album: 'Local Audio',
    trackNumber: fallback.trackNumber,
    format: fallback.format,
  };

  try {
    const isFlac = /\.flac$/i.test(file.name) || file.type.includes('flac');
    const sliceLen = Math.min(file.size, isFlac ? 2 * 1024 * 1024 : 768 * 1024);
    const buf = await file.slice(0, sliceLen).arrayBuffer();
    const view = new Uint8Array(buf);

    // Check FLAC header first
    if (
      view.length >= 8 &&
      view[0] === 0x66 &&
      view[1] === 0x4c &&
      view[2] === 0x61 &&
      view[3] === 0x43
    ) {
      parseFlacHeader(view, result);
      return result;
    }

    // Check ID3v2 header
    if (view.length < 10 || view[0] !== 0x49 || view[1] !== 0x44 || view[2] !== 0x33) {
      return result;
    }

    const version = view[3];
    if (version < 3 || version > 4) return result;

    const tagSize =
      ((view[6] & 0x7f) << 21) |
      ((view[7] & 0x7f) << 14) |
      ((view[8] & 0x7f) << 7) |
      (view[9] & 0x7f);

    const limit = Math.min(view.length, 10 + tagSize);
    let pos = 10;

    // Skip extended header if present
    if ((view[5] & 0x40) !== 0 && pos + 4 <= limit) {
      const extSize =
        version === 4
          ? ((view[pos] & 0x7f) << 21) |
            ((view[pos + 1] & 0x7f) << 14) |
            ((view[pos + 2] & 0x7f) << 7) |
            (view[pos + 3] & 0x7f)
          : (view[pos] << 24) | (view[pos + 1] << 16) | (view[pos + 2] << 8) | view[pos + 3];
      pos += Math.max(4, extSize);
    }

    while (pos + 10 <= limit) {
      const frameId = String.fromCharCode(view[pos], view[pos + 1], view[pos + 2], view[pos + 3]);
      if (frameId === '\0\0\0\0' || !/^[A-Z0-9]{4}$/.test(frameId)) break;

      const frameSize =
        version === 4
          ? ((view[pos + 4] & 0x7f) << 21) |
            ((view[pos + 5] & 0x7f) << 14) |
            ((view[pos + 6] & 0x7f) << 7) |
            (view[pos + 7] & 0x7f)
          : (view[pos + 4] << 24) |
            (view[pos + 5] << 16) |
            (view[pos + 6] << 8) |
            view[pos + 7];

      pos += 10;
      if (frameSize <= 0 || pos + frameSize > limit) break;

      const frameBytes = view.subarray(pos, pos + frameSize);
      if (frameId === 'TIT2') {
        const t = decodeTextFrame(frameBytes);
        if (t) result.title = t;
      } else if (frameId === 'TPE1') {
        const a = decodeTextFrame(frameBytes);
        if (a) result.artist = a;
      } else if (frameId === 'TALB') {
        const al = decodeTextFrame(frameBytes);
        if (al) result.album = al;
      } else if (frameId === 'TRCK') {
        const trk = parseLeadingTrackNum(decodeTextFrame(frameBytes));
        if (trk > 0) result.trackNumber = trk;
      } else if (frameId === 'APIC' && !result.coverUrl) {
        result.coverUrl = decodeApicFrame(frameBytes);
      }

      pos += frameSize;
    }
  } catch {
    // fallback safely
  }

  return result;
}
