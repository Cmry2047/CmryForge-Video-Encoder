import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  canEncodeAudio,
  Conversion,
  type ConversionAudioOptions,
  Input,
  Mp4OutputFormat,
  Output,
  VideoSample,
} from 'mediabunny';
import type { EncodeOptions, VideoMetadata } from '../types';

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

export function formatAspect(w: number, h: number): string {
  if (!w || !h) return '-';
  const d = gcd(w, h);
  const rw = Math.round(w / d);
  const rh = Math.round(h / d);
  if (Math.abs(w / h - 9 / 16) < 0.02) return '9:16';
  if (Math.abs(w / h - 16 / 9) < 0.02) return '16:9';
  if (Math.abs(w / h - 4 / 5) < 0.02) return '4:5';
  if (Math.abs(w / h - 1) < 0.02) return '1:1';
  return `${rw}:${rh}`;
}

export function isWebCodecsAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof VideoEncoder !== 'undefined' &&
    typeof VideoDecoder !== 'undefined'
  );
}

function mapMediabunnyVideoCodec(codec: string | null): string {
  if (!codec) return 'Unknown';
  const c = codec.toLowerCase();
  if (c === 'avc') return 'H.264 (AVC)';
  if (c === 'hevc') return 'H.265 (HEVC)';
  if (c === 'vp9') return 'VP9';
  if (c === 'vp8') return 'VP8';
  if (c === 'av1') return 'AV1';
  return codec.toUpperCase();
}

function mapMediabunnyColorSpace(cs: VideoColorSpaceInit | null | undefined): string {
  if (!cs) return 'Standar';
  const transfer = cs.transfer as string | null | undefined;
  const primaries = cs.primaries as string | null | undefined;
  const matrix = cs.matrix as string | null | undefined;
  if (transfer === 'pq' || transfer === 'hlg' || primaries === 'bt2020') {
    return 'HDR / BT.2020';
  }
  if (primaries === 'bt709' || matrix === 'bt709') {
    return 'BT.709 (HD)';
  }
  if (primaries === 'smpte170m' || primaries === 'bt470bg') {
    return 'BT.601 (SD)';
  }
  return 'YUV 4:2:0';
}

export async function probeVideoFast(file: File): Promise<VideoMetadata | null> {
  let input: Input | null = null;
  try {
    input = new Input({
      formats: ALL_FORMATS,
      source: new BlobSource(file),
    });

    const [durationSec, videoTrack, audioTrack] = await Promise.all([
      input.computeDuration(),
      input.getPrimaryVideoTrack(),
      input.getPrimaryAudioTrack(),
    ]);

    if (!videoTrack) return null;

    const [vCodec, aCodec, fpsMetrics, stats, colorSpace] = await Promise.all([
      videoTrack.getCodec(),
      audioTrack ? audioTrack.getCodec() : Promise.resolve(null),
      videoTrack.computeFrameRateMetrics({ targetPacketCount: 120 }),
      videoTrack.computePacketStats(120),
      videoTrack.getColorSpace(),
    ]);

    const width = videoTrack.displayWidth || videoTrack.codedWidth;
    const height = videoTrack.displayHeight || videoTrack.codedHeight;
    const detectedFps =
      fpsMetrics.underlyingFrameRate ??
      (fpsMetrics.bestGuessFrameRate > 0 ? fpsMetrics.bestGuessFrameRate : null);

    const roundedFps = detectedFps ? Math.round(detectedFps * 100) / 100 : null;
    const bitrateKbps =
      stats.averageBitrate > 0
        ? Math.round(stats.averageBitrate / 1000)
        : durationSec > 0
          ? Math.round((file.size * 8) / 1000 / durationSec)
          : null;

    return {
      fileName: file.name,
      fileSizeBytes: file.size,
      width,
      height,
      durationSec,
      fps: roundedFps,
      videoCodec: mapMediabunnyVideoCodec(vCodec),
      audioCodec: aCodec ? aCodec.toUpperCase() : 'Tidak ada audio',
      bitrateKbps,
      colorSpace: mapMediabunnyColorSpace(colorSpace),
      aspectRatio: formatAspect(width, height),
    };
  } catch {
    return null;
  } finally {
    input?.dispose();
  }
}

