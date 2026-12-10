import React, { useState, useRef, useEffect } from 'react';
import {
  Upload,
  Sliders,
  Download,
  RefreshCw,
  ShieldCheck,
  Film,
  Terminal,
  Check,
  AlertCircle,
  Eye,
  Trash2,
  Zap,
  ExternalLink,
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

const DEFAULT_OPTIONS: EncodeOptions = {
  engine: isWebCodecsAvailable() ? 'webcodecs' : 'ffmpeg',
  ffmpegPreset: 'veryfast',
  fpsTarget: '60',
  sharpen: 'subtle',
  colorGuard: true,
  bitratePreset: 'high',
  aspectMode: 'preserve',
  stripMetadata: true,
  mpegTsContainer: true,
  smartDirectCopy: true,
};

const TIKTOK_WEB_UPLOAD_URL = 'https://www.tiktok.com/tiktokstudio/upload';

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
      setErrorMsg('Pilih file video yang valid (MP4, MOV, WebM, atau MKV).');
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
    setStatusText('Membaca spesifikasi & frame rate video asli...');

    try {
      const meta = await probeVideoMetadata(file, (msg) => setStatusText(msg));
      setSourceMeta(meta);
      setStatusText('');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal membaca metadata video.';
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
    setStatusText('Menyiapkan pipeline mastering & kontainer anti-kompresi...');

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
      const message = err instanceof Error ? err.message : 'Terjadi kesalahan saat proses encode.';
      setErrorMsg(message);
    } finally {
      setIsEncoding(false);
    }
  };

  const resolvedFps: 30 | 60 = sourceMeta ? resolveTargetFps(sourceMeta.fps, options.fpsTarget) : 60;
  const previewBuild = sourceMeta
    ? buildFFmpegArgs('input.mp4', 'output_1080p.mp4', sourceMeta, options)
    : null;

  const webcodecsReady = isWebCodecsAvailable();
  const supportsSharedBuffer = typeof SharedArrayBuffer !== 'undefined';
  const willDirectCopy = sourceMeta ? isEligibleForSmartDirectCopy(sourceMeta, options) : false;

  return (
    <div className="studio-backdrop">
      {/* Header Navigation */}
      <header className="border-b border-white/[0.07] bg-[#0c0d10]/85 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#1a1d24] border border-white/[0.12] flex items-center justify-center shrink-0">
              <Film className="w-4 h-4 text-[#f43f5e]" strokeWidth={1.75} />
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[15px] font-semibold tracking-tight text-[#f1f3f7] truncate">
                CmryForge
              </span>
              <span className="hidden sm:inline-block text-[11px] font-mono-num text-[#10b981] px-2 py-0.5 rounded bg-[#10b981]/10 border border-[#10b981]/25">
                MPEG-TS (.mp4) Anti-Kompresi
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 text-[12px] text-[#9ba1b0] shrink-0">
            <a
              href={TIKTOK_WEB_UPLOAD_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary !py-1.5 !px-3 !text-[12px] no-underline"
            >
              <span>TikTok Web</span>
              <ExternalLink className="w-3.5 h-3.5 text-[#9ba1b0]" strokeWidth={1.6} />
            </a>
            <div className="hidden md:flex items-center gap-1.5 text-[#9ba1b0] bg-[#13151a] border border-white/[0.07] px-3 py-1.5 rounded-lg">
              <ShieldCheck className="w-3.5 h-3.5 text-[#10b981]" strokeWidth={1.75} />
              <span>100% Lokal di Browser (HP & Laptop)</span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-[1360px] mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {/* Intro Headline */}
        <div className="mb-7 animate-enter flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="text-[22px] sm:text-[28px] font-semibold text-[#f1f3f7] tracking-tight m-0 mb-2">
              Tempa kualitas video 1080p sebelum upload ke TikTok Web
            </h1>
            <p className="text-[14px] text-[#9ba1b0] m-0 max-w-2xl leading-relaxed">
              Menggunakan teknik pembungkusan{' '}
              <strong className="text-[#f1f3f7] font-medium">
                Annex-B MPEG-TS ber-ekstensi .mp4
              </strong>{' '}
              (tanpa header <span className="font-mono-num text-[#f1f3f7]">moov</span> yang memicu
              pemangkasan bitrate TikTok dan tanpa manipulasi{' '}
              <span className="font-mono-num text-[#f1f3f7]">stts</span> yang memicu auto-private).
            </p>
          </div>

          {sourceFile && (
            <button
              type="button"
              onClick={handleReset}
              disabled={isEncoding}
              className="btn-secondary self-start md:self-auto"
            >
              <Trash2 className="w-4 h-4 text-[#9ba1b0]" strokeWidth={1.6} />
              <span>Ganti Video</span>
            </button>
          )}
        </div>

        {errorMsg && (
          <div className="mb-6 p-4 rounded-xl bg-[#f43f5e]/10 border border-[#f43f5e]/30 flex items-start gap-3 text-[13px] text-[#f1f3f7] animate-panel">
            <AlertCircle className="w-4 h-4 text-[#f43f5e] shrink-0 mt-0.5" strokeWidth={1.75} />
            <div>{errorMsg}</div>
          </div>
        )}

        {/* Upload State vs Workspace State */}
        {!sourceFile ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-enter-delay-1">
            <div className="lg:col-span-8">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`dropzone-area min-h-[320px] sm:min-h-[350px] p-6 sm:p-8 flex flex-col items-center justify-center text-center cursor-pointer ${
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

                <div className="w-12 h-12 rounded-xl bg-[#1a1d24] border border-white/[0.1] flex items-center justify-center mb-4">
                  <Upload className="w-5 h-5 text-[#f43f5e]" strokeWidth={1.6} />
                </div>

                <h2 className="text-[16px] sm:text-[17px] font-medium text-[#f1f3f7] m-0 mb-1.5">
                  Tarik video hasil edit ke sini, atau klik untuk memilih file
                </h2>
                <p className="text-[13px] text-[#9ba1b0] m-0 mb-6 max-w-md">
                  Video H.264 1080p langsung disalin 100% utuh (&lt;1 detik). Video H.265/HEVC atau
                  4K otomatis dikonversi ke H.264 1080p ~14 Mbps lalu dibungkus ke MPEG-TS (.mp4).
                </p>

                <div className="flex flex-wrap items-center justify-center gap-2 text-[12px] font-mono-num text-[#9ba1b0]">
                  <span className="px-2.5 py-1 rounded-md bg-[#0c0d10] border border-white/[0.07]">
                    MPEG-TS (.mp4) Remux
                  </span>
                  <span className="px-2.5 py-1 rounded-md bg-[#0c0d10] border border-white/[0.07]">
                    Smart H.264 Direct Copy
                  </span>
                  <span className="px-2.5 py-1 rounded-md bg-[#0c0d10] border border-white/[0.07]">
                    HEVC/4K → H.264 14+ Mbps
                  </span>
                </div>
              </div>
            </div>

            {/* Technical Guide Card */}
            <div className="lg:col-span-4 studio-card p-6 flex flex-col justify-between">
              <div>
                <h3 className="text-[15px] font-medium text-[#f1f3f7] m-0 mb-4">
                  Aturan Wajib Saat Upload ke TikTok Web
                </h3>
                <ul className="space-y-3.5 p-0 m-0 list-none text-[13px] text-[#9ba1b0]">
                  <li className="flex items-start gap-2.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#10b981] mt-1.5 shrink-0" />
                    <span>
                      <strong className="text-[#f1f3f7] font-medium">
                        1. Upload via TikTok Web:
                      </strong>{' '}
                      Gunakan browser Laptop atau Chrome HP (aktifkan <em>Situs Desktop</em>) di{' '}
                      <span className="font-mono-num text-[#f1f3f7]">
                        tiktok.com/tiktokstudio/upload
                      </span>
                      .
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#f43f5e] mt-1.5 shrink-0" />
                    <span>
                      <strong className="text-[#f1f3f7] font-medium">
                        2. Set Private 30–60 Detik Dulu:
                      </strong>{' '}
                      Posting dengan privasi <strong>Only Me (Hanya Saya)</strong> terlebih dahulu,
                      tunggu <strong>30–60 detik</strong> sampai selesai diproses, lalu ubah privasi
                      ke <strong>Everyone (Publik)</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#22d3ee] mt-1.5 shrink-0" />
                    <span>
                      <strong className="text-[#f1f3f7] font-medium">
                        3. Jangan Edit Lagi di TikTok:
                      </strong>{' '}
                      Jangan menambahkan filter, stiker, atau suara dari editor TikTok agar stream
                      asli tidak di-render ulang.
                    </span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        ) : (
          /* Active Mastering Workspace */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-enter">
            {/* Left Column: Controls & Metadata */}
            <div className="lg:col-span-7 space-y-6">
              {/* Encoder Settings Card */}
              <div className="studio-card p-5 sm:p-6">
                <div className="flex items-center justify-between gap-3 mb-5">
                  <div className="flex items-center gap-2.5">
                    <Sliders className="w-4 h-4 text-[#f43f5e]" strokeWidth={1.75} />
                    <h2 className="text-[15px] font-medium text-[#f1f3f7] m-0">
                      Pengaturan Mastering & Kontainer
                    </h2>
                  </div>
                  {sourceMeta && (
                    <span className="text-[12px] font-mono-num text-[#9ba1b0] truncate max-w-[220px]">
                      {sourceMeta.fileName}
                    </span>
                  )}
                </div>

                <div className="space-y-5">
                  {/* Top Toggles: MPEG-TS Container & Smart Direct Copy */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div
                      onClick={() => {
                        if (!isEncoding) {
                          setOptions((prev) => ({
                            ...prev,
                            mpegTsContainer: !prev.mpegTsContainer,
                          }));
                        }
                      }}
                      className="studio-card-elevated p-3.5 flex items-center justify-between gap-3 cursor-pointer select-none border-[#10b981]/25"
                    >
                      <div>
                        <div className="text-[13px] font-medium text-[#f1f3f7]">
                          Kontainer MPEG-TS (.mp4)
                        </div>
                        <div className="text-[12px] text-[#10b981]">
                          Bypass kompresi header moov TikTok Web
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={options.mpegTsContainer}
                        disabled={isEncoding}
                        className={`toggle-track ${options.mpegTsContainer ? 'is-on' : ''}`}
                      >
                        <span className="toggle-thumb" />
                      </button>
                    </div>

                    <div
                      onClick={() => {
                        if (!isEncoding) {
                          setOptions((prev) => ({
                            ...prev,
                            smartDirectCopy: !prev.smartDirectCopy,
                          }));
                        }
                      }}
                      className="studio-card-elevated p-3.5 flex items-center justify-between gap-3 cursor-pointer select-none"
                    >
                      <div>
                        <div className="text-[13px] font-medium text-[#f1f3f7]">
                          Smart Direct Copy (H.264)
                        </div>
                        <div className="text-[12px] text-[#646a7a]">
                          Salin 100% utuh jika sudah H.264 ≤1080p
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={options.smartDirectCopy}
                        disabled={isEncoding}
                        className={`toggle-track ${options.smartDirectCopy ? 'is-on' : ''}`}
                      >
                        <span className="toggle-thumb" />
                      </button>
                    </div>
                  </div>

                  {willDirectCopy ? (
                    <div className="p-3.5 rounded-xl bg-[#10b981]/10 border border-[#10b981]/25 text-[12.5px] text-[#f1f3f7] leading-relaxed animate-panel">
                      <strong className="text-[#10b981]">Mode Direct Copy Aktif:</strong> Video ini
                      terdeteksi sudah <strong>H.264 {sourceMeta?.width}×{sourceMeta?.height}</strong>{' '}
                      ({sourceMeta?.fps ?? 60} fps). Piksel video &amp; bitrate asli Anda akan{' '}
                      <strong>disalin 100% utuh tanpa re-encode (&lt;1 detik)</strong> langsung ke
                      kontainer Anti-Kompresi <span className="font-mono-num">MPEG-TS (.mp4)</span>.
                    </div>
                  ) : sourceMeta && (sourceMeta.fps ?? 30) < 45 && resolvedFps === 60 ? (
                    <div className="p-3.5 rounded-xl bg-[#22d3ee]/10 border border-[#22d3ee]/25 text-[12.5px] text-[#f1f3f7] leading-relaxed animate-panel">
                      <strong className="text-[#22d3ee]">Proteksi 30fps → 60fps HD Aktif:</strong>{' '}
                      Video asli Anda ber-frame rate <strong>{sourceMeta.fps ?? 30} fps</strong>{' '}
                      (rawan masuk ke tier kompresi agresif TikTok). CmryForge otomatis membungkusnya
                      sebagai stream <strong>60 fps CFR</strong> (<em>frame-doubling</em> tanpa
                      distorsi) ke kontainer <span className="font-mono-num">MPEG-TS (.mp4)</span>{' '}
                      agar masuk ke <strong>tier 60fps HD TikTok</strong>.
                    </div>
                  ) : sourceMeta && resolvedFps === 30 ? (
                    <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[12.5px] text-[#f1f3f7] leading-relaxed animate-panel">
                      <strong className="text-amber-400">Peringatan Tier 30fps:</strong> TikTok
                      sering mengompres video 30fps lebih keras dibanding 60fps. Disarankan pilih{' '}
                      <strong>60 fps (Anti-Kompresi HD)</strong> di bawah agar kualitas kamera/editan
                      tetap tajam.
                    </div>
                  ) : null}

                  {/* Engine Selector (active when re-encode is needed) */}
                  <div className={willDirectCopy ? 'opacity-55' : ''}>
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-[13px] font-medium text-[#f1f3f7] flex items-center gap-1.5">
                        <Zap className="w-3.5 h-3.5 text-[#22d3ee]" strokeWidth={1.8} />
                        Engine Konversi (Untuk Video HEVC / 4K / Re-Encode)
                      </label>
                      <span className="text-[12px] text-[#9ba1b0]">
                        {options.engine === 'webcodecs'
                          ? 'GPU Cepat → otomatis dibungkus ke MPEG-TS'
                          : 'CPU x264 Master → otomatis dibungkus ke MPEG-TS'}
                      </span>
                    </div>
                    <div className="segment-group grid-cols-1 sm:grid-cols-2">
                      {(
                        [
                          {
                            id: 'webcodecs',
                            label: webcodecsReady
                              ? 'Turbo GPU (WebCodecs • Super Cepat)'
                              : 'Turbo GPU (Tidak tersedia)',
                            disabled: !webcodecsReady,
                          },
                          {
                            id: 'ffmpeg',
                            label: supportsSharedBuffer
                              ? 'FFmpeg x264 Master (Presisi Detail)'
                              : 'FFmpeg x264 Master',
                            disabled: false,
                          },
                        ] as { id: EncoderEngine; label: string; disabled: boolean }[]
                      ).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          disabled={isEncoding || item.disabled}
                          onClick={() => setOptions((prev) => ({ ...prev, engine: item.id }))}
                          className={`segment-btn ${options.engine === item.id ? 'is-active' : ''}`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>

                    {options.engine === 'ffmpeg' && !willDirectCopy && (
                      <div className="mt-3">
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-[12px] text-[#9ba1b0]">Presisi Encoder x264</span>
                        </div>
                        <div className="segment-group grid-cols-3">
                          {(
                            [
                              { id: 'superfast', label: 'Cepat (Superfast)' },
                              { id: 'veryfast', label: 'Seimbang (Rekomendasi)' },
                              { id: 'faster', label: 'Presisi Tinggi (Faster)' },
                            ] as { id: FfmpegSpeedPreset; label: string }[]
                          ).map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              disabled={isEncoding}
                              onClick={() =>
                                setOptions((prev) => ({ ...prev, ffmpegPreset: item.id }))
                              }
                              className={`segment-btn !py-1.5 !text-[12px] ${
                                options.ffmpegPreset === item.id ? 'is-active' : ''
                              }`}
                            >
                              {item.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 1. FPS Control */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-[13px] font-medium text-[#f1f3f7]">
                        Target Frame Rate (CFR)
                      </label>
                      <span className="text-[12px] font-mono-num text-[#9ba1b0]">
                        {sourceMeta?.fps
                          ? `Terdeteksi: ${sourceMeta.fps} fps → Output ${resolvedFps} fps`
                          : `Output: ${resolvedFps} fps`}
                      </span>
                    </div>
                    <div className="segment-group grid-cols-3">
                      {(
                        [
                          { id: '60', label: '60 fps (Anti-Kompresi HD)' },
                          { id: 'auto', label: `Ikuti Asli (${sourceMeta?.fps ? Math.round(sourceMeta.fps) : 30} fps)` },
                          { id: '30', label: 'Kunci 30 fps' },
                        ] as { id: FpsTarget; label: string }[]
                      ).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          disabled={isEncoding}
                          onClick={() => setOptions((prev) => ({ ...prev, fpsTarget: item.id }))}
                          className={`segment-btn ${options.fpsTarget === item.id ? 'is-active' : ''}`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 2. Smart Sharpening & Bitrate (dimmed when Direct Copy applies) */}
                  <div className={`space-y-5 ${willDirectCopy ? 'opacity-55' : ''}`}>
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className="text-[13px] font-medium text-[#f1f3f7]">
                          Fine-Radius 3×3 Detail Sharpening
                        </label>
                      </div>
                      <div className="segment-group grid-cols-3">
                        {(
                          [
                            { id: 'off', label: 'Mati (Natural)' },
                            { id: 'subtle', label: 'Halus (Rekomendasi)' },
                            { id: 'crisp', label: 'Crisp HD+' },
                          ] as { id: SharpenLevel; label: string }[]
                        ).map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            disabled={isEncoding || willDirectCopy}
                            onClick={() => setOptions((prev) => ({ ...prev, sharpen: item.id }))}
                            className={`segment-btn ${options.sharpen === item.id ? 'is-active' : ''}`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className="text-[13px] font-medium text-[#f1f3f7]">
                          Bitrate Re-Encode (Untuk Video HEVC / 4K)
                        </label>
                        <span className="text-[12px] font-mono-num text-[#9ba1b0]">
                          {previewBuild ? `~${previewBuild.targetBitrateMbps} Mbps` : ''}
                        </span>
                      </div>
                      <div className="segment-group grid-cols-3">
                        {(
                          [
                            { id: 'balanced', label: 'Hemat Kuota (8–11 Mbps)' },
                            { id: 'high', label: 'Forge HQ Lokal (12–18 Mbps)' },
                            { id: 'ultra', label: 'Maksimal (16–22 Mbps)' },
                          ] as { id: BitratePreset; label: string }[]
                        ).map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            disabled={isEncoding || willDirectCopy}
                            onClick={() =>
                              setOptions((prev) => ({ ...prev, bitratePreset: item.id }))
                            }
                            className={`segment-btn ${
                              options.bitratePreset === item.id ? 'is-active' : ''
                            }`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Aspect Ratio */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-[13px] font-medium text-[#f1f3f7]">
                        Mode Dimensi 1080p
                      </label>
                    </div>
                    <div className="segment-group grid-cols-3">
                      {(
                        [
                          { id: 'preserve', label: 'Ikuti Rasio Asli' },
                          { id: 'pad-9-16', label: 'Fit 9:16 (Letterbox)' },
                          { id: 'crop-9-16', label: 'Full 9:16 (Crop)' },
                        ] as { id: AspectMode; label: string }[]
                      ).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          disabled={isEncoding}
                          onClick={() => setOptions((prev) => ({ ...prev, aspectMode: item.id }))}
                          className={`segment-btn ${options.aspectMode === item.id ? 'is-active' : ''}`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Encode Progress or CTA */}
                <div className="mt-6 pt-5 border-t border-white/[0.07]">
                  {(isProbing || isEncoding) && (
                    <div className="mb-4 animate-panel">
                      <div className="flex items-center justify-between text-[13px] mb-2">
                        <span className="text-[#f1f3f7] flex items-center gap-2">
                          <RefreshCw className="w-3.5 h-3.5 text-[#f43f5e] animate-spin" />
                          {statusText || 'Memproses video...'}
                        </span>
                        {isEncoding && (
                          <span className="font-mono-num text-[#f1f3f7] font-medium">
                            {Math.round(progress * 100)}%
                          </span>
                        )}
                      </div>
                      <div className="progress-track">
                        <div
                          className="progress-fill"
                          style={{
                            width: `${isProbing ? 25 : Math.max(4, Math.round(progress * 100))}%`,
                          }}
                        />
                      </div>
                      {isEncoding && lastLogLine && (
                        <div className="mt-2 text-[11px] font-mono-num text-[#646a7a] truncate">
                          {lastLogLine}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setShowCommand((v) => !v)}
                      className="btn-secondary"
                    >
                      <Terminal className="w-4 h-4 text-[#9ba1b0]" strokeWidth={1.6} />
                      <span>{showCommand ? 'Sembunyikan Parameter' : 'Lihat Parameter Teknis'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleStartEncode}
                      disabled={isProbing || isEncoding || !sourceMeta}
                      className="btn-primary-encode flex-1 sm:flex-initial min-w-[240px]"
                    >
                      {isEncoding ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" strokeWidth={1.75} />
                          <span>Sedang Memproses...</span>
                        </>
                      ) : result ? (
                        <>
                          <RefreshCw className="w-4 h-4" strokeWidth={1.75} />
                          <span>Proses Ulang Video</span>
                        </>
                      ) : willDirectCopy ? (
                        <>
                          <Zap className="w-4 h-4" strokeWidth={2} />
                          <span>Bungkus Anti-Kompresi (Instan)</span>
                        </>
                      ) : (
                        <>
                          <Check className="w-4 h-4" strokeWidth={2} />
                          <span>Encode 1080p + Anti-Kompresi ({resolvedFps}fps)</span>
                        </>
                      )}
                    </button>
                  </div>

                  {showCommand && previewBuild && (
                    <div className="mt-4 p-3.5 rounded-xl bg-[#0c0d10] border border-white/[0.07] font-mono-num text-[12px] text-[#9ba1b0] overflow-x-auto animate-panel">
                      {result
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
                              }`}
                    </div>
                  )}
                </div>
              </div>

              {/* Metadata Inspector Table */}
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
              <div className="studio-card p-5 lg:sticky lg:top-24">
                <div className="flex items-center justify-between gap-2 mb-4">
                  <div className="flex items-center gap-2">
                    <Eye className="w-4 h-4 text-[#9ba1b0]" strokeWidth={1.6} />
                    <span className="text-[14px] font-medium text-[#f1f3f7]">
                      Monitor Pratinjau
                    </span>
                  </div>

                  {result && (
                    <div className="segment-group grid-cols-2 w-[210px]">
                      <button
                        type="button"
                        onClick={() => setPreviewTab('source')}
                        className={`segment-btn !py-1.5 !px-2.5 !text-[12px] ${
                          previewTab === 'source' ? 'is-active' : ''
                        }`}
                      >
                        Video Asli
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewTab('encoded')}
                        className={`segment-btn !py-1.5 !px-2.5 !text-[12px] ${
                          previewTab === 'encoded' ? 'is-active' : ''
                        }`}
                      >
                        Hasil HD
                      </button>
                    </div>
                  )}
                </div>

                {/* Video Player Container (uses previewUrl MP4 so browser can play/seek cleanly even when download is MPEG-TS .mp4) */}
                <div className="phone-preview-shell flex items-center justify-center aspect-[9/14] max-h-[470px] w-full mx-auto">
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

                  <div className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-black/75 backdrop-blur-sm border border-white/[0.12] text-[11px] font-mono-num text-[#f1f3f7] pointer-events-none">
                    {previewTab === 'encoded' && result
                      ? `${result.isMpegTsContainer ? 'MPEG-TS HD' : 'MASTER HD'} • ${
                          result.metadata.width
                        }×${result.metadata.height} • ${result.metadata.fps ?? resolvedFps}fps`
                      : sourceMeta
                        ? `ASLI • ${sourceMeta.width}×${sourceMeta.height}${
                            sourceMeta.fps ? ` • ${sourceMeta.fps}fps` : ''
                          }`
                        : 'Memuat metadata...'}
                  </div>
                </div>

                {/* Result Download Box */}
                {result ? (
                  <div className="mt-5 pt-5 border-t border-white/[0.07] animate-panel space-y-3">
                    <div className="flex items-center justify-between text-[13px]">
                      <span className="text-[#10b981] font-medium flex items-center gap-1.5">
                        <Check className="w-4 h-4" strokeWidth={2} />
                        {result.wasDirectCopied
                          ? `100% Verbatim MPEG-TS (${formatBytes(result.metadata.fileSizeBytes)})`
                          : `Siap Upload (${formatBytes(result.metadata.fileSizeBytes)})`}
                      </span>
                      <span className="font-mono-num text-[#646a7a]">{result.elapsedSec}s</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <a
                        href={result.url}
                        download={result.outputName}
                        className="btn-primary-encode w-full no-underline"
                      >
                        <Download className="w-4 h-4" strokeWidth={1.8} />
                        <span>1. Download File (.mp4)</span>
                      </a>

                      <a
                        href={TIKTOK_WEB_UPLOAD_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-secondary w-full no-underline justify-center !py-3"
                      >
                        <span>2. Buka TikTok Web</span>
                        <ExternalLink className="w-4 h-4 text-[#9ba1b0]" strokeWidth={1.7} />
                      </a>
                    </div>

                    <div className="studio-card-elevated p-3.5 text-[12px] text-[#9ba1b0] space-y-1.5 leading-relaxed">
                      <div className="font-medium text-[#f1f3f7]">
                        Langkah Upload agar Anti-Kompresi &amp; Tidak Auto-Private:
                      </div>
                      <div>
                        1. Upload lewat <strong className="text-[#f1f3f7]">TikTok Web</strong>{' '}
                        (Laptop atau Chrome HP Mode Desktop). Catatan: File MPEG-TS (.mp4) mungkin
                        tidak muncul thumbnail di galeri HP biasa — pilih langsung dari folder{' '}
                        <strong className="text-[#f1f3f7]">Files / Unduhan</strong>.
                      </div>
                      <div>
                        2. Set privasi postingan ke{' '}
                        <strong className="text-[#10b981]">Only Me (Private)</strong> dulu, klik
                        Post, tunggu <strong className="text-[#f1f3f7]">30–60 detik</strong>, baru
                        ubah privasi ke <strong className="text-[#f1f3f7]">Everyone (Public)</strong>.
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="mt-4 flex items-center justify-between text-[12px] text-[#646a7a]">
                    <span>Privasi aman: 100% diproses lokal di browser</span>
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
