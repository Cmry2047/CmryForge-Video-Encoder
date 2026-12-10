export interface VideoMetadata {
  fileName: string;
  fileSizeBytes: number;
  width: number;
  height: number;
  durationSec: number;
  fps: number | null;
  videoCodec: string;
  audioCodec: string;
  bitrateKbps: number | null;
  colorSpace: string;
  aspectRatio: string;
  containerFormat?: string;
}

export type FpsTarget = 'auto' | '30' | '60';
export type SharpenLevel = 'off' | 'subtle' | 'crisp';
export type BitratePreset = 'balanced' | 'high' | 'ultra';
export type AspectMode = 'preserve' | 'pad-9-16' | 'crop-9-16';
export type EncoderEngine = 'webcodecs' | 'ffmpeg';
export type FfmpegSpeedPreset = 'superfast' | 'veryfast' | 'faster';

export interface EncodeOptions {
  engine: EncoderEngine;
  ffmpegPreset: FfmpegSpeedPreset;
  fpsTarget: FpsTarget;
  sharpen: SharpenLevel;
  colorGuard: boolean;
  bitratePreset: BitratePreset;
  aspectMode: AspectMode;
  stripMetadata: boolean;
  mpegTsContainer: boolean;
  smartDirectCopy: boolean;
}

export interface EncodeResult {
  blob: Blob;
  url: string;
  previewUrl: string;
  outputName: string;
  metadata: VideoMetadata;
  elapsedSec: number;
  commandUsed: string;
  engineUsed: EncoderEngine;
  wasDirectCopied: boolean;
  isMpegTsContainer: boolean;
}
