import { useEffect, useState } from 'react';
import { TopBar, WorkspaceTab } from './components/TopBar';
import { DiagnosticView } from './components/DiagnosticView';
import { WelderDesignView } from './components/WelderDesignView';
import { OledSimulatorView } from './components/OledSimulatorView';
import { FirmwareView } from './components/FirmwareView';
import {
  BoardDiagnostic,
  DEFAULT_DIAGNOSTIC,
  DEFAULT_WELDER_CONFIG,
  WelderConfig,
} from './lib/welderPhysics';
import { generateSpotWelderFirmware } from './lib/firmwareGenerator';

const STORAGE_KEY = 'a123_weldstudio_cfg_v1';

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get('tab');
      if (tab === 'diagnostic' || tab === 'welder' || tab === 'simulator' || tab === 'firmware') {
        return tab;
      }
      if (params.get('autostart') === '1') {
        return 'welder';
      }
    }
    return 'diagnostic';
  });

  const [firmwareSketch, setFirmwareSketch] = useState<'welder' | 'out_test'>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('sketch') === 'out_test') {
        return 'out_test';
      }
    }
    return 'welder';
  });

  const [config, setConfig] = useState<WelderConfig>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          return { ...DEFAULT_WELDER_CONFIG, ...JSON.parse(raw) };
        }
      } catch {
        // Ignore storage errors
      }
    }
    return DEFAULT_WELDER_CONFIG;
  });

  const [diagnostic, setDiagnostic] = useState<BoardDiagnostic>(DEFAULT_DIAGNOSTIC);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage errors
    }
  }, [config]);

  const handleExportFirmware = () => {
    const code = generateSpotWelderFirmware(config);
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ThalloS_A123_SpotWelder.ino';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setFirmwareSketch('welder');
    setActiveTab('firmware');
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onExportFirmware={handleExportFirmware}
      />

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6">
        {activeTab === 'diagnostic' && (
          <DiagnosticView
            diagnostic={diagnostic}
            onChangeDiagnostic={setDiagnostic}
            config={config}
            onChangeConfig={setConfig}
            onJumpToSimulator={() => setActiveTab('simulator')}
            onJumpToFirmware={() => {
              setFirmwareSketch('welder');
              setActiveTab('firmware');
            }}
            onJumpToOnboardFetTest={() => {
              setFirmwareSketch('out_test');
              setActiveTab('firmware');
            }}
          />
        )}

        {activeTab === 'welder' && (
          <WelderDesignView
            config={config}
            onChangeConfig={setConfig}
            onOpenFirmware={() => {
              setFirmwareSketch('welder');
              setActiveTab('firmware');
            }}
          />
        )}

        {activeTab === 'simulator' && (
          <OledSimulatorView config={config} onChangeConfig={setConfig} />
        )}

        {activeTab === 'firmware' && (
          <FirmwareView
            config={config}
            sketchKind={firmwareSketch}
            onChangeSketchKind={setFirmwareSketch}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            A123 WeldStudio · Chuyển đổi mạch SMOK Thallo S (STM32G031G8U6) sang máy hàn cell 1S{config.parallelCells}P A123
          </span>
          <span className="font-mono">
            {config.driverTopology === 'bom_ne555'
              ? `PA1/PA4 → BC817-40 → NE555 → ${config.externalMosfetCount}× MOSFET + 1.5KE18A`
              : `PA1/PA4 → TC4427 (12V) → ${config.externalMosfetCount}× MOSFET ngoài`}
          </span>
        </div>
      </footer>
    </div>
  );
}
