export type TriggerMode = 'auto' | 'manual';
export type OutputPinMode = 'both' | 'pa1' | 'pa4';
export type DriverTopology = 'bom_ne555' | 'tc4427';
export type ProbeSenseMode = 'drain_voltage' | 'ohm_scan';
export type ProbeClass = 'OPEN' | 'SHORT_FAULT' | 'CONTACT_READY' | 'HIGH_RES';

export interface WelderConfig {
  parallelCells: 2 | 3 | 4;
  cellRestVoltageV: number;
  singleCellIrMohm: number;
  busbarAndCableMohm: number;
  externalMosfetCount: number;
  mosfetSingleRdsMohm: number;
  gateDriveVoltageV: number;
  driverTopology: DriverTopology;
  probeSenseMode: ProbeSenseMode;
  triggerMode: TriggerMode;
  preDelayMs: number;
  pulse1Ms: number;
  gapMs: number;
  pulse2Ms: number;
  lockoutMs: number;
  touchThresholdMohm: number;
  shortCutoffMohm: number;
  outputPinMode: OutputPinMode;
  usbOnlyPower: boolean;
  pa5Connected: boolean;
  a123LoadMinMv: number;
  tempLockC: number;
}

export interface WaveformPoint {
  tMs: number;
  currentA: number;
  voltageV: number;
  phase: 'delay' | 'pulse1' | 'gap' | 'pulse2' | 'rest';
}

export interface WelderPhysicsResult {
  packIrMohm: number;
  mosfetBankMohm: number;
  totalLoopMohm: number;
  peakCurrentA: number;
  weldPowerW: number;
  pulse1EnergyJ: number;
  pulse2EnergyJ: number;
  totalEnergyJ: number;
  totalLoopEnergyJ: number;
  voltageSagV: number;
  vLoadMinV: number;
  effectiveMosfetRdsMohm: number;
  gateDriveWarning: boolean;
  vLoadWarning: boolean;
  recommendedNickel: string;
  nickelQualityHint: string;
  waveform: WaveformPoint[];
}

export interface BoardDiagnostic {
  usb5vPresent: boolean;
  screenBooted: boolean;
  ohmMeterWorks: boolean;
  pa1PulsesWithMultimeter: 'unknown' | 'yes' | 'no';
  onboardFetSwitchesLoad: 'unknown' | 'yes' | 'no';
  pa5ReadsA123: 'unknown' | 'yes' | 'no';
}

export interface DiagnosticVerdict {
  code:
    | 'TEST_PA1_FIRST'
    | 'TEST_ONBOARD_LOAD'
    | 'ONBOARD_OK_USE_EXT_DRIVER'
    | 'ONBOARD_DEAD_USE_PA1_PA4_EXT'
    | 'PA1_DEAD_USE_PA4_EXT'
    | 'FIX_USB_POWER_FIRST';
  title: string;
  summary: string;
  canDirectWeldOnboardFet: false;
  recommendedPath: string;
  steps: {
    id: string;
    label: string;
    detail: string;
    status: 'pass' | 'warn' | 'action';
  }[];
}

export const DEFAULT_WELDER_CONFIG: WelderConfig = {
  parallelCells: 3,
  cellRestVoltageV: 3.32,
  singleCellIrMohm: 6.5,
  busbarAndCableMohm: 2.8,
  externalMosfetCount: 8,
  mosfetSingleRdsMohm: 1.8,
  gateDriveVoltageV: 12.0,
  driverTopology: 'bom_ne555',
  probeSenseMode: 'drain_voltage',
  triggerMode: 'auto',
  preDelayMs: 500,
  pulse1Ms: 4,
  gapMs: 15,
  pulse2Ms: 14,
  lockoutMs: 1200,
  touchThresholdMohm: 500,
  shortCutoffMohm: 20,
  outputPinMode: 'both',
  usbOnlyPower: true,
  pa5Connected: true,
  a123LoadMinMv: 2000,
  tempLockC: 65,
};

export const DEFAULT_DIAGNOSTIC: BoardDiagnostic = {
  usb5vPresent: true,
  screenBooted: true,
  ohmMeterWorks: true,
  pa1PulsesWithMultimeter: 'unknown',
  onboardFetSwitchesLoad: 'unknown',
  pa5ReadsA123: 'unknown',
};

