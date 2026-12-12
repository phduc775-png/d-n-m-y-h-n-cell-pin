import React, { useEffect, useRef, useState } from 'react';
import {
  WelderConfig,
  calculateWelderPhysics,
  classifyProbeState,
} from '../lib/welderPhysics';
import { Zap, Play, Square } from 'lucide-react';

interface OledSimulatorViewProps {
  config: WelderConfig;
  onChangeConfig: (next: WelderConfig) => void;
}

type SimMode = 'AUTO' | 'MANUAL' | 'FET_TEST';
type SimState = 'IDLE' | 'ARMED' | 'WELDING' | 'LOCKOUT' | 'TEST_PULSE';

interface ShotRecord {
  id: number;
  timeLabel: string;
  mode: SimMode;
  probeMohm: number;
  peakAmps: number;
  vSagV: number;
  energyJ: number;
}

export const OledSimulatorView: React.FC<OledSimulatorViewProps> = ({
  config,
  onChangeConfig,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [simMode, setSimMode] = useState<SimMode>(
    config.triggerMode === 'auto' ? 'AUTO' : 'MANUAL'
  );
  const [simState, setSimState] = useState<SimState>('IDLE');
  const [probeMohm, setProbeMohm] = useState<number>(-1); // -1 = OPEN
  const [tempC, setTempC] = useState<number>(28);
  const [statusMsg, setStatusMsg] = useState<string>('SAN SANG CHAM KIM');
  const [weldCount, setWeldCount] = useState<number>(0);
  const [lastPeakA, setLastPeakA] = useState<number>(0);
  const [armedPct, setArmedPct] = useState<number>(0);
  const [gateActive, setGateActive] = useState<boolean>(false);
  const [shots, setShots] = useState<ShotRecord[]>([]);

  const physics = calculateWelderPhysics(config);
  const probeClass = classifyProbeState(
    probeMohm,
    config.touchThresholdMohm,
    config.shortCutoffMohm
  );

  // Sync trigger mode when external config changes
  useEffect(() => {
    if (simMode !== 'FET_TEST') {
      setSimMode(config.triggerMode === 'auto' ? 'AUTO' : 'MANUAL');
    }
  }, [config.triggerMode]);

  const executeSimulatedWeld = (usedMode: SimMode) => {
    if (tempC >= config.tempLockC) {
      setStatusMsg('QUA NHIET FET!');
      return;
    }
    setSimState('WELDING');
    setGateActive(true);
    setStatusMsg('PHONG XUNG KEP!');

    const peakA = physics.peakCurrentA;
    setLastPeakA(peakA);
    setWeldCount((c) => c + 1);
    setShots((prev) => [
      {
        id: Date.now(),
        timeLabel: new Date().toLocaleTimeString('vi-VN', { hour12: false }),
        mode: usedMode,
        probeMohm: probeMohm > 0 ? probeMohm : 140,
        peakAmps: peakA,
        vSagV: physics.vLoadMinV,
        energyJ: physics.totalEnergyJ,
      },
      ...prev.slice(0, 5),
    ]);

    const totalPulseVisualMs = Math.max(220, (config.pulse1Ms + config.gapMs + config.pulse2Ms) * 4);
    setTimeout(() => {
      setGateActive(false);
      setSimState('LOCKOUT');
      setStatusMsg('HAN XONG - NHAC KIM');
    }, totalPulseVisualMs);
  };

  // Auto-Touch state machine: IDLE -> ARMED -> WELDING -> LOCKOUT -> IDLE
  useEffect(() => {
    if (simMode !== 'AUTO') return;

    if (simState === 'IDLE' && probeClass === 'CONTACT_READY') {
      setSimState('ARMED');
      setArmedPct(0);
      setStatusMsg('CHAM KIM - CHO HAN..');
      return;
    }

    if (simState === 'ARMED') {
      if (probeClass !== 'CONTACT_READY') {
        setSimState('IDLE');
        setArmedPct(0);
        setStatusMsg('HUY - NHAC KIM SOM');
        return;
      }
      const start = performance.now();
      const dur = Math.max(150, config.preDelayMs);
      const timer = setInterval(() => {
        const pct = Math.min(100, ((performance.now() - start) / dur) * 100);
        setArmedPct(pct);
        if (pct >= 100) {
          clearInterval(timer);
          executeSimulatedWeld('AUTO');
        }
      }, 30);
      return () => clearInterval(timer);
    }

    if (simState === 'LOCKOUT' && probeClass !== 'CONTACT_READY') {
      const t = setTimeout(() => {
        setSimState('IDLE');
        setArmedPct(0);
        setStatusMsg('SAN SANG CHAM KIM');
      }, 350);
      return () => clearTimeout(t);
    }
  }, [simMode, simState, probeClass, config.preDelayMs]);

  // FET TEST 1Hz pulse loop
  useEffect(() => {
    if (simMode !== 'FET_TEST' || simState !== 'TEST_PULSE') {
      if (simState !== 'WELDING') setGateActive(false);
      return;
    }
    let high = true;
    setGateActive(true);
    const interval = setInterval(() => {
      high = !high;
      setGateActive(high);
    }, 500);
    return () => clearInterval(interval);
  }, [simMode, simState]);

  // Draw crisp 160x80 ST7735S framebuffer onto 640x320 canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Work on logical 160x80 scaled 4x -> crisp pixel aesthetic
    ctx.save();
    ctx.scale(4, 4);
    ctx.imageSmoothingEnabled = false;

    // Background
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 160, 80);

    // Top Panel
    ctx.fillStyle = '#10141c';
    ctx.fillRect(0, 0, 160, 15);
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 15, 160, 1);

    // Mode Badge
    const modeColor =
      simMode === 'AUTO' ? '#06b6d4' : simMode === 'MANUAL' ? '#22c55e' : '#f59e0b';
    ctx.fillStyle = modeColor;
    ctx.fillRect(2, 2, 44, 11);
    ctx.fillStyle = '#000000';
    ctx.font = 'bold 7px monospace';
    ctx.fillText(
      simMode === 'AUTO' ? 'AUTO' : simMode === 'MANUAL' ? 'MANUAL' : 'FETTST',
      5,
      10
    );

    // Temp
    ctx.fillStyle = tempC >= 55 ? '#ef4444' : '#ffffff';
    ctx.fillText(`${tempC}C`, 52, 10);

    // USB5V & A123
    ctx.fillStyle = '#06b6d4';
    ctx.fillText('USB5V', 78, 10);
    ctx.fillStyle = config.pa5Connected ? '#22c55e' : '#64748b';
    ctx.fillText(
      config.pa5Connected ? `${config.cellRestVoltageV.toFixed(2)}V` : 'A123',
      115,
      10
    );

    // Hero Pulse2
    ctx.fillStyle = gateActive ? '#f59e0b' : modeColor;
    ctx.font = 'bold 24px monospace';
    ctx.fillText(String(config.pulse2Ms).padStart(2, '0'), 4, 42);
    ctx.font = 'bold 8px monospace';
    ctx.fillText('ms', 36, 42);

    // Right Hero Info
    ctx.font = '7px monospace';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`P1:${config.pulse1Ms}ms D:${config.preDelayMs}`, 62, 25);

    if (probeMohm < 0) {
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('R: HO MACH', 62, 35);
    } else if (probeClass === 'SHORT_FAULT') {
      ctx.fillStyle = '#ef4444';
      ctx.fillText(`R:${probeMohm}mR CHAP!`, 62, 35);
    } else if (probeClass === 'CONTACT_READY') {
      ctx.fillStyle = '#22c55e';
      ctx.fillText(`R:${probeMohm}mR OK`, 62, 35);
    } else {
      ctx.fillStyle = '#eab308';
      ctx.fillText(`R:${probeMohm}mR CAO`, 62, 35);
    }

    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`CNT:${weldCount} ~${lastPeakA || physics.peakCurrentA}A`, 62, 45);

    // Progress Bar
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.strokeRect(2.5, 52.5, 155, 9);

    let barPct = Math.min(100, (config.pulse2Ms / 60) * 100);
    let barColor = '#06b6d4';
    if (simState === 'ARMED') {
      barPct = armedPct;
      barColor = '#f59e0b';
    } else if (gateActive) {
      barPct = 100;
      barColor = '#f59e0b';
    }
    ctx.fillStyle = barColor;
    ctx.fillRect(4, 54, Math.round((152 * barPct) / 100), 6);

    // Footer status
    ctx.fillStyle = simState === 'ARMED' || gateActive ? '#f59e0b' : '#ffffff';
    ctx.font = '7px monospace';
    ctx.fillText(statusMsg.slice(0, 24), 4, 74);

    ctx.restore();
  }, [
    simMode,
    simState,
    probeMohm,
    probeClass,
    tempC,
    statusMsg,
    weldCount,
    lastPeakA,
    armedPct,
    gateActive,
    config,
    physics.peakCurrentA,
  ]);

  const handleLeftRightCombo = () => {
    setGateActive(false);
    setSimState('IDLE');
    setArmedPct(0);
    if (simMode === 'AUTO') {
      setSimMode('MANUAL');
      onChangeConfig({ ...config, triggerMode: 'manual' });
      setStatusMsg('CHE DO: NUT BAM');
    } else if (simMode === 'MANUAL') {
      setSimMode('FET_TEST');
      setStatusMsg('TEST FET PA1/PA4');
    } else {
      setSimMode('AUTO');
      onChangeConfig({ ...config, triggerMode: 'auto' });
      setStatusMsg('CHE DO: AUTO CHAM');
    }
  };

  const handleFirePress = () => {
    if (simMode === 'MANUAL' && simState === 'IDLE') {
      executeSimulatedWeld('MANUAL');
      setTimeout(() => {
        setSimState('IDLE');
        setStatusMsg('SAN SANG BAM FIRE');
      }, 650);
    } else if (simMode === 'FET_TEST') {
      if (simState === 'TEST_PULSE') {
        setSimState('IDLE');
        setGateActive(false);
        setStatusMsg('DUNG TEST FET');
      } else {
        setSimState('TEST_PULSE');
        setStatusMsg('DANG PHAT XUNG 1Hz');
      }
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Probe & Environment Controls */}
      <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-5">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Giả lập chạm kim & Nút bấm</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Thử chạm kim hàn (PA6/PB0) hoặc chuyển chế độ FET TEST để xem phản hồi thực trên màn ST7735 160×80.
          </p>
        </div>

        <div className="space-y-2">
          <span className="block text-xs font-mono uppercase tracking-wider text-slate-500">
            Trạng thái đầu kim hàn (PA6 / PB0)
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setProbeMohm(-1)}
              className={`py-2 px-3 text-xs font-semibold rounded border text-left transition-colors ${
                probeMohm < 0
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              Nhấc kim (Hở mạch)
            </button>
            <button
              type="button"
              onClick={() => setProbeMohm(160)}
              className={`py-2 px-3 text-xs font-semibold rounded border text-left transition-colors ${
                probeMohm >= 50 && probeMohm <= config.touchThresholdMohm
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              Chạm kẽm (0.16 Ω)
            </button>
            <button
              type="button"
              onClick={() => setProbeMohm(820)}
              className={`py-2 px-3 text-xs font-semibold rounded border text-left transition-colors ${
                probeMohm > config.touchThresholdMohm
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              Tiếp xúc bẩn (0.82 Ω)
            </button>
            <button
              type="button"
              onClick={() => setProbeMohm(10)}
              className={`py-2 px-3 text-xs font-semibold rounded border text-left transition-colors ${
                probeMohm >= 0 && probeMohm < config.shortCutoffMohm
                  ? 'bg-rose-700 text-white border-rose-700'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              Chập thẳng kim (10 mΩ)
            </button>
          </div>
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <label htmlFor="rng-sim-ohm" className="font-medium text-slate-700">
              Chỉnh mịn điện trở kim đo được
            </label>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {probeMohm < 0 ? 'OPEN' : `${probeMohm} mΩ`}
            </span>
          </div>
          <input
            id="rng-sim-ohm"
            type="range"
            min={0}
            max={1200}
            step={10}
            value={probeMohm < 0 ? 0 : probeMohm}
            onChange={(e) => setProbeMohm(Number(e.target.value))}
            className="w-full accent-cyan-700 cursor-pointer"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1">
            <label htmlFor="rng-sim-temp" className="font-medium text-slate-700">
              Nhiệt độ NTC (PB1)
            </label>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {tempC} °C
            </span>
          </div>
          <input
            id="rng-sim-temp"
            type="range"
            min={22}
            max={75}
            step={1}
            value={tempC}
            onChange={(e) => setTempC(Number(e.target.value))}
            className="w-full accent-cyan-700 cursor-pointer"
          />
        </div>

        <div className="border-t border-slate-200 pt-4 space-y-2 text-xs text-slate-600">
          <div className="font-semibold text-slate-800">Hướng dẫn thao tác trên mạch thật:</div>
          <p>· Bấm <strong>PA0 / PA12</strong> để tăng/giảm độ rộng Xung 2 (ms).</p>
          <p>· Giữ <strong>LEFT + RIGHT</strong> (~0.9s) để đổi vòng: AUTO → MANUAL → FET TEST.</p>
          <p>· Ở mục <strong>FET TEST</strong>, bấm FIRE (PA2) để phát xung 1Hz lên PA1 & PA4.</p>
        </div>
      </aside>

      {/* Main Display & Hardware Buttons */}
      <div className="lg:col-span-8 space-y-6">
        <section className="bg-white border border-slate-200 rounded-lg p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="text-xs font-mono uppercase tracking-wider text-slate-500">
              Màn hình Mini-ST7735S · 160×80 px (Zoom 4×)
            </div>
            <div
              className={`text-xs font-mono font-semibold ${
                gateActive ? 'text-amber-700' : 'text-slate-500'
              }`}
            >
              {gateActive
                ? `● NGÕ KÍCH ${config.outputPinMode.toUpperCase()}: HIGH (3.3V)`
                : `○ NGÕ KÍCH ${config.outputPinMode.toUpperCase()}: LOW (0V)`}
            </div>
          </div>

          {/* Hardware Bezel + 160x80 Canvas */}
          <div className="bg-slate-900 rounded-xl p-5 flex flex-col items-center gap-5 border border-slate-800">
            <canvas
              ref={canvasRef}
              width={640}
              height={320}
              data-testid="st7735-canvas"
              className="w-full max-w-[640px] aspect-[2/1] bg-black rounded border-2 border-slate-700"
            />

            {/* Physical Buttons Row */}
            <div className="w-full max-w-[640px] grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <button
                type="button"
                onClick={() =>
                  onChangeConfig({
                    ...config,
                    pulse2Ms: Math.max(2, config.pulse2Ms - 1),
                  })
                }
                className="py-2.5 px-3 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-mono font-semibold rounded border border-slate-700 transition-colors whitespace-nowrap"
              >
                LEFT PA0 (−1ms)
              </button>

              <button
                type="button"
                onClick={handleFirePress}
                className={`py-2.5 px-3 text-xs font-mono font-bold rounded border transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  simMode === 'FET_TEST'
                    ? 'bg-amber-600 hover:bg-amber-500 text-white border-amber-500'
                    : 'bg-cyan-700 hover:bg-cyan-600 text-white border-cyan-600'
                }`}
              >
                {simMode === 'FET_TEST' && simState === 'TEST_PULSE' ? (
                  <>
                    <Square className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>DỪNG TEST (PA2)</span>
                  </>
                ) : (
                  <>
                    {simMode === 'FET_TEST' ? (
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {simMode === 'FET_TEST' ? 'BẬT TEST (PA2)' : 'FIRE PA2 (HÀN)'}
                    </span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() =>
                  onChangeConfig({
                    ...config,
                    pulse2Ms: Math.min(60, config.pulse2Ms + 1),
                  })
                }
                className="py-2.5 px-3 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-mono font-semibold rounded border border-slate-700 transition-colors whitespace-nowrap"
              >
                RIGHT PA12 (+1ms)
              </button>

              <button
                type="button"
                onClick={handleLeftRightCombo}
                className="py-2.5 px-3 bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-mono font-semibold rounded border border-slate-700 transition-colors whitespace-nowrap"
              >
                Giữ L+R (Đổi Mode)
              </button>
            </div>
          </div>
        </section>

        {/* Weld Shot History Table */}
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Nhật ký xung hàn mô phỏng ({shots.length})
            </h3>
            {shots.length > 0 && (
              <button
                type="button"
                onClick={() => setShots([])}
                className="text-xs font-medium text-slate-500 hover:text-slate-900"
              >
                Xóa nhật ký
              </button>
            )}
          </div>
          {shots.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500">
              Chưa có xung hàn nào. Hãy nhấn &ldquo;Chạm kẽm (0.16 Ω)&rdquo; ở cột trái hoặc chuyển sang MANUAL và bấm FIRE PA2.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                    <th className="py-2 px-4">Thời gian</th>
                    <th className="py-2 px-4">Chế độ</th>
                    <th className="py-2 px-4">Trở chạm</th>
                    <th className="py-2 px-4">Dòng đỉnh</th>
                    <th className="py-2 px-4">Áp đáy</th>
                    <th className="py-2 px-4">Năng lượng</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {shots.map((s) => (
                    <tr key={s.id}>
                      <td className="py-2.5 px-4 text-slate-700">{s.timeLabel}</td>
                      <td className="py-2.5 px-4 text-cyan-800 font-semibold">{s.mode}</td>
                      <td className="py-2.5 px-4">{s.probeMohm} mΩ</td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{s.peakAmps} A</td>
                      <td className="py-2.5 px-4">{s.vSagV.toFixed(2)} V</td>
                      <td className="py-2.5 px-4">{s.energyJ.toFixed(1)} J</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
