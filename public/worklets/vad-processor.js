/**
 * AudioWorkletProcessor that downsamples mono channel 0 from arbitrary
 * AudioContext sampleRate (44.1kHz / 48kHz / etc.) to 16000Hz via linear
 * interpolation and posts exact 160-sample (10ms) Float32Array frames + RMS.
 */
const TARGET_SAMPLE_RATE = 16000;
const FRAME_SAMPLES = 160;

class VadProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    const inputRate = typeof sampleRate === 'number' && sampleRate > 0 ? sampleRate : 48000;
    this.ratio = inputRate / TARGET_SAMPLE_RATE;
    this.isDirect = Math.abs(this.ratio - 1) < 1e-6;
    this.srcPos = 0;
    this.prevSample = 0;

    this.frame = new Float32Array(FRAME_SAMPLES);
    this.frameOffset = 0;
    this.sumSq = 0;
  }

  pushSample(sample) {
    this.frame[this.frameOffset] = sample;
    this.sumSq += sample * sample;
    this.frameOffset += 1;

    if (this.frameOffset === FRAME_SAMPLES) {
      const rms = Math.sqrt(this.sumSq / FRAME_SAMPLES);
      const out = this.frame;
      this.port.postMessage({ samples: out, rms }, [out.buffer]);
      this.frame = new Float32Array(FRAME_SAMPLES);
      this.frameOffset = 0;
      this.sumSq = 0;
    }
  }

  process(inputs) {
    const inputGroup = inputs[0];
    if (!inputGroup || inputGroup.length === 0) {
      return true;
    }

    const channel0 = inputGroup[0];
    if (!channel0 || channel0.length === 0) {
      return true;
    }

    const len = channel0.length;

    if (this.isDirect) {
      for (let i = 0; i < len; i += 1) {
        this.pushSample(channel0[i]);
      }
      return true;
    }

    // Continuous linear interpolation across AudioWorklet render quanta.
    // prevSample represents virtual index -1 of the current block.
    while (this.srcPos < len - 1) {
      const idx = Math.floor(this.srcPos);
      const frac = this.srcPos - idx;
      const s0 = idx < 0 ? this.prevSample : channel0[idx];
      const s1 = channel0[idx + 1];
      this.pushSample(s0 + (s1 - s0) * frac);
      this.srcPos += this.ratio;
    }

    this.prevSample = channel0[len - 1];
    this.srcPos -= len;
    return true;
  }
}

registerProcessor('vad-processor', VadProcessor);