export function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export function calculateWelderPhysics(cfg: WelderConfig): WelderPhysicsResult {
  const parallel = Math.max(1, cfg.parallelCells);
  const packIrMohm = Number((cfg.singleCellIrMohm / parallel + 0.4).toFixed(2));

  // If gate drive is <= 3.5V on high-power N-MOSFETs, Rds(on) rises dramatically due to incomplete enhancement
  const gateDriveWarning = cfg.gateDriveVoltageV < 8.0;
  const gateMultiplier =
    cfg.gateDriveVoltageV >= 10 ? 1.0 : cfg.gateDriveVoltageV >= 6 ? 1.65 : 4.2;

  const effectiveSingleRds = cfg.mosfetSingleRdsMohm * gateMultiplier;
  const mosfetBankMohm = Number(
    (effectiveSingleRds / Math.max(1, cfg.externalMosfetCount)).toFixed(3)
  );

  // Weld contact spot resistance (~1.5 mOhm for nickel strip + copper tips)
  const weldSpotMohm = 1.5;
  const totalLoopMohm = Number(
    (packIrMohm + cfg.busbarAndCableMohm + mosfetBankMohm + weldSpotMohm).toFixed(2)
  );

  const totalLoopOhm = totalLoopMohm / 1000;
  const peakCurrentA = Math.round(cfg.cellRestVoltageV / Math.max(0.001, totalLoopOhm));

  // Voltage drop across pack internal resistance
  const voltageSagV = Number(((peakCurrentA * packIrMohm) / 1000).toFixed(2));
  const vLoadMinV = Number(Math.max(0.5, cfg.cellRestVoltageV - voltageSagV).toFixed(2));
  const vLoadWarning = vLoadMinV * 1000 < cfg.a123LoadMinMv;

  // Power dissipated specifically at the weld contact + strip interface (~2.2 mOhm effective weld zone)
  const effectiveWeldZoneOhm = (weldSpotMohm + 0.7) / 1000;
  const weldPowerW = Math.round(peakCurrentA * peakCurrentA * effectiveWeldZoneOhm);

  const pulse1EnergyJ = Number(((weldPowerW * cfg.pulse1Ms) / 1000).toFixed(2));
  const pulse2EnergyJ = Number(((weldPowerW * cfg.pulse2Ms) / 1000).toFixed(2));
  const totalEnergyJ = Number((pulse1EnergyJ + pulse2EnergyJ).toFixed(2));
  const totalLoopEnergyJ = Number(
    ((cfg.cellRestVoltageV * peakCurrentA * (cfg.pulse1Ms + cfg.pulse2Ms)) / 1000).toFixed(1)
  );

  let recommendedNickel = '0.10mm – 0.12mm Niken / Kẽm mạ';
  let nickelQualityHint = 'Mối hàn cân bằng, ngấu tốt, ít bắn tia lửa';
  if (totalEnergyJ < 6) {
    recommendedNickel = '0.08mm – 0.10mm Kẽm mỏng';
    nickelQualityHint = 'Năng lượng thấp — tăng Pulse 2 thêm 4–8 ms nếu mối hàn chưa bám';
  } else if (totalEnergyJ >= 12 && totalEnergyJ < 22) {
    recommendedNickel = '0.15mm Niken nguyên chất / 0.20mm Kẽm mạ';
    nickelQualityHint = 'Xung mạnh — phù hợp 1S3P A123 hàn kẽm 0.15mm chắc chắn';
  } else if (totalEnergyJ >= 22) {
    recommendedNickel = '0.20mm Niken nguyên chất / Đồng + Niken kẹp';
    nickelQualityHint = 'Năng lượng rất cao — chú ý giảm Pulse 2 nếu làm thủng kẽm mỏng';
  }

  // Build dual-pulse waveform timeline for SVG plotting
  const waveform: WaveformPoint[] = [];
  const tDelayPreview = 6; // compact visual pre-trigger window in ms on chart
  const t1End = tDelayPreview + cfg.pulse1Ms;
  const tGapEnd = t1End + cfg.gapMs;
  const t2End = tGapEnd + cfg.pulse2Ms;
  const tTotal = t2End + 12;

  for (let t = 0; t <= tTotal; t += 1) {
    if (t < tDelayPreview) {
      waveform.push({
        tMs: t,
        currentA: 0,
        voltageV: cfg.cellRestVoltageV,
        phase: 'delay',
      });
    } else if (t < t1End) {
      const progress = (t - tDelayPreview) / Math.max(1, cfg.pulse1Ms);
      const sagNow = voltageSagV * (0.65 + 0.35 * progress);
      const cur = Math.round(peakCurrentA * (0.94 + 0.06 * Math.sin(progress * Math.PI)));
      waveform.push({
        tMs: t,
        currentA: cur,
        voltageV: Number((cfg.cellRestVoltageV - sagNow).toFixed(2)),
        phase: 'pulse1',
      });
    } else if (t < tGapEnd) {
      const recovery = (t - t1End) / Math.max(1, cfg.gapMs);
      const sagNow = voltageSagV * 0.45 * (1 - recovery);
      waveform.push({
        tMs: t,
        currentA: 0,
        voltageV: Number((cfg.cellRestVoltageV - sagNow).toFixed(2)),
        phase: 'gap',
      });
    } else if (t < t2End) {
      const progress = (t - tGapEnd) / Math.max(1, cfg.pulse2Ms);
      const sagNow = voltageSagV * (0.75 + 0.25 * progress);
      const cur = Math.round(peakCurrentA * (1 - 0.04 * progress));
      waveform.push({
        tMs: t,
        currentA: cur,
        voltageV: Number((cfg.cellRestVoltageV - sagNow).toFixed(2)),
        phase: 'pulse2',
      });
    } else {
      const recovery = (t - t2End) / 12;
      const sagNow = voltageSagV * 0.35 * Math.max(0, 1 - recovery);
      waveform.push({
        tMs: t,
        currentA: 0,
        voltageV: Number((cfg.cellRestVoltageV - sagNow).toFixed(2)),
        phase: 'rest',
      });
    }
  }

  return {
    packIrMohm,
    mosfetBankMohm,
    totalLoopMohm,
    peakCurrentA,
    weldPowerW,
    pulse1EnergyJ,
    pulse2EnergyJ,
    totalEnergyJ,
    totalLoopEnergyJ,
    voltageSagV,
    vLoadMinV,
    effectiveMosfetRdsMohm: Number(effectiveSingleRds.toFixed(2)),
    gateDriveWarning,
    vLoadWarning,
    recommendedNickel,
    nickelQualityHint,
    waveform,
  };
}

