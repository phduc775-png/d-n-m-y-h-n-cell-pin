import React from 'react';
import {
  BoardDiagnostic,
  WelderConfig,
  evaluateBoardDiagnostic,
} from '../lib/welderPhysics';
import { CheckCircle2, AlertTriangle, Wrench, ArrowRight } from 'lucide-react';

interface DiagnosticViewProps {
  diagnostic: BoardDiagnostic;
  onChangeDiagnostic: (next: BoardDiagnostic) => void;
  config: WelderConfig;
  onChangeConfig: (next: WelderConfig) => void;
  onJumpToSimulator: () => void;
  onJumpToFirmware: () => void;
  onJumpToOnboardFetTest: () => void;
}

const PINOUT_ROWS = [
  {
    pin: 'PA3 / PB8 / PC6',
    orig: 'VBUS / CHG_EN / CHG_STAT',
    role: 'PA3 báo 5V Type-C kéo PB8=LOW mở IC sạc vào B+ (5V USB không cấp trực tiếp ra OUT+)',
    status: 'Đã giải mã 100%',
  },
  {
    pin: 'PA15',
    orig: 'PIN_PWR_LATCH',
    role: 'Khóa nguồn mạch — Firmware gốc & mới đều kéo HIGH để giữ nguồn hệ thống',
    status: 'Đã giữ HIGH',
  },
  {
    pin: 'PA6 / PB0 / PA7 / PA8',
    orig: 'Mạch đo trở & ngắt TIM2_CH3',
    role: 'PA8 kích đo trở, PA6 còn được ngắt nội bộ TIM2_CH3 lấy mẫu giữa xung bảo vệ ngắn mạch',
    status: 'Đo trở / chạm kim',
  },
  {
    pin: 'PA1 (TIM2_CH2)',
    orig: 'PIN_PWM_FIRE (AF2, Pull-Down)',
    role: 'Chân DUY NHẤT phát xung PWM 20kHz (PSC=31, ARR=99) kích tầng FET công suất onboard',
    status: 'Chân kích FET gốc',
  },
  {
    pin: 'PA4 (AUX)',
    orig: 'GPIO_OUTPUT_PP (Luôn LOW ở gốc)',
    role: 'Firmware gốc luôn ghim PA4=LOW; dùng làm ngõ kích sạch cho mạch ngoài (nếu tách khỏi bo cũ)',
    status: 'Gốc giữ LOW',
  },
  {
    pin: 'PA5',
    orig: 'PIN_ADC_VBAT (CH5)',
    role: 'Đo áp chân B+ (gốc cắt 3.3V, đầy 4.1V); máy hàn dùng đo 1S3P A123 (2.0V–3.65V)',
    status: 'Cần B+>3.3V mới ra OUT+',
  },
  {
    pin: 'PB1',
    orig: 'PIN_ADC_NTC (CH9)',
    role: 'Cảm biến nhiệt NTC gắn sát dàn MOSFET ngoài, khóa hàn khi >= 65°C',
    status: 'Khuyên dùng',
  },
];

