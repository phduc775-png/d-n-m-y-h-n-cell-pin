import React, { useMemo, useState } from 'react';
import { WelderConfig } from '../lib/welderPhysics';
import {
  generateOutTestFirmware,
  generateSpotWelderFirmware,
} from '../lib/firmwareGenerator';
import { Copy, Check, Download } from 'lucide-react';

interface FirmwareViewProps {
  config: WelderConfig;
  sketchKind: 'welder' | 'out_test';
  onChangeSketchKind: (next: 'welder' | 'out_test') => void;
}

export const FirmwareView: React.FC<FirmwareViewProps> = ({
  config,
  sketchKind,
  onChangeSketchKind,
}) => {
  const [copied, setCopied] = useState(false);

  const firmwareCode = useMemo(
    () =>
      sketchKind === 'welder'
        ? generateSpotWelderFirmware(config)
        : generateOutTestFirmware(),
    [config, sketchKind]
  );
  const lineCount = useMemo(() => firmwareCode.split('\n').length, [firmwareCode]);
  const fileName =
    sketchKind === 'welder'
      ? 'ThalloS_A123_SpotWelder.ino'
      : 'ThalloS_Test_FET_Onboard_OUT.ino';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(firmwareCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const el = document.createElement('textarea');
      el.value = firmwareCode;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([firmwareCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Build & Safety Summary */}
      <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-5">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-slate-500">
            Arduino STM32G031G8Ux · {lineCount} dòng
          </p>
          <h2 className="text-lg font-bold text-slate-900 mt-1">
            {sketchKind === 'welder'
              ? 'Firmware Máy Hàn 1S3P A123'
              : 'Code Test FET Onboard (OUT+ / LED 820Ω)'}
          </h2>
          <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-md mt-3">
            <button
              type="button"
              onClick={() => onChangeSketchKind('welder')}
              className={`py-1.5 px-2 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                sketchKind === 'welder'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Firmware Hàn Cell
            </button>
            <button
              type="button"
              onClick={() => onChangeSketchKind('out_test')}
              className={`py-1.5 px-2 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                sketchKind === 'out_test'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Test FET Onboard
            </button>
          </div>
          <p className="text-xs text-slate-600 mt-2.5 leading-relaxed">
            Đã tích hợp sẵn driver MiniST7735 + Font 5×7 gốc của bo SMOK Thallo S. Không cần cài thêm thư viện ngoài.
          </p>
        </div>

        {sketchKind === 'welder' ? (
          <div className="border-t border-slate-200 pt-4 space-y-2.5 text-xs">
            <div className="font-mono uppercase text-slate-500">Thay đổi so với firmware gốc</div>
            <div className="space-y-2 text-slate-700">
              <p>
                <strong>1. Chạy nguồn 5V Type-C:</strong> Giữ <code className="font-mono text-slate-900">PA15</code> mức HIGH vĩnh viễn, bỏ tự tắt nguồn khi áp <code className="font-mono text-slate-900">PA5</code> thấp.
              </p>
              <p>
                <strong>2. Chuẩn pin 1S3P A123:</strong> Đổi ngưỡng cắt tải từ 2.85V (Li-Ion) xuống <code className="font-mono text-slate-900">{config.a123LoadMinMv} mV</code> cho LiFePO4 ({config.pa5Connected ? 'đang bật đọc PA5' : 'đang tắt kiểm tra PA5'}).
              </p>
              <p>
                <strong>3. Đọc chạm kim trên đầu ra bo:</strong>{' '}
                {config.probeSenseMode === 'drain_voltage' ? (
                  <>
                    Bật <code className="font-mono text-slate-900">PROBE_SENSE_DRAIN=1</code>: đọc áp kim 2 (DRAIN) qua cầu <code className="font-mono text-slate-900">10kΩ/10kΩ + 1N4001</code> vào <code className="font-mono text-slate-900">PA6 (OUT+)</code> (&gt; 0.95V), tự trễ {config.preDelayMs}ms rồi phóng xung P1={config.pulse1Ms}ms / Gap={config.gapMs}ms / P2={config.pulse2Ms}ms.
                  </>
                ) : (
                  <>
                    Chế độ đo trở <code className="font-mono text-slate-900">PA6/PB0</code> (&lt; {config.touchThresholdMohm} mΩ), tự đếm trễ {config.preDelayMs}ms rồi phóng xung P1={config.pulse1Ms}ms / Gap={config.gapMs}ms / P2={config.pulse2Ms}ms.
                  </>
                )}
              </p>
              <p>
                <strong>4. Tương thích tầng BOM &amp; FET TEST:</strong> Giữ LEFT + RIGHT để vào <code className="font-mono text-slate-900">FETTST</code>, bấm FIRE xuất xung 1Hz ra <code className="font-mono text-slate-900">PA1/PA4</code> thử nháy LED xanh qua <code className="font-mono text-slate-900">BC817 → NE555</code>.
              </p>
            </div>
          </div>
        ) : (
          <div className="border-t border-slate-200 pt-4 space-y-2.5 text-xs">
            <div className="font-mono uppercase text-slate-500">Đối chiếu firmware gốc SMOK HPT-M512A &amp; test LED 820Ω</div>
            <div className="space-y-2 text-slate-700">
              <p>
                <strong>1. Chân kích gốc đã giải mã:</strong> Chỉ có <code className="font-mono text-slate-900">PA1 (TIM2_CH2, 20kHz, Pull-Down)</code> lái tầng FET; <code className="font-mono text-slate-900">PA4</code> luôn giữ <code className="font-mono text-slate-900">LOW</code> ở firmware gốc nên Mode 3/5 và 5/5 đã khóa <code className="font-mono text-slate-900">PA4 = LOW</code>.
              </p>
              <p>
                <strong>2. Đấu đúng LED 3 chân + 820Ω:</strong> Chân chung LED → <code className="font-mono text-slate-900">GND (OUT-)</code>; chân màu LED → qua trở <code className="font-mono text-slate-900">820Ω</code> → <code className="font-mono text-slate-900">OUT+</code>. Khi chuyển sang Mode <code className="font-mono text-slate-900">1/5 GPIO 1Hz</code>, có thể chạm đầu trở 820Ω thẳng vào chân <code className="font-mono text-slate-900">PA1</code> hoặc <code className="font-mono text-slate-900">PA4</code> để thấy LED sáng rõ 3.3V.
              </p>
              <p>
                <strong>3. Vì sao OUT+ đo 1.2V ↔ 0.xxV (LED tối):</strong> Trong firmware gốc, cổng 5V Type-C (<code className="font-mono text-slate-900">PA3</code>) chỉ qua <code className="font-mono text-slate-900">PB8</code> nuôi mạch sạc pin chứ <strong>không cấp điện ra OUT+</strong>. Khi thiếu nguồn ở <code className="font-mono text-slate-900">B+</code> hoặc tầng công suất onboard đã hỏng, <code className="font-mono text-slate-900">OUT+</code> chỉ rò xung ~1.2V (dưới ngưỡng mở LED ≥ 1.8V).
              </p>
              <p>
                <strong>4. Kiểm tra màn TFT &amp; 3 nút:</strong> Màn kiểm tra <code className="font-mono text-amber-800">B+ &lt; 2.2V</code> trước, sau đó mới kết luận <code className="font-mono text-emerald-700">FET ONBOARD: SONG!</code> (≥ 1.8V) hoặc <code className="font-mono text-rose-700">OUT+ YEU (&lt;1.8V)</code>. Dùng <code className="font-mono text-slate-900">LEFT/RIGHT</code> đổi 5 chế độ, <code className="font-mono text-slate-900">FIRE</code> chạy/dừng, giữ <code className="font-mono text-slate-900">L+R</code> xoay màn 180°.
              </p>
            </div>
          </div>
        )}

        <div className="border-t border-slate-200 pt-4 space-y-1.5 text-xs">
          <div className="font-mono uppercase text-slate-500">Cài đặt nạp Arduino IDE</div>
          <ul className="space-y-1 font-mono text-slate-700">
            <li>· Board: STM32G031G8Ux</li>
            <li>· Upload: STM32CubeProgrammer (SWD)</li>
            <li>· Connect: Under Reset · Reset: Hardware</li>
            <li>· U(S)ART support: Disabled (none)</li>
          </ul>
        </div>

        <div className="border-t border-slate-200 pt-4 flex flex-col gap-2">
          <button
            type="button"
            onClick={handleDownload}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Tải file {fileName}</span>
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                <span>Đã sao chép toàn bộ mã!</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" aria-hidden="true" />
                <span>Sao chép toàn bộ mã (.ino)</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Right Code Viewer */}
      <section className="lg:col-span-8 bg-slate-950 border border-slate-800 rounded-lg overflow-hidden">
        <div className="px-4 py-3 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-3">
          <span className="font-mono text-xs text-slate-300 truncate min-w-0">
            {sketchKind === 'welder'
              ? `${fileName} · P1=${config.pulse1Ms}ms · Gap=${config.gapMs}ms · P2=${config.pulse2Ms}ms · Delay=${config.preDelayMs}ms`
              : `${fileName} · Test FET Onboard OUT+ (LED chung GND + 820Ω) · 3 nút 5 chế độ`}
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded transition-colors whitespace-nowrap shrink-0"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                <span>Đã chép</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sao chép</span>
              </>
            )}
          </button>
        </div>
        <pre
          data-testid="firmware-code"
          className="p-4 text-xs font-mono text-slate-200 overflow-x-auto max-h-[680px] leading-relaxed"
        >
          <code>{firmwareCode}</code>
        </pre>
      </section>
    </div>
  );
};
