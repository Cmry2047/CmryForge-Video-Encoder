import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';
import type { EncodeOptions, EncodeResult, VideoMetadata } from '../types';
import {
  encodeWithWebCodecsToMp4Buffer,
  formatAspect,
  isWebCodecsAvailable,
  probeVideoFast,
  resolveOutputDimensions,
} from './webcodecsEncoder';

let ffmpegInstance: FFmpeg | null = null;
let loadPromise: Promise<FFmpeg> | null = null;
let loadedMode: 'mt' | 'st' | null = null;
let currentLogs: string[] = [];

let activeProgressHandler: ((ratio: number) => void) | null = null;
let activeLogHandler: ((message: string) => void) | null = null;

const FALLBACK_CORE_VERSION = '0.12.9';

export async function ensureFFmpeg(
  onStatus?: (msg: string) => void,
  onProgress?: (ratio: number) => void,
  onLogLine?: (line: string) => void
): Promise<FFmpeg> {
  activeProgressHandler = onProgress ?? null;
  activeLogHandler = onLogLine ?? null;

  if (ffmpegInstance && ffmpegInstance.loaded) {
    return ffmpegInstance;
  }

  if (loadPromise) {
    return loadPromise;
  }

  loadPromise = (async () => {
    const ffmpeg = new FFmpeg();
    ffmpegInstance = ffmpeg;

    ffmpeg.on('log', ({ message }) => {
      currentLogs.push(message);
      if (currentLogs.length > 500) {
        currentLogs.shift();
      }
      activeLogHandler?.(message);
    });

    ffmpeg.on('progress', ({ progress }) => {
      if (activeProgressHandler && Number.isFinite(progress)) {
        const clamped = Math.max(0, Math.min(1, progress));
        activeProgressHandler(clamped);
      }
    });

    const canUseMt = typeof SharedArrayBuffer !== 'undefined';

    if (canUseMt) {
      try {
        onStatus?.('Memuat engine FFmpeg Multi-Thread lokal...');
        await ffmpeg.load({
          coreURL: await toBlobURL('/ffmpeg-mt/ffmpeg-core.js', 'text/javascript'),
          wasmURL: await toBlobURL('/ffmpeg-mt/ffmpeg-core.wasm', 'application/wasm'),
          workerURL: await toBlobURL('/ffmpeg-mt/ffmpeg-core.worker.js', 'text/javascript'),
        });
        loadedMode = 'mt';
        onStatus?.('Engine FFmpeg Multi-Thread siap');
        return ffmpeg;
      } catch {
        // Fallback ke single-thread lokal bila worker MT gagal
      }
    }

    try {
      onStatus?.('Memuat engine FFmpeg WebAssembly lokal...');
      await ffmpeg.load({
        coreURL: await toBlobURL('/ffmpeg/ffmpeg-core.js', 'text/javascript'),
        wasmURL: await toBlobURL('/ffmpeg/ffmpeg-core.wasm', 'application/wasm'),
      });
      loadedMode = 'st';
      onStatus?.('Engine FFmpeg siap');
      return ffmpeg;
    } catch {
      onStatus?.('Mengunduh engine FFmpeg dari CDN cadangan...');
      const fallbackURL = `https://cdn.jsdelivr.net/npm/@ffmpeg/core@${FALLBACK_CORE_VERSION}/dist/esm`;
      await ffmpeg.load({
        coreURL: await toBlobURL(`${fallbackURL}/ffmpeg-core.js`, 'text/javascript'),
        wasmURL: await toBlobURL(`${fallbackURL}/ffmpeg-core.wasm`, 'application/wasm'),
      });
      loadedMode = 'st';
      onStatus?.('Engine FFmpeg siap');
      return ffmpeg;
    }
  })();

  try {
    return await loadPromise;
  } catch (err) {
    loadPromise = null;
    ffmpegInstance = null;
    throw err;
  }
}