export const DiagnosticView: React.FC<DiagnosticViewProps> = ({
  diagnostic,
  onChangeDiagnostic,
  config,
  onChangeConfig,
  onJumpToSimulator,
  onJumpToFirmware,
  onJumpToOnboardFetTest,
}) => {
  const verdict = evaluateBoardDiagnostic(diagnostic);

  const setTriState = (
    key: 'pa1PulsesWithMultimeter' | 'onboardFetSwitchesLoad' | 'pa5ReadsA123',
    val: 'unknown' | 'yes' | 'no'
  ) => {
    onChangeDiagnostic({ ...diagnostic, [key]: val });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Control Column */}
      <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-6">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-slate-500">
            SMOK Thallo S · HPT-M512A · STM32G031G8U6
          </p>
          <h1 className="text-xl font-bold text-slate-900 mt-1 text-balance">
            Chẩn đoán phần cứng & Kích FET
          </h1>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">
            Khai báo kết quả đo thực tế trên bo mạch của bạn để xác định có thể kích
            FET onboard hay chuyển sang lái dàn MOSFET ngoài cho hệ 1S3P A123.
          </p>
        </div>

        <div className="border-t border-slate-200 pt-4 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="chk-usb" className="text-sm font-medium text-slate-800">
              1. Nguồn 5V Type-C lên màn hình
            </label>
            <input
              id="chk-usb"
              type="checkbox"
              checked={diagnostic.usb5vPresent && diagnostic.screenBooted}
              onChange={(e) =>
                onChangeDiagnostic({
                  ...diagnostic,
                  usb5vPresent: e.target.checked,
                  screenBooted: e.target.checked,
                })
              }
              className="w-4 h-4 accent-cyan-600 cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <label htmlFor="chk-ohm" className="text-sm font-medium text-slate-800">
              2. Mạch đọc trở PA6/PB0 còn sống
            </label>
            <input
              id="chk-ohm"
              type="checkbox"
              checked={diagnostic.ohmMeterWorks}
              onChange={(e) =>
                onChangeDiagnostic({
                  ...diagnostic,
                  ohmMeterWorks: e.target.checked,
                })
              }
              className="w-4 h-4 accent-cyan-600 cursor-pointer"
            />
          </div>

          <div className="space-y-2">
            <span className="block text-sm font-medium text-slate-800">
              3. Đo VOM chân PA1 khi kích chế độ FET TEST
            </span>
            <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-md">
              {(
                [
                  { id: 'unknown', text: 'Chưa đo' },
                  { id: 'yes', text: 'Có 3.0V' },
                  { id: 'no', text: 'Mất xung' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTriState('pa1PulsesWithMultimeter', opt.id)}
                  className={`py-1.5 px-2 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    diagnostic.pa1PulsesWithMultimeter === opt.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.text}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-sm font-medium text-slate-800">
              4. Thử FET onboard với tải giả (10Ω / LED)
            </span>
            <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-md">
              {(
                [
                  { id: 'unknown', text: 'Chưa thử' },
                  { id: 'yes', text: 'Đóng tốt' },
                  { id: 'no', text: 'Chết FET' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTriState('onboardFetSwitchesLoad', opt.id)}
                  className={`py-1.5 px-2 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    diagnostic.onboardFetSwitchesLoad === opt.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.text}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-sm font-medium text-slate-800">
              5. Chân PA5 có nối đọc áp pack 1S3P A123?
            </span>
            <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-md">
              {(
                [
                  { id: 'unknown', text: 'Chưa nối' },
                  { id: 'yes', text: 'Đã nối' },
                  { id: 'no', text: 'Bỏ trống' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setTriState('pa5ReadsA123', opt.id);
                    onChangeConfig({
                      ...config,
                      pa5Connected: opt.id === 'yes',
                    });
                  }}
                  className={`py-1.5 px-2 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    diagnostic.pa5ReadsA123 === opt.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.text}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="border-t border-slate-200 pt-4 space-y-2">
          <button
            type="button"
            onClick={onJumpToOnboardFetTest}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-amber-950 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-md transition-colors whitespace-nowrap"
          >
            <span>Code Test FET Onboard (OUT+ / 820Ω)</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onJumpToSimulator}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
          >
            <span>Mở mô phỏng test FET trên ST7735</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onJumpToFirmware}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-cyan-700 hover:bg-cyan-800 rounded-md transition-colors whitespace-nowrap"
          >
            <span>Xem &amp; Nạp Firmware Hàn Cell</span>
          </button>
        </div>
      </aside>

      {/* Main Stage */}
      <div className="lg:col-span-8 space-y-6">
        {/* Verdict Summary */}
        <section className="bg-white border border-slate-200 rounded-lg p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200">
            <div className="text-xs font-mono uppercase tracking-wider text-cyan-700 font-semibold">
              Kết luận kỹ thuật · {verdict.code}
            </div>
            <div className="text-xs font-mono text-amber-700 font-medium">
              ▲ FET onboard SMOK: KHÔNG xả trực tiếp 400A hàn cell
            </div>
          </div>

          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 mt-4 text-balance">
            {verdict.title}
          </h2>
          <p className="text-sm sm:text-base text-slate-600 mt-2 leading-relaxed">
            {verdict.summary}
          </p>

          <div className="mt-4 p-3.5 bg-slate-50 border border-slate-200 rounded-md">
            <div className="text-xs font-mono uppercase text-slate-500">
              Sơ đồ đường tín hiệu khuyến nghị
            </div>
            <div className="text-sm font-mono font-semibold text-slate-900 mt-1">
              {verdict.recommendedPath}
            </div>
          </div>

          <div className="mt-5 divide-y divide-slate-200 border-t border-slate-200">
            {verdict.steps.map((step) => (
              <div key={step.id} className="py-3.5 flex items-start gap-3">
                {step.status === 'pass' && (
                  <CheckCircle2
                    className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                )}
                {step.status === 'warn' && (
                  <AlertTriangle
                    className="w-5 h-5 text-amber-600 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                )}
                {step.status === 'action' && (
                  <Wrench
                    className="w-5 h-5 text-cyan-700 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                )}
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    {step.label}
                  </div>
                  <div className="text-sm text-slate-600 mt-0.5">{step.detail}</div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Interactive Hardware Topology SVG */}
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Sơ đồ ghép nối 5V Type-C + Bo SMOK STM32 + Dàn FET ngoài + 1S3P A123
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {config.driverTopology === 'bom_ne555'
                  ? 'Tận dụng đống linh kiện sẵn có: BC817-40 + NE555 làm tầng đệm, 1.5KE18A dập xung, PA6/OUT+ đọc chạm kim.'
                  : 'Dùng IC Driver chuyên dụng TC4427 + Boost 12V từ cổng 5V Type-C để mở bão hòa MOSFET.'}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-md shrink-0">
              <button
                type="button"
                onClick={() => onChangeConfig({ ...config, driverTopology: 'bom_ne555' })}
                className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                  config.driverTopology === 'bom_ne555'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                BOM NE555 + BC817
              </button>
              <button
                type="button"
                onClick={() => onChangeConfig({ ...config, driverTopology: 'tc4427' })}
                className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap ${
                  config.driverTopology === 'tc4427'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                IC TC4427 + Boost 12V
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            {config.driverTopology === 'bom_ne555' ? (
              <svg
                viewBox="0 0 840 330"
                className="w-full min-w-[660px] h-auto bg-slate-50 border border-slate-200 rounded-md"
                role="img"
                aria-label="Sơ đồ mạch tự chế dùng BC817-40, NE555, 1.5KE18A và đầu ra PA6/OUT+ cho máy hàn cell 1S3P A123"
              >
                <defs>
                  <pattern id="grid20bom" width="20" height="20" patternUnits="userSpaceOnUse">
                    <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#e2e8f0" strokeWidth="0.6" />
                  </pattern>
                  <marker
                    id="arrowBom"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#0284c7" />
                  </marker>
                </defs>
                <rect width="840" height="330" fill="url(#grid20bom)" />

                {/* Block 1: 5V USB Type-C */}
                <rect x="20" y="20" width="195" height="86" rx="6" fill="#ffffff" stroke="#0f172a" strokeWidth="1.5" />
                <text x="32" y="42" fontSize="11" fontWeight="700" fill="#0f172a" fontFamily="IBM Plex Sans">
                  NGUỒN 5V TYPE-C (PA3)
                </text>
                <text x="32" y="60" fontSize="10" fill="#0284c7" fontFamily="JetBrains Mono">
                  VCC_DRV = 5V (hoặc Boost 12V)
                </text>
                <text x="32" y="76" fontSize="9.5" fill="#475569" fontFamily="IBM Plex Sans">
                  • 5V trực tiếp: dùng FET Logic (IRLB3034)
                </text>
                <text x="32" y="92" fontSize="9.5" fill="#64748b" fontFamily="IBM Plex Sans">
                  • 10–12V vào Pin 8 NE555: cho HY4008
                </text>

                {/* Block 2: STM32 SMOK Board */}
                <rect x="20" y="136" width="220" height="146" rx="6" fill="#ffffff" stroke="#0f172a" strokeWidth="1.5" />
                <text x="32" y="158" fontSize="11.5" fontWeight="700" fill="#0f172a" fontFamily="IBM Plex Sans">
                  BO SMOK STM32G031G8U6
                </text>
                <text x="32" y="178" fontSize="10" fill="#0284c7" fontFamily="JetBrains Mono">
                  PA1 / PA4 ──► 1kΩ ──► BC817 (B)
                </text>
                <text x="32" y="196" fontSize="10" fill="#059669" fontFamily="JetBrains Mono">
                  PA6 (OUT+) ◄── Cầu 2kΩ / 10kΩ
                </text>
                <text x="32" y="214" fontSize="10" fill="#d97706" fontFamily="JetBrains Mono">
                  PA15 = HIGH · PA5 = A123 (V)
                </text>
                <text x="32" y="232" fontSize="10" fill="#475569" fontFamily="JetBrains Mono">
                  PA2 + Micro-switch: Hàn tay
                </text>
                <text x="32" y="252" fontSize="9.5" fill="#dc2626" fontFamily="IBM Plex Sans">
                  {config.probeSenseMode === 'drain_voltage'
                    ? '● Mode: Đọc áp DRAIN qua PA6 (OUT+)'
                    : '● Mode: Đo trở PA6/PB0/PA7/PA8'}
                </text>
                <text x="32" y="268" fontSize="9.5" fill="#64748b" fontFamily="IBM Plex Sans">
                  ● Trễ Pre-Delay 500ms rồi mới kích
                </text>

                {/* Block 3: BC817-40 + NE555 Driver */}
                <rect x="275" y="122" width="215" height="160" rx="6" fill="#ffffff" stroke="#0284c7" strokeWidth="1.5" />
                <text x="287" y="144" fontSize="11" fontWeight="700" fill="#0f172a" fontFamily="IBM Plex Sans">
                  TẦNG ĐỆM BOM: BC817 + NE555
                </text>
                <text x="287" y="163" fontSize="9.5" fill="#334155" fontFamily="JetBrains Mono">
                  BC817: B(10k→GND) · E→GND
                </text>
                <text x="287" y="180" fontSize="9.5" fill="#0369a1" fontFamily="JetBrains Mono">
                  C ──► NE555 Pin 2&amp;6 (3kΩ→VCC)
                </text>
                <text x="287" y="197" fontSize="9.5" fill="#334155" fontFamily="JetBrains Mono">
                  Pin 8&amp;4→VCC + Tụ 2.2uF 50V
                </text>
                <text x="287" y="214" fontSize="9.5" fill="#059669" fontFamily="JetBrains Mono">
                  Pin 3 OUT ──► 10–22Ω ──► Gate
                </text>
                <text x="287" y="232" fontSize="9.5" fill="#16a34a" fontFamily="JetBrains Mono">
                  Pin 3 ──► 1kΩ + LED Xanh → GND
                </text>
                <text x="287" y="252" fontSize="9.5" fill="#64748b" fontFamily="IBM Plex Sans">
                  2 lần đảo = Đồng pha Active-HIGH
                </text>
                <text x="287" y="268" fontSize="9.5" fill="#64748b" fontFamily="IBM Plex Sans">
                  Dòng nạp/xả Gate đạt ±200 mA
                </text>

                {/* Block 4: MOSFET Bank + 1.5KE18A */}
                <rect x="520" y="122" width="165" height="160" rx="6" fill="#ffffff" stroke="#0f172a" strokeWidth="1.5" />
                <text x="532" y="144" fontSize="11" fontWeight="700" fill="#0f172a" fontFamily="IBM Plex Sans">
                  DÀN {config.externalMosfetCount}× MOSFET + TVS
                </text>
                <text x="532" y="164" fontSize="10" fill="#475569" fontFamily="JetBrains Mono">
                  {config.gateDriveVoltageV < 8 ? 'IRLB3034 / Logic FET' : 'HY3810 / HY4008'}
                </text>
                <text x="532" y="182" fontSize="10" fill="#d97706" fontWeight="700" fontFamily="JetBrains Mono">
                  TVS 1.5KE18A (1500W)
                </text>
                <text x="532" y="198" fontSize="9.5" fill="#475569" fontFamily="IBM Plex Sans">
                  Vạch trắng → Drain (Kim 2)
                </text>
                <text x="532" y="216" fontSize="9.5" fill="#059669" fontFamily="JetBrains Mono">
                  Drain→10kΩ→GND (kéo xả)
                </text>
                <text x="532" y="234" fontSize="9.5" fill="#475569" fontFamily="JetBrains Mono">
                  Gate→10kΩ→GND (khóa tắt)
                </text>
                <text x="532" y="254" fontSize="9.5" fill="#64748b" fontFamily="IBM Plex Sans">
                  1N4001 + 10k/10k chống nuôi
                </text>
                <text x="532" y="268" fontSize="9.5" fill="#64748b" fontFamily="IBM Plex Sans">
                  ngược MCU khi rút Type-C
                </text>

                {/* Block 5: Pack 1S3P A123 + Probes */}
                <rect x="710" y="20" width="115" height="90" rx="6" fill="#ffffff" stroke="#059669" strokeWidth="1.5" />
                <text x="720" y="42" fontSize="10.5" fontWeight="700" fill="#0f172a" fontFamily="IBM Plex Sans">
                  1S{config.parallelCells}P A123
                </text>
                <text x="720" y="60" fontSize="10" fill="#059669" fontFamily="JetBrains Mono">
                  +{config.cellRestVoltageV.toFixed(2)}V → Kim 1
                </text>
                <text x="720" y="76" fontSize="9.5" fill="#475569" fontFamily="JetBrains Mono">
                  Cực (-) → Source
                </text>
                <text x="720" y="92" fontSize="9.5" fill="#64748b" fontFamily="IBM Plex Sans">
                  Xả xung 350–600A
                </text>

                <rect x="710" y="145" width="115" height="100" rx="6" fill="#ffffff" stroke="#d97706" strokeWidth="1.5" />
                <text x="720" y="168" fontSize="10.5" fontWeight="700" fill="#0f172a" fontFamily="IBM Plex Sans">
                  2 KIM HÀN ĐỒNG
                </text>
                <text x="720" y="186" fontSize="9.5" fill="#d97706" fontFamily="JetBrains Mono">
                  Kim 1: A123 (+)
                </text>
                <text x="720" y="202" fontSize="9.5" fill="#0f172a" fontFamily="JetBrains Mono">
                  Kim 2: DRAIN
                </text>
                <text x="720" y="220" fontSize="9" fill="#475569" fontFamily="IBM Plex Sans">
                  Chạm kẽm → Kim 2
                </text>
                <text x="720" y="233" fontSize="9" fill="#475569" fontFamily="IBM Plex Sans">
                  lên ~3.2V báo PA6
                </text>

                {/* Routing Lines */}
                <path d="M 118 106 L 118 136" stroke="#0f172a" strokeWidth="1.8" />
                <path d="M 215 62 L 382 62 L 382 122" fill="none" stroke="#0284c7" strokeWidth="1.8" markerEnd="url(#arrowBom)" />
                <text x="228" y="54" fontSize="9.5" fill="#0369a1" fontFamily="JetBrains Mono">
                  VCC_DRV (+ 1N4001 chống ngược)
                </text>
                <path d="M 240 174 L 275 174" stroke="#0284c7" strokeWidth="2.2" markerEnd="url(#arrowBom)" />
                <path d="M 490 210 L 520 210" stroke="#0284c7" strokeWidth="2.4" markerEnd="url(#arrowBom)" />
                <path d="M 685 196 L 710 196" stroke="#0f172a" strokeWidth="3" />
                <path d="M 767 110 L 767 145" stroke="#059669" strokeWidth="3" />

                {/* Drain Sense Feedback path to PA6/OUT+ */}
                <path
                  d="M 602 282 L 602 304 L 130 304 L 130 282"
                  fill="none"
                  stroke="#059669"
                  strokeWidth="1.7"
                  strokeDasharray="5 3"
                  markerEnd="url(#arrowBom)"
                />
                <text x="165" y="320" fontSize="9.8" fill="#059669" fontFamily="JetBrains Mono">
                  Kim 2 (DRAIN) ──► 1N4001 + Cầu 10kΩ / 10kΩ ──► PA6 (OUT+) (&gt;0.95V, chống nuôi ngược MCU)
                </text>
              </svg>
            ) : (
              <svg
                viewBox="0 0 820 310"
                className="w-full min-w-[640px] h-auto bg-slate-50 border border-slate-200 rounded-md"
                role="img"
                aria-label="Sơ đồ nguyên lý ghép nối mạch SMOK Thallo S với IC Driver TC4427 thành máy hàn cell 1S3P A123"
              >
                <defs>
                  <pattern id="grid20" width="20" height="20" patternUnits="userSpaceOnUse">
                    <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#e2e8f0" strokeWidth="0.6" />
                  </pattern>
                  <marker
                    id="arrow"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#0284c7" />
                  </marker>
                </defs>
                <rect width="820" height="310" fill="url(#grid20)" />

                {/* Block 1: 5V USB Type-C */}
                <rect x="20" y="24" width="150" height="84" rx="6" fill="#ffffff" stroke="#0f172a" strokeWidth="1.5" />
                <text x="32" y="46" fontSize="11" fontWeight="700" fill="#0f172a" fontFamily="IBM Plex Sans">
                  NGUỒN 5V TYPE-C
                </text>
                <text x="32" y="64" fontSize="10" fill="#475569" fontFamily="JetBrains Mono">
                  VBUS = 5.0V (PA3)
                </text>
                <text x="32" y="80" fontSize="10" fill="#0284c7" fontFamily="JetBrains Mono">
                  Nuôi MCU + Boost 12V
                </text>
                <text x="32" y="96" fontSize="9.5" fill="#64748b" fontFamily="IBM Plex Sans">
                  (Bỏ mạch cấp từ pin 3.7V)
                </text>

                {/* Block 2: Boost 5V -> 12V */}
                <rect x="210" y="24" width="165" height="84" rx="6" fill="#ffffff" stroke="#0284c7" strokeWidth="1.5" />
                <text x="222" y="46" fontSize="11" fontWeight="700" fill="#0f172a" fontFamily="IBM Plex Sans">
                  BOOST MT3608 (5V→12V)
                </text>
                <text x="222" y="64" fontSize="10" fill="#0369a1" fontFamily="JetBrains Mono">
                  VDD_DRV = 12.0V
                </text>
                <text x="222" y="80" fontSize="10" fill="#475569" fontFamily="IBM Plex Sans">
                  Tụ lọc 470uF + 100nF
                </text>
                <text x="222" y="96" fontSize="9.5" fill="#64748b" fontFamily="IBM Plex Sans">
                  Giúp mở bão hòa Gate FET
                </text>

                {/* Block 3: STM32G031G8U6 */}
                <rect x="20" y="145" width="215" height="140" rx="6" fill="#ffffff" stroke="#0f172a" strokeWidth="1.5" />
                <text x="32" y="168" fontSize="11.5" fontWeight="700" fill="#0f172a" fontFamily="IBM Plex Sans">
                  BO SMOK STM32G031G8U6
                </text>
                <text x="32" y="188" fontSize="10" fill="#0f172a" fontFamily="JetBrains Mono">
                  PA1 / PA4 ──► Xung kích 3.3V
                </text>
                <text x="32" y="206" fontSize="10" fill="#059669" fontFamily="JetBrains Mono">
                  PA6/PB0/PA7/8 ◄► Đọc trở kim
                </text>
                <text x="32" y="224" fontSize="10" fill="#d97706" fontFamily="JetBrains Mono">
                  PA15 (HIGH) · PA5 (A123 V)
                </text>
                <text x="32" y="242" fontSize="10" fill="#475569" fontFamily="JetBrains Mono">
                  PA0/PA2/PA12 · ST7735 160×80
                </text>
                <text x="32" y="264" fontSize="9.5" fill="#dc2626" fontFamily="IBM Plex Sans">
                  {diagnostic.onboardFetSwitchesLoad === 'no'
                    ? '● Đã cách ly FET onboard lỗi'
                    : '● Không cho 400A qua FET onboard'}
                </text>

                {/* Block 4: Gate Driver TC4427 */}
                <rect x="285" y="145" width="160" height="85" rx="6" fill="#ffffff" stroke="#0284c7" strokeWidth="1.5" />
                <text x="297" y="168" fontSize="11" fontWeight="700" fill="#0f172a" fontFamily="IBM Plex Sans">
                  IC DRIVER TC4427 / 4420
                </text>
                <text x="297" y="186" fontSize="10" fill="#475569" fontFamily="JetBrains Mono">
                  IN ◄── 100Ω ── PA1/PA4
                </text>
                <text x="297" y="203" fontSize="10" fill="#0369a1" fontFamily="JetBrains Mono">
                  OUT ──► 12V Peak 1.5A
                </text>
                <text x="297" y="220" fontSize="9.5" fill="#64748b" fontFamily="IBM Plex Sans">
                  Trở kéo mass 10kΩ tại Gate
                </text>

                {/* Block 5: External MOSFET Bank */}
                <rect x="495" y="135" width="150" height="105" rx="6" fill="#ffffff" stroke="#0f172a" strokeWidth="1.5" />
                <text x="507" y="158" fontSize="11" fontWeight="700" fill="#0f172a" fontFamily="IBM Plex Sans">
                  DÀN {config.externalMosfetCount}× MOSFET NGOÀI
                </text>
                <text x="507" y="176" fontSize="10" fill="#475569" fontFamily="JetBrains Mono">
                  HY4008 / IRLB3034
                </text>
                <text x="507" y="193" fontSize="10" fill="#059669" fontFamily="JetBrains Mono">
                  R_bank ≈ {(config.mosfetSingleRdsMohm / config.externalMosfetCount).toFixed(2)} mΩ
                </text>
                <text x="507" y="210" fontSize="10" fill="#d97706" fontFamily="JetBrains Mono">
                  TVS 1.5KE18A dập xung
                </text>
                <text x="507" y="227" fontSize="9.5" fill="#64748b" fontFamily="IBM Plex Sans">
                  Dẫn đồng lá dày cực S-D
                </text>

                {/* Block 6: 1S3P A123 & Welding Probes */}
                <rect x="675" y="24" width="125" height="100" rx="6" fill="#ffffff" stroke="#059669" strokeWidth="1.5" />
                <text x="687" y="46" fontSize="11" fontWeight="700" fill="#0f172a" fontFamily="IBM Plex Sans">
                  PACK 1S{config.parallelCells}P A123
                </text>
                <text x="687" y="64" fontSize="10" fill="#059669" fontFamily="JetBrains Mono">
                  {config.cellRestVoltageV.toFixed(2)}V LiFePO4
                </text>
                <text x="687" y="80" fontSize="10" fill="#475569" fontFamily="JetBrains Mono">
                  Xả xung 350–600A
                </text>
                <text x="687" y="96" fontSize="9.5" fill="#64748b" fontFamily="IBM Plex Sans">
                  Dây 8AWG / Thanh đồng
                </text>

                <rect x="675" y="155" width="125" height="90" rx="6" fill="#ffffff" stroke="#d97706" strokeWidth="1.5" />
                <text x="687" y="178" fontSize="11" fontWeight="700" fill="#0f172a" fontFamily="IBM Plex Sans">
                  2 KIM HÀN ĐỒNG
                </text>
                <text x="687" y="196" fontSize="10" fill="#d97706" fontFamily="JetBrains Mono">
                  R_touch &lt; {config.touchThresholdMohm} mΩ
                </text>
                <text x="687" y="212" fontSize="9.5" fill="#475569" fontFamily="IBM Plex Sans">
                  Chạm kẽm tự kích qua
                </text>
                <text x="687" y="226" fontSize="9.5" fill="#475569" fontFamily="IBM Plex Sans">
                  PA6 / PB0 (cách ly diode)
                </text>

                {/* Connecting lines */}
                <path d="M 170 66 L 210 66" stroke="#0284c7" strokeWidth="2" markerEnd="url(#arrow)" />
                <path d="M 95 108 L 95 145" stroke="#0f172a" strokeWidth="1.8" />
                <path d="M 365 108 L 365 145" stroke="#0284c7" strokeWidth="2" />
                <path d="M 235 182 L 285 182" stroke="#0284c7" strokeWidth="2.2" />
                <path d="M 445 187 L 495 187" stroke="#0284c7" strokeWidth="2.5" />
                <path d="M 645 187 L 675 187" stroke="#0f172a" strokeWidth="3" />
                <path d="M 737 124 L 737 155" stroke="#059669" strokeWidth="3" />
                <path d="M 235 268 L 737 268 L 737 245" fill="none" stroke="#059669" strokeWidth="1.5" strokeDasharray="5 3" />
                <text x="385" y="284" fontSize="10" fill="#059669" fontFamily="JetBrains Mono">
                  Đường dò trở PA6/PB0 (nối qua trở hạn dòng 100Ω + diode chống ngược vào 2 kim hàn)
                </text>
              </svg>
            )}
          </div>

          {config.driverTopology === 'bom_ne555' && (
            <div className="border-t border-slate-200 pt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-slate-900">
                  Phân công từng linh kiện trong BOM sẵn có của bạn (Chi phí ~0đ)
                </h4>
                <span className="text-xs font-mono text-amber-700">
                  Lưu ý: Muốn giữ Pre-Delay 500ms, tách PA6 (đọc chạm kim) &amp; PA1/PA4 (kích BC817)
                </span>
              </div>
              <div className="overflow-x-auto border border-slate-200 rounded-md">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 font-mono uppercase text-slate-500">
                      <th className="py-2 px-3">Linh kiện có sẵn</th>
                      <th className="py-2 px-3">Vị trí hàn trên mạch ngoài</th>
                      <th className="py-2 px-3">Tác dụng kỹ thuật</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-slate-700">
                    <tr>
                      <td className="py-2 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">1× BC817-40 (SOT23)</td>
                      <td className="py-2 px-3">B qua 1kΩ ← PA1/PA4; E → GND; C → NE555 Pin 2&amp;6</td>
                      <td className="py-2 px-3">Dịch mức 3.3V lên VCC_DRV (5–12V) và đảo pha lần 1</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">1× NE555 [SMD]</td>
                      <td className="py-2 px-3">Pin 8&amp;4 → VCC_DRV; Pin 2&amp;6 nối chung; Pin 3 → Gate</td>
                      <td className="py-2 px-3">Đảo pha lần 2 (thành Active-HIGH an toàn khi boot) + đệm ±200mA</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">1× Tụ 2.2uF 50V</td>
                      <td className="py-2 px-3">Hàn sát Pin 8 (VCC) và Pin 1 (GND) của NE555</td>
                      <td className="py-2 px-3">Bơm dòng xung tức thời khi NE555 nạp điện dung Gate MOSFET</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">2× 1kΩ + 1× 3kΩ (0603)</td>
                      <td className="py-2 px-3">1kΩ: PA1/PA4→B và Pin 3→LED Xanh; 3kΩ: Pin 2&amp;6→VCC</td>
                      <td className="py-2 px-3">Hạn dòng Base BC817, kéo mức cao khi chờ, và hạn dòng LED báo</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">1× 2kΩ + 1× 10kΩ (0603)</td>
                      <td className="py-2 px-3">Cầu chia áp từ Kim 2 (DRAIN) → OUT+ (PA6) + kéo GND</td>
                      <td className="py-2 px-3">Giảm 3.32V xuống ~2.7V an toàn cho ADC PA6, chống kích giả khi hở</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">2× Diode 1N4001 (M1)</td>
                      <td className="py-2 px-3">1 con nối tiếp đường DRAIN→PA6; 1 con kẹp nguồn VCC_DRV</td>
                      <td className="py-2 px-3">Chặn xung âm/áp ngược vào bo SMOK STM32 khi ngắt 400A</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-mono font-semibold text-amber-800 whitespace-nowrap">1.5KE18A (TVS 1500W)</td>
                      <td className="py-2 px-3">Hàn ngang Drain (Kim 2) – Source (GND) sát dàn FET</td>
                      <td className="py-2 px-3">Dập đỉnh tự cảm dây hàn, bảo vệ dàn MOSFET không đánh thủng</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">LED Xanh + Micro-switch</td>
                      <td className="py-2 px-3">LED vào Pin 3 NE555; công tắc nối // nút PA2</td>
                      <td className="py-2 px-3">Nháy báo đúng nhịp xung hàn / test 1Hz; cò bấm tay hàn chế độ MANUAL</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-mono text-slate-500 whitespace-nowrap">47k, 100k, 2× 10MΩ</td>
                      <td className="py-2 px-3">Giữ dự phòng (không cần gắn khi STM32 định thời)</td>
                      <td className="py-2 px-3">Chỉ dùng nếu sau này bỏ hẳn bo SMOK chạy NE555 định thời cơ</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="bg-amber-50 border border-amber-300 rounded-md p-3.5 text-xs text-amber-950 space-y-1.5 leading-relaxed">
                <div className="font-bold">
                  Kiểm tra an toàn khi dùng XL6009 (5V → 12V) + HY3810 &amp; rút nguồn Type-C:
                </div>
                <p>
                  <strong>1. Chỉnh cứng XL6009 ở 12.0V trước khi hàn vào NE555:</strong> NE555 chịu tối đa 16V. Cấp 5V vào XL6009 rất dễ bị sụt áp dưới ngưỡng khởi động (dưới 4.6V khiến XL6009 đơ hoặc sập nguồn STM32), nên ưu tiên dùng củ sạc 5V ≥ 2A + tụ lọc sát chân IN của XL6009 (hoặc dùng MT3608 sẽ ổn định ở 5V hơn).
                </p>
                <p>
                  <strong>2. Chống FET tự mở khi rút Type-C:</strong> Hàn cứng điện trở <strong>10kΩ giữa Gate–Source</strong> của dàn HY3810 và <strong>10kΩ giữa Base–GND</strong> của BC817. Trên đường cảm biến <code className="font-mono">DRAIN → PA6</code> nên tăng lên <strong>1N4001 + 10kΩ/10kΩ</strong> để khi rút Type-C mà vô tình chạm 2 kim, điện áp 3.3V từ cell A123 không nuôi ngược làm chập chờn STM32.
                </p>
                <p>
                  <strong>3. Chống nổ HY3810 &amp; chiều Diode 1.5KE18A:</strong> Nên ghép tối thiểu <strong>6–8× HY3810</strong> song song (mỗi chân G gắn riêng 4.7Ω–10Ω chống dao động ký sinh), vạch trắng (Cathode) của <strong>1.5KE18A</strong> nối vào <strong>Drain (Kim 2)</strong>, và luôn có phích rút/CB tổng nối tiếp pack 1S3P A123.
                </p>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                <strong>Giải đáp kỹ thuật nếu vẫn muốn kích bằng đúng 1 đường OUT+ cũ:</strong> Nếu FET onboard còn sống và cho áp ≥ 3.8V ở <code className="font-mono text-slate-900">OUT+</code>, mắc nối tiếp <strong>LED Xanh (2.1V) + 1N4001 (0.7V) + Vbe BC817 (0.65V) = 3.45V</strong> trước cực Base sẽ giúp mạch dò 3.0V không làm mở nhầm BC817, nhưng khi đó không thể dùng chung kim chạm 3.3V trực tiếp vào nút đó. Vì vậy dùng <code className="font-mono text-slate-900">PA6 (OUT+)</code> đọc chạm kim + <code className="font-mono text-slate-900">PA1/PA4</code> kích <code className="font-mono text-slate-900">BC817→NE555</code> là phương án chuẩn nhất từ bo SMOK.
              </p>
            </div>
          )}
        </section>

        {/* Pinout Table */}
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h3 className="text-base font-bold text-slate-900">
              Ánh xạ chân STM32G031G8U6 từ Firmware gốc sang Máy hàn Cell
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-mono uppercase text-slate-500">
                  <th className="py-2.5 px-4 font-semibold">Chân MCU</th>
                  <th className="py-2.5 px-4 font-semibold">Tên trong Firmware</th>
                  <th className="py-2.5 px-4 font-semibold">Chức năng Máy hàn 1S3P</th>
                  <th className="py-2.5 px-4 font-semibold">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {PINOUT_ROWS.map((row) => (
                  <tr key={row.pin} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {row.pin}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {row.orig}
                    </td>
                    <td className="py-3 px-4 text-slate-700">{row.role}</td>
                    <td className="py-3 px-4 text-xs font-medium text-cyan-800 whitespace-nowrap">
                      {row.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
};
