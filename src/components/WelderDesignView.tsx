import React, { useState } from 'react';
import {
  WelderConfig,
  calculateWelderPhysics,
  DEFAULT_WELDER_CONFIG,
} from '../lib/welderPhysics';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface WelderDesignViewProps {
  config: WelderConfig;
  onChangeConfig: (next: WelderConfig) => void;
  onOpenFirmware: () => void;
}

const NICKEL_PRESETS: {
  id: string;
  label: string;
  pulse1Ms: number;
  gapMs: number;
  pulse2Ms: number;
  preDelayMs: number;
}[] = [
  { id: '010', label: 'Kẽm 0.10mm', pulse1Ms: 3, gapMs: 12, pulse2Ms: 10, preDelayMs: 450 },
  { id: '012', label: 'Kẽm 0.12mm', pulse1Ms: 4, gapMs: 15, pulse2Ms: 14, preDelayMs: 500 },
  { id: '015', label: 'Niken 0.15mm', pulse1Ms: 6, gapMs: 18, pulse2Ms: 22, preDelayMs: 600 },
  { id: '020', label: 'Niken 0.20mm', pulse1Ms: 8, gapMs: 20, pulse2Ms: 32, preDelayMs: 700 },
];

export const WelderDesignView: React.FC<WelderDesignViewProps> = ({
  config,
  onChangeConfig,
  onOpenFirmware,
}) => {
  const physics = calculateWelderPhysics(config);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const update = <K extends keyof WelderConfig>(key: K, value: WelderConfig[K]) => {
    onChangeConfig({ ...config, [key]: value });
  };

  // SVG chart dimensions
  const W = 760;
  const H = 260;
  const PAD_L = 54;
  const PAD_R = 54;
  const PAD_T = 20;
  const PAD_B = 34;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;

  const points = physics.waveform;
  const maxT = Math.max(1, points[points.length - 1]?.tMs ?? 40);
  const maxI = Math.max(400, Math.ceil((physics.peakCurrentA * 1.18) / 100) * 100);
  const minV = 1.5;
  const maxV = 4.0;

  const xOf = (t: number) => PAD_L + (t / maxT) * plotW;
  const yI = (amps: number) => PAD_T + plotH - (amps / maxI) * plotH;
  const yV = (volts: number) =>
    PAD_T + plotH - ((Math.max(minV, Math.min(maxV, volts)) - minV) / (maxV - minV)) * plotH;

  const currentPath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${xOf(p.tMs).toFixed(1)} ${yI(p.currentA).toFixed(1)}`)
    .join(' ');

  const currentAreaPath = `${currentPath} L ${xOf(maxT).toFixed(1)} ${(PAD_T + plotH).toFixed(1)} L ${PAD_L} ${(PAD_T + plotH).toFixed(1)} Z`;

  const voltagePath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${xOf(p.tMs).toFixed(1)} ${yV(p.voltageV).toFixed(1)}`)
    .join(' ');

  const activePoint =
    hoverIdx !== null && points[hoverIdx] ? points[hoverIdx] : points[Math.floor(points.length * 0.65)];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Parameter Column */}
      <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Tham số 1S3P A123 & Xung</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Đồng bộ trực tiếp sang mô phỏng và mã nguồn .ino
            </p>
          </div>
          <button
            type="button"
            onClick={() => onChangeConfig(DEFAULT_WELDER_CONFIG)}
            title="Khôi phục mặc định"
            aria-label="Khôi phục thông số mặc định"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        {/* Presets */}
        <div className="space-y-1.5">
          <span className="block text-xs font-mono uppercase tracking-wider text-slate-500">
            Mẫu độ dày kẽm hàn
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            {NICKEL_PRESETS.map((p) => {
              const active =
                config.pulse1Ms === p.pulse1Ms &&
                config.pulse2Ms === p.pulse2Ms &&
                config.gapMs === p.gapMs;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() =>
                    onChangeConfig({
                      ...config,
                      pulse1Ms: p.pulse1Ms,
                      gapMs: p.gapMs,
                      pulse2Ms: p.pulse2Ms,
                      preDelayMs: p.preDelayMs,
                    })
                  }
                  className={`py-2 px-3 text-xs font-semibold rounded border text-left transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Pulse Timing Sliders */}
        <div className="border-t border-slate-200 pt-4 space-y-3.5">
          <div className="text-xs font-mono uppercase tracking-wider text-slate-500">
            Cấu hình xung kép (Dual-Pulse)
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="rng-p1" className="font-medium text-slate-700">
                Xung 1 (Làm sạch bề mặt)
              </label>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {config.pulse1Ms} ms
              </span>
            </div>
            <input
              id="rng-p1"
              type="range"
              min={0}
              max={20}
              step={1}
              value={config.pulse1Ms}
              onChange={(e) => update('pulse1Ms', Number(e.target.value))}
              className="w-full accent-cyan-700 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="rng-gap" className="font-medium text-slate-700">
                Khoảng nghỉ giữa 2 xung
              </label>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {config.gapMs} ms
              </span>
            </div>
            <input
              id="rng-gap"
              type="range"
              min={5}
              max={50}
              step={1}
              value={config.gapMs}
              onChange={(e) => update('gapMs', Number(e.target.value))}
              className="w-full accent-cyan-700 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="rng-p2" className="font-medium text-slate-700">
                Xung 2 (Hàn ngấu chính)
              </label>
              <span className="font-mono tabular-nums font-semibold text-cyan-700">
                {config.pulse2Ms} ms
              </span>
            </div>
            <input
              id="rng-p2"
              type="range"
              min={2}
              max={60}
              step={1}
              value={config.pulse2Ms}
              onChange={(e) => update('pulse2Ms', Number(e.target.value))}
              className="w-full accent-cyan-700 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="rng-delay" className="font-medium text-slate-700">
                Độ trễ chạm kim (Pre-Delay)
              </label>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {config.preDelayMs} ms
              </span>
            </div>
            <input
              id="rng-delay"
              type="range"
              min={200}
              max={1500}
              step={50}
              value={config.preDelayMs}
              onChange={(e) => update('preDelayMs', Number(e.target.value))}
              className="w-full accent-cyan-700 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="rng-rtouch" className="font-medium text-slate-700">
                Ngưỡng chạm kim PA6/PB0
              </label>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {config.touchThresholdMohm} mΩ
              </span>
            </div>
            <input
              id="rng-rtouch"
              type="range"
              min={150}
              max={1200}
              step={50}
              value={config.touchThresholdMohm}
              onChange={(e) => update('touchThresholdMohm', Number(e.target.value))}
              className="w-full accent-cyan-700 cursor-pointer"
            />
          </div>
        </div>

        {/* 1S3P A123 & MOSFET Bank */}
        <div className="border-t border-slate-200 pt-4 space-y-3.5">
          <div className="text-xs font-mono uppercase tracking-wider text-slate-500">
            Cấu hình Pack A123 & Dàn FET
          </div>

          <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-md">
            {([2, 3, 4] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => update('parallelCells', p)}
                className={`py-1.5 text-xs font-mono font-semibold rounded transition-colors whitespace-nowrap ${
                  config.parallelCells === p
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                1S{p}P A123
              </button>
            ))}
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="rng-vrest" className="font-medium text-slate-700">
                Điện áp pack A123 (nghỉ)
              </label>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {config.cellRestVoltageV.toFixed(2)} V
              </span>
            </div>
            <input
              id="rng-vrest"
              type="range"
              min={2.8}
              max={3.65}
              step={0.02}
              value={config.cellRestVoltageV}
              onChange={(e) => update('cellRestVoltageV', Number(e.target.value))}
              className="w-full accent-cyan-700 cursor-pointer"
            />
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="rng-fets" className="font-medium text-slate-700">
                Số MOSFET ngoài song song
              </label>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {config.externalMosfetCount} × ({config.mosfetSingleRdsMohm} mΩ/con)
              </span>
            </div>
            <input
              id="rng-fets"
              type="range"
              min={4}
              max={12}
              step={1}
              value={config.externalMosfetCount}
              onChange={(e) => update('externalMosfetCount', Number(e.target.value))}
              className="w-full accent-cyan-700 cursor-pointer"
            />
            <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-md">
              {(
                [
                  { label: 'HY3810 (3.2mΩ)', rds: 3.2 },
                  { label: 'HY4008 (1.8mΩ)', rds: 1.8 },
                  { label: 'IRLB3034 (1.7mΩ)', rds: 1.7 },
                ] as const
              ).map((m) => (
                <button
                  key={m.label}
                  type="button"
                  onClick={() => update('mosfetSingleRdsMohm', m.rds)}
                  className={`py-1 px-1 text-[11px] font-mono font-semibold rounded transition-colors whitespace-nowrap ${
                    Math.abs(config.mosfetSingleRdsMohm - m.rds) < 0.05
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-700">
              Mạch Driver &amp; Điện áp lái Gate (V_GS)
            </span>
            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-md">
              <button
                type="button"
                onClick={() => update('driverTopology', 'bom_ne555')}
                className={`py-1.5 px-2 text-xs font-mono font-semibold rounded transition-colors whitespace-nowrap ${
                  config.driverTopology === 'bom_ne555'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                BOM NE555 + BC817
              </button>
              <button
                type="button"
                onClick={() => update('driverTopology', 'tc4427')}
                className={`py-1.5 px-2 text-xs font-mono font-semibold rounded transition-colors whitespace-nowrap ${
                  config.driverTopology === 'tc4427'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                IC TC4427 (12V)
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-md">
              <button
                type="button"
                onClick={() => update('gateDriveVoltageV', 12.0)}
                className={`py-1.5 px-1.5 text-xs font-mono font-semibold rounded transition-colors whitespace-nowrap ${
                  config.gateDriveVoltageV >= 10
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                12V (HY4008)
              </button>
              <button
                type="button"
                onClick={() => update('gateDriveVoltageV', 5.0)}
                className={`py-1.5 px-1.5 text-xs font-mono font-semibold rounded transition-colors whitespace-nowrap ${
                  config.gateDriveVoltageV >= 4 && config.gateDriveVoltageV < 10
                    ? 'bg-white text-amber-700 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                5V (USB→555)
              </button>
              <button
                type="button"
                onClick={() => update('gateDriveVoltageV', 3.3)}
                className={`py-1.5 px-1.5 text-xs font-mono font-semibold rounded transition-colors whitespace-nowrap ${
                  config.gateDriveVoltageV < 4
                    ? 'bg-white text-amber-700 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                3.3V (MCU)
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-700">
              Kiểu đọc chạm kim trên đầu ra bo
            </span>
            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-md">
              <button
                type="button"
                onClick={() => update('probeSenseMode', 'drain_voltage')}
                className={`py-1.5 px-2 text-xs font-mono font-semibold rounded transition-colors whitespace-nowrap ${
                  config.probeSenseMode === 'drain_voltage'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                PA6 / OUT+ (Áp Drain)
              </button>
              <button
                type="button"
                onClick={() => update('probeSenseMode', 'ohm_scan')}
                className={`py-1.5 px-2 text-xs font-mono font-semibold rounded transition-colors whitespace-nowrap ${
                  config.probeSenseMode === 'ohm_scan'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                PA6 / PB0 (Đo trở cũ)
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-700">
              Chân MCU xuất xung kích
            </span>
            <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-md">
              {(
                [
                  { id: 'both', label: 'PA1 + PA4' },
                  { id: 'pa1', label: 'Chỉ PA1' },
                  { id: 'pa4', label: 'Chỉ PA4' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => update('outputPinMode', item.id)}
                  className={`py-1.5 text-xs font-mono font-semibold rounded transition-colors whitespace-nowrap ${
                    config.outputPinMode === item.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <label htmlFor="chk-pa5-sense" className="text-xs font-medium text-slate-700">
              Đọc áp A123 qua chân PA5
            </label>
            <input
              id="chk-pa5-sense"
              type="checkbox"
              checked={config.pa5Connected}
              onChange={(e) => update('pa5Connected', e.target.checked)}
              className="w-4 h-4 accent-cyan-700 cursor-pointer"
            />
          </div>
        </div>
      </aside>

      {/* Main Telemetry & Waveform Stage */}
      <div className="lg:col-span-8 space-y-6">
        {/* 4 Tabular Telemetry Strip */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-slate-200 border border-slate-200 rounded-lg overflow-hidden">
          <div className="bg-white p-4">
            <div className="text-xs font-mono uppercase tracking-wider text-slate-500">
              Dòng hàn đỉnh
            </div>
            <div className="mt-1 flex items-baseline">
              <span className="text-2xl sm:text-3xl font-mono font-bold tabular-nums text-slate-900">
                {physics.peakCurrentA}
              </span>
              <span className="text-xs font-mono uppercase text-slate-500 ml-1.5">A</span>
            </div>
            <div className="text-xs font-mono text-slate-500 mt-1 tabular-nums">
              Công suất điểm: {physics.weldPowerW} W
            </div>
          </div>

          <div className="bg-white p-4">
            <div className="text-xs font-mono uppercase tracking-wider text-slate-500">
              Năng lượng mối hàn
            </div>
            <div className="mt-1 flex items-baseline">
              <span className="text-2xl sm:text-3xl font-mono font-bold tabular-nums text-cyan-700">
                {physics.totalEnergyJ.toFixed(1)}
              </span>
              <span className="text-xs font-mono uppercase text-slate-500 ml-1.5">J</span>
            </div>
            <div className="text-xs font-mono text-slate-500 mt-1 tabular-nums">
              Toàn mạch: {physics.totalLoopEnergyJ} J
            </div>
          </div>

          <div className="bg-white p-4">
            <div className="text-xs font-mono uppercase tracking-wider text-slate-500">
              Áp A123 khi phóng
            </div>
            <div className="mt-1 flex items-baseline">
              <span
                className={`text-2xl sm:text-3xl font-mono font-bold tabular-nums ${
                  physics.vLoadWarning ? 'text-amber-700' : 'text-slate-900'
                }`}
              >
                {physics.vLoadMinV.toFixed(2)}
              </span>
              <span className="text-xs font-mono uppercase text-slate-500 ml-1.5">V</span>
            </div>
            <div className="text-xs font-mono text-slate-500 mt-1 tabular-nums">
              Sụt áp: −{physics.voltageSagV.toFixed(2)} V
            </div>
          </div>

          <div className="bg-white p-4">
            <div className="text-xs font-mono uppercase tracking-wider text-slate-500">
              Tổng trở vòng xả
            </div>
            <div className="mt-1 flex items-baseline">
              <span className="text-2xl sm:text-3xl font-mono font-bold tabular-nums text-slate-900">
                {physics.totalLoopMohm.toFixed(1)}
              </span>
              <span className="text-xs font-mono uppercase text-slate-500 ml-1.5">mΩ</span>
            </div>
            <div className="text-xs font-mono text-slate-500 mt-1 tabular-nums">
              FET bank: {physics.mosfetBankMohm} mΩ
            </div>
          </div>
        </section>

        {/* Engineering Alerts */}
        {physics.gateDriveWarning && (
          <div
            role="alert"
            className="bg-amber-50 border border-amber-300 rounded-lg p-4 flex items-start gap-3"
          >
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <div className="text-sm font-bold text-amber-950">
                Cảnh báo Gate {config.gateDriveVoltageV}V: MOSFET thường (HY4008) chưa mở bão hòa hoàn toàn!
              </div>
              <p className="text-sm text-amber-900 mt-1">
                Nếu cấp thẳng 5V Type-C vào chân 8 NE555 (chân 3 ra ~3.7V), hãy dùng MOSFET Logic-Level (như IRLB3034, IRLZ44N). Nếu dùng HY4008, cần cấp 10–12V vào chân 8 NE555 hoặc TC4427 để Rds(on) hạ tối đa và mát FET.
              </p>
            </div>
          </div>
        )}

        {/* Dual-Axis SVG Waveform Chart */}
        <section className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Biểu đồ Xung kép & Sụt áp Pack 1S{config.parallelCells}P A123
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Rê chuột trên đồ thị để xem dòng hàn I(t) và điện áp pack V(t) tại từng mili-giây
              </p>
            </div>
            {activePoint && (
              <div className="font-mono text-xs tabular-nums text-slate-700 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded">
                t={activePoint.tMs}ms · I={activePoint.currentA}A · V_pack={activePoint.voltageV.toFixed(2)}V
              </div>
            )}
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="w-full min-w-[580px] h-auto cursor-crosshair select-none"
              onMouseLeave={() => setHoverIdx(null)}
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const relX = ((e.clientX - rect.left) / rect.width) * W;
                const tGuess = ((relX - PAD_L) / plotW) * maxT;
                const clampedT = Math.max(0, Math.min(maxT, Math.round(tGuess)));
                setHoverIdx(Math.min(points.length - 1, clampedT));
              }}
              role="img"
              aria-label="Biểu đồ dòng hàn và điện áp pack 1S3P A123 theo thời gian"
            >
              {/* Horizontal Gridlines */}
              {[0, 0.25, 0.5, 0.75, 1].map((f) => {
                const y = PAD_T + plotH * (1 - f);
                const ampLabel = Math.round(maxI * f);
                const voltLabel = (minV + (maxV - minV) * f).toFixed(1);
                return (
                  <g key={f}>
                    <line
                      x1={PAD_L}
                      y1={y}
                      x2={W - PAD_R}
                      y2={y}
                      stroke="#e2e8f0"
                      strokeDasharray={f === 0 ? undefined : '3 3'}
                    />
                    <text
                      x={PAD_L - 8}
                      y={y + 4}
                      textAnchor="end"
                      fontSize="10"
                      fill="#475569"
                      fontFamily="JetBrains Mono"
                    >
                      {ampLabel}A
                    </text>
                    <text
                      x={W - PAD_R + 8}
                      y={y + 4}
                      textAnchor="start"
                      fontSize="10"
                      fill="#0369a1"
                      fontFamily="JetBrains Mono"
                    >
                      {voltLabel}V
                    </text>
                  </g>
                );
              })}

              {/* Current Area & Line */}
              <path d={currentAreaPath} fill="rgba(217, 119, 6, 0.14)" />
              <path d={currentPath} fill="none" stroke="#d97706" strokeWidth="2.4" />

              {/* Pack Voltage Curve */}
              <path
                d={voltagePath}
                fill="none"
                stroke="#0284c7"
                strokeWidth="2"
                strokeDasharray="5 3"
              />

              {/* Hover Crosshair */}
              {activePoint && (
                <g>
                  <line
                    x1={xOf(activePoint.tMs)}
                    y1={PAD_T}
                    x2={xOf(activePoint.tMs)}
                    y2={PAD_T + plotH}
                    stroke="#64748b"
                    strokeWidth="1"
                  />
                  <circle
                    cx={xOf(activePoint.tMs)}
                    cy={yI(activePoint.currentA)}
                    r="4"
                    fill="#d97706"
                    stroke="#ffffff"
                    strokeWidth="1.5"
                  />
                  <circle
                    cx={xOf(activePoint.tMs)}
                    cy={yV(activePoint.voltageV)}
                    r="4"
                    fill="#0284c7"
                    stroke="#ffffff"
                    strokeWidth="1.5"
                  />
                </g>
              )}

              {/* X Axis Labels */}
              <text
                x={PAD_L}
                y={H - 10}
                fontSize="10"
                fill="#64748b"
                fontFamily="JetBrains Mono"
              >
                0 ms
              </text>
              <text
                x={PAD_L + plotW / 2}
                y={H - 10}
                textAnchor="middle"
                fontSize="10"
                fill="#64748b"
                fontFamily="JetBrains Mono"
              >
                P1 ({config.pulse1Ms}ms) · Nghỉ ({config.gapMs}ms) · P2 ({config.pulse2Ms}ms)
              </text>
              <text
                x={W - PAD_R}
                y={H - 10}
                textAnchor="end"
                fontSize="10"
                fill="#64748b"
                fontFamily="JetBrains Mono"
              >
                {maxT} ms
              </text>
            </svg>
          </div>

          <div className="mt-3 pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-5 font-mono text-slate-600">
              <span>━━ Dòng hàn I_weld (A)</span>
              <span className="text-cyan-700">- - - Điện áp Pack A123 (V)</span>
            </div>
            <div className="text-slate-700">
              Khuyến nghị: <strong className="text-slate-900">{physics.recommendedNickel}</strong> ·{' '}
              {physics.nickelQualityHint}
            </div>
          </div>
        </section>

        {/* Action Strip to Firmware */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Sẵn sàng nạp cấu hình này xuống STM32G031G8U6?
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Mã nguồn tự động cập nhật P1={config.pulse1Ms}ms, Gap={config.gapMs}ms, P2={config.pulse2Ms}ms,
              Delay={config.preDelayMs}ms và giữ nguồn 5V Type-C luôn bật.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenFirmware}
            className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            Tạo & Xem Firmware (.ino)
          </button>
        </section>
      </div>
    </div>
  );
};