function parseTimeToSeconds(timeStr: string): number | null {
  const m = timeStr.match(/(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!m) return null;
  return parseFloat(m[1]) * 3600 + parseFloat(m[2]) * 60 + parseFloat(m[3]);
}

export async function probeBasicVideoElement(file: File): Promise<{
  width: number;
  height: number;
  durationSec: number;
}> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;

    const cleanup = () => {
      URL.revokeObjectURL(url);
    };

    video.onloadedmetadata = () => {
      const width = video.videoWidth || 0;
      const height = video.videoHeight || 0;
      const durationSec = Number.isFinite(video.duration) ? video.duration : 0;
      cleanup();
      resolve({ width, height, durationSec });
    };

    video.onerror = () => {
      cleanup();
      reject(new Error('Gagal membaca file video. Pastikan format MP4, MOV, atau WebM valid.'));
    };

    video.src = url;
  });
}

function parseFFmpegLogsForMetadata(
  logs: string,
  fallback: { fileName: string; fileSizeBytes: number; width: number; height: number; durationSec: number }
): VideoMetadata {
  let { width, height, durationSec } = fallback;
  let fps: number | null = null;
  let videoCodec = 'H.264 / Unknown';
  let audioCodec = 'Tidak ada audio';
  let bitrateKbps: number | null = null;
  let colorSpace = 'Standar';

  const durMatch = logs.match(/Duration:\s*(\d+:\d+:\d+(?:\.\d+)?)/);
  if (durMatch) {
    const parsedDur = parseTimeToSeconds(durMatch[1]);
    if (parsedDur && parsedDur > 0) durationSec = parsedDur;
  }

  const brMatch = logs.match(/Duration:[^\n]*bitrate:\s*(\d+)\s*kb\/s/i);
  if (brMatch) {
    bitrateKbps = parseInt(brMatch[1], 10);
  } else if (durationSec > 0) {
    bitrateKbps = Math.round((fallback.fileSizeBytes * 8) / 1000 / durationSec);
  }

  const videoLineMatch = logs.match(/Stream #\d+:\d+[^\n]*Video:\s*([^\n]+)/i);
  if (videoLineMatch) {
    const vLine = videoLineMatch[1];

    const codecMatch = vLine.match(/^([a-zA-Z0-9_]+)/);
    if (codecMatch) {
      const raw = codecMatch[1].toUpperCase();
      videoCodec = raw === 'H264' ? 'H.264 (AVC)' : raw === 'HEVC' ? 'H.265 (HEVC)' : raw;
    }

    const resMatch = vLine.match(/(\d{2,5})x(\d{2,5})/);
    if (resMatch && (!width || !height)) {
      width = parseInt(resMatch[1], 10);
      height = parseInt(resMatch[2], 10);
    }

    const fpsMatch = vLine.match(/(\d+(?:\.\d+)?)\s*fps/i) || vLine.match(/(\d+(?:\.\d+)?)\s*tbr/i);
    if (fpsMatch) {
      fps = Math.round(parseFloat(fpsMatch[1]) * 100) / 100;
    }

    if (/bt709/i.test(vLine)) {
      colorSpace = 'BT.709 (HD)';
    } else if (/bt2020|smpte2084|arib-std-b67/i.test(vLine)) {
      colorSpace = 'HDR / BT.2020';
    } else if (/smpte170m|bt601/i.test(vLine)) {
      colorSpace = 'BT.601 (SD)';
    } else if (/yuv420p/i.test(vLine)) {
      colorSpace = 'YUV 4:2:0';
    }
  }

  const audioLineMatch = logs.match(/Stream #\d+:\d+[^\n]*Audio:\s*([a-zA-Z0-9_]+)/i);
  if (audioLineMatch) {
    audioCodec = audioLineMatch[1].toUpperCase();
  }

  return {
    fileName: fallback.fileName,
    fileSizeBytes: fallback.fileSizeBytes,
    width,
    height,
    durationSec,
    fps,
    videoCodec,
    audioCodec,
    bitrateKbps,
    colorSpace,
    aspectRatio: formatAspect(width, height),
  };
}

export async function probeVideoMetadata(
  file: File,
  onStatus?: (msg: string) => void
): Promise<VideoMetadata> {
  onStatus?.('Membaca metadata video secara instan...');
  const fastMeta = await probeVideoFast(file);
  if (fastMeta && fastMeta.width > 0 && fastMeta.height > 0) {
    return fastMeta;
  }

  const basic = await probeBasicVideoElement(file);

  try {
    const ffmpeg = await ensureFFmpeg(onStatus);
    const ext = file.name.split('.').pop()?.toLowerCase() || 'mp4';
    const probeName = `probe_in.${ext}`;
    currentLogs = [];

    await ffmpeg.writeFile(probeName, await fetchFile(file));
    await ffmpeg.exec(['-hide_banner', '-i', probeName]);
    await ffmpeg.deleteFile(probeName).catch(() => {});

    const logText = currentLogs.join('\n');
    return parseFFmpegLogsForMetadata(logText, {
      fileName: file.name,
      fileSizeBytes: file.size,
      ...basic,
    });
  } catch {
    const estBitrate =
      basic.durationSec > 0 ? Math.round((file.size * 8) / 1000 / basic.durationSec) : null;
    return {
      fileName: file.name,
      fileSizeBytes: file.size,
      width: basic.width,
      height: basic.height,
      durationSec: basic.durationSec,
      fps: null,
      videoCodec: 'MP4 / Video',
      audioCodec: 'AAC',
      bitrateKbps: estBitrate,
      colorSpace: 'Auto',
      aspectRatio: formatAspect(basic.width, basic.height),
    };
  }
}

export function resolveTargetFps(sourceFps: number | null, target: EncodeOptions['fpsTarget']): 30 | 60 {
  if (target === '30') return 30;
  if (target === '60') return 60;
  if (sourceFps && sourceFps >= 45) return 60;
  return 30;
}

export function resolveTargetBitrateMbps(
  targetFps: 30 | 60,
  preset: EncodeOptions['bitratePreset'],
  sourceBitrateKbps?: number | null
): { mbps: number; maxrateMbps: number; crf: string } {
  const srcMbps = sourceBitrateKbps && sourceBitrateKbps > 0 ? sourceBitrateKbps / 1000 : null;

  if (preset === 'balanced') {
    const mbps = targetFps === 60 ? 11.0 : 8.0;
    return { mbps, maxrateMbps: mbps * 2, crf: '18' };
  }
  if (preset === 'ultra') {
    const mbps = targetFps === 60 ? 22.0 : 16.0;
    return { mbps, maxrateMbps: mbps * 2, crf: '15' };
  }

  const minMbps = targetFps === 60 ? 15.0 : 12.0;
  const maxMbps = targetFps === 60 ? 20.0 : 16.0;
  const defaultMbps = targetFps === 60 ? 18.0 : 14.0;
  const mbps = srcMbps
    ? Math.round(Math.min(maxMbps, Math.max(minMbps, srcMbps)) * 10) / 10
    : defaultMbps;

  return { mbps, maxrateMbps: Math.round(mbps * 2 * 10) / 10, crf: '16' };
}

/**
 * Mengecek apakah video input sudah memenuhi syarat H.264 <=1080p <=62fps
 * sehingga bisa langsung di-copy (100% lossless verbatim seperti Vague Pulse) ke MPEG-TS (.mp4).
 */
export function isEligibleForSmartDirectCopy(
  sourceMeta: VideoMetadata,
  options: EncodeOptions
): boolean {
  if (!options.smartDirectCopy || !options.mpegTsContainer) return false;
  if (!/H\.264|AVC/i.test(sourceMeta.videoCodec)) return false;
  if (options.aspectMode !== 'preserve') return false;

  const shortSide = Math.min(sourceMeta.width, sourceMeta.height);
  const longSide = Math.max(sourceMeta.width, sourceMeta.height);
  if (shortSide > 1088 || longSide > 1928) return false;

  const fps = sourceMeta.fps ?? 30;
  if (fps > 63) return false;

  if (options.fpsTarget === '30' && Math.abs(fps - 30) > 2.5) return false;
  if (options.fpsTarget === '60' && Math.abs(fps - 60) > 3.5) return false;

  return true;
}

/**
 * Meremux buffer MP4 (H.264 + AAC) menjadi kontainer MPEG-TS (`0x47` 188-byte packets, Annex-B AUD)
 * ber-ekstensi `.mp4` — identik secara biner dengan metode anti-kompresi Vague Pulse.
 */
async function remuxH264Mp4BufferToMpegTs(
  mp4Bytes: Uint8Array,
  hasAudio: boolean,
  audioAlreadyAac: boolean,
  onStatus?: (msg: string) => void
): Promise<{ tsBuffer: ArrayBuffer; remuxCmd: string }> {
  const ffmpeg = await ensureFFmpeg(onStatus);
  const inFile = 'remux_h264_in.mp4';
  const outFile = 'remux_tiktok_out.ts';

  onStatus?.('Membungkus stream ke kontainer Anti-Kompresi MPEG-TS (.mp4)...');
  const safeCopy = new Uint8Array(mp4Bytes.byteLength);
  safeCopy.set(mp4Bytes);
  await ffmpeg.writeFile(inFile, safeCopy);

  const args: string[] = [
    '-y',
    '-hide_banner',
    '-i',
    inFile,
    '-map',
    '0:v:0',
    '-map',
    '0:a:0?',
    '-map_metadata',
    '-1',
    '-c:v',
    'copy',
    '-bsf:v',
    'h264_mp4toannexb',
  ];

  if (!hasAudio) {
    args.push('-an');
  } else if (audioAlreadyAac) {
    args.push('-c:a', 'copy');
  } else {
    args.push('-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-ac', '2');
  }

  args.push('-f', 'mpegts', outFile);

  currentLogs = [];
  const code = await ffmpeg.exec(args);
  if (code !== 0) {
    await ffmpeg.deleteFile(inFile).catch(() => {});
    const tail = currentLogs.slice(-8).join('\n');
    throw new Error(`Gagal membungkus kontainer MPEG-TS (kode ${code}): ${tail}`);
  }

  const tsData = await ffmpeg.readFile(outFile);
  await ffmpeg.deleteFile(inFile).catch(() => {});
  await ffmpeg.deleteFile(outFile).catch(() => {});

  const uint8 = tsData instanceof Uint8Array ? tsData : new TextEncoder().encode(String(tsData));
  const tsBuffer = new ArrayBuffer(uint8.byteLength);
  new Uint8Array(tsBuffer).set(uint8);

  return {
    tsBuffer,
    remuxCmd: `ffmpeg ${args.join(' ')}`,
  };
}

export function buildFFmpegArgs(
  inputName: string,
  outputName: string,
  sourceMeta: VideoMetadata,
  options: EncodeOptions
): { args: string[]; targetFps: 30 | 60; targetBitrateMbps: number } {
  const targetFps = resolveTargetFps(sourceMeta.fps, options.fpsTarget);
  const {
    mbps: baseMbps,
    maxrateMbps,
    crf: crfValue,
  } = resolveTargetBitrateMbps(targetFps, options.bitratePreset, sourceMeta.bitrateKbps);
  const targetDims = resolveOutputDimensions(sourceMeta.width, sourceMeta.height, options.aspectMode);

  const targetKbps = Math.round(baseMbps * 1000);
  const maxrateKbps = Math.round(maxrateMbps * 1000);
  const bufsizeKbps = maxrateKbps;

  const colorScaleFlags = options.colorGuard
    ? ':in_range=auto:out_range=tv:out_color_matrix=bt709'
    : '';

  const vfFilters: string[] = [];

  const alreadyExactSize =
    sourceMeta.width === targetDims.width && sourceMeta.height === targetDims.height;

  const isHdrInput = /HDR|BT\.2020/i.test(sourceMeta.colorSpace);

  if (!alreadyExactSize) {
    if (options.aspectMode === 'crop-9-16') {
      vfFilters.push(
        `scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos${colorScaleFlags},crop=1080:1920,setsar=1`
      );
    } else if (options.aspectMode === 'pad-9-16') {
      vfFilters.push(
        `scale=1080:1920:force_original_aspect_ratio=decrease:flags=lanczos${colorScaleFlags},pad=1080:1920:(ow-iw)/2:(oh-ih)/2:black,setsar=1`
      );
    } else {
      const isLandscape = sourceMeta.width > sourceMeta.height;
      if (isLandscape) {
        vfFilters.push(
          `scale=1920:1080:force_original_aspect_ratio=decrease:flags=lanczos${colorScaleFlags}`
        );
      } else {
        vfFilters.push(
          `scale=1080:1920:force_original_aspect_ratio=decrease:flags=lanczos${colorScaleFlags}`
        );
      }
      vfFilters.push('scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1');
    }
  } else if (options.colorGuard) {
    vfFilters.push('scale=iw:ih:in_range=auto:out_range=tv:out_color_matrix=bt709,setsar=1');
  } else {
    vfFilters.push('setsar=1');
  }

  if (options.colorGuard && isHdrInput) {
    vfFilters.push('eq=contrast=1.06:saturation=1.12');
  }

  if (options.sharpen === 'subtle') {
    vfFilters.push('unsharp=3:3:0.55:3:3:0.0');
  } else if (options.sharpen === 'crisp') {
    vfFilters.push('unsharp=3:3:0.90:3:3:0.0');
  }

  vfFilters.push(`fps=${targetFps}`);
  vfFilters.push('format=yuv420p');

  const args: string[] = ['-y', '-hide_banner', '-i', inputName, '-map', '0:v:0', '-map', '0:a:0?'];

  if (options.stripMetadata) {
    args.push('-map_metadata', '-1');
  }

  const safeThreads =
    typeof navigator !== 'undefined' && navigator.hardwareConcurrency
      ? Math.min(4, Math.max(2, navigator.hardwareConcurrency))
      : 4;

  args.push(
    '-vf',
    vfFilters.join(','),
    '-threads',
    String(safeThreads),
    '-c:v',
    'libx264',
    '-preset',
    options.ffmpegPreset,
    '-profile:v',
    'high',
    '-level:v',
    '5.0',
    '-bf',
    '0',
    '-crf',
    crfValue,
    '-b:v',
    `${targetKbps}k`,
    '-maxrate',
    `${maxrateKbps}k`,
    '-bufsize',
    `${bufsizeKbps}k`,
    '-x264-params',
    'aq-mode=2:aq-strength=1.0:deblock=-1,-1:bframes=0:ref=3',
    '-g',
    String(targetFps * 2),
    '-keyint_min',
    String(targetFps * 2),
    '-sc_threshold',
    '0',
    '-video_track_timescale',
    '15360',
    '-fps_mode',
    'cfr'
  );

  if (options.colorGuard) {
    args.push(
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-colorspace',
      'bt709',
      '-color_range',
      'tv'
    );
  }

  if (sourceMeta.audioCodec === 'Tidak ada audio') {
    args.push('-an');
  } else if (sourceMeta.audioCodec === 'AAC') {
    args.push('-c:a', 'copy');
  } else {
    args.push('-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-ac', '2');
  }

  args.push('-movflags', '+faststart', outputName);

  return {
    args,
    targetFps,
    targetBitrateMbps: baseMbps,
  };
}

async function runSmartDirectMpegTsCopy(
  file: File,
  sourceMeta: VideoMetadata,
  onStatus?: (msg: string) => void,
  onProgress?: (ratio: number) => void,
  onLogLine?: (line: string) => void
): Promise<EncodeResult> {
  const startTime = performance.now();
  onProgress?.(0.15);
  onStatus?.('Video sudah H.264 1080p! Menyalin piksel asli 100% ke kontainer Anti-Kompresi...');

  const srcBytes = await fetchFile(file);
  onProgress?.(0.45);

  const hasAudio = sourceMeta.audioCodec !== 'Tidak ada audio';
  const audioIsAac = sourceMeta.audioCodec === 'AAC';

  const { tsBuffer, remuxCmd } = await remuxH264Mp4BufferToMpegTs(
    srcBytes,
    hasAudio,
    audioIsAac,
    onStatus
  );

  onProgress?.(0.95);
  const blob = new Blob([tsBuffer], { type: 'video/mp4' });
  const url = URL.createObjectURL(blob);
  const previewUrl = URL.createObjectURL(file);

  const baseCleanName = file.name.replace(/\.[^/.]+$/, '');
  const fpsLabel = sourceMeta.fps ? Math.round(sourceMeta.fps) : 30;
  const finalDownloadName = `${baseCleanName}_CmryForge_${fpsLabel}fps.mp4`;

  const elapsedSec = Math.max(0.1, Math.round(((performance.now() - startTime) / 1000) * 10) / 10);
  onLogLine?.(
    `Direct H.264 Annex-B -> MPEG-TS (.mp4) | 100% Bit-Identical (${sourceMeta.bitrateKbps ?? '-'} kbps) | ${elapsedSec}s`
  );
  onProgress?.(1);
  onStatus?.(`Selesai dalam ${elapsedSec}s! 100% piksel asli dibungkus ke MPEG-TS (.mp4)`);

  return {
    blob,
    url,
    previewUrl,
    outputName: finalDownloadName,
    metadata: {
      ...sourceMeta,
      fileName: finalDownloadName,
      fileSizeBytes: blob.size,
      containerFormat: 'MPEG-TS (.mp4 Anti-Kompresi)',
    },
    elapsedSec,
    commandUsed: `${remuxCmd}  # 100% Lossless Stream Copy (Zero Re-encode)`,
    engineUsed: 'ffmpeg',
    wasDirectCopied: true,
    isMpegTsContainer: true,
  };
}

async function encodeWithFFmpeg(
  file: File,
  sourceMeta: VideoMetadata,
  options: EncodeOptions,
  onStatus?: (msg: string) => void,
  onProgress?: (ratio: number) => void,
  onLogLine?: (line: string) => void
): Promise<EncodeResult> {
  const startTime = performance.now();
  let highestProgress = 0.03;

  const maxEncRatio = options.mpegTsContainer ? 0.92 : 0.98;
  const reportProgress = (ratio: number) => {
    if (!Number.isFinite(ratio)) return;
    const scaled = ratio * maxEncRatio;
    const clamped = Math.max(highestProgress, Math.min(maxEncRatio, scaled));
    highestProgress = clamped;
    onProgress?.(clamped);
  };

  const handleLog = (message: string) => {
    onLogLine?.(message);

    const timeMatch = message.match(/time=(\d+:\d+:\d+(?:\.\d+)?)/);
    if (timeMatch && sourceMeta.durationSec > 0) {
      const encodedSec = parseTimeToSeconds(timeMatch[1]);
      if (encodedSec !== null) {
        reportProgress(encodedSec / sourceMeta.durationSec);
      }
    }

    const frameMatch = message.match(/frame=\s*(\d+)/);
    const fpsMatch = message.match(/fps=\s*([\d.]+)/);
    const speedMatch = message.match(/speed=\s*([\d.]+x)/);
    if (frameMatch) {
      const parts = [`Frame ${frameMatch[1]}`];
      if (fpsMatch && parseFloat(fpsMatch[1]) > 0) parts.push(`${fpsMatch[1]} fps`);
      if (speedMatch) parts.push(`Kecepatan ${speedMatch[1]}`);
      const modeTag = loadedMode === 'mt' ? 'FFmpeg MT' : 'FFmpeg';
      onStatus?.(`${modeTag} • ${parts.join(' • ')}`);
    }
  };

  const ffmpeg = await ensureFFmpeg(onStatus, reportProgress, handleLog);

  const ext = file.name.split('.').pop()?.toLowerCase() || 'mp4';
  const inputName = `source_input.${ext}`;
  const outputName = 'tiktok_1080p_hd.mp4';

  onStatus?.('Menyiapkan video ke memori WASM...');
  reportProgress(0.04);
  await ffmpeg.writeFile(inputName, await fetchFile(file));

  const { args, targetFps } = buildFFmpegArgs(inputName, outputName, sourceMeta, options);
  let commandUsed = `ffmpeg ${args.map((a) => (a.includes(',') || a.includes(' ') ? `"${a}"` : a)).join(' ')}`;

  onStatus?.(`Memulai FFmpeg ${loadedMode === 'mt' ? 'Multi-Thread ' : ''}1080p ${targetFps}fps...`);
  reportProgress(0.05);
  currentLogs = [];

  const exitCode = await ffmpeg.exec(args);
  if (exitCode !== 0) {
    await ffmpeg.deleteFile(inputName).catch(() => {});
    const tailLog = currentLogs.slice(-8).join('\n');
    throw new Error(`Proses FFmpeg gagal (kode ${exitCode}). Detail: ${tailLog}`);
  }

  onStatus?.('Membaca hasil & memverifikasi metadata output...');
  onProgress?.(0.93);

  const data = await ffmpeg.readFile(outputName);
  const mp4Uint8 = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
  const mp4ArrayBuffer = new ArrayBuffer(mp4Uint8.byteLength);
  new Uint8Array(mp4ArrayBuffer).set(mp4Uint8);

  const previewBlob = new Blob([mp4ArrayBuffer], { type: 'video/mp4' });
  const previewUrl = URL.createObjectURL(previewBlob);

  currentLogs = [];
  activeLogHandler = null;
  activeProgressHandler = null;
  await ffmpeg.exec(['-hide_banner', '-i', outputName]);
  const probeOutLogs = currentLogs.join('\n');

  await ffmpeg.deleteFile(inputName).catch(() => {});
  await ffmpeg.deleteFile(outputName).catch(() => {});

  const baseCleanName = file.name.replace(/\.[^/.]+$/, '');
  const finalDownloadName = `${baseCleanName}_CmryForge_${targetFps}fps.mp4`;

  const preMuxFileObj = new File([previewBlob], finalDownloadName, { type: 'video/mp4' });
  const basicOut = await probeBasicVideoElement(preMuxFileObj);

  const outputMeta = parseFFmpegLogsForMetadata(probeOutLogs, {
    fileName: finalDownloadName,
    fileSizeBytes: previewBlob.size,
    ...basicOut,
  });

  if (!outputMeta.fps) outputMeta.fps = targetFps;
  if (options.colorGuard) outputMeta.colorSpace = 'BT.709 (TV Range)';

  let finalBlob = previewBlob;
  let finalUrl = previewUrl;

  if (options.mpegTsContainer) {
    onProgress?.(0.96);
    const hasAudio = outputMeta.audioCodec !== 'Tidak ada audio';
    const { tsBuffer } = await remuxH264Mp4BufferToMpegTs(
      new Uint8Array(mp4ArrayBuffer),
      hasAudio,
      true,
      onStatus
    );
    finalBlob = new Blob([tsBuffer], { type: 'video/mp4' });
    finalUrl = URL.createObjectURL(finalBlob);
    outputMeta.fileSizeBytes = finalBlob.size;
    outputMeta.containerFormat = 'MPEG-TS (.mp4 Anti-Kompresi)';
    commandUsed += '  # -> remuxed -bsf:v h264_mp4toannexb -f mpegts (.mp4)';
  } else {
    outputMeta.containerFormat = 'MP4 (ISO-BMFF Faststart)';
  }

  const elapsedSec = Math.round(((performance.now() - startTime) / 1000) * 10) / 10;

  onProgress?.(1);
  onStatus?.(`Selesai dalam ${elapsedSec}s! Video siap di-upload ke TikTok Web`);

  return {
    blob: finalBlob,
    url: finalUrl,
    previewUrl,
    outputName: finalDownloadName,
    metadata: outputMeta,
    elapsedSec,
    commandUsed,
    engineUsed: 'ffmpeg',
    wasDirectCopied: false,
    isMpegTsContainer: options.mpegTsContainer,
  };
}

export async function encodeVideoForTikTok(
  file: File,
  sourceMeta: VideoMetadata,
  options: EncodeOptions,
  onStatus?: (msg: string) => void,
  onProgress?: (ratio: number) => void,
  onLogLine?: (line: string) => void
): Promise<EncodeResult> {
  // 1. Jika video sudah H.264 <=1080p <=60fps dan Smart Direct Copy aktif, lakukan 100% lossless remux ke MPEG-TS (.mp4) seperti Vague Pulse!
  if (isEligibleForSmartDirectCopy(sourceMeta, options)) {
    return runSmartDirectMpegTsCopy(file, sourceMeta, onStatus, onProgress, onLogLine);
  }

  const targetFps = resolveTargetFps(sourceMeta.fps, options.fpsTarget);
  const { mbps } = resolveTargetBitrateMbps(
    targetFps,
    options.bitratePreset,
    sourceMeta.bitrateKbps
  );

  // 2. Jika memilih Turbo GPU (WebCodecs), encode di GPU lalu bungkus ke MPEG-TS (.mp4) bila aktif
  if (options.engine === 'webcodecs' && isWebCodecsAvailable()) {
    try {
      const startTime = performance.now();
      const gpuRes = await encodeWithWebCodecsToMp4Buffer(
        file,
        sourceMeta,
        options,
        targetFps,
        mbps,
        onStatus,
        (r) => onProgress?.(options.mpegTsContainer ? r * 0.9 : r),
        onLogLine
      );

      let finalBlob = gpuRes.mp4Blob;
      let finalUrl = gpuRes.previewUrl;
      let cmd = gpuRes.commandUsed;

      if (options.mpegTsContainer) {
        onProgress?.(0.93);
        const hasAudio = gpuRes.metadata.audioCodec !== 'Tidak ada audio';
        const { tsBuffer } = await remuxH264Mp4BufferToMpegTs(
          new Uint8Array(gpuRes.mp4Buffer),
          hasAudio,
          true,
          onStatus
        );
        finalBlob = new Blob([tsBuffer], { type: 'video/mp4' });
        finalUrl = URL.createObjectURL(finalBlob);
        gpuRes.metadata.fileSizeBytes = finalBlob.size;
        gpuRes.metadata.containerFormat = 'MPEG-TS (.mp4 Anti-Kompresi)';
        cmd += ' -> FFmpeg -bsf:v h264_mp4toannexb -f mpegts (.mp4)';
      } else {
        gpuRes.metadata.containerFormat = 'MP4 (ISO-BMFF Faststart)';
      }

      const elapsedSec = Math.round(((performance.now() - startTime) / 1000) * 10) / 10;
      onProgress?.(1);
      onStatus?.(`Selesai dalam ${elapsedSec}s! Video siap di-upload ke TikTok Web`);

      return {
        blob: finalBlob,
        url: finalUrl,
        previewUrl: gpuRes.previewUrl,
        outputName: gpuRes.outputName,
        metadata: gpuRes.metadata,
        elapsedSec,
        commandUsed: cmd,
        engineUsed: 'webcodecs',
        wasDirectCopied: false,
        isMpegTsContainer: options.mpegTsContainer,
      };
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      onStatus?.('Codec tidak didukung GPU WebCodecs, otomatis beralih ke FFmpeg Multi-Thread...');
      onLogLine?.(`Fallback ke FFmpeg: ${reason}`);
    }
  }

  return encodeWithFFmpeg(file, sourceMeta, options, onStatus, onProgress, onLogLine);
}
