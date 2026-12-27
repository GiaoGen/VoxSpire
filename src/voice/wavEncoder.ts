/**
 * 16kHz / 16-bit / mono PCM RIFF/WAVE encoder for STT uploads.
 */

const WAV_HEADER_BYTES = 44;
const NUM_CHANNELS = 1;
const BITS_PER_SAMPLE = 16;
const BYTES_PER_SAMPLE = BITS_PER_SAMPLE / 8;

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i += 1) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

/**
 * Encodes mono Float32 PCM samples (expected in [-1, 1]) into a standard
 * 44-byte RIFF/WAVE header + 16-bit signed little-endian PCM ArrayBuffer.
 */
export function encodeWav16kMono(
  samples: Float32Array,
  sampleRate = 16000
): ArrayBuffer {
  const safeRate = Math.max(1, Math.round(sampleRate));
  const dataByteLength = samples.length * BYTES_PER_SAMPLE;
  const totalByteLength = WAV_HEADER_BYTES + dataByteLength;

  const buffer = new ArrayBuffer(totalByteLength);
  const view = new DataView(buffer);

  const blockAlign = NUM_CHANNELS * BYTES_PER_SAMPLE;
  const byteRate = safeRate * blockAlign;

  // RIFF chunk descriptor
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(view, 8, 'WAVE');

  // fmt sub-chunk
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM sub-chunk size
  view.setUint16(20, 1, true); // AudioFormat: 1 = PCM
  view.setUint16(22, NUM_CHANNELS, true);
  view.setUint32(24, safeRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, BITS_PER_SAMPLE, true);

  // data sub-chunk
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataByteLength, true);

  let offset = WAV_HEADER_BYTES;
  for (let i = 0; i < samples.length; i += 1) {
    const raw = samples[i];
    const clamped = Number.isFinite(raw)
      ? Math.max(-1, Math.min(1, raw))
      : 0;
    const pcm =
      clamped < 0
        ? Math.max(-0x8000, Math.round(clamped * 0x8000))
        : Math.min(0x7fff, Math.round(clamped * 0x7fff));
    view.setInt16(offset, pcm, true);
    offset += BYTES_PER_SAMPLE;
  }

  return buffer;
}

/**
 * Encodes mono Float32 PCM samples into an `audio/wav` Blob.
 */
export function encodeWavBlob(
  samples: Float32Array,
  sampleRate = 16000
): Blob {
  return new Blob([encodeWav16kMono(samples, sampleRate)], {
    type: 'audio/wav',
  });
}
