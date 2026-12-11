import { ArrowRight, Check } from 'lucide-react';

/**
 * Momen visual produk pada layar awal: menunjukkan alur pembungkusan stream video
 * dari input editor hingga kontainer Annex-B MPEG-TS (.mp4) dan tiga aturan unggah.
 */
export function PipelinePreviewCard() {
  const stages = [
    {
      step: '01',
      name: 'Input Sumber',
      spec: 'MP4 / MOV • H.264 atau HEVC',
      state: 'Asli',
    },
    {
      step: '02',
      name: 'Forge Mastering',
      spec: '1080×1920 • BT.709 • 3×3 CAS',
      state: '14 Mbps',
    },
    {
      step: '03',
      name: 'Paket MPEG-TS',
      spec: '0x47 188B • Annex-B (.mp4)',
      state: 'Siap Web',
      active: true,
    },
  ];

  const rules = [
    'Unggah lewat TikTok Web (browser Laptop atau Chrome HP mode Desktop)',
    'Set privasi ke Only you selama 30–60 detik sebelum diubah ke Everyone',
    'Jangan tambahkan filter, suara, atau teks di editor TikTok',
  ];

  return (
    <div className="ink-card p-6 flex flex-col justify-between gap-6">
      <div>
        <div className="flex items-center justify-between gap-3 mb-4">
          <h3 className="text-[14px] font-medium text-[#eef0f5] m-0">Alur pembungkusan video</h3>
          <span className="text-[12px] font-mono-num text-[#60a5fa]">0x47 Stream</span>
        </div>

        <div className="space-y-2">
          {stages.map((stage) => (
            <div
              key={stage.step}
              className={`p-3 rounded-[10px] border flex items-center justify-between gap-3 ${
                stage.active
                  ? 'bg-[#1a1e28] border-[#3b82f6]/35'
                  : 'bg-[#07080d] border-[rgba(238,240,245,0.08)]'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`w-6 h-6 rounded-[6px] text-[12px] font-mono-num flex items-center justify-center shrink-0 ${
                    stage.active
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
                className={`text-[12px] font-mono-num shrink-0 flex items-center gap-1 ${
                  stage.active ? 'text-[#60a5fa]' : 'text-[#a3a9b8]'
                }`}
              >
                {stage.active ? (
                  <Check className="w-3.5 h-3.5" strokeWidth={1.75} />
                ) : (
                  <ArrowRight className="w-3.5 h-3.5 text-[#7a8296]" strokeWidth={1.5} />
                )}
                {stage.state}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="pt-4 border-t border-[rgba(238,240,245,0.08)]">
        <div className="text-[13px] font-medium text-[#eef0f5] mb-3">
          Aturan unggah ke TikTok Web
        </div>
        <ul className="space-y-2.5 p-0 m-0 list-none text-[13px] text-[#a3a9b8]">
          {rules.map((rule, index) => (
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
