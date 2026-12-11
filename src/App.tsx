import React, { useState, useRef, useEffect } from 'react';
import {
  Upload,
  Sliders,
  Download,
  RefreshCw,
  Terminal,
  Check,
  AlertCircle,
  Eye,
  Trash2,
  ExternalLink,
  Copy,
} from 'lucide-react';
import type {
  AspectMode,
  BitratePreset,
  EncodeOptions,
  EncodeResult,
  EncoderEngine,
  FfmpegSpeedPreset,
  FpsTarget,
  SharpenLevel,
  VideoMetadata,
} from './types';
import {
  buildFFmpegArgs,
  encodeVideoForTikTok,
  isEligibleForSmartDirectCopy,
  probeVideoMetadata,
  resolveTargetFps,
} from './lib/ffmpegEncoder';
import { isWebCodecsAvailable } from './lib/webcodecsEncoder';
import { formatBytes, MetadataInspector } from './components/MetadataInspector';
import { SegmentedControl } from './components/SegmentedControl';
import { PipelinePreviewCard } from './components/PipelinePreviewCard';

const DEFAULT_OPTIONS: EncodeOptions = {
  engine: isWebCodecsAvailable() ? 'webcodecs' : 'ffmpeg',
  ffmpegPreset: 'veryfast',
  fpsTarget: 'auto',
  sharpen: 'subtle',
  colorGuard: true,
  bitratePreset: 'high',
  aspectMode: 'preserve',
  stripMetadata: true,
  mpegTsContainer: true,
  smartDirectCopy: true,
};

const TIKTOK_WEB_UPLOAD_URL = 'https://www.tiktok.com/tiktokstudio/upload';