export function classifyProbeState(
  probeMohm: number | null,
  touchThresholdMohm: number,
  shortCutoffMohm: number
): ProbeClass {
  if (probeMohm === null || probeMohm < 0 || probeMohm > 2600) {
    return 'OPEN';
  }
  if (probeMohm < shortCutoffMohm) {
    return 'SHORT_FAULT';
  }
  if (probeMohm <= touchThresholdMohm) {
    return 'CONTACT_READY';
  }
  return 'HIGH_RES';
}

export function evaluateBoardDiagnostic(diag: BoardDiagnostic): DiagnosticVerdict {
  if (!diag.usb5vPresent || !diag.screenBooted) {
    return {
      code: 'FIX_USB_POWER_FIRST',
      title: 'Kiểm tra lại đường nguồn 5V Type-C -> 3.0V LDO',
      summary:
        'MCU STM32G031 cần đường 3.0V ổn định từ mạch sạc/LDO khi cắm Type-C trước khi đo xung kích MOSFET.',
      canDirectWeldOnboardFet: false,
      recommendedPath: 'Đo chân VDD (3.0V) trên tụ lọc gần STM32G031 khi cắm cáp Type-C 5V.',
      steps: [
        {
          id: 'usb',
          label: 'Cấp nguồn 5V cổng Type-C',
          detail: 'Đo VBUS = 5.0V và chân PA3 (PIN_USB_VBUS) lên mức HIGH.',
          status: diag.usb5vPresent ? 'pass' : 'action',
        },
        {
          id: 'boot',
          label: 'Màn hình ST7735 160x80 lên hình',
          detail: 'Nạp firmware chế độ FET TEST qua ST-Link SWD để kiểm tra xung ra.',
          status: diag.screenBooted ? 'pass' : 'action',
        },
      ],
    };
  }

  if (diag.pa1PulsesWithMultimeter === 'no') {
    return {
      code: 'PA1_DEAD_USE_PA4_EXT',
      title: 'Chân PA1 hỏng — Chuyển hướng kích sang PA4 + Driver ngoài',
      summary:
        'Chân PA1 (TIM2_CH2) có thể đã chết tầng IO do chập mạch trước đó. Rất may chân PA4 (PIN_AUX_PA4) đang bỏ trống và xuất xung số sạch để lái IC driver TC4427.',
      canDirectWeldOnboardFet: false,
      recommendedPath: 'PA4 (GPIO 3.3V) -> TC4427 (nguồn Boost 12V từ 5V Type-C) -> Dàn 8 MOSFET HY4008',
      steps: [
        {
          id: 'ohm',
          label: 'Mạch đo trở PA6/PB0/PA7/PA8',
          detail: 'Hoạt động bình thường — dùng làm cảm biến chạm kim hàn tự động.',
          status: diag.ohmMeterWorks ? 'pass' : 'warn',
        },
        {
          id: 'pa1',
          label: 'Kiểm tra xung chân PA1',
          detail: 'PA1 không đổi áp khi kích -> cấu hình firmware xuất xung chính ra PA4.',
          status: 'warn',
        },
        {
          id: 'ext',
          label: 'Ghép mạch kích ngoài 12V',
          detail: 'Dùng module tăng áp MT3608 (5V Type-C -> 12V) nuôi TC4427 kéo dàn MOSFET ngoài.',
          status: 'action',
        },
      ],
    };
  }

  if (diag.pa1PulsesWithMultimeter === 'unknown') {
    return {
      code: 'TEST_PA1_FIRST',
      title: 'Cần test xung ra chân PA1 & PA4 trước bằng chế độ FET TEST',
      summary:
        'Vì mạch đã hỏng phần nguồn từ pin 3.7V, cần xác minh chân PA1 (và PA4 dự phòng) còn xuất xung 3.3V sạch khi chạy nguồn 5V Type-C hay không, sau đó mới thử tải nhỏ qua FET onboard.',
      canDirectWeldOnboardFet: false,
      recommendedPath: 'Nạp firmware có sẵn mục FET TEST -> Đo VOM chân PA1/PA4 và chân OUT+ với bóng đèn 5V/12V.',
      steps: [
        {
          id: 'flash',
          label: 'Nạp firmware có chế độ FET TEST',
          detail: 'Chế độ FET TEST xuất xung chậm 1Hz (200ms ON / 800ms OFF) ra PA1 & PA4 để đo bằng VOM thường.',
          status: 'action',
        },
        {
          id: 'pa1_probe',
          label: 'Đo áp DC tại chân PA1 & PA4',
          detail: 'Khi kích TEST: kim VOM nhảy từ 0V lên ~3.0V theo nhịp 1Hz là MCU còn sống hoàn toàn.',
          status: 'action',
        },
        {
          id: 'fet_warn',
          label: 'Lưu ý giới hạn FET Onboard SMOK',
          detail: 'Dù FET onboard còn sống (~30A), KHÔNG được xả trực tiếp dòng hàn 1S3P A123 (350–600A) qua mạch SMOK.',
          status: 'warn',
        },
      ],
    };
  }

  if (diag.onboardFetSwitchesLoad === 'unknown') {
    return {
      code: 'TEST_ONBOARD_LOAD',
      title: 'PA1 có xung tốt — Kiểm tra FET Onboard với tải giả nhỏ',
      summary:
        'MCU còn xuất xung bình thường trên PA1. Tiếp tục nối tải giả (bóng đèn 5V hoặc điện trở 10Ω 5W) vào cực đầu đốt OUT+/OUT- và cấp nguồn thử 3.3V–5V ở chân B+ để xem FET onboard còn đóng cắt được không.',
      canDirectWeldOnboardFet: false,
      recommendedPath: 'Thử tải 10Ω ở OUT+ bằng chế độ FET TEST; nếu không cần dùng FET onboard, có thể lấy thẳng PA1/PA4 ra TC4427.',
      steps: [
        {
          id: 'pa1_ok',
          label: 'Xung PA1 / PA4 đạt chuẩn',
          detail: 'MCU đã xuất xung 3.0V thành công.',
          status: 'pass',
        },
        {
          id: 'load_test',
          label: 'Thử FET onboard bằng tải 10Ω hoặc LED + 330Ω',
          detail: 'Nếu tải nhấp nháy theo nhịp FET TEST -> tầng MOSFET/driver onboard còn sống.',
          status: 'action',
        },
        {
          id: 'ext_bank',
          label: 'Chuẩn bị dàn MOSFET ngoài cho 1S3P A123',
          detail: 'Bắt buộc dùng dàn 6–12 MOSFET ngoài (HY4008/IRLB3034) cho dòng hàn 350–600A.',
          status: 'warn',
        },
      ],
    };
  }

  if (diag.onboardFetSwitchesLoad === 'yes') {
    return {
      code: 'ONBOARD_OK_USE_EXT_DRIVER',
      title: 'FET Onboard còn sống — Cách ly tải lớn sang dàn MOSFET ngoài',
      summary:
        'Tầng FET onboard vẫn đóng cắt được tải nhỏ, nhưng FET SMD + cuộn cảm trên SMOK Thallo S chỉ chịu ~25–30A. Để hàn cell với 1S3P A123 (350–600A), hãy lấy tín hiệu từ PA1/PA4 qua driver TC4427 (12V) kéo dàn MOSFET ngoài.',
      canDirectWeldOnboardFet: false,
      recommendedPath: 'PA1 / PA4 -> Driver TC4427 (Boost 12V từ 5V Type-C) -> 8x HY4008 / IRLB3034 song song -> 1S3P A123',
      steps: [
        {
          id: 'onboard_alive',
          label: 'FET onboard hoạt động ổn định',
          detail: 'Không cháy chập tầng công suất cũ, mạch đo trở PA6/PB0 an toàn.',
          status: 'pass',
        },
        {
          id: 'driver_12v',
          label: 'Tăng áp 5V Type-C lên 12V nuôi Gate Driver',
          detail: 'Pack 1S3P A123 chỉ có 3.3V nên BẮT BUỘC dùng boost 5V->12V cấp cho TC4427 để mở bão hòa MOSFET ngoài.',
          status: 'action',
        },
        {
          id: 'a123_sense',
          label: 'Hiệu chỉnh ngưỡng pin A123 trên PA5',
          detail: 'Sửa ngưỡng cắt tải từ 2.85V (Li-Ion) xuống 2.00V (A123 LiFePO4) hoặc tắt kiểm tra PA5 nếu chưa nối dây.',
          status: diag.pa5ReadsA123 === 'yes' ? 'pass' : 'warn',
        },
      ],
    };
  }

  return {
    code: 'ONBOARD_DEAD_USE_PA1_PA4_EXT',
    title: 'FET Onboard đã chết — Bỏ qua tầng công suất cũ, lấy thẳng PA1/PA4',
    summary:
      'Tầng MOSFET công suất trên bo SMOK đã hỏng (thường hỏng cùng mạch nguồn 3.7V), nhưng MCU STM32G031 và mạch đọc trở PA6/PB0 vẫn sống tốt. Giải pháp chuẩn nhất là bỏ hoàn toàn FET onboard và đưa xung PA1/PA4 qua IC Driver 12V sang dàn MOSFET ngoài.',
    canDirectWeldOnboardFet: false,
    recommendedPath: 'Nhấc bỏ cuộn cảm/FET lỗi trên mạch -> Lấy xung PA1/PA4 -> TC4427 (12V) -> Dàn 8x MOSFET ngoài',
    steps: [
      {
        id: 'isolate',
        label: 'Cách ly hoàn toàn tầng FET onboard bị lỗi',
        detail: 'Tháo bỏ MOSFET/cuộn cảm bị rò để tránh sụt áp trên đường 5V hoặc nhiễu ngược vào MCU.',
        status: 'action',
      },
      {
        id: 'tap_gate',
        label: 'Hàn dây câu từ chân PA1 hoặc PA4',
        detail: 'Firmware xuất đồng bộ xung vuông sạch trên cả PA1 và PA4 qua trở 100Ω vào chân IN của TC4427.',
        status: 'pass',
      },
      {
        id: 'auto_probe',
        label: 'Tận dụng mạch đo trở PA6/PB0 làm Auto-Trigger',
        detail: 'Hai kim hàn nối vào cực OUT+ / OUT- cũ (qua trở bảo vệ) để MCU tự phát hiện khi chạm kẽm.',
        status: diag.ohmMeterWorks ? 'pass' : 'warn',
      },
    ],
  };
}
