import { useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';

interface PipelineStage {
  step: string;
  name: string;
  spec: string;
  state: string;
  detail: string;
}

const STAGES: PipelineStage[] = [
  {
    step: '01',
    name: 'Input Sumber',
    spec: 'MP4 / MOV · H.264 atau HEVC',
    state: 'Asli',
    detail: 'Membaca metadata FPS, resolusi, bitrate, dan audio langsung dari header file tanpa upload server',
  },
  {
    step: '02',
    name: 'Forge Mastering',
    spec: '1080×1920 · BT.709 · 3×3 CAS',
    state: '14 Mbps',
    detail: 'Video H.264 1080p disalin utuh (<1 detik), sedangkan HEVC/4K ditempa ke H.264 High@L5.0 BT.709',
  },
  {
    step: '03',
    name: 'Paket MPEG-TS',
    spec: '0x47 188B · Annex-B (.mp4)',
    state: 'Siap Web',
    detail: 'Membungkus bitstream ke kontainer broadcast MPEG-TS (.mp4) tanpa header moov pemicu kompresi',
  },
];

const RULES = [
  'Unggah lewat TikTok Web (browser Laptop atau Chrome HP mode Desktop)',
  'Set privasi ke Only you selama 30–60 detik sebelum diubah ke Everyone',
  'Jangan tambahkan filter, suara, atau teks di editor TikTok',
];

/**
 * Kartu interaktif alur pembungkusan video pada layar awal.
 */
export function PipelinePreviewCard() {
  const [selectedStep, setSelectedStep] = useState<string>('03');
  const activeStage = STAGES.find((s) => s.step === selectedStep) ?? STAGES[2];

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
  };

  return (
    <div
      onPointerMove={handlePointerMove}
      className="ink-card spotlight-card p-6 flex flex-col justify-between gap-5"
    >
      <div>
        <div className="flex items-center justify-between gap-3 mb-4">
          <h3 className="text-[14px] font-medium text-[#eef0f5] m-0">Alur pembungkusan video</h3>
          <span className="text-[12px] font-mono-num text-[#60a5fa]">0x47 Stream</span>
        </div>

        <div className="space-y-2" role="listbox" aria-label="Tahapan pipeline video">
          {STAGES.map((stage) => {
            const isSelected = stage.step === selectedStep;
            return (
              <button
                key={stage.step}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => setSelectedStep(stage.step)}
                className={`w-full text-left p-3 rounded-[10px] border flex items-center justify-between gap-3 cursor-pointer transition-[background-color,border-color,transform] duration-200 active:scale-[0.99] ${
                  isSelected
                    ? 'bg-[#19243d]/85 border-[#3b82f6]/45 shadow-[inset_0_1px_0_rgba(147,197,253,0.16)]'
                    : 'bg-[#07080d]/90 border-[rgba(238,240,245,0.08)] hover:border-[rgba(238,240,245,0.18)] hover:bg-[#141926]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-[6px] text-[12px] font-mono-num flex items-center justify-center shrink-0 transition-colors duration-200 ${
                      isSelected
                        ? 'bg-[#2563eb] text-white'
                        : 'bg-[#1a1e28] text-[#a3a9b8] border border-[rgba(238,240,245,0.08)]'
                    }`}
                  >
                    {stage.step}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-[#eef0f5] truncate">
                      {stage.name}
                    </div>
                    <div className="text-[12px] font-mono-num text-[#7a8296] truncate">
                      {stage.spec}
                    </div>
                  </div>
                </div>
                <span
                  className={`text-[12px] font-mono-num shrink-0 flex items-center gap-1 transition-colors duration-200 ${
                    isSelected ? 'text-[#60a5fa]' : 'text-[#a3a9b8]'
                  }`}
                >
                  {stage.step === '03' ? (
                    <Check className="w-3.5 h-3.5" strokeWidth={1.75} />
                  ) : (
                    <ArrowRight className="w-3.5 h-3.5 text-[#7a8296]" strokeWidth={1.5} />
                  )}
                  {stage.state}
                </span>
              </button>
            );
          })}
        </div>

        {/* Live Selected Stage Spec Detail */}
        <div
          key={activeStage.step}
          className="mt-3 p-3 rounded-[10px] bg-[#07080d] border border-[rgba(238,240,245,0.08)] text-[12px] text-[#a3a9b8] leading-[1.5] panel-reveal"
        >
          <span className="font-mono-num text-[#60a5fa] mr-2">[{activeStage.step}]</span>
          {activeStage.detail}
        </div>
      </div>

      <div className="pt-4 border-t border-[rgba(238,240,245,0.08)]">
        <div className="text-[13px] font-medium text-[#eef0f5] mb-3">
          Aturan unggah ke TikTok Web
        </div>
        <ul className="space-y-2.5 p-0 m-0 list-none text-[13px] text-[#a3a9b8]">
          {RULES.map((rule, index) => (
            <li key={rule} className="flex items-start gap-2.5">
              <span className="w-5 text-[12px] font-mono-num text-[#60a5fa] shrink-0 pt-0.5">
                {String(index + 1).padStart(2, '0')}
              </span>
              <span className="leading-[1.45]">{rule}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