/** Logo mark datar geometris CmryForge (bingkai tempa 9:16 + garis inti biru kobalt) */
function CmryForgeMark() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="3"
        y="2"
        width="14"
        height="16"
        rx="3"
        stroke="#60a5fa"
        strokeWidth="1.5"
      />
      <path d="M7 7.5H13M7 10H11.5M7 12.5H13" stroke="#eef0f5" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export default function App() {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState<string | null>(null);
  const [sourceMeta, setSourceMeta] = useState<VideoMetadata | null>(null);

  const [options, setOptions] = useState<EncodeOptions>(DEFAULT_OPTIONS);
  const [isDragging, setIsDragging] = useState(false);
  const [isProbing, setIsProbing] = useState(false);
  const [isEncoding, setIsEncoding] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [result, setResult] = useState<EncodeResult | null>(null);
  const [previewTab, setPreviewTab] = useState<'source' | 'encoded'>('source');
  const [showCommand, setShowCommand] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [lastLogLine, setLastLogLine] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const cleanupResultUrls = (res: EncodeResult | null) => {
    if (!res) return;
    if (res.url) URL.revokeObjectURL(res.url);
    if (res.previewUrl && res.previewUrl !== res.url) {
      URL.revokeObjectURL(res.previewUrl);
    }
  };

  useEffect(() => {
    return () => {
      if (sourcePreviewUrl) URL.revokeObjectURL(sourcePreviewUrl);
      cleanupResultUrls(result);
    };
  }, [sourcePreviewUrl, result]);

  const handleSelectFile = async (file: File) => {
    if (!file.type.startsWith('video/') && !/\.(mp4|mov|mkv|webm|m4v)$/i.test(file.name)) {
      setErrorMsg('Pilih file video dengan format MP4, MOV, WebM, atau MKV');
      return;
    }

    setErrorMsg(null);
    if (sourcePreviewUrl) URL.revokeObjectURL(sourcePreviewUrl);
    cleanupResultUrls(result);

    setResult(null);
    setPreviewTab('source');
    setProgress(0);

    const localUrl = URL.createObjectURL(file);
    setSourceFile(file);
    setSourcePreviewUrl(localUrl);
    setIsProbing(true);
    setStatusText('Membaca spesifikasi video asli...');

    try {
      const meta = await probeVideoMetadata(file, (msg) => setStatusText(msg));
      setSourceMeta(meta);
      setStatusText('');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal membaca metadata video';
      setErrorMsg(message);
      setSourceFile(null);
      setSourceMeta(null);
    } finally {
      setIsProbing(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      void handleSelectFile(dropped);
    }
  };

  const handleReset = () => {
    if (isEncoding) return;
    if (sourcePreviewUrl) URL.revokeObjectURL(sourcePreviewUrl);
    cleanupResultUrls(result);
    setSourceFile(null);
    setSourcePreviewUrl(null);
    setSourceMeta(null);
    setResult(null);
    setErrorMsg(null);
    setProgress(0);
    setStatusText('');
    setLastLogLine('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleStartEncode = async () => {
    if (!sourceFile || !sourceMeta || isEncoding) return;

    setErrorMsg(null);
    if (result) {
      cleanupResultUrls(result);
      setResult(null);
    }

    setIsEncoding(true);
    setProgress(0.04);
    setLastLogLine('');
    setStatusText('Menyiapkan pipeline mastering...');

    try {
      const encoded = await encodeVideoForTikTok(
        sourceFile,
        sourceMeta,
        options,
        (msg) => setStatusText(msg),
        (ratio) => setProgress(ratio),
        (line) => setLastLogLine(line)
      );
      setResult(encoded);
      setPreviewTab('encoded');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Terjadi kesalahan saat memproses video';
      setErrorMsg(message);
    } finally {
      setIsEncoding(false);
    }
  };

  const resolvedFps: 30 | 60 = sourceMeta ? resolveTargetFps(sourceMeta.fps, options.fpsTarget) : 30;
  const previewBuild = sourceMeta
    ? buildFFmpegArgs('input.mp4', 'output_1080p.mp4', sourceMeta, options)
    : null;

  const webcodecsReady = isWebCodecsAvailable();
  const willDirectCopy = sourceMeta ? isEligibleForSmartDirectCopy(sourceMeta, options) : false;

  const currentStage = !sourceFile ? 1 : !result ? 2 : 3;

  const handleCardSpotlight = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
  };

  const handleCopyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  };

  return (
    <div className="ink-shell">
      {/* Quiet Top Bar (64px) */}
      <header className="border-b border-[rgba(238,240,245,0.08)] bg-[#0b0d14]/90 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-[1360px] mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <CmryForgeMark />
            <span className="text-[16px] font-semibold tracking-tight text-[#eef0f5] truncate">
              CmryForge
            </span>
            <span className="hidden sm:inline-block text-[12px] font-mono-num text-[#7a8296] pl-2 border-l border-[rgba(238,240,245,0.08)]">
              MPEG-TS (.mp4)
            </span>
          </div>

          <div className="flex items-center gap-4 text-[13px] shrink-0">
            <div className="hidden md:flex items-center gap-2 text-[12px] font-mono-num text-[#7a8296]">
              {[
                { n: 1, label: 'Pilih video' },
                { n: 2, label: 'Atur tempa' },
                { n: 3, label: 'Unggah' },
              ].map((s, idx) => (
                <React.Fragment key={s.n}>
                  <span
                    className={`inline-flex items-center gap-1.5 transition-colors duration-200 ${
                      currentStage >= s.n ? 'text-[#eef0f5]' : 'text-[#7a8296]'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-[5px] flex items-center justify-center text-[11px] transition-colors duration-200 ${
                        currentStage > s.n
                          ? 'bg-[#4cc38a]/20 text-[#4cc38a]'
                          : currentStage === s.n
                            ? 'bg-[#2563eb] text-white'
                            : 'bg-[#1a1e28] text-[#7a8296]'
                      }`}
                    >
                      {currentStage > s.n ? '✓' : s.n}
                    </span>
                    {s.label}
                  </span>
                  {idx < 2 && <span className="text-[#363e52]">/</span>}
                </React.Fragment>
              ))}
            </div>
            <a
              href={TIKTOK_WEB_UPLOAD_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-ink-secondary no-underline"
            >
              <span>TikTok Web</span>
              <ExternalLink className="w-4 h-4 text-[#a3a9b8]" strokeWidth={1.5} />
            </a>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-[1360px] mx-auto px-6 py-8 sm:py-12">
        {/* Headline Area */}
        <div className="mb-8 enter-primary flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <h1 className="text-[28px] sm:text-[32px] leading-[1.15] font-medium text-[#eef0f5] tracking-[-0.02em] m-0 mb-3">
              Tempa kualitas video 1080p sebelum upload ke TikTok Web
            </h1>
            <p className="text-[14px] text-[#a3a9b8] m-0 leading-[1.6]">
              CmryForge membungkus stream video ke format{' '}
              <span className="text-[#eef0f5] font-medium">Annex-B MPEG-TS ber-ekstensi .mp4</span>{' '}
              tanpa header <span className="font-mono-num text-[#eef0f5]">moov</span> pemicu
              pemangkasan bitrate dan tanpa manipulasi{' '}
              <span className="font-mono-num text-[#eef0f5]">stts</span> pemicu auto-private.
            </p>
          </div>

          {sourceFile && (
            <button
              type="button"
              onClick={handleReset}
              disabled={isEncoding}
              className="btn-ink-secondary self-start md:self-auto"
            >
              <Trash2 className="w-4 h-4 text-[#a3a9b8]" strokeWidth={1.5} />
              <span>Ganti video</span>
            </button>
          )}
        </div>

        {errorMsg && (
          <div className="mb-6 p-4 rounded-[12px] bg-[#e5484d]/10 border border-[#e5484d]/30 flex items-center gap-3 text-[13px] text-[#eef0f5] panel-reveal">
            <AlertCircle className="w-4 h-4 text-[#e5484d] shrink-0" strokeWidth={1.5} />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Landing State vs Active Mastering Workspace */}
        {!sourceFile ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-7 enter-stagger-1 flex">
              <div
                role="button"
                tabIndex={0}
                aria-label="Pilih atau tarik file video ke sini"
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onPointerMove={handleCardSpotlight}
                className={`dropzone-surface spotlight-card w-full min-h-[360px] p-8 flex flex-col items-center justify-center text-center cursor-pointer ${
                  isDragging ? 'is-dragging' : ''
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/mp4,video/quicktime,video/webm,video/x-matroska,.mp4,.mov,.webm,.mkv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleSelectFile(f);
                  }}
                />

                <div className="dropzone-icon-box w-12 h-12 rounded-[12px] bg-[#1a1e28] border border-[rgba(238,240,245,0.12)] flex items-center justify-center mb-4">
                  <Upload className="w-4 h-4 text-[#60a5fa]" strokeWidth={1.5} />
                </div>

                <h2 className="text-[16px] font-medium text-[#eef0f5] m-0 mb-2">
                  Tarik video hasil edit ke sini atau klik untuk memilih file
                </h2>
                <p className="text-[13px] text-[#a3a9b8] m-0 mb-6 max-w-md leading-[1.5]">
                  Video H.264 1080p langsung disalin 100% utuh dalam waktu di bawah satu detik,
                  sedangkan video H.265/HEVC atau 4K otomatis dikonversi ke 1080p sebelum
                  dibungkus.
                </p>

                <span className="btn-cobalt pointer-events-none">
                  <span>Pilih file video</span>
                </span>

                <div className="mt-4 text-[12px] font-mono-num text-[#7a8296]">
                  MP4 · MOV · WebM · MKV — 30fps &amp; 60fps
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 enter-stagger-2 flex">
              <div className="w-full flex [&>*]:w-full">
                <PipelinePreviewCard />
              </div>
            </div>
          </div>
        ) : (
          /* Active Mastering Workspace */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 enter-primary">
            {/* Left Column: Controls & Metadata */}
            <div className="lg:col-span-7 space-y-6">
              <div onPointerMove={handleCardSpotlight} className="ink-card spotlight-card p-6">
                <div className="flex items-center justify-between gap-3 mb-6">
                  <div className="flex items-center gap-2.5">
                    <Sliders className="w-4 h-4 text-[#a3a9b8]" strokeWidth={1.5} />
                    <h2 className="text-[15px] font-medium text-[#eef0f5] m-0">
                      Pengaturan mastering dan kontainer
                    </h2>
                  </div>
                  {sourceMeta && (
                    <span className="text-[12px] font-mono-num text-[#7a8296] truncate max-w-[240px]">
                      {sourceMeta.fileName}
                    </span>
                  )}
                </div>

                <div className="space-y-5">
                  {/* Top Toggles (accessible native switch buttons) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={options.mpegTsContainer}
                      disabled={isEncoding}
                      onClick={() =>
                        setOptions((prev) => ({
                          ...prev,
                          mpegTsContainer: !prev.mpegTsContainer,
                        }))
                      }
                      className="ink-card-raised w-full text-left p-4 flex items-center justify-between gap-3 cursor-pointer select-none disabled:opacity-50"
                    >
                      <div>
                        <div className="text-[13px] font-medium text-[#eef0f5]">
                          Kontainer MPEG-TS (.mp4)
                        </div>
                        <div className="text-[12px] text-[#7a8296] mt-0.5">
                          Bypass pemangkasan bitrate moov
                        </div>
                      </div>
                      <span
                        aria-hidden="true"
                        className={`toggle-switch ${options.mpegTsContainer ? 'is-on' : ''}`}
                      >
                        <span className="toggle-knob" />
                      </span>
                    </button>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={options.smartDirectCopy}
                      disabled={isEncoding}
                      onClick={() =>
                        setOptions((prev) => ({
                          ...prev,
                          smartDirectCopy: !prev.smartDirectCopy,
                        }))
                      }
                      className="ink-card-raised w-full text-left p-4 flex items-center justify-between gap-3 cursor-pointer select-none disabled:opacity-50"
                    >
                      <div>
                        <div className="text-[13px] font-medium text-[#eef0f5]">
                          Smart Direct Copy (H.264)
                        </div>
                        <div className="text-[12px] text-[#7a8296] mt-0.5">
                          Salin utuh jika sudah H.264 1080p
                        </div>
                      </div>
                      <span
                        aria-hidden="true"
                        className={`toggle-switch ${options.smartDirectCopy ? 'is-on' : ''}`}
                      >
                        <span className="toggle-knob" />
                      </span>
                    </button>
                  </div>

                  {willDirectCopy && (
                    <div className="p-4 rounded-[10px] bg-[#2563eb]/10 border border-[#3b82f6]/30 text-[13px] text-[#eef0f5] leading-[1.5] panel-reveal">
                      <span className="font-medium text-[#60a5fa]">Mode Direct Copy aktif:</span>{' '}
                      Video sumber sudah berformat H.264 {sourceMeta?.width}×{sourceMeta?.height} (
                      {sourceMeta?.fps ?? 30} fps). Piksel dan bitrate asli disalin utuh tanpa
                      re-encode ke kontainer <span className="font-mono-num">MPEG-TS (.mp4)</span>.
                    </div>
                  )}

                  {/* Engine Selector */}
                  <div className={willDirectCopy ? 'opacity-50 transition-opacity duration-200' : 'transition-opacity duration-200'}>
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-[13px] font-medium text-[#eef0f5]">
                        Engine konversi (HEVC / 4K / re-encode)
                      </label>
                      <span className="text-[12px] text-[#7a8296]">
                        {options.engine === 'webcodecs' ? 'GPU WebCodecs' : 'CPU x264 Master'}
                      </span>
                    </div>
                    <SegmentedControl<EncoderEngine>
                      disabled={isEncoding || willDirectCopy}
                      value={options.engine}
                      onChange={(engine) => setOptions((prev) => ({ ...prev, engine }))}
                      columnsClass="grid-cols-1 sm:grid-cols-2"
                      options={[
                        {
                          id: 'webcodecs',
                          label: webcodecsReady
                            ? 'Turbo GPU (WebCodecs)'
                            : 'Turbo GPU (Tidak tersedia)',
                          disabled: !webcodecsReady,
                        },
                        {
                          id: 'ffmpeg',
                          label: 'FFmpeg x264 Master',
                        },
                      ]}
                    />

                    {options.engine === 'ffmpeg' && !willDirectCopy && (
                      <div className="mt-3 panel-reveal">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-[12px] text-[#a3a9b8]">Presisi encoder x264</span>
                        </div>
                        <SegmentedControl<FfmpegSpeedPreset>
                          compact
                          disabled={isEncoding}
                          value={options.ffmpegPreset}
                          onChange={(ffmpegPreset) =>
                            setOptions((prev) => ({ ...prev, ffmpegPreset }))
                          }
                          options={[
                            { id: 'superfast', label: 'Superfast' },
                            { id: 'veryfast', label: 'Seimbang' },
                            { id: 'faster', label: 'Presisi tinggi' },
                          ]}
                        />
                      </div>
                    )}
                  </div>

                  {/* FPS Control */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-[13px] font-medium text-[#eef0f5]">
                        Target frame rate (CFR)
                      </label>
                      <span className="text-[12px] font-mono-num text-[#7a8296]">
                        {sourceMeta?.fps
                          ? `Terdeteksi ${sourceMeta.fps} fps → ${resolvedFps} fps`
                          : `Output ${resolvedFps} fps`}
                      </span>
                    </div>
                    <SegmentedControl<FpsTarget>
                      disabled={isEncoding}
                      value={options.fpsTarget}
                      onChange={(fpsTarget) => setOptions((prev) => ({ ...prev, fpsTarget }))}
                      options={[
                        { id: 'auto', label: `Auto (${resolvedFps} fps)` },
                        { id: '30', label: 'Kunci 30 fps' },
                        { id: '60', label: 'Kunci 60 fps' },
                      ]}
                    />
                  </div>

                  {/* Sharpening & Bitrate */}
                  <div
                    className={`space-y-5 transition-opacity duration-200 ${
                      willDirectCopy ? 'opacity-50' : ''
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className="text-[13px] font-medium text-[#eef0f5]">
                          Fine-radius 3×3 detail sharpening
                        </label>
                      </div>
                      <SegmentedControl<SharpenLevel>
                        disabled={isEncoding || willDirectCopy}
                        value={options.sharpen}
                        onChange={(sharpen) => setOptions((prev) => ({ ...prev, sharpen }))}
                        options={[
                          { id: 'off', label: 'Natural' },
                          { id: 'subtle', label: 'Halus (Rekomendasi)' },
                          { id: 'crisp', label: 'Crisp HD+' },
                        ]}
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className="text-[13px] font-medium text-[#eef0f5]">
                          Bitrate re-encode
                        </label>
                        <span className="text-[12px] font-mono-num text-[#60a5fa]">
                          {previewBuild ? `~${previewBuild.targetBitrateMbps} Mbps` : ''}
                        </span>
                      </div>
                      <SegmentedControl<BitratePreset>
                        disabled={isEncoding || willDirectCopy}
                        value={options.bitratePreset}
                        onChange={(bitratePreset) =>
                          setOptions((prev) => ({ ...prev, bitratePreset }))
                        }
                        options={[
                          { id: 'balanced', label: 'Hemat (8–11 Mbps)' },
                          { id: 'high', label: 'Forge HQ (12–18 Mbps)' },
                          { id: 'ultra', label: 'Maksimal (16–22 Mbps)' },
                        ]}
                      />
                    </div>
                  </div>

                  {/* Aspect Mode */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-[13px] font-medium text-[#eef0f5]">
                        Mode dimensi 1080p
                      </label>
                    </div>
                    <SegmentedControl<AspectMode>
                      disabled={isEncoding}
                      value={options.aspectMode}
                      onChange={(aspectMode) => setOptions((prev) => ({ ...prev, aspectMode }))}
                      options={[
                        { id: 'preserve', label: 'Rasio asli' },
                        { id: 'pad-9-16', label: 'Fit 9:16' },
                        { id: 'crop-9-16', label: 'Full 9:16 (Crop)' },
                      ]}
                    />
                  </div>
                </div>

                {/* Progress & Primary CTA */}
                <div className="mt-6 pt-5 border-t border-[rgba(238,240,245,0.08)]">
                  {(isProbing || isEncoding) && (
                    <div className="mb-4 panel-reveal">
                      <div className="flex items-center justify-between text-[13px] mb-2">
                        <span className="text-[#eef0f5] flex items-center gap-2">
                          <RefreshCw className="w-4 h-4 text-[#60a5fa] animate-spin" strokeWidth={1.5} />
                          {statusText || 'Memproses video...'}
                        </span>
                        {isEncoding && (
                          <span className="font-mono-num text-[#eef0f5] font-medium">
                            {Math.round(progress * 100)}%
                          </span>
                        )}
                      </div>
                      <div className="progress-rail">
                        <div
                          className="progress-bar-fill"
                          style={{
                            transform: `scaleX(${
                              isProbing ? 0.25 : Math.max(0.04, Math.min(1, progress))
                            })`,
                          }}
                        />
                      </div>
                      {isEncoding && lastLogLine && (
                        <div className="mt-2 text-[12px] font-mono-num text-[#7a8296] truncate">
                          {lastLogLine}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setShowCommand((v) => !v)}
                      className="btn-ink-secondary"
                    >
                      <Terminal className="w-4 h-4 text-[#a3a9b8]" strokeWidth={1.5} />
                      <span>{showCommand ? 'Tutup parameter' : 'Parameter teknis'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleStartEncode}
                      disabled={isProbing || isEncoding || !sourceMeta}
                      className="btn-cobalt flex-1 sm:flex-initial min-w-[240px]"
                    >
                      {isEncoding ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" strokeWidth={1.5} />
                          <span>Sedang memproses</span>
                        </>
                      ) : result ? (
                        <>
                          <RefreshCw className="w-4 h-4" strokeWidth={1.5} />
                          <span>Proses ulang video</span>
                        </>
                      ) : willDirectCopy ? (
                        <>
                          <Check className="w-4 h-4" strokeWidth={1.75} />
                          <span>Bungkus MPEG-TS (Instan)</span>
                        </>
                      ) : (
                        <>
                          <Check className="w-4 h-4" strokeWidth={1.75} />
                          <span>Encode 1080p ({resolvedFps}fps)</span>
                        </>
                      )}
                    </button>
                  </div>

                  {previewBuild && (() => {
                    const activeCmd = result
                      ? result.commandUsed
                      : willDirectCopy
                        ? 'ffmpeg -y -i input.mp4 -map 0:v:0 -map 0:a:0? -map_metadata -1 -c:v copy -bsf:v h264_mp4toannexb -c:a copy -f mpegts output.mp4'
                        : options.engine === 'webcodecs'
                          ? `WebCodecs GPU H.264 1080p ${resolvedFps}fps (~${previewBuild.targetBitrateMbps} Mbps)${
                              options.mpegTsContainer
                                ? ' -> FFmpeg -bsf:v h264_mp4toannexb -f mpegts (.mp4)'
                                : ''
                            }`
                          : `ffmpeg ${previewBuild.args
                              .map((a) => (a.includes(',') || a.includes(' ') ? `"${a}"` : a))
                              .join(' ')}${
                              options.mpegTsContainer
                                ? ' -> remuxed -bsf:v h264_mp4toannexb -f mpegts (.mp4)'
                                : ''
                            }`;

                    return (
                      <div className={`accordion-grid ${showCommand ? 'is-open' : ''}`}>
                        <div className="accordion-inner">
                          <div className="p-4 rounded-[10px] bg-[#07080d] border border-[rgba(238,240,245,0.08)] flex items-start justify-between gap-3">
                            <code className="font-mono-num text-[12px] text-[#a3a9b8] overflow-x-auto break-all">
                              {activeCmd}
                            </code>
                            <button
                              type="button"
                              onClick={() => void handleCopyCommand(activeCmd)}
                              aria-label="Salin parameter teknis"
                              className="btn-ink-secondary !min-h-[32px] !px-2.5 !py-1 !text-[12px] shrink-0"
                            >
                              {copiedCmd ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-[#4cc38a]" strokeWidth={1.75} />
                                  <span>Tersalin</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5 text-[#a3a9b8]" strokeWidth={1.5} />
                                  <span>Salin</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {sourceMeta && (
                <MetadataInspector
                  sourceMeta={sourceMeta}
                  outputMeta={result?.metadata}
                  targetPreviewFps={resolvedFps}
                  targetPreviewMbps={previewBuild?.targetBitrateMbps ?? 14.0}
                  colorGuard={options.colorGuard}
                  mpegTsContainer={options.mpegTsContainer}
                  willDirectCopy={willDirectCopy}
                />
              )}
            </div>

            {/* Right Column: Video Monitor & Download */}
            <div className="lg:col-span-5 space-y-6">
              <div onPointerMove={handleCardSpotlight} className="ink-card spotlight-card p-6 lg:sticky lg:top-24">
                <div className="flex items-center justify-between gap-3 mb-4">
                  <div className="flex items-center gap-2">
                    <Eye className="w-4 h-4 text-[#a3a9b8]" strokeWidth={1.5} />
                    <span className="text-[14px] font-medium text-[#eef0f5]">
                      Monitor pratinjau
                    </span>
                  </div>

                  {result && (
                    <div className="w-[200px]">
                      <SegmentedControl<'source' | 'encoded'>
                        compact
                        value={previewTab}
                        onChange={(tab) => setPreviewTab(tab)}
                        options={[
                          { id: 'source', label: 'Video asli' },
                          { id: 'encoded', label: 'Hasil HD' },
                        ]}
                      />
                    </div>
                  )}
                </div>

                {/* Video Player */}
                <div className="monitor-frame flex items-center justify-center aspect-[9/14] max-h-[464px] w-full mx-auto">
                  {previewTab === 'encoded' && result ? (
                    <video
                      key={result.previewUrl}
                      src={result.previewUrl}
                      controls
                      playsInline
                      className="w-full h-full object-contain bg-black"
                    />
                  ) : sourcePreviewUrl ? (
                    <video
                      key={sourcePreviewUrl}
                      src={sourcePreviewUrl}
                      controls
                      playsInline
                      className="w-full h-full object-contain bg-black"
                    />
                  ) : null}

                  <div className="absolute top-3 left-3 px-2.5 py-1 rounded-[6px] bg-[#07080d]/85 backdrop-blur-sm border border-[rgba(238,240,245,0.14)] text-[12px] font-mono-num text-[#eef0f5] pointer-events-none">
                    {previewTab === 'encoded' && result
                      ? `${result.isMpegTsContainer ? 'MPEG-TS' : 'MP4'} · ${
                          result.metadata.width
                        }×${result.metadata.height} · ${result.metadata.fps ?? resolvedFps}fps`
                      : sourceMeta
                        ? `Asli · ${sourceMeta.width}×${sourceMeta.height}${
                            sourceMeta.fps ? ` · ${sourceMeta.fps}fps` : ''
                          }`
                        : 'Memuat metadata...'}
                  </div>
                </div>

                {/* Download & Upload Guide */}
                {result ? (
                  <div className="mt-5 pt-5 border-t border-[rgba(238,240,245,0.08)] panel-reveal space-y-4">
                    <div className="flex items-center justify-between text-[13px]">
                      <span className="text-[#4cc38a] font-medium flex items-center gap-1.5">
                        <Check className="w-4 h-4" strokeWidth={1.75} />
                        {result.wasDirectCopied
                          ? `Siap unggah · ${formatBytes(result.metadata.fileSizeBytes)}`
                          : `Selesai · ${formatBytes(result.metadata.fileSizeBytes)}`}
                      </span>
                      <span className="font-mono-num text-[#7a8296]">{result.elapsedSec}s</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <a
                        href={result.url}
                        download={result.outputName}
                        className="btn-cobalt w-full no-underline"
                      >
                        <Download className="w-4 h-4" strokeWidth={1.5} />
                        <span>Download (.mp4)</span>
                      </a>

                      <a
                        href={TIKTOK_WEB_UPLOAD_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-ink-secondary w-full no-underline !min-h-[44px]"
                      >
                        <span>Buka TikTok Web</span>
                        <ExternalLink className="w-4 h-4 text-[#a3a9b8]" strokeWidth={1.5} />
                      </a>
                    </div>

                    <div className="ink-card-raised p-4 text-[12px] text-[#a3a9b8] space-y-2 leading-[1.5]">
                      <div className="font-medium text-[#eef0f5]">
                        Panduan unggah ke TikTok Web
                      </div>
                      <div>
                        1. Unggah lewat Laptop atau Chrome HP (mode Desktop) dengan memilih file
                        langsung dari folder <span className="text-[#eef0f5]">Files / Downloads</span>
                      </div>
                      <div>
                        2. Set privasi awal ke <span className="text-[#eef0f5]">Only you</span>, klik
                        Post, tunggu 30–60 detik, lalu ubah ke{' '}
                        <span className="text-[#eef0f5]">Everyone</span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="mt-4 flex items-center justify-between text-[12px] text-[#7a8296]">
                    <span>Privasi aman, diproses lokal di perangkat Anda</span>
                    {sourceMeta && (
                      <span className="font-mono-num">{formatBytes(sourceMeta.fileSizeBytes)}</span>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
