import React from 'react';
import { Download } from 'lucide-react';

export type WorkspaceTab = 'diagnostic' | 'welder' | 'simulator' | 'firmware';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  onExportFirmware: () => void;
}

const NAV_ITEMS: { id: WorkspaceTab; label: string }[] = [
  { id: 'diagnostic', label: 'Chẩn đoán FET' },
  { id: 'welder', label: 'Thông số 1S3P' },
  { id: 'simulator', label: 'Mô phỏng ST7735' },
  { id: 'firmware', label: 'Mã nguồn STM32' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  onExportFirmware,
}) => {
  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
        <button
          type="button"
          onClick={() => onSelectTab('diagnostic')}
          className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-600 rounded"
        >
          A123 WeldStudio
        </button>

        <nav
          aria-label="Điều hướng chính"
          className="hidden md:flex items-center gap-6 overflow-x-auto"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`py-4 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-600 ${
                  isActive
                    ? 'border-cyan-600 text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onExportFirmware}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-600"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Xuất Firmware (.ino)</span>
          </button>
        </div>
      </div>

      {/* Mobile compact navigation strip */}
      <nav
        aria-label="Điều hướng di động"
        className="grid grid-cols-4 md:hidden border-t border-slate-200 px-1"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          const mobileLabel =
            item.id === 'diagnostic'
              ? 'Chẩn đoán'
              : item.id === 'welder'
                ? 'Thông số'
                : item.id === 'simulator'
                  ? 'ST7735'
                  : 'Firmware';
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`py-2.5 px-1 text-center text-xs font-medium border-b-2 whitespace-nowrap ${
                isActive
                  ? 'border-cyan-600 text-slate-900'
                  : 'border-transparent text-slate-500'
              }`}
            >
              {mobileLabel}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