interface SharpenGpuPipeline {
  processFrame: (sample: VideoSample) => VideoSample;
  destroy: () => void;
}

/**
 * Pipeline 3x3 Fine-Radius Contrast-Adaptive Sharpening (CAS) di GPU.
 * Menggunakan staging 2D canvas berukuran tepat `width x height` terlebih dahulu agar tidak terjadi
 * blur horizontal akibat padding macroblock `codedWidth` (misal 1088 -> 1080 pada H.264/HEVC),
 * serta membiarkan konversi sRGB -> BT.709 ditangani native oleh VideoEncoder tanpa salah range.
 */
function createWebGLSharpenProcessor(
  width: number,
  height: number,
  amount: number
): SharpenGpuPipeline | null {
  try {
    const stageCanvas = document.createElement('canvas');
    stageCanvas.width = width;
    stageCanvas.height = height;
    const stageCtx = stageCanvas.getContext('2d', { alpha: false, willReadFrequently: false });
    if (!stageCtx) return null;
    stageCtx.imageSmoothingEnabled = true;
    stageCtx.imageSmoothingQuality = 'high';

    const outCanvas = document.createElement('canvas');
    outCanvas.width = width;
    outCanvas.height = height;

    const gl = outCanvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    if (!gl) return null;

    const vsSource = `#version 300 es
      in vec2 aPos;
      out vec2 vUv;
      void main() {
        vUv = aPos * 0.5 + 0.5;
        vUv.y = 1.0 - vUv.y;
        gl_Position = vec4(aPos, 0.0, 1.0);
      }
    `;

    const fsSource = `#version 300 es
      precision highp float;
      uniform sampler2D uTex;
      uniform vec2 uTexel;
      uniform float uAmount;
      in vec2 vUv;
      out vec4 outColor;

      float luma(vec3 c) {
        return dot(c, vec3(0.2126, 0.7152, 0.0722));
      }

      void main() {
        vec3 c = texture(uTex, vUv).rgb;
        if (uAmount <= 0.001) {
          outColor = vec4(c, 1.0);
          return;
        }
        vec3 n  = texture(uTex, vUv + vec2(0.0, -uTexel.y)).rgb;
        vec3 s  = texture(uTex, vUv + vec2(0.0, uTexel.y)).rgb;
        vec3 e  = texture(uTex, vUv + vec2(uTexel.x, 0.0)).rgb;
        vec3 w  = texture(uTex, vUv + vec2(-uTexel.x, 0.0)).rgb;
        vec3 nw = texture(uTex, vUv + vec2(-uTexel.x, -uTexel.y)).rgb;
        vec3 ne = texture(uTex, vUv + vec2(uTexel.x, -uTexel.y)).rgb;
        vec3 sw = texture(uTex, vUv + vec2(-uTexel.x, uTexel.y)).rgb;
        vec3 se = texture(uTex, vUv + vec2(uTexel.x, uTexel.y)).rgb;

        float lc = luma(c);
        float ln = luma(n);
        float ls = luma(s);
        float le = luma(e);
        float lw = luma(w);

        float minL = min(lc, min(min(ln, ls), min(le, lw)));
        float maxL = max(lc, max(max(ln, ls), max(le, lw)));

        float contrast = max(0.001, maxL - minL);
        float adaptiveWeight = clamp(1.0 - contrast * 1.1, 0.3, 1.0);

        float blurL = (ln + ls + le + lw) * 0.15 +
                      (luma(nw) + luma(ne) + luma(sw) + luma(se)) * 0.10;
        float delta = (lc - blurL) * uAmount * adaptiveWeight;

        vec3 sharpened = clamp(c + vec3(delta), 0.0, 1.0);
        outColor = vec4(sharpened, 1.0);
      }
    `;

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, vsSource);
    const fs = compile(gl.FRAGMENT_SHADER, fsSource);
    if (!vs || !fs) return null;

    const prog = gl.createProgram();
    if (!prog) return null;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    // Gunakan NEAREST karena resolusi stageCanvas sudah 1:1 exact pixel-for-pixel dengan outCanvas
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

    gl.useProgram(prog);
    gl.uniform2f(gl.getUniformLocation(prog, 'uTexel'), 1 / width, 1 / height);
    gl.uniform1f(gl.getUniformLocation(prog, 'uAmount'), amount);

    return {
      processFrame: (sample: VideoSample) => {
        // sample.draw menghormati visibleRect (1080, bukan codedWidth 1088) serta rotasi video asli
        sample.draw(stageCtx, 0, 0, width, height);

        gl.viewport(0, 0, width, height);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, stageCanvas);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        return new VideoSample(outCanvas, {
          timestamp: sample.timestamp,
          duration: sample.duration,
        });
      },
      destroy: () => {
        gl.deleteTexture(tex);
        gl.deleteBuffer(buf);
        gl.deleteProgram(prog);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
      },
    };
  } catch {
    return null;
  }
}

