import type { VideoMetadata } from '../types';
import { CheckCircle2, FileVideo, ArrowRight } from 'lucide-react';

interface MetadataTableProps {
  sourceMeta: VideoMetadata;
  outputMeta?: VideoMetadata | null;
  targetPreviewFps: 30 | 60;
  targetPreviewMbps: number;
  colorGuard: boolean;
  mpegTsContainer: boolean;
  willDirectCopy: boolean;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb < 1) {
    return `${(bytes / 1024).toFixed(0)} KB`;
  }
  return `${mb.toFixed(2)} MB`;
}

export function formatDuration(sec: number): string {
  if (!sec || !Number.isFinite(sec)) return '00:00';
  const mins = Math.floor(sec / 60);
  const rem = Math.floor(sec % 60);
  const ms = Math.round((sec % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}.${ms}`;
}

export function formatBitrate(kbps: number | null): string {
  if (!kbps || kbps <= 0) return '-';
  if (kbps >= 1000) {
    return `${(kbps / 1000).toFixed(2)} Mbps`;
  }
  return `${kbps} kbps`;
}

export function MetadataInspector({
  sourceMeta,
  outputMeta,
  targetPreviewFps,
  targetPreviewMbps,
  colorGuard,
  mpegTsContainer,
  willDirectCopy,
}: MetadataTableProps) {
  const isLandscape = sourceMeta.width > sourceMeta.height;
  const expectedRes = willDirectCopy
    ? `${sourceMeta.width} × ${sourceMeta.height} (100% Asli)`
    : isLandscape
      ? '1920 × 1080'
      : '1080 × 1920';

  const rows = [
    {
      label: 'Kontainer output',
      before: 'MP4 / MOV Standar (moov)',
      after: outputMeta?.containerFormat
        ? outputMeta.containerFormat
        : mpegTsContainer
          ? 'MPEG-TS (.mp4 Anti-Kompresi)'
          : 'MP4 (ISO-BMFF Faststart)',
      highlight: mpegTsContainer,
    },
    {
      label: 'Resolusi',
      before: `${sourceMeta.width} × ${sourceMeta.height}`,
      after: outputMeta ? `${outputMeta.width} × ${outputMeta.height}` : expectedRes,
      highlight: true,
    },
    {
      label: 'Frame rate',
      before: sourceMeta.fps ? `${sourceMeta.fps} fps` : 'VFR / Auto',
      after: outputMeta
        ? `${outputMeta.fps ?? targetPreviewFps} fps`
        : willDirectCopy
          ? `${sourceMeta.fps ?? 30} fps (Utuh)`
          : `${targetPreviewFps} fps (CFR)`,
      highlight: true,
    },
    {
      label: 'Bitrate video',
      before: formatBitrate(sourceMeta.bitrateKbps),
      after: outputMeta
        ? formatBitrate(outputMeta.bitrateKbps)
        : willDirectCopy
          ? `${formatBitrate(sourceMeta.bitrateKbps)} (100% Verbatim)`
          : `~${targetPreviewMbps.toFixed(1)} Mbps`,
      highlight: true,
    },
    {
      label: 'Video codec',
      before: sourceMeta.videoCodec,
      after: outputMeta
        ? outputMeta.videoCodec
        : willDirectCopy
          ? `${sourceMeta.videoCodec} (Direct Copy)`
          : 'H.264 (High@L5.0 • 0 B-Frames)',
      highlight: true,
    },
    {
      label: 'Color space',
      before: sourceMeta.colorSpace,
      after: outputMeta
        ? outputMeta.colorSpace
        : willDirectCopy
          ? `${sourceMeta.colorSpace} (Asli)`
          : colorGuard
            ? 'BT.709 (TV Range)'
            : sourceMeta.colorSpace,
      highlight: !willDirectCopy && colorGuard,
    },
    {
      label: 'Audio stream',
      before: sourceMeta.audioCodec,
      after: outputMeta
        ? outputMeta.audioCodec === 'Tidak ada audio'
          ? 'Tidak ada audio'
          : `${outputMeta.audioCodec} (Aktif)`
        : sourceMeta.audioCodec === 'Tidak ada audio'
          ? 'Tanpa audio'
          : sourceMeta.audioCodec === 'AAC'
            ? 'AAC (Direct Copy)'
            : 'AAC 128 kbps 48kHz',
      highlight: outputMeta ? outputMeta.audioCodec !== 'Tidak ada audio' : false,
    },
    {
      label: 'Ukuran file & durasi',
      before: `${formatBytes(sourceMeta.fileSizeBytes)} • ${formatDuration(sourceMeta.durationSec)}`,
      after: outputMeta
        ? `${formatBytes(outputMeta.fileSizeBytes)} • ${formatDuration(outputMeta.durationSec)}`
        : willDirectCopy
          ? `~${formatBytes(sourceMeta.fileSizeBytes)} • ${formatDuration(sourceMeta.durationSec)}`
          : `Dihitung setelah encode • ${formatDuration(sourceMeta.durationSec)}`,
      highlight: false,
    },
  ];

  return (
    <div className="studio-card p-5 animate-panel">
      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <FileVideo className="w-4 h-4 text-[#9ba1b0]" strokeWidth={1.6} />
          <h3 className="text-[14px] font-medium text-[#f1f3f7] m-0">
            Inspeksi Metadata & Kontainer
          </h3>
        </div>
        <span className="text-[12px] font-mono-num text-[#9ba1b0]">
          {outputMeta ? 'Terverifikasi (Siap Upload TikTok Web)' : 'Estimasi Output'}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-white/[0.07] text-[12px] text-[#646a7a]">
              <th className="py-2.5 pr-3 font-normal">Parameter</th>
              <th className="py-2.5 px-3 font-normal">File Asli</th>
              <th className="py-2.5 px-2 font-normal w-6"></th>
              <th className="py-2.5 pl-3 font-normal text-right">
                {outputMeta ? 'Hasil Output HD' : 'Target Output HD'}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05] text-[13px]">
            {rows.map((row) => (
              <tr key={row.label} className="transition-colors hover:bg-white/[0.015]">
                <td className="py-2.5 pr-3 text-[#9ba1b0]">{row.label}</td>
                <td className="py-2.5 px-3 font-mono-num text-[#9ba1b0]">{row.before}</td>
                <td className="py-2.5 px-2 text-[#646a7a]">
                  <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                </td>
                <td
                  className={`py-2.5 pl-3 font-mono-num text-right ${
                    outputMeta && row.highlight
                      ? 'text-[#10b981] font-medium'
                      : row.highlight
                        ? 'text-[#f1f3f7] font-medium'
                        : 'text-[#9ba1b0]'
                  }`}
                >
                  <span className="inline-flex items-center justify-end gap-1.5">
                    {outputMeta && row.highlight && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#10b981]" strokeWidth={1.75} />
                    )}
                    {row.after}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
