export interface ParsedAudioMeta {
  title: string;
  artist: string;
  album: string;
  format: string;
  coverUrl?: string;
}

function cleanBaseName(fileName: string): { title: string; artist: string; format: string } {
  const dotIdx = fileName.lastIndexOf('.');
  const format = dotIdx > 0 ? fileName.slice(dotIdx + 1).toUpperCase() : 'AUDIO';
  const base = dotIdx > 0 ? fileName.slice(0, dotIdx) : fileName;

  const dashParts = base.split(' - ');
  if (dashParts.length >= 2) {
    return {
      artist: dashParts[0].trim(),
      title: dashParts.slice(1).join(' - ').trim(),
      format,
    };
  }
  return {
    title: base.trim() || fileName,
    artist: 'Local Library',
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

export async function parseAudioMetadata(file: File): Promise<ParsedAudioMeta> {
  const fallback = cleanBaseName(file.name);
  const result: ParsedAudioMeta = {
    title: fallback.title,
    artist: fallback.artist,
    album: 'Local Audio',
    format: fallback.format,
  };

  try {
    const sliceLen = Math.min(file.size, 768 * 1024);
    const buf = await file.slice(0, sliceLen).arrayBuffer();
    const view = new Uint8Array(buf);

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
