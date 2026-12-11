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
  if (!sec || !Number.isFinite(sec)) return '00:00.0';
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
    ? `${sourceMeta.width} × ${sourceMeta.height} (Asli)`
    : isLandscape
      ? '1920 × 1080'
      : '1080 × 1920';

  const rows = [
    {
      label: 'Kontainer',
      before: 'MP4 / MOV (moov)',
      after: outputMeta?.containerFormat
        ? outputMeta.containerFormat
        : mpegTsContainer
          ? 'MPEG-TS (.mp4)'
          : 'MP4 Faststart',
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
      before: sourceMeta.fps ? `${sourceMeta.fps} fps` : 'Auto',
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
          ? `${formatBitrate(sourceMeta.bitrateKbps)} (Verbatim)`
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
          : 'H.264 High@L5.0',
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
      label: 'Ukuran & durasi',
      before: `${formatBytes(sourceMeta.fileSizeBytes)} · ${formatDuration(sourceMeta.durationSec)}`,
      after: outputMeta
        ? `${formatBytes(outputMeta.fileSizeBytes)} · ${formatDuration(outputMeta.durationSec)}`
        : willDirectCopy
          ? `~${formatBytes(sourceMeta.fileSizeBytes)} · ${formatDuration(sourceMeta.durationSec)}`
          : `Sesuai encode · ${formatDuration(sourceMeta.durationSec)}`,
      highlight: false,
    },
  ];

  return (
    <div className="ink-card p-6 panel-reveal">
      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <FileVideo className="w-4 h-4 text-[#a3a9b8]" strokeWidth={1.5} />
          <h3 className="text-[14px] font-medium text-[#eef0f5] m-0">
            Inspeksi metadata dan kontainer
          </h3>
        </div>
        <span className="text-[12px] font-mono-num text-[#7a8296]">
          {outputMeta ? 'Terverifikasi' : 'Estimasi output'}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-[rgba(238,240,245,0.08)] text-[12px] text-[#7a8296]">
              <th className="py-2 pr-3 font-normal">Parameter</th>
              <th className="py-2 px-3 font-normal">File asli</th>
              <th className="py-2 px-2 font-normal w-6"></th>
              <th className="py-2 pl-3 font-normal text-right">
                {outputMeta ? 'Hasil output' : 'Target output'}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[rgba(238,240,245,0.06)] text-[13px]">
            {rows.map((row) => (
              <tr
                key={row.label}
                className="transition-colors duration-150 hover:bg-[#1a1e28]/60"
              >
                <td className="py-2.5 pr-3 text-[#a3a9b8]">{row.label}</td>
                <td className="py-2.5 px-3 font-mono-num text-[#a3a9b8]">{row.before}</td>
                <td className="py-2.5 px-2 text-[#7a8296]">
                  <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                </td>
                <td
                  className={`py-2.5 pl-3 font-mono-num text-right ${
                    outputMeta && row.highlight
                      ? 'text-[#4cc38a] font-medium'
                      : row.highlight
                        ? 'text-[#eef0f5] font-medium'
                        : 'text-[#a3a9b8]'
                  }`}
                >
                  <span className="inline-flex items-center justify-end gap-1.5">
                    {outputMeta && row.highlight && (
                      <CheckCircle2 className="w-4 h-4 text-[#4cc38a]" strokeWidth={1.5} />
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