export function resolveOutputDimensions(
  sourceWidth: number,
  sourceHeight: number,
  aspectMode: EncodeOptions['aspectMode']
): { width: number; height: number; fit: 'fill' | 'contain' | 'cover' } {
  if (aspectMode === 'crop-9-16') {
    return { width: 1080, height: 1920, fit: 'cover' };
  }
  if (aspectMode === 'pad-9-16') {
    return { width: 1080, height: 1920, fit: 'contain' };
  }
  const isLandscape = sourceWidth > sourceHeight;
  if (isLandscape) {
    const w = 1920;
    const h = Math.max(2, Math.round(((sourceHeight / sourceWidth) * w) / 2) * 2);
    return { width: w, height: h, fit: 'fill' };
  }
  const w = 1080;
  const h = Math.max(2, Math.round(((sourceHeight / sourceWidth) * w) / 2) * 2);
  return { width: w, height: h, fit: 'fill' };
}

export interface WebCodecsMp4Intermediate {
  mp4Buffer: ArrayBuffer;
  mp4Blob: Blob;
  previewUrl: string;
  outputName: string;
  metadata: VideoMetadata;
  commandUsed: string;
}

export async function encodeWithWebCodecsToMp4Buffer(
  file: File,
  sourceMeta: VideoMetadata,
  options: EncodeOptions,
  targetFps: 30 | 60,
  targetBitrateMbps: number,
  onStatus?: (msg: string) => void,
  onProgress?: (ratio: number) => void,
  onLogLine?: (line: string) => void
): Promise<WebCodecsMp4Intermediate> {
  if (!isWebCodecsAvailable()) {
    throw new Error('Browser tidak mendukung WebCodecs VideoEncoder.');
  }

  const startTime = performance.now();
  onStatus?.('Menyiapkan pipeline Turbo GPU (WebCodecs Hardware)...');
  onProgress?.(0.03);

  const dims = resolveOutputDimensions(sourceMeta.width, sourceMeta.height, options.aspectMode);
  const sharpenAmount = options.sharpen === 'crisp' ? 0.95 : options.sharpen === 'subtle' ? 0.55 : 0;
  const gpuSharpen =
    sharpenAmount > 0 ? createWebGLSharpenProcessor(dims.width, dims.height, sharpenAmount) : null;

  const input = new Input({
    formats: ALL_FORMATS,
    source: new BlobSource(file),
  });

  const bufferTarget = new BufferTarget();
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
    target: bufferTarget,
  });

  try {
    const audioTrack = await input.getPrimaryAudioTrack();
    const sourceAudioCodec = audioTrack ? await audioTrack.getCodec() : null;

    let audioOptions: ConversionAudioOptions = {};
    if (audioTrack && sourceAudioCodec !== 'aac') {
      const browserCanEncodeAac = await canEncodeAudio('aac');
      if (!browserCanEncodeAac) {
        throw new Error(
          `Audio input (${sourceAudioCodec ?? 'unknown'}) perlu transcode ke AAC, namun AudioEncoder browser tidak mendukung AAC.`
        );
      }
      audioOptions = {
        codec: 'aac',
        bitrate: 128_000,
      };
    }

    const conversion = await Conversion.init({
      input,
      output,
      tracks: 'primary',
      copy: {
        mode: 'preferred',
        shiftTolerance: Infinity,
      },
      tags: options.stripMetadata ? () => ({}) : undefined,
      video: {
        width: dims.width,
        height: dims.height,
        fit: dims.fit,
        frameRate: targetFps,
        codec: 'avc',
        bitrate: Math.round(targetBitrateMbps * 1_000_000),
        keyFrameInterval: 2,
        hardwareAcceleration: 'prefer-hardware',
        forceTranscode: true,
        ...(gpuSharpen
          ? {
              processedWidth: dims.width,
              processedHeight: dims.height,
              process: (sample) => gpuSharpen.processFrame(sample),
            }
          : {}),
      },
      audio: audioOptions,
    });

    if (!conversion.isValid) {
      const reasons = conversion.discardedTracks.map((d) => `${d.track.type}:${d.reason}`).join(', ');
      throw new Error(`Track video tidak kompatibel dengan WebCodecs (${reasons || 'invalid'}).`);
    }

    const discardedAudio = conversion.discardedTracks.find((d) => d.track.type === 'audio');
    if (audioTrack && discardedAudio) {
      throw new Error(
        `Track audio tidak bisa dipertahankan di WebCodecs (${discardedAudio.reason}), beralih ke FFmpeg.`
      );
    }

    let lastLogUpdate = 0;
    conversion.onProgress = (ratio, processedTime) => {
      const clamped = Math.max(0.04, Math.min(0.97, ratio));
      onProgress?.(clamped);

      const now = performance.now();
      if (now - lastLogUpdate > 250) {
        lastLogUpdate = now;
        const elapsed = (now - startTime) / 1000;
        const speed = elapsed > 0.2 ? processedTime / elapsed : 0;
        const speedTxt = speed > 0 ? ` • Kecepatan ${speed.toFixed(1)}x` : '';
        onStatus?.(
          `Turbo GPU • ${processedTime.toFixed(1)}s / ${sourceMeta.durationSec.toFixed(1)}s${speedTxt}`
        );
        onLogLine?.(
          `WebCodecs AVC High Profile | ${dims.width}×${dims.height} @ ${targetFps}fps | ${Math.round(
            clamped * 100
          )}%${speedTxt}`
        );
      }
    };

    onStatus?.(`Meng-encode ${dims.width}×${dims.height} ${targetFps}fps di GPU...`);
    await conversion.execute();

    onStatus?.('Menyusun kontainer MP4 Faststart...');
    onProgress?.(0.98);

    const rawMp4Buffer = bufferTarget.buffer;
    if (!rawMp4Buffer) {
      throw new Error('Buffer output kosong setelah konversi.');
    }

    const mp4Blob = new Blob([rawMp4Buffer], { type: 'video/mp4' });
    const previewUrl = URL.createObjectURL(mp4Blob);

    const baseCleanName = file.name.replace(/\.[^/.]+$/, '');
    const finalDownloadName = `${baseCleanName}_CmryForge_${targetFps}fps.mp4`;
    const outFile = new File([mp4Blob], finalDownloadName, { type: 'video/mp4' });
    const probedOut = await probeVideoFast(outFile);

    const outputMeta: VideoMetadata = probedOut ?? {
      fileName: finalDownloadName,
      fileSizeBytes: mp4Blob.size,
      width: dims.width,
      height: dims.height,
      durationSec: sourceMeta.durationSec,
      fps: targetFps,
      videoCodec: 'H.264 (AVC)',
      audioCodec: sourceMeta.audioCodec === 'Tidak ada audio' ? 'Tidak ada audio' : 'AAC',
      bitrateKbps: Math.round((mp4Blob.size * 8) / 1000 / Math.max(0.1, sourceMeta.durationSec)),
      colorSpace: 'BT.709 (HD)',
      aspectRatio: formatAspect(dims.width, dims.height),
    };

    if (!outputMeta.fps) outputMeta.fps = targetFps;

    return {
      mp4Buffer: rawMp4Buffer,
      mp4Blob,
      previewUrl,
      outputName: finalDownloadName,
      metadata: outputMeta,
      commandUsed: `WebCodecs Hardware Pipeline: avc1 High Profile @ ${dims.width}×${dims.height} ${targetFps}fps CFR, GOP 2s, ${targetBitrateMbps} Mbps, Pixel-Exact 3x3 CAS Sharpen=${options.sharpen}`,
    };
  } finally {
    gpuSharpen?.destroy();
    input.dispose();
  }
}
