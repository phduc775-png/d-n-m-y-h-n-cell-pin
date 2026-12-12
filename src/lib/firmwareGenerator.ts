import { WelderConfig } from './welderPhysics';

export function generateSpotWelderFirmware(cfg: WelderConfig): string {
  const modeDefault = cfg.triggerMode === 'auto' ? 'WELD_AUTO' : 'WELD_MANUAL';
  const outPa1 = cfg.outputPinMode === 'both' || cfg.outputPinMode === 'pa1' ? '1' : '0';
  const outPa4 = cfg.outputPinMode === 'both' || cfg.outputPinMode === 'pa4' ? '1' : '0';
  const usbOnlyFlag = cfg.usbOnlyPower ? '1' : '0';
  const pa5SenseFlag = cfg.pa5Connected ? '1' : '0';
  const drainSenseFlag = cfg.probeSenseMode === 'drain_voltage' ? '1' : '0';

  return `/*
 * ============================================================================
 * SMOK Thallo S (HPT-M512A / STM32G031G8U6) -> MAY HAN CELL 1S3P A123
 * ============================================================================
 * Tinh nang da chuyen doi cho phan cung thuc te:
 *   1. Ho tro chay nguon 5V cong Type-C (PA3) khi hong mach nguon 3.7V:
 *      - USB_ONLY_POWER = ${usbOnlyFlag} (giu PA15 HIGH, khong tu tat khi PA5 thap)
 *   2. Ho tro he pin 1S3P A123 LiFePO4 (3.32V danh dinh, 3.65V day, 2.0V tai):
 *      - PA5_VBAT_SENSE = ${pa5SenseFlag}
 *   3. Doc cham kim tu dong tren chinh dau ra bo (PA6 / OUT+):
 *      - PROBE_SENSE_DRAIN = ${drainSenseFlag}
 *        (1: Doc ap DRAIN qua cau 2k/10k vao PA6/OUT+ khi Kim 1 +3.3V cham Kim 2)
 *        (0: Do tro thu dong PA6/PB0/PA7/PA8 < ${cfg.touchThresholdMohm} mOhm)
 *   4. Tuong thich tang driver tu che BOM: PA1/PA4 -> 1k -> BC817-40 -> NE555 -> MOSFET + 1.5KE18A
 *   5. Che do TEST FET ONBOARD tich hop:
 *      - Xuat xung cham 1Hz ra PA1 & PA4 de do VOM / thu LED xanh truoc khi han that
 *   6. Xung kep (Pre-heat Pulse 1 -> Gap -> Main Weld Pulse 2) an toan Watchdog:
 *      - Mac dinh: P1 = ${cfg.pulse1Ms}ms | Gap = ${cfg.gapMs}ms | P2 = ${cfg.pulse2Ms}ms | Delay = ${cfg.preDelayMs}ms
 *
 * Cai dat Arduino IDE:
 *   - Board: Generic STM32G0xx -> STM32G031G8Ux
 *   - Upload: STM32CubeProgrammer (SWD, Connect: Under Reset, Reset: Hardware)
 *   - U(S)ART support: Disabled (none)
 * ============================================================================
 */

#include <Arduino.h>
#include <SPI.h>
#include <EEPROM.h>
#include <IWatchdog.h>

// ----------------------------------------------------------------------------
// 1. CHAN PHAN CUNG THUC TE TREN BO SMOK THALLO S (STM32G031G8U6)
// ----------------------------------------------------------------------------
#define PIN_BTN_FIRE   PA2
#define PIN_BTN_LEFT   PA0
#define PIN_BTN_RIGHT  PA12
#define PIN_LCD_BL     PA11

#define TFT_MOSI       PB5
#define TFT_SCK        PB3
#define TFT_DC         PB4
#define TFT_CS         PB6
#define TFT_RST        PB7

constexpr uint8_t PIN_ADC_VBAT   = PA5;
constexpr uint8_t PIN_ADC_PA6    = PA6;
constexpr uint8_t PIN_OHM_SINK   = PA7;
constexpr uint8_t PIN_OHM_BIAS   = PA8;
constexpr uint8_t PIN_ADC_PB0    = PB0;
constexpr uint8_t PIN_ADC_NTC    = PB1;

constexpr uint8_t PIN_USB_VBUS   = PA3;
constexpr uint8_t PIN_CHG_STAT   = PC6;
constexpr uint8_t PIN_PWR_LATCH  = PA15;
constexpr uint8_t PIN_AUX_PA4    = PA4;   // Ngo kich xung so sach -> BC817-40 -> NE555
constexpr uint8_t PIN_USB_MIRROR = PB8;
constexpr uint8_t PIN_PWM_FIRE   = PA1;   // Ngo kich FET chinh (TIM2_CH2 / GPIO)

// ----------------------------------------------------------------------------
// 2. CAU HINH TU A123 WELDSTUDIO
// ----------------------------------------------------------------------------
#define USB_ONLY_POWER        ${usbOnlyFlag}
#define PA5_VBAT_SENSE        ${pa5SenseFlag}
#define PROBE_SENSE_DRAIN     ${drainSenseFlag}
#define DRIVE_GATE_PA1        ${outPa1}
#define DRIVE_GATE_PA4        ${outPa4}

constexpr uint16_t DRAIN_TOUCH_MIN_MV  = 950;  // Nguong ap PA6 (OUT+) khi kim cham (+3.3V qua 1N4001 + 10k/10k)

constexpr uint32_t VREF_MV             = 3000;
constexpr uint32_t SCALE_VBAT          = 1474;
constexpr uint32_t SCALE_OHM_AB        = 954;
constexpr uint32_t SCALE_NTC           = 732;
constexpr uint32_t R_SHUNT_MOHM        = 10000;
constexpr int32_t  R_TRACE_OFFSET      = 50;
constexpr int32_t  MIN_DIFF_MV         = 200;

// Thong so he pin 1S3P A123 LiFePO4
constexpr uint16_t A123_IDLE_MIN_MV    = 2650;
constexpr uint16_t A123_LOAD_MIN_MV    = ${cfg.a123LoadMinMv};
constexpr uint16_t A123_FULL_MV        = 3650;
constexpr uint8_t  TEMP_LOCK_C         = ${cfg.tempLockC};
constexpr uint8_t  TEMP_UNLOCK_C       = 50;

// Thong so xung han mac dinh
constexpr uint16_t DEF_PRE_DELAY_MS    = ${cfg.preDelayMs};
constexpr uint8_t  DEF_PULSE1_MS       = ${cfg.pulse1Ms};
constexpr uint8_t  DEF_GAP_MS          = ${cfg.gapMs};
constexpr uint8_t  DEF_PULSE2_MS       = ${cfg.pulse2Ms};
constexpr uint16_t DEF_LOCKOUT_MS      = ${cfg.lockoutMs};
constexpr int32_t  R_TOUCH_MAX_MOHM    = ${cfg.touchThresholdMohm};
constexpr int32_t  R_SHORT_MIN_MOHM    = ${cfg.shortCutoffMohm};
constexpr uint16_t EST_LOOP_MOHM       = ${Math.max(4, Math.round(cfg.busbarAndCableMohm + cfg.singleCellIrMohm / cfg.parallelCells + 1.5))};

constexpr uint32_t DEBOUNCE_MS         = 15;
constexpr uint32_t COMBO_HOLD_MS       = 900;
constexpr uint32_t FLASH_SAVE_DELAY_MS = 2000;
constexpr uint8_t  BL_ACTIVE_LEVEL     = 220;
constexpr uint32_t CFG_MAGIC           = 0x41313233UL; // 'A123'

static const uint16_t NTC_TABLE_0_TO_121C[122] = {
  33170, 31500, 29920, 28420, 27020, 25690, 24430, 23250, 22120, 21060,
  20060, 19110, 18210, 17360, 16550, 15790, 15060, 14380, 13720, 13110,
  12520, 11960, 11430, 10930, 10450, 10000,  9560,  9150,  8760,  8390,
   8030,  7700,  7380,  7070,  6780,  6500,  6240,  5990,  5750,  5520,
   5300,  5090,  4890,  4700,  4520,  4350,  4180,  4020,  3870,  3720,
   3580,  3450,  3320,  3200,  3080,  2970,  2860,  2760,  2660,  2560,
   2480,  2390,  2300,  2220,  2140,  2070,  2000,  1930,  1860,  1800,
   1740,  1680,  1620,  1570,  1520,  1470,  1420,  1370,  1330,  1280,
   1240,  1200,  1160,  1120,  1090,  1050,  1020,   990,   960,   930,
    900,   870,   840,   820,   790,   770,   740,   720,   700,   680,
    660,   640,   620,   600,   580,   570,   550,   530,   520,   500,
    490,   470,   460,   450,   440,   430,   420,   410,   400,   390,
    340,   340
};

constexpr uint16_t C_BG       = 0x0000;
constexpr uint16_t C_PANEL    = 0x10A3;
constexpr uint16_t C_BORDER   = 0x31A7;
constexpr uint16_t C_WHITE    = 0xFFFF;
constexpr uint16_t C_MUTED    = 0x8430;
constexpr uint16_t C_CYAN     = 0x07FF;
constexpr uint16_t C_GREEN    = 0x07E8;
constexpr uint16_t C_AMBER    = 0xFD20;
constexpr uint16_t C_RED      = 0xF8A4;
constexpr uint16_t C_YELLOW   = 0xFFE0;

// ----------------------------------------------------------------------------
// 3. DRIVER MAN HINH MINI-ST7735S 160x80 (GIU NGUYEN TU MACH GOC)
// ----------------------------------------------------------------------------
static const uint8_t FONT_5X7[95][5] = {
  {0x00, 0x00, 0x00, 0x00, 0x00}, {0x00, 0x00, 0x5F, 0x00, 0x00},
  {0x00, 0x07, 0x00, 0x07, 0x00}, {0x14, 0x7F, 0x14, 0x7F, 0x14},
  {0x24, 0x2A, 0x7F, 0x2A, 0x12}, {0x23, 0x13, 0x08, 0x64, 0x62},
  {0x36, 0x49, 0x56, 0x20, 0x50}, {0x00, 0x08, 0x07, 0x03, 0x00},
  {0x00, 0x1C, 0x22, 0x41, 0x00}, {0x00, 0x41, 0x22, 0x1C, 0x00},
  {0x2A, 0x1C, 0x7F, 0x1C, 0x2A}, {0x08, 0x08, 0x3E, 0x08, 0x08},
  {0x00, 0x80, 0x70, 0x30, 0x00}, {0x08, 0x08, 0x08, 0x08, 0x08},
  {0x00, 0x60, 0x60, 0x00, 0x00}, {0x20, 0x10, 0x08, 0x04, 0x02},
  {0x3E, 0x51, 0x49, 0x45, 0x3E}, {0x00, 0x42, 0x7F, 0x40, 0x00},
  {0x72, 0x49, 0x49, 0x49, 0x46}, {0x21, 0x41, 0x49, 0x4D, 0x33},
  {0x18, 0x14, 0x12, 0x7F, 0x10}, {0x27, 0x45, 0x45, 0x45, 0x39},
  {0x3C, 0x4A, 0x49, 0x49, 0x31}, {0x41, 0x21, 0x11, 0x09, 0x07},
  {0x36, 0x49, 0x49, 0x49, 0x36}, {0x46, 0x49, 0x49, 0x29, 0x1E},
  {0x00, 0x00, 0x14, 0x00, 0x00}, {0x00, 0x40, 0x34, 0x00, 0x00},
  {0x00, 0x08, 0x14, 0x22, 0x41}, {0x14, 0x14, 0x14, 0x14, 0x14},
  {0x00, 0x41, 0x22, 0x14, 0x08}, {0x02, 0x01, 0x59, 0x09, 0x06},
  {0x3E, 0x41, 0x5D, 0x59, 0x4E}, {0x7C, 0x12, 0x11, 0x12, 0x7C},
  {0x7F, 0x49, 0x49, 0x49, 0x36}, {0x3E, 0x41, 0x41, 0x41, 0x22},
  {0x7F, 0x41, 0x41, 0x41, 0x3E}, {0x7F, 0x49, 0x49, 0x49, 0x41},
  {0x7F, 0x09, 0x09, 0x09, 0x01}, {0x3E, 0x41, 0x41, 0x51, 0x73},
  {0x7F, 0x08, 0x08, 0x08, 0x7F}, {0x00, 0x41, 0x7F, 0x41, 0x00},
  {0x20, 0x40, 0x41, 0x3F, 0x01}, {0x7F, 0x08, 0x14, 0x22, 0x41},
  {0x7F, 0x40, 0x40, 0x40, 0x40}, {0x7F, 0x02, 0x1C, 0x02, 0x7F},
  {0x7F, 0x04, 0x08, 0x10, 0x7F}, {0x3E, 0x41, 0x41, 0x41, 0x3E},
  {0x7F, 0x09, 0x09, 0x09, 0x06}, {0x3E, 0x41, 0x51, 0x21, 0x5E},
  {0x7F, 0x09, 0x19, 0x29, 0x46}, {0x26, 0x49, 0x49, 0x49, 0x32},
  {0x03, 0x01, 0x7F, 0x01, 0x03}, {0x3F, 0x40, 0x40, 0x40, 0x3F},
  {0x1F, 0x20, 0x40, 0x20, 0x1F}, {0x3F, 0x40, 0x38, 0x40, 0x3F},
  {0x63, 0x14, 0x08, 0x14, 0x63}, {0x03, 0x04, 0x78, 0x04, 0x03},
  {0x61, 0x59, 0x49, 0x4D, 0x43}, {0x00, 0x7F, 0x41, 0x41, 0x41},
  {0x02, 0x04, 0x08, 0x10, 0x20}, {0x00, 0x41, 0x41, 0x41, 0x7F},
  {0x04, 0x02, 0x01, 0x02, 0x04}, {0x40, 0x40, 0x40, 0x40, 0x40},
  {0x00, 0x03, 0x07, 0x08, 0x00}, {0x20, 0x54, 0x54, 0x38, 0x40},
  {0x7F, 0x28, 0x44, 0x44, 0x38}, {0x38, 0x44, 0x44, 0x44, 0x28},
  {0x38, 0x44, 0x44, 0x28, 0x7F}, {0x38, 0x54, 0x54, 0x54, 0x18},
  {0x00, 0x08, 0x7E, 0x09, 0x02}, {0x18, 0xA4, 0xA4, 0x9C, 0x78},
  {0x7F, 0x08, 0x04, 0x04, 0x78}, {0x00, 0x44, 0x7D, 0x40, 0x00},
  {0x20, 0x40, 0x40, 0x3D, 0x00}, {0x7F, 0x10, 0x28, 0x44, 0x00},
  {0x00, 0x41, 0x7F, 0x40, 0x00}, {0x7C, 0x04, 0x78, 0x04, 0x78},
  {0x7C, 0x08, 0x04, 0x04, 0x78}, {0x38, 0x44, 0x44, 0x44, 0x38},
  {0xFC, 0x18, 0x24, 0x24, 0x18}, {0x18, 0x24, 0x24, 0x18, 0xFC},
  {0x7C, 0x08, 0x04, 0x04, 0x08}, {0x48, 0x54, 0x54, 0x54, 0x24},
  {0x04, 0x04, 0x3F, 0x44, 0x24}, {0x3C, 0x40, 0x40, 0x20, 0x7C},
  {0x1C, 0x20, 0x40, 0x20, 0x1C}, {0x3C, 0x40, 0x30, 0x40, 0x3C},
  {0x44, 0x28, 0x10, 0x28, 0x44}, {0x4C, 0x90, 0x90, 0x90, 0x7C},
  {0x44, 0x64, 0x54, 0x4C, 0x44}, {0x00, 0x08, 0x36, 0x41, 0x00},
  {0x00, 0x00, 0x77, 0x00, 0x00}, {0x00, 0x41, 0x36, 0x08, 0x00},
  {0x02, 0x01, 0x02, 0x04, 0x02}
};

static const uint8_t ST7735_INIT_CMDS[] = {
  0x01, 0x80, 150, 0x11, 0x80, 255,
  0xB1, 0x83, 0x01, 0x2C, 0x2D, 10,
  0xB2, 0x03, 0x01, 0x2C, 0x2D,
  0xB3, 0x06, 0x01, 0x2C, 0x2D, 0x01, 0x2C, 0x2D,
  0xB4, 0x01, 0x07,
  0xC0, 0x83, 0xA2, 0x02, 0x84, 10,
  0xC1, 0x01, 0xC5,
  0xC2, 0x02, 0x0A, 0x00,
  0xC3, 0x02, 0x8A, 0x2A,
  0xC4, 0x02, 0x8A, 0xEE,
  0xC5, 0x01, 0x0E,
  0x20, 0x00,
  0x36, 0x01, 0xC8,
  0x3A, 0x81, 0x05, 10,
  0x21, 0x00,
  0x2A, 0x04, 0x00, 0x00, 0x00, 0x4F,
  0x2B, 0x04, 0x00, 0x00, 0x00, 0x9F,
  0xE0, 0x10, 0x02, 0x1C, 0x07, 0x12, 0x37, 0x32, 0x29, 0x2D, 0x29, 0x25, 0x2B, 0x39, 0x00, 0x01, 0x03, 0x10,
  0xE1, 0x10, 0x03, 0x1D, 0x07, 0x06, 0x2E, 0x2C, 0x29, 0x2D, 0x2E, 0x2E, 0x37, 0x3F, 0x00, 0x00, 0x02, 0x10,
  0x13, 0x80, 10,
  0x29, 0x80, 100
};

class MiniST7735 {
  int16_t _cs, _dc, _rst;
  uint32_t _spiFreq = 16000000UL;
  int16_t _width = 80, _height = 160;
  uint8_t _xstart = 26, _ystart = 1;
  int16_t _cursorX = 0, _cursorY = 0;
  uint8_t _textSize = 1;
  uint16_t _fg = 0xFFFF, _bg = 0x0000;
  bool _useBg = false;

  void startWrite() {
    SPI.beginTransaction(SPISettings(_spiFreq, MSBFIRST, SPI_MODE0));
    digitalWrite(_cs, LOW);
  }
  void endWrite() {
    digitalWrite(_cs, HIGH);
    SPI.endTransaction();
  }
  void sendCommand(uint8_t cmd, const uint8_t *args, uint8_t n) {
    startWrite();
    digitalWrite(_dc, LOW);
    SPI.transfer(cmd);
    digitalWrite(_dc, HIGH);
    for (uint8_t i = 0; i < n; i++) SPI.transfer(args[i]);
    endWrite();
  }
  void setAddrWindow(uint16_t x, uint16_t y, uint16_t w, uint16_t h) {
    uint16_t x0 = x + _xstart, x1 = x0 + w - 1;
    uint16_t y0 = y + _ystart, y1 = y0 + h - 1;
    digitalWrite(_dc, LOW); SPI.transfer(0x2A); digitalWrite(_dc, HIGH);
    SPI.transfer((uint8_t)(x0 >> 8)); SPI.transfer((uint8_t)(x0 & 0xFF));
    SPI.transfer((uint8_t)(x1 >> 8)); SPI.transfer((uint8_t)(x1 & 0xFF));
    digitalWrite(_dc, LOW); SPI.transfer(0x2B); digitalWrite(_dc, HIGH);
    SPI.transfer((uint8_t)(y0 >> 8)); SPI.transfer((uint8_t)(y0 & 0xFF));
    SPI.transfer((uint8_t)(y1 >> 8)); SPI.transfer((uint8_t)(y1 & 0xFF));
    digitalWrite(_dc, LOW); SPI.transfer(0x2C); digitalWrite(_dc, HIGH);
  }
  void writeColorRepeat(uint16_t color, uint32_t count) {
    uint8_t hi = (uint8_t)(color >> 8), lo = (uint8_t)(color & 0xFF);
    uint8_t buf[64];
    while (count > 0) {
      uint32_t n = (count > 32UL) ? 32UL : count;
      for (uint32_t k = 0; k < n; k++) { buf[k * 2] = hi; buf[k * 2 + 1] = lo; }
      SPI.transfer(buf, (size_t)(n * 2));
      count -= n;
    }
  }
  void writePixel(int16_t x, int16_t y, uint16_t color) {
    if (x < 0 || x >= _width || y < 0 || y >= _height) return;
    setAddrWindow((uint16_t)x, (uint16_t)y, 1, 1);
    SPI.transfer((uint8_t)(color >> 8));
    SPI.transfer((uint8_t)(color & 0xFF));
  }
  void writeFillRect(int16_t x, int16_t y, int16_t w, int16_t h, uint16_t color) {
    if (x >= _width || y >= _height || w <= 0 || h <= 0) return;
    if (x < 0) { w += x; x = 0; }
    if (y < 0) { h += y; y = 0; }
    if (x + w > _width) w = _width - x;
    if (y + h > _height) h = _height - y;
    if (w <= 0 || h <= 0) return;
    setAddrWindow((uint16_t)x, (uint16_t)y, (uint16_t)w, (uint16_t)h);
    writeColorRepeat(color, (uint32_t)w * (uint32_t)h);
  }
  void drawGlyph(int16_t x, int16_t y, uint8_t c) {
    if (x >= _width || y >= _height || (x + 6 * _textSize - 1) < 0 || (y + 8 * _textSize - 1) < 0) return;
    uint8_t idx = (c >= 0x20 && c <= 0x7E) ? (uint8_t)(c - 0x20) : 0;
    startWrite();
    for (int8_t i = 0; i < 5; i++) {
      uint8_t line = FONT_5X7[idx][i];
      for (int8_t j = 0; j < 8; j++, line >>= 1) {
        if (line & 1) {
          if (_textSize == 1) writePixel(x + i, y + j, _fg);
          else writeFillRect(x + i * _textSize, y + j * _textSize, _textSize, _textSize, _fg);
        } else if (_useBg) {
          if (_textSize == 1) writePixel(x + i, y + j, _bg);
          else writeFillRect(x + i * _textSize, y + j * _textSize, _textSize, _textSize, _bg);
        }
      }
    }
    if (_useBg) {
      if (_textSize == 1) writeFillRect(x + 5, y, 1, 8, _bg);
      else writeFillRect(x + 5 * _textSize, y, _textSize, 8 * _textSize, _bg);
    }
    endWrite();
  }
  void writeChar(uint8_t c) {
    if (c == '\\n') { _cursorX = 0; _cursorY += _textSize * 8; return; }
    if (c == '\\r') return;
    drawGlyph(_cursorX, _cursorY, c);
    _cursorX += _textSize * 6;
  }

public:
  MiniST7735(int16_t cs, int16_t dc, int16_t rst) : _cs(cs), _dc(dc), _rst(rst) {}
  void setSPISpeed(uint32_t freq) { _spiFreq = freq; }
  void initR() {
    pinMode(_dc, OUTPUT); digitalWrite(_dc, HIGH);
    pinMode(_cs, OUTPUT); digitalWrite(_cs, HIGH);
    SPI.begin();
    if (_rst >= 0) {
      pinMode(_rst, OUTPUT);
      digitalWrite(_rst, HIGH); delay(100);
      digitalWrite(_rst, LOW);  delay(100);
      digitalWrite(_rst, HIGH); delay(200);
    }
    const uint8_t *p = ST7735_INIT_CMDS;
    for (uint8_t k = 0; k < 22; k++) {
      uint8_t cmd = *p++, flags = *p++, n = flags & 0x7F;
      sendCommand(cmd, p, n);
      p += n;
      if (flags & 0x80) { uint8_t ms = *p++; delay(ms == 255 ? 500 : ms); }
    }
    setRotation(3);
  }
  void setRotation(uint8_t m) {
    uint8_t r = m & 3, madctl = 0x68;
    if (r == 0)      { madctl = 0xC8; _width = 80;  _height = 160; _xstart = 26; _ystart = 1;  }
    else if (r == 1) { madctl = 0xA8; _width = 160; _height = 80;  _xstart = 1;  _ystart = 26; }
    else if (r == 2) { madctl = 0x08; _width = 80;  _height = 160; _xstart = 26; _ystart = 1;  }
    else             { madctl = 0x68; _width = 160; _height = 80;  _xstart = 1;  _ystart = 26; }
    sendCommand(0x36, &madctl, 1);
  }
  void fillRect(int16_t x, int16_t y, int16_t w, int16_t h, uint16_t color) { startWrite(); writeFillRect(x, y, w, h, color); endWrite(); }
  void fillScreen(uint16_t color) { fillRect(0, 0, _width, _height, color); }
  void drawFastHLine(int16_t x, int16_t y, int16_t w, uint16_t color) { fillRect(x, y, w, 1, color); }
  void drawRect(int16_t x, int16_t y, int16_t w, int16_t h, uint16_t color) {
    startWrite();
    writeFillRect(x, y, w, 1, color); writeFillRect(x, y + h - 1, w, 1, color);
    writeFillRect(x, y, 1, h, color); writeFillRect(x + w - 1, y, 1, h, color);
    endWrite();
  }
  void setCursor(int16_t x, int16_t y) { _cursorX = x; _cursorY = y; }
  void setTextSize(uint8_t s) { _textSize = (s < 1) ? 1 : s; }
  void setTextColor(uint16_t fg) { _fg = fg; _useBg = false; }
  void setTextColor(uint16_t fg, uint16_t bg) { _fg = fg; _bg = bg; _useBg = true; }
  void print(char c) { writeChar((uint8_t)c); }
  void print(const char *s) { while (s && *s) writeChar((uint8_t)*s++); }
  void print(long v) {
    if (v < 0) { writeChar('-'); v = -v; }
    char buf[11]; uint8_t i = 0;
    do { buf[i++] = (char)('0' + (v % 10L)); v /= 10L; } while (v > 0);
    while (i > 0) writeChar((uint8_t)buf[--i]);
  }
  void print(int v) { print((long)v); }
  void print(unsigned int v) { print((long)v); }
  void print(uint8_t v) { print((long)v); }
};

// ----------------------------------------------------------------------------
// 4. TRANG THAI MAY HAN DIEM 1S3P A123
// ----------------------------------------------------------------------------
MiniST7735 tft = MiniST7735(TFT_CS, TFT_DC, TFT_RST);

enum WeldMode : uint8_t {
  WELD_AUTO   = 0,  // Tu dong cham kim qua PA6/PB0
  WELD_MANUAL = 1,  // Bam nut FIRE (PA2) de han
  WELD_FET_TEST = 2 // Xuat xung cham 1Hz ra PA1 & PA4 de test FET onboard/ngoai
};

enum WeldState : uint8_t {
  ST_IDLE = 0,
  ST_ARMED_DELAY,   // Dang dem nguoc pre-delay truoc khi phong xung
  ST_LOCKOUT_WAIT,  // Da han xong, cho nhac kim ra (hoac het lockout)
  ST_TEST_PULSE     // Dang phat xung test 1Hz
};

struct WeldPersist {
  uint32_t magic;
  uint8_t  mode;
  uint8_t  pulse1Ms;
  uint8_t  gapMs;
  uint8_t  pulse2Ms;
  uint16_t preDelayMs;
  uint8_t  rightHand;
  uint8_t  checksum;
};

struct DebouncedBtn {
  uint8_t pin;
  bool rawLast = false, stable = false, pressedEdge = false;
  uint32_t rawChangeMs = 0;
};

struct IirFilter {
  int32_t sum = 0, avg = 0;
  bool init = false;
  int32_t update(int32_t s, uint8_t sh) {
    if (!init) { sum = s << sh; avg = s; init = true; }
    else { sum = sum - avg + s; avg = sum >> sh; }
    return avg;
  }
};

DebouncedBtn btnFire{PIN_BTN_FIRE}, btnLeft{PIN_BTN_LEFT}, btnRight{PIN_BTN_RIGHT};
IirFilter fltVbat, fltNtc;

struct {
  WeldMode  mode          = ${modeDefault};
  WeldState state         = ST_IDLE;
  uint8_t   pulse1Ms      = DEF_PULSE1_MS;
  uint8_t   gapMs         = DEF_GAP_MS;
  uint8_t   pulse2Ms      = DEF_PULSE2_MS;
  uint16_t  preDelayMs    = DEF_PRE_DELAY_MS;
  bool      rightHand     = true;

  uint16_t  vBatMv        = 3320;
  uint16_t  vSagMinMv     = 3320;
  uint8_t   tempC         = 26;
  int32_t   probeMohm     = -1;
  uint16_t  drainTouchMv  = 0;
  uint32_t  weldCount     = 0;
  uint16_t  lastPeakAmps  = 0;

  uint32_t  stateStartMs  = 0;
  uint32_t  testToggleMs  = 0;
  bool      testOutHigh   = false;
  bool      cfgDirty      = false;
  uint32_t  lastEditMs    = 0;
  char      statusMsg[22] = "SAN SANG CHAM KIM";
  bool      dirty         = true;
} g;

void setGateDrive(bool high) {
  #if DRIVE_GATE_PA1
    digitalWrite(PIN_PWM_FIRE, high ? HIGH : LOW);
  #endif
  #if DRIVE_GATE_PA4
    digitalWrite(PIN_AUX_PA4, high ? HIGH : LOW);
  #endif
}

void setStatus(const char *msg) {
  strncpy(g.statusMsg, msg, sizeof(g.statusMsg) - 1);
  g.statusMsg[sizeof(g.statusMsg) - 1] = '\\0';
  g.dirty = true;
}

uint8_t calcChecksum(const WeldPersist &c) {
  return c.mode ^ c.pulse1Ms ^ c.gapMs ^ c.pulse2Ms ^
         (uint8_t)(c.preDelayMs & 0xFF) ^ (uint8_t)(c.preDelayMs >> 8) ^
         c.rightHand ^ 0xA7;
}

void loadCfg() {
  WeldPersist c{};
  EEPROM.get(0, c);
  if (c.magic == CFG_MAGIC && c.checksum == calcChecksum(c) &&
      c.mode <= WELD_FET_TEST && c.pulse1Ms <= 30 && c.pulse2Ms >= 1 && c.pulse2Ms <= 60) {
    g.mode       = (WeldMode)c.mode;
    g.pulse1Ms   = c.pulse1Ms;
    g.gapMs      = c.gapMs;
    g.pulse2Ms   = c.pulse2Ms;
    g.preDelayMs = constrain(c.preDelayMs, 100, 2000);
    g.rightHand  = (c.rightHand != 0);
  }
}

void saveCfgIfReady(uint32_t now) {
  if (!g.cfgDirty || g.state != ST_IDLE || (now - g.lastEditMs < FLASH_SAVE_DELAY_MS)) return;
  g.cfgDirty = false;
  WeldPersist c{CFG_MAGIC, (uint8_t)g.mode, g.pulse1Ms, g.gapMs, g.pulse2Ms, g.preDelayMs, (uint8_t)(g.rightHand ? 1 : 0), 0};
  c.checksum = calcChecksum(c);
  IWatchdog.reload();
  EEPROM.put(0, c);
  IWatchdog.reload();
}

void updateButton(DebouncedBtn &b, uint32_t now) {
  b.pressedEdge = false;
  bool raw = (digitalRead(b.pin) == LOW);
  if (raw != b.rawLast) { b.rawLast = raw; b.rawChangeMs = now; }
  if ((now - b.rawChangeMs >= DEBOUNCE_MS) && (raw != b.stable)) {
    b.stable = raw;
    if (raw) b.pressedEdge = true;
  }
}

uint16_t readBatteryMv() {
  int32_t mv = (analogRead(PIN_ADC_VBAT) * SCALE_VBAT) / 1000;
  return (uint16_t)fltVbat.update(mv, 3);
}

uint8_t readNtcTempC() {
  int32_t mv = fltNtc.update((analogRead(PIN_ADC_NTC) * SCALE_NTC) / 1000, 4);
  mv = constrain(mv, 1, (int32_t)VREF_MV - 1);
  uint32_t rNtc = ((uint32_t)mv * 10000UL) / (VREF_MV - (uint32_t)mv);
  for (uint8_t i = 0; i < 122; i++) if (rNtc >= NTC_TABLE_0_TO_121C[i]) return i;
  return 121;
}

uint16_t readDrainTouchMv() {
  digitalWrite(PIN_OHM_BIAS, LOW);
  pinMode(PIN_OHM_SINK, INPUT);
  pinMode(PIN_ADC_PA6, INPUT_ANALOG);
  for (int i = 0; i < 4; i++) analogRead(PIN_ADC_PA6);
  uint32_t sum = 0;
  for (int i = 0; i < 16; i++) {
    sum += (uint32_t)((analogRead(PIN_ADC_PA6) * SCALE_OHM_AB) / 1000UL);
  }
  return (uint16_t)(sum / 16UL);
}

int32_t measureProbeMilliOhm() {
  setGateDrive(false);
  pinMode(PIN_OHM_SINK, OUTPUT);
  digitalWrite(PIN_OHM_SINK, LOW);
  pinMode(PIN_ADC_PA6, INPUT_ANALOG);
  digitalWrite(PIN_OHM_BIAS, HIGH);

  for (int i = 0; i < 40; i++) {
    analogRead(PIN_ADC_PA6);
    analogRead(PIN_ADC_PB0);
  }
  IirFilter fltA, fltB;
  int32_t vA = 0, vB = 0;
  for (int i = 0; i < 24; i++) {
    vA = fltA.update((analogRead(PIN_ADC_PA6) * SCALE_OHM_AB) / 1000, 3);
    vB = fltB.update((analogRead(PIN_ADC_PB0) * SCALE_OHM_AB) / 1000, 3);
  }

  digitalWrite(PIN_OHM_BIAS, LOW);
  pinMode(PIN_ADC_PA6, INPUT);
  pinMode(PIN_OHM_SINK, INPUT);

  int32_t diff = vB - vA;
  if (diff <= 0 || abs(diff) < MIN_DIFF_MV) return -1;
  if (vA < 0) vA = 0;
  int32_t r = (int32_t)(((uint32_t)vA * R_SHUNT_MOHM + (uint32_t)diff / 2U) / (uint32_t)diff) - R_TRACE_OFFSET;
  return (r < 0) ? 0 : r;
}

void executeDualPulseWeld() {
  if (g.tempC >= TEMP_LOCK_C) {
    setStatus("QUA NHIET FET!");
    return;
  }
  #if PA5_VBAT_SENSE
  if (g.vBatMv < A123_IDLE_MIN_MV) {
    setStatus("PIN A123 < 2.65V!");
    return;
  }
  #endif

  IWatchdog.reload();
  uint16_t minSag = g.vBatMv;

  // Xung 1: Lam sach be mat kem
  if (g.pulse1Ms > 0) {
    setGateDrive(true);
    delay(g.pulse1Ms);
    #if PA5_VBAT_SENSE
      uint16_t v1 = (uint16_t)((analogRead(PIN_ADC_VBAT) * SCALE_VBAT) / 1000);
      if (v1 < minSag) minSag = v1;
    #endif
    setGateDrive(false);
    if (g.gapMs > 0) delay(g.gapMs);
  }

  // Xung 2: Han chinh
  setGateDrive(true);
  uint32_t t0 = millis();
  while ((millis() - t0) < g.pulse2Ms) {
    #if PA5_VBAT_SENSE
      uint16_t v2 = (uint16_t)((analogRead(PIN_ADC_VBAT) * SCALE_VBAT) / 1000);
      if (v2 < minSag) minSag = v2;
      if (v2 < A123_LOAD_MIN_MV) {
        setGateDrive(false);
        g.vSagMinMv = minSag;
        setStatus("SUT AP A123 CUT!");
        IWatchdog.reload();
        return;
      }
    #endif
  }
  setGateDrive(false);
  IWatchdog.reload();

  g.vSagMinMv = minSag;
  g.weldCount++;
  g.lastPeakAmps = (uint16_t)((uint32_t)g.vBatMv / EST_LOOP_MOHM);
  setStatus("HAN XONG - NHAC KIM");
}

void renderHud() {
  if (!g.dirty) return;
  g.dirty = false;

  tft.fillScreen(C_BG);
  tft.fillRect(0, 0, 160, 15, C_PANEL);
  tft.drawFastHLine(0, 15, 160, C_BORDER);

  // Top Bar: Mode | Temp | USB / A123
  tft.setTextSize(1);
  uint16_t mCol = (g.mode == WELD_AUTO) ? C_CYAN : ((g.mode == WELD_MANUAL) ? C_GREEN : C_AMBER);
  tft.fillRect(2, 2, 46, 11, mCol);
  tft.setTextColor(C_BG, mCol);
  tft.setCursor(5, 4);
  tft.print(g.mode == WELD_AUTO ? "AUTO  " : (g.mode == WELD_MANUAL ? "MANUAL" : "FETTST"));

  tft.setCursor(54, 4);
  tft.setTextColor(g.tempC >= 55 ? C_RED : C_WHITE, C_PANEL);
  tft.print((int)g.tempC); tft.print("C");

  tft.setCursor(86, 4);
  tft.setTextColor(C_CYAN, C_PANEL);
  tft.print("USB5V ");
  #if PA5_VBAT_SENSE
    tft.setTextColor(g.vBatMv < A123_IDLE_MIN_MV ? C_RED : C_GREEN, C_PANEL);
    tft.print((int)(g.vBatMv / 1000)); tft.print('.');
    int frac = (g.vBatMv % 1000) / 10;
    if (frac < 10) tft.print('0');
    tft.print(frac); tft.print('V');
  #else
    tft.setTextColor(C_MUTED, C_PANEL);
    tft.print("A123");
  #endif

  // Hero: Pulse 2 chinh (size 3)
  tft.setTextSize(3);
  tft.setTextColor(g.mode == WELD_FET_TEST ? C_AMBER : C_CYAN, C_BG);
  tft.setCursor(4, 21);
  if (g.pulse2Ms < 10) tft.print('0');
  tft.print((int)g.pulse2Ms);
  tft.setTextSize(1);
  tft.setCursor(42, 35);
  tft.print("ms");

  // Thong tin ben phai Hero
  tft.setCursor(66, 19);
  tft.setTextColor(C_WHITE, C_BG);
  tft.print("P1:"); tft.print((int)g.pulse1Ms); tft.print("ms D:"); tft.print((int)(g.preDelayMs / 100)); tft.print("00");

  tft.setCursor(66, 30);
  #if PROBE_SENSE_DRAIN
    if (g.drainTouchMv >= DRAIN_TOUCH_MIN_MV) {
      tft.setTextColor(C_GREEN, C_BG);
      tft.print("OUT+:"); tft.print((int)g.drainTouchMv); tft.print("mV");
    } else {
      tft.setTextColor(C_MUTED, C_BG);
      tft.print("OUT+: HO");
    }
  #else
    if (g.probeMohm < 0) {
      tft.setTextColor(C_MUTED, C_BG);
      tft.print("R: HO MACH");
    } else if (g.probeMohm < R_SHORT_MIN_MOHM) {
      tft.setTextColor(C_RED, C_BG);
      tft.print("R: CHAP!");
    } else {
      tft.setTextColor(g.probeMohm <= R_TOUCH_MAX_MOHM ? C_GREEN : C_YELLOW, C_BG);
      tft.print("R:"); tft.print((int)g.probeMohm); tft.print("mR");
    }
  #endif

  tft.setCursor(66, 41);
  tft.setTextColor(C_MUTED, C_BG);
  tft.print("CNT:"); tft.print((int)g.weldCount);
  tft.print(" ~"); tft.print((int)g.lastPeakAmps); tft.print("A");

  // Thanh trang thai & chan kich
  tft.drawRect(2, 52, 156, 10, C_BORDER);
  uint8_t barW = (uint8_t)((min((uint16_t)g.pulse2Ms, (uint16_t)60) * 152UL) / 60UL);
  if (g.state == ST_ARMED_DELAY) {
    uint32_t el = millis() - g.stateStartMs;
    barW = (uint8_t)min(152UL, (el * 152UL) / max(1U, (unsigned)g.preDelayMs));
    tft.fillRect(4, 54, barW, 6, C_AMBER);
  } else if (g.mode == WELD_FET_TEST && g.testOutHigh) {
    tft.fillRect(4, 54, 152, 6, C_AMBER);
  } else {
    tft.fillRect(4, 54, barW, 6, C_CYAN);
  }

  tft.setCursor(4, 67);
  tft.setTextColor(g.state == ST_ARMED_DELAY ? C_AMBER : C_WHITE, C_BG);
  tft.print(g.statusMsg);
}

void setup() {
  pinMode(PIN_PWM_FIRE, OUTPUT);
  digitalWrite(PIN_PWM_FIRE, LOW);
  pinMode(PIN_AUX_PA4, OUTPUT);
  digitalWrite(PIN_AUX_PA4, LOW);

  // Giu PA15 HIGH lien tuc de khong tat nguon khi chay 5V Type-C
  pinMode(PIN_PWR_LATCH, OUTPUT);
  digitalWrite(PIN_PWR_LATCH, HIGH);

  pinMode(PIN_BTN_FIRE, INPUT_PULLUP);
  pinMode(PIN_BTN_LEFT, INPUT_PULLUP);
  pinMode(PIN_BTN_RIGHT, INPUT_PULLUP);
  pinMode(PIN_USB_VBUS, INPUT);
  pinMode(PIN_CHG_STAT, INPUT_PULLUP);
  pinMode(PIN_USB_MIRROR, OUTPUT);
  digitalWrite(PIN_USB_MIRROR, LOW);
  pinMode(PIN_OHM_BIAS, OUTPUT);
  digitalWrite(PIN_OHM_BIAS, LOW);
  pinMode(PIN_OHM_SINK, INPUT);

  pinMode(PIN_LCD_BL, OUTPUT);
  analogWrite(PIN_LCD_BL, BL_ACTIVE_LEVEL);
  analogReadResolution(12);

  loadCfg();

  SPI.setMOSI(TFT_MOSI);
  SPI.setSCLK(TFT_SCK);
  tft.initR();
  tft.setSPISpeed(16000000);
  tft.setRotation(g.rightHand ? 3 : 1);
  pinMode(PIN_ADC_PA6, INPUT);

  g.vBatMv = readBatteryMv();
  g.tempC = readNtcTempC();
  #if PROBE_SENSE_DRAIN
    g.drainTouchMv = readDrainTouchMv();
  #else
    g.probeMohm = measureProbeMilliOhm();
  #endif
  renderHud();

  IWatchdog.begin(2500000);
}

void loop() {
  static uint32_t lastBtnMs = 0, lastSensorMs = 0, lastBothMs = 0;
  static bool bothHeld = false;

  IWatchdog.reload();
  uint32_t now = millis();

  if (now - lastBtnMs >= 5) {
    lastBtnMs = now;
    updateButton(btnFire, now);
    updateButton(btnLeft, now);
    updateButton(btnRight, now);

    // Giu LEFT + RIGHT de doi che do: AUTO -> MANUAL -> FET TEST
    if (btnLeft.stable && btnRight.stable) {
      if (!bothHeld) { bothHeld = true; lastBothMs = now; }
      else if (now - lastBothMs >= COMBO_HOLD_MS) {
        lastBothMs = now + 5000;
        setGateDrive(false);
        g.state = ST_IDLE;
        g.mode = (WeldMode)(((uint8_t)g.mode + 1) % 3);
        g.cfgDirty = true; g.lastEditMs = now;
        setStatus(g.mode == WELD_AUTO ? "CHE DO: AUTO CHAM" : (g.mode == WELD_MANUAL ? "CHE DO: NUT BAM" : "TEST FET PA1/PA4"));
      }
    } else {
      bothHeld = false;
      if (g.state == ST_IDLE) {
        int8_t dir = 0;
        if (btnLeft.pressedEdge)  dir = g.rightHand ? -1 : +1;
        if (btnRight.pressedEdge) dir = g.rightHand ? +1 : -1;
        if (dir != 0) {
          g.pulse2Ms = (uint8_t)constrain((int)g.pulse2Ms + dir, 1, 60);
          g.cfgDirty = true; g.lastEditMs = now;
          g.dirty = true;
        }
      }
    }

    if (btnFire.pressedEdge) {
      if (g.mode == WELD_MANUAL && g.state == ST_IDLE) {
        executeDualPulseWeld();
        g.state = ST_LOCKOUT_WAIT;
        g.stateStartMs = now;
      } else if (g.mode == WELD_FET_TEST) {
        g.state = (g.state == ST_TEST_PULSE) ? ST_IDLE : ST_TEST_PULSE;
        setGateDrive(false);
        g.testOutHigh = false;
        g.testToggleMs = now;
        setStatus(g.state == ST_TEST_PULSE ? "DANG PHAT XUNG 1Hz" : "DUNG TEST FET");
      }
    }
  }

  // Xu ly che do TEST FET (xuat xung 200ms ON / 800ms OFF de do dong ho VOM)
  if (g.mode == WELD_FET_TEST && g.state == ST_TEST_PULSE) {
    uint32_t el = now - g.testToggleMs;
    if (!g.testOutHigh && el >= 800) {
      g.testOutHigh = true; g.testToggleMs = now;
      setGateDrive(true);
      g.dirty = true;
    } else if (g.testOutHigh && el >= 200) {
      g.testOutHigh = false; g.testToggleMs = now;
      setGateDrive(false);
      g.dirty = true;
    }
  }

  // Quet cam bien VBAT, NTC, va tro cham kim
  if (now - lastSensorMs >= 60) {
    lastSensorMs = now;
    g.vBatMv = readBatteryMv();
    g.tempC = readNtcTempC();
    if (g.tempC >= TEMP_LOCK_C) { /* bao qua nhiet o executeDualPulseWeld */ }
    else if (g.tempC <= TEMP_UNLOCK_C) {}

    if (g.state != ST_TEST_PULSE) {
      #if PROBE_SENSE_DRAIN
        uint16_t mvNow = readDrainTouchMv();
        if (abs((int32_t)mvNow - (int32_t)g.drainTouchMv) > 40) {
          g.drainTouchMv = mvNow;
          g.dirty = true;
        }
        bool contactOk = (g.drainTouchMv >= DRAIN_TOUCH_MIN_MV);
        bool probeLifted = (g.drainTouchMv < 400);
      #else
        int32_t rNow = measureProbeMilliOhm();
        if (abs(rNow - g.probeMohm) > 20 || (rNow < 0) != (g.probeMohm < 0)) {
          g.probeMohm = rNow;
          g.dirty = true;
        }
        bool contactOk = (g.probeMohm >= R_SHORT_MIN_MOHM && g.probeMohm <= R_TOUCH_MAX_MOHM);
        bool probeLifted = !contactOk;
      #endif

      if (g.mode == WELD_AUTO) {
        if (g.state == ST_IDLE && contactOk) {
          g.state = ST_ARMED_DELAY;
          g.stateStartMs = now;
          setStatus("CHAM KIM - CHO HAN..");
        } else if (g.state == ST_ARMED_DELAY) {
          if (!contactOk) {
            g.state = ST_IDLE;
            setStatus("HUY - NHAC KIM SOM");
          } else if (now - g.stateStartMs >= g.preDelayMs) {
            executeDualPulseWeld();
            g.state = ST_LOCKOUT_WAIT;
            g.stateStartMs = now;
          } else {
            g.dirty = true;
          }
        } else if (g.state == ST_LOCKOUT_WAIT) {
          if (probeLifted && (now - g.stateStartMs >= DEF_LOCKOUT_MS)) {
            g.state = ST_IDLE;
            setStatus("SAN SANG CHAM KIM");
          }
        }
      } else if (g.mode == WELD_MANUAL && g.state == ST_LOCKOUT_WAIT) {
        if (now - g.stateStartMs >= DEF_LOCKOUT_MS) {
          g.state = ST_IDLE;
          setStatus("SAN SANG BAM FIRE");
        }
      }
    }
  }

  saveCfgIfReady(now);
  renderHud();
}
`;
}

export function generateOutTestFirmware(): string {
  return `/*
 * ============================================================================
 * CODE TEST DAU RA FET ONBOARD (OUT+) & PA1 / PA4 - SMOK THALLO S (HPT-M512A)
 * ============================================================================
 * Da doi chieu 100% voi firmware goc SMOK_HPT-M512A_stock:
 *   - PA1 (TIM2_CH2, AF2, Pull-Down) la CHAN DUY NHAT kich PWM 20kHz ra FET.
 *   - PA4 luon giu LOW (0) trong firmware goc (KHONG duoc keo HIGH khi test PWM!).
 *   - PA15 = HIGH (giu nguon), PB8 = LOW khi cam USB PA3=1 (cho phep mach sac).
 *   - QUAN TRONG: Cong 5V Type-C KHONG cap dien cho tang OUT+! Tang OUT+ lay
 *     nguon tu B+ (3.3V-4.2V). Neu chi cam Type-C va bo hong tang cong suat,
 *     OUT+ chi nhay ~1.2V <-> 0.xxV (duoi muc 1.8V nen LED khong sang).
 *
 * DAU DAY VOI DEN LED 3 CHAN (CHUNG GND) + TRO 820 OHM:
 *   - Chan chung LED -> noi vao GND (OUT- / B-).
 *   - Test FET onboard (Mode 3/5): Chan mau -> tro 820 OHM -> OUT+ (can B+>3.3V).
 *   - Test xung MCU truc tiep (Mode 1/5): Cham chan mau (qua 820 OHM) thang
 *     vao chan PA1 (hoac PA4) -> LED sang ro 3.3V ke ca khi khong co B+!
 *
 * DIEU KHIEN 3 NUT BAM:
 *   - LEFT (PA0) / RIGHT (PA12) : Doi qua lai 5 che do test (khoi dong o 3/5 PWM)
 *   - FIRE (PA2)                : Chay/Dung (Mode 1..4) hoac Giu de kich (Mode 5)
 *   - Giu LEFT + RIGHT (~0.8s)  : Xoay man hinh TFT 180 do
 * ============================================================================
 */

#include <Arduino.h>
#include <SPI.h>
#include <IWatchdog.h>

#define PIN_BTN_FIRE   PA2
#define PIN_BTN_LEFT   PA0
#define PIN_BTN_RIGHT  PA12
#define PIN_LCD_BL     PA11

#define TFT_MOSI       PB5
#define TFT_SCK        PB3
#define TFT_DC         PB4
#define TFT_CS         PB6
#define TFT_RST        PB7

constexpr uint8_t PIN_PWM_FIRE   = PA1;
constexpr uint8_t PIN_AUX_PA4    = PA4;
constexpr uint8_t PIN_PWR_LATCH  = PA15;
constexpr uint8_t PIN_ADC_VBAT   = PA5;
constexpr uint8_t PIN_ADC_PA6    = PA6;
constexpr uint8_t PIN_ADC_PB0    = PB0;
constexpr uint8_t PIN_OHM_SINK   = PA7;
constexpr uint8_t PIN_OHM_BIAS   = PA8;
constexpr uint8_t PIN_USB_VBUS   = PA3;
constexpr uint8_t PIN_USB_MIRROR = PB8;
constexpr uint32_t SCALE_VBAT    = 1474;
constexpr uint32_t SCALE_OHM_AB  = 954;

constexpr uint16_t C_BG     = 0x0000;
constexpr uint16_t C_PANEL  = 0x10A3;
constexpr uint16_t C_BORDER = 0x31A7;
constexpr uint16_t C_WHITE  = 0xFFFF;
constexpr uint16_t C_MUTED  = 0x8430;
constexpr uint16_t C_CYAN   = 0x07FF;
constexpr uint16_t C_GREEN  = 0x07E8;
constexpr uint16_t C_AMBER  = 0xFD20;
constexpr uint16_t C_RED    = 0xF8A4;

static const uint8_t FONT_5X7[95][5] = {
  {0x00, 0x00, 0x00, 0x00, 0x00}, {0x00, 0x00, 0x5F, 0x00, 0x00},
  {0x00, 0x07, 0x00, 0x07, 0x00}, {0x14, 0x7F, 0x14, 0x7F, 0x14},
  {0x24, 0x2A, 0x7F, 0x2A, 0x12}, {0x23, 0x13, 0x08, 0x64, 0x62},
  {0x36, 0x49, 0x56, 0x20, 0x50}, {0x00, 0x08, 0x07, 0x03, 0x00},
  {0x00, 0x1C, 0x22, 0x41, 0x00}, {0x00, 0x41, 0x22, 0x1C, 0x00},
  {0x2A, 0x1C, 0x7F, 0x1C, 0x2A}, {0x08, 0x08, 0x3E, 0x08, 0x08},
  {0x00, 0x80, 0x70, 0x30, 0x00}, {0x08, 0x08, 0x08, 0x08, 0x08},
  {0x00, 0x60, 0x60, 0x00, 0x00}, {0x20, 0x10, 0x08, 0x04, 0x02},
  {0x3E, 0x51, 0x49, 0x45, 0x3E}, {0x00, 0x42, 0x7F, 0x40, 0x00},
  {0x72, 0x49, 0x49, 0x49, 0x46}, {0x21, 0x41, 0x49, 0x4D, 0x33},
  {0x18, 0x14, 0x12, 0x7F, 0x10}, {0x27, 0x45, 0x45, 0x45, 0x39},
  {0x3C, 0x4A, 0x49, 0x49, 0x31}, {0x41, 0x21, 0x11, 0x09, 0x07},
  {0x36, 0x49, 0x49, 0x49, 0x36}, {0x46, 0x49, 0x49, 0x29, 0x1E},
  {0x00, 0x00, 0x14, 0x00, 0x00}, {0x00, 0x40, 0x34, 0x00, 0x00},
  {0x00, 0x08, 0x14, 0x22, 0x41}, {0x14, 0x14, 0x14, 0x14, 0x14},
  {0x00, 0x41, 0x22, 0x14, 0x08}, {0x02, 0x01, 0x59, 0x09, 0x06},
  {0x3E, 0x41, 0x5D, 0x59, 0x4E}, {0x7C, 0x12, 0x11, 0x12, 0x7C},
  {0x7F, 0x49, 0x49, 0x49, 0x36}, {0x3E, 0x41, 0x41, 0x41, 0x22},
  {0x7F, 0x41, 0x41, 0x41, 0x3E}, {0x7F, 0x49, 0x49, 0x49, 0x41},
  {0x7F, 0x09, 0x09, 0x09, 0x01}, {0x3E, 0x41, 0x41, 0x51, 0x73},
  {0x7F, 0x08, 0x08, 0x08, 0x7F}, {0x00, 0x41, 0x7F, 0x41, 0x00},
  {0x20, 0x40, 0x41, 0x3F, 0x01}, {0x7F, 0x08, 0x14, 0x22, 0x41},
  {0x7F, 0x40, 0x40, 0x40, 0x40}, {0x7F, 0x02, 0x1C, 0x02, 0x7F},
  {0x7F, 0x04, 0x08, 0x10, 0x7F}, {0x3E, 0x41, 0x41, 0x41, 0x3E},
  {0x7F, 0x09, 0x09, 0x09, 0x06}, {0x3E, 0x41, 0x51, 0x21, 0x5E},
  {0x7F, 0x09, 0x19, 0x29, 0x46}, {0x26, 0x49, 0x49, 0x49, 0x32},
  {0x03, 0x01, 0x7F, 0x01, 0x03}, {0x3F, 0x40, 0x40, 0x40, 0x3F},
  {0x1F, 0x20, 0x40, 0x20, 0x1F}, {0x3F, 0x40, 0x38, 0x40, 0x3F},
  {0x63, 0x14, 0x08, 0x14, 0x63}, {0x03, 0x04, 0x78, 0x04, 0x03},
  {0x61, 0x59, 0x49, 0x4D, 0x43}, {0x00, 0x7F, 0x41, 0x41, 0x41},
  {0x02, 0x04, 0x08, 0x10, 0x20}, {0x00, 0x41, 0x41, 0x41, 0x7F},
  {0x04, 0x02, 0x01, 0x02, 0x04}, {0x40, 0x40, 0x40, 0x40, 0x40},
  {0x00, 0x03, 0x07, 0x08, 0x00}, {0x20, 0x54, 0x54, 0x38, 0x40},
  {0x7F, 0x28, 0x44, 0x44, 0x38}, {0x38, 0x44, 0x44, 0x44, 0x28},
  {0x38, 0x44, 0x44, 0x28, 0x7F}, {0x38, 0x54, 0x54, 0x54, 0x18},
  {0x00, 0x08, 0x7E, 0x09, 0x02}, {0x18, 0xA4, 0xA4, 0x9C, 0x78},
  {0x7F, 0x08, 0x04, 0x04, 0x78}, {0x00, 0x44, 0x7D, 0x40, 0x00},
  {0x20, 0x40, 0x40, 0x3D, 0x00}, {0x7F, 0x10, 0x28, 0x44, 0x00},
  {0x00, 0x41, 0x7F, 0x40, 0x00}, {0x7C, 0x04, 0x78, 0x04, 0x78},
  {0x7C, 0x08, 0x04, 0x04, 0x78}, {0x38, 0x44, 0x44, 0x44, 0x38},
  {0xFC, 0x18, 0x24, 0x24, 0x18}, {0x18, 0x24, 0x24, 0x18, 0xFC},
  {0x7C, 0x08, 0x04, 0x04, 0x08}, {0x48, 0x54, 0x54, 0x54, 0x24},
  {0x04, 0x04, 0x3F, 0x44, 0x24}, {0x3C, 0x40, 0x40, 0x20, 0x7C},
  {0x1C, 0x20, 0x40, 0x20, 0x1C}, {0x3C, 0x40, 0x30, 0x40, 0x3C},
  {0x44, 0x28, 0x10, 0x28, 0x44}, {0x4C, 0x90, 0x90, 0x90, 0x7C},
  {0x44, 0x64, 0x54, 0x4C, 0x44}, {0x00, 0x08, 0x36, 0x41, 0x00},
  {0x00, 0x00, 0x77, 0x00, 0x00}, {0x00, 0x41, 0x36, 0x08, 0x00},
  {0x02, 0x01, 0x02, 0x04, 0x02}
};

static const uint8_t ST7735_INIT_CMDS[] = {
  0x01, 0x80, 150, 0x11, 0x80, 255,
  0xB1, 0x83, 0x01, 0x2C, 0x2D, 10,
  0xB2, 0x03, 0x01, 0x2C, 0x2D,
  0xB3, 0x06, 0x01, 0x2C, 0x2D, 0x01, 0x2C, 0x2D,
  0xB4, 0x01, 0x07,
  0xC0, 0x83, 0xA2, 0x02, 0x84, 10,
  0xC1, 0x01, 0xC5,
  0xC2, 0x02, 0x0A, 0x00,
  0xC3, 0x02, 0x8A, 0x2A,
  0xC4, 0x02, 0x8A, 0xEE,
  0xC5, 0x01, 0x0E,
  0x20, 0x00,
  0x36, 0x01, 0xC8,
  0x3A, 0x81, 0x05, 10,
  0x21, 0x00,
  0x2A, 0x04, 0x00, 0x00, 0x00, 0x4F,
  0x2B, 0x04, 0x00, 0x00, 0x00, 0x9F,
  0xE0, 0x10, 0x02, 0x1C, 0x07, 0x12, 0x37, 0x32, 0x29, 0x2D, 0x29, 0x25, 0x2B, 0x39, 0x00, 0x01, 0x03, 0x10,
  0xE1, 0x10, 0x03, 0x1D, 0x07, 0x06, 0x2E, 0x2C, 0x29, 0x2D, 0x2E, 0x2E, 0x37, 0x3F, 0x00, 0x00, 0x02, 0x10,
  0x13, 0x80, 10,
  0x29, 0x80, 100
};

class MiniST7735 {
  int16_t _cs, _dc, _rst;
  uint32_t _spiFreq = 16000000UL;
  int16_t _width = 80, _height = 160;
  uint8_t _xstart = 26, _ystart = 1;
  int16_t _cursorX = 0, _cursorY = 0;
  uint16_t _fg = 0xFFFF, _bg = 0x0000;
  bool _useBg = false;

  void startWrite() { SPI.beginTransaction(SPISettings(_spiFreq, MSBFIRST, SPI_MODE0)); digitalWrite(_cs, LOW); }
  void endWrite()   { digitalWrite(_cs, HIGH); SPI.endTransaction(); }
  void sendCommand(uint8_t cmd, const uint8_t *args, uint8_t n) {
    startWrite(); digitalWrite(_dc, LOW); SPI.transfer(cmd); digitalWrite(_dc, HIGH);
    for (uint8_t i = 0; i < n; i++) SPI.transfer(args[i]); endWrite();
  }
  void setAddrWindow(uint16_t x, uint16_t y, uint16_t w, uint16_t h) {
    uint16_t x0 = x + _xstart, x1 = x0 + w - 1, y0 = y + _ystart, y1 = y0 + h - 1;
    digitalWrite(_dc, LOW); SPI.transfer(0x2A); digitalWrite(_dc, HIGH);
    SPI.transfer((uint8_t)(x0 >> 8)); SPI.transfer((uint8_t)(x0 & 0xFF));
    SPI.transfer((uint8_t)(x1 >> 8)); SPI.transfer((uint8_t)(x1 & 0xFF));
    digitalWrite(_dc, LOW); SPI.transfer(0x2B); digitalWrite(_dc, HIGH);
    SPI.transfer((uint8_t)(y0 >> 8)); SPI.transfer((uint8_t)(y0 & 0xFF));
    SPI.transfer((uint8_t)(y1 >> 8)); SPI.transfer((uint8_t)(y1 & 0xFF));
    digitalWrite(_dc, LOW); SPI.transfer(0x2C); digitalWrite(_dc, HIGH);
  }
  void writeFillRect(int16_t x, int16_t y, int16_t w, int16_t h, uint16_t color) {
    if (x >= _width || y >= _height || w <= 0 || h <= 0) return;
    if (x < 0) { w += x; x = 0; } if (y < 0) { h += y; y = 0; }
    if (x + w > _width) w = _width - x; if (y + h > _height) h = _height - y;
    setAddrWindow((uint16_t)x, (uint16_t)y, (uint16_t)w, (uint16_t)h);
    uint8_t hi = (uint8_t)(color >> 8), lo = (uint8_t)(color & 0xFF), buf[64];
    uint32_t count = (uint32_t)w * (uint32_t)h;
    while (count > 0) {
      uint32_t n = (count > 32UL) ? 32UL : count;
      for (uint32_t k = 0; k < n; k++) { buf[k * 2] = hi; buf[k * 2 + 1] = lo; }
      SPI.transfer(buf, (size_t)(n * 2)); count -= n;
    }
  }
  void writePixel(int16_t x, int16_t y, uint16_t color) {
    if (x < 0 || x >= _width || y < 0 || y >= _height) return;
    setAddrWindow((uint16_t)x, (uint16_t)y, 1, 1);
    SPI.transfer((uint8_t)(color >> 8)); SPI.transfer((uint8_t)(color & 0xFF));
  }
  void drawGlyph(int16_t x, int16_t y, uint8_t c) {
    uint8_t idx = (c >= 0x20 && c <= 0x7E) ? (uint8_t)(c - 0x20) : 0;
    startWrite();
    for (int8_t i = 0; i < 5; i++) {
      uint8_t line = FONT_5X7[idx][i];
      for (int8_t j = 0; j < 8; j++, line >>= 1) {
        if (line & 1) writePixel(x + i, y + j, _fg);
        else if (_useBg) writePixel(x + i, y + j, _bg);
      }
    }
    if (_useBg) writeFillRect(x + 5, y, 1, 8, _bg);
    endWrite();
  }
public:
  MiniST7735(int16_t cs, int16_t dc, int16_t rst) : _cs(cs), _dc(dc), _rst(rst) {}
  void initR() {
    pinMode(_dc, OUTPUT); digitalWrite(_dc, HIGH);
    pinMode(_cs, OUTPUT); digitalWrite(_cs, HIGH);
    SPI.begin();
    pinMode(_rst, OUTPUT); digitalWrite(_rst, HIGH); delay(50); digitalWrite(_rst, LOW); delay(50); digitalWrite(_rst, HIGH); delay(150);
    const uint8_t *p = ST7735_INIT_CMDS;
    for (uint8_t k = 0; k < 22; k++) {
      uint8_t cmd = *p++, flags = *p++, n = flags & 0x7F;
      sendCommand(cmd, p, n); p += n;
      if (flags & 0x80) { uint8_t ms = *p++; delay(ms == 255 ? 500 : ms); }
    }
    setRotation(3);
  }
  void setRotation(uint8_t r) {
    uint8_t madctl = (r == 1) ? 0xA8 : 0x68;
    _width = 160; _height = 80; _xstart = 1; _ystart = 26;
    sendCommand(0x36, &madctl, 1);
  }
  void fillRect(int16_t x, int16_t y, int16_t w, int16_t h, uint16_t color) { startWrite(); writeFillRect(x, y, w, h, color); endWrite(); }
  void fillScreen(uint16_t color) { fillRect(0, 0, _width, _height, color); }
  void drawRect(int16_t x, int16_t y, int16_t w, int16_t h, uint16_t color) {
    startWrite();
    writeFillRect(x, y, w, 1, color); writeFillRect(x, y + h - 1, w, 1, color);
    writeFillRect(x, y, 1, h, color); writeFillRect(x + w - 1, y, 1, h, color);
    endWrite();
  }
  void setCursor(int16_t x, int16_t y) { _cursorX = x; _cursorY = y; }
  void setTextColor(uint16_t fg, uint16_t bg) { _fg = fg; _bg = bg; _useBg = true; }
  void print(const char *s) { while (s && *s) { drawGlyph(_cursorX, _cursorY, (uint8_t)*s++); _cursorX += 6; } }
  void print(int v) {
    if (v < 0) { drawGlyph(_cursorX, _cursorY, '-'); _cursorX += 6; v = -v; }
    char buf[10]; uint8_t i = 0;
    do { buf[i++] = (char)('0' + (v % 10)); v /= 10; } while (v > 0);
    while (i > 0) { drawGlyph(_cursorX, _cursorY, (uint8_t)buf[--i]); _cursorX += 6; }
  }
};

struct DebouncedBtn {
  uint8_t pin;
  bool rawLast = false, stable = false, pressedEdge = false;
  uint32_t rawChangeMs = 0;
};

void updateButton(DebouncedBtn &b, uint32_t now) {
  b.pressedEdge = false;
  bool raw = (digitalRead(b.pin) == LOW);
  if (raw != b.rawLast) { b.rawLast = raw; b.rawChangeMs = now; }
  if ((now - b.rawChangeMs >= 18) && (raw != b.stable)) {
    b.stable = raw;
    if (raw) b.pressedEdge = true;
  }
}

MiniST7735 tft(TFT_CS, TFT_DC, TFT_RST);
HardwareTimer *tim2Fire = nullptr;

enum TestMode : uint8_t {
  MODE_SLOW_1HZ = 0, // 1/5: GPIO cham 600ms HIGH / 600ms LOW (PA1 + PA4, test LED truc tiep)
  MODE_FAST_5HZ = 1, // 2/5: GPIO nhanh 100ms HIGH / 100ms LOW (PA1 + PA4)
  MODE_PWM_20K  = 2, // 3/5: TIM2_CH2 PWM 20kHz tren PA1 (PA4 giu LOW dung firmware goc)
  MODE_ALT_2LED = 3, // 4/5: Dao pha PA1 <-> PA4 (test 2 mau LED 3 chan + 820R)
  MODE_HOLD_BTN = 4  // 5/5: Bam giu FIRE (PA2) -> TIM2_CH2 PWM 95% tren PA1 (PA4 giu LOW)
};

const char* MODE_NAMES[5] = {
  "1/5 GPIO 1Hz ",
  "2/5 GPIO 5Hz ",
  "3/5 FET PWM20K",
  "4/5 DAO 2 MAU",
  "5/5 GIU FIRE "
};

TestMode mode = MODE_PWM_20K; // Khoi dong san che do PWM 20kHz de test ngay FET onboard (OUT+)
bool running = true;
bool rightHand = true;
bool phaseA = false;
bool pwmAttached = false;
bool pa1High = false, pa4High = false;
uint16_t pa6Mv = 0, pb0Mv = 0, vbatMv = 0;
uint16_t vOutOnMv = 0, vOutOffMv = 0;
bool hasSampleOn = false, hasSampleOff = false;
uint32_t sampleReadyAtMs = 0;
bool samplePending = false;
uint32_t toggleCount = 0;
uint32_t lastToggleMs = 0, lastUiMs = 0, bothHoldStartMs = 0;
bool bothHeldLock = false;
bool dirty = true;

DebouncedBtn btnFire{PIN_BTN_FIRE}, btnLeft{PIN_BTN_LEFT}, btnRight{PIN_BTN_RIGHT};

uint16_t readAvgMv(uint8_t pin, uint32_t scale) {
  uint32_t sum = 0;
  for (int i = 0; i < 8; i++) sum += (uint32_t)((analogRead(pin) * scale) / 1000UL);
  return (uint16_t)(sum / 8UL);
}

void setSmokTim2Pwm(uint8_t dutyPct) {
  if (!pwmAttached) {
    tim2Fire->setMode(2, TIMER_OUTPUT_COMPARE_PWM1, PIN_PWM_FIRE);
    GPIOA->PUPDR = (GPIOA->PUPDR & ~(3UL << 2)) | (2UL << 2); // PA1 Pull-Down giong HAL_TIM_MspPostInit goc
    tim2Fire->resume();
    pwmAttached = true;
  }
  if (dutyPct == 0) {
    TIM2->CCR3 = 0;
    tim2Fire->setCaptureCompare(2, 0, TICK_COMPARE_FORMAT);
  } else {
    uint32_t offset = (dutyPct >= 50 && dutyPct < 70) ? 2 : (dutyPct >= 70 ? 20 : 8);
    TIM2->CCR3 = (dutyPct / 2) + offset;
    tim2Fire->setCaptureCompare(2, dutyPct, TICK_COMPARE_FORMAT);
  }
}

void detachTim2ToGpio() {
  if (pwmAttached && tim2Fire) {
    TIM2->CCR3 = 0;
    tim2Fire->setCaptureCompare(2, 0, TICK_COMPARE_FORMAT);
    tim2Fire->pause();
    pwmAttached = false;
  }
  pinMode(PIN_PWM_FIRE, OUTPUT);
}

void applyTestOutputs(bool ph, bool fireHeld, uint32_t now) {
  bool active = (mode == MODE_HOLD_BTN) ? fireHeld : running;
  if (!active) {
    if (pwmAttached) {
      setSmokTim2Pwm(0);
    } else {
      digitalWrite(PIN_PWM_FIRE, LOW);
    }
    digitalWrite(PIN_AUX_PA4, LOW);
    pa1High = false; pa4High = false;
    samplePending = true;
    sampleReadyAtMs = now + 45;
    dirty = true;
    return;
  }

  if (mode == MODE_PWM_20K || mode == MODE_HOLD_BTN) {
    uint8_t duty = (mode == MODE_HOLD_BTN) ? (fireHeld ? 95 : 0) : (ph ? 90 : 0);
    setSmokTim2Pwm(duty);
    bool on = (duty > 0);
    digitalWrite(PIN_AUX_PA4, LOW); // Firmware goc luon giu PA4 = LOW khi kich FET onboard
    pa1High = on; pa4High = false;
  } else {
    detachTim2ToGpio();
    if (mode == MODE_ALT_2LED) {
      digitalWrite(PIN_PWM_FIRE, ph ? HIGH : LOW);
      digitalWrite(PIN_AUX_PA4,  ph ? LOW  : HIGH);
      pa1High = ph; pa4High = !ph;
    } else {
      digitalWrite(PIN_PWM_FIRE, ph ? HIGH : LOW);
      digitalWrite(PIN_AUX_PA4,  ph ? HIGH : LOW);
      pa1High = ph; pa4High = ph;
    }
  }
  samplePending = true;
  sampleReadyAtMs = now + 45;
  dirty = true;
}

void drawScreen() {
  if (!dirty) return;
  dirty = false;

  tft.fillScreen(C_BG);
  tft.fillRect(0, 0, 160, 14, C_PANEL);

  bool active = (mode == MODE_HOLD_BTN) ? btnFire.stable : running;
  uint16_t badgeCol = (mode == MODE_HOLD_BTN) ? (btnFire.stable ? C_AMBER : C_MUTED) : (running ? C_GREEN : C_RED);
  tft.fillRect(2, 2, 30, 10, badgeCol);
  tft.setCursor(5, 3);
  tft.setTextColor(C_BG, badgeCol);
  tft.print(mode == MODE_HOLD_BTN ? (btnFire.stable ? "HOLD" : "WAIT") : (running ? "RUN " : "STOP"));

  tft.setCursor(36, 3);
  tft.setTextColor(C_CYAN, C_PANEL);
  tft.print(MODE_NAMES[(uint8_t)mode]);

  // Row 1: Trang thai PA1 + o den bao
  tft.setCursor(4, 16);
  tft.setTextColor(pa1High ? C_AMBER : C_MUTED, C_BG);
  if ((mode == MODE_PWM_20K || mode == MODE_HOLD_BTN) && pa1High) tft.print("PA1: PWM 20kHz");
  else tft.print(pa1High ? "PA1: HIGH 3.3V" : "PA1: LOW  0.0V");
  tft.drawRect(118, 15, 38, 8, C_BORDER);
  tft.fillRect(120, 17, 34, 4, pa1High ? C_AMBER : C_BG);

  // Row 2: Trang thai PA4 + o den bao
  tft.setCursor(4, 26);
  tft.setTextColor(pa4High ? C_GREEN : C_MUTED, C_BG);
  if (mode == MODE_PWM_20K || mode == MODE_HOLD_BTN) tft.print("PA4: LOW (STOCK)");
  else tft.print(pa4High ? "PA4: HIGH 3.3V  " : "PA4: LOW  0.0V  ");
  tft.drawRect(118, 25, 38, 8, C_BORDER);
  tft.fillRect(120, 27, 34, 4, pa4High ? C_GREEN : C_BG);

  // Row 3 & 4: Doc ap OUT+ (PA6), B+ (PA5), PB0 thuc te
  tft.setCursor(4, 36);
  tft.setTextColor(pa6Mv >= 1800 ? C_GREEN : (pa6Mv >= 700 ? C_AMBER : C_WHITE), C_BG);
  tft.print("OUT+(PA6):"); tft.print((int)pa6Mv); tft.print("mV #"); tft.print((int)(toggleCount % 100));

  tft.setCursor(4, 46);
  tft.setTextColor(vbatMv >= 2400 ? C_CYAN : C_AMBER, C_BG);
  tft.print("B+:"); tft.print((int)vbatMv); tft.print("mV ");
  tft.setTextColor(C_MUTED, C_BG);
  tft.print("PB0:"); tft.print((int)pb0Mv);

  // Row 5: Ket luan truc tiep tinh trang FET onboard
  uint16_t vBg = C_PANEL, vFg = C_CYAN;
  const char *verdict = "DANG QUET FET ONBOARD...";
  if (hasSampleOff && vOutOffMv >= 1200) {
    vBg = C_RED; vFg = C_WHITE;
    verdict = "FET CHAP! LUON CO AP OUT+";
  } else if (vbatMv < 2200) {
    vBg = C_AMBER; vFg = C_BG;
    verdict = "THIEU B+! CAP 3.3V VAO B+";
  } else if (hasSampleOn && hasSampleOff && vOutOnMv >= 1800 && (int32_t)vOutOnMv - (int32_t)vOutOffMv >= 800) {
    vBg = C_GREEN; vFg = C_BG;
    verdict = "FET ONBOARD: SONG! (DONG)";
  } else if (hasSampleOn && (mode == MODE_PWM_20K || mode == MODE_HOLD_BTN) && vOutOnMv >= 400) {
    vBg = C_RED; vFg = C_WHITE;
    verdict = "OUT+ YEU (<1.8V) FET SUT!";
  } else if (hasSampleOn && (mode == MODE_PWM_20K || mode == MODE_HOLD_BTN) && vOutOnMv < 400) {
    vBg = C_RED; vFg = C_WHITE;
    verdict = "OUT+=0V! FET DUT/MAT KICH";
  } else if (hasSampleOn && vOutOnMv < 1800) {
    vBg = C_PANEL; vFg = C_AMBER;
    verdict = "CHUYEN 3/5 PWM TEST FET";
  }
  tft.fillRect(2, 56, 156, 11, vBg);
  tft.setCursor(5, 58);
  tft.setTextColor(vFg, vBg);
  tft.print(verdict);

  // Row 6: Huong dan 3 nut bam
  tft.setCursor(4, 70);
  tft.setTextColor(active ? C_CYAN : C_AMBER, C_BG);
  tft.print(mode == MODE_HOLD_BTN ? "L/R:MODE  GIU FIRE:KICH" : "L/R:MODE  FIRE:RUN/STOP");
}

void setup() {
  pinMode(PIN_PWR_LATCH, OUTPUT);
  digitalWrite(PIN_PWR_LATCH, HIGH);
  pinMode(PIN_PWM_FIRE, OUTPUT);
  digitalWrite(PIN_PWM_FIRE, LOW);
  pinMode(PIN_AUX_PA4, OUTPUT);
  digitalWrite(PIN_AUX_PA4, LOW);

  pinMode(PIN_BTN_FIRE, INPUT_PULLUP);
  pinMode(PIN_BTN_LEFT, INPUT_PULLUP);
  pinMode(PIN_BTN_RIGHT, INPUT_PULLUP);
  pinMode(PIN_USB_VBUS, INPUT);
  pinMode(PIN_USB_MIRROR, OUTPUT);
  digitalWrite(PIN_USB_MIRROR, LOW);
  pinMode(PIN_OHM_BIAS, OUTPUT);
  digitalWrite(PIN_OHM_BIAS, LOW);
  pinMode(PIN_OHM_SINK, INPUT);
  pinMode(PIN_ADC_PA6, INPUT_ANALOG);
  pinMode(PIN_ADC_PB0, INPUT_ANALOG);
  pinMode(PIN_ADC_VBAT, INPUT_ANALOG);

  pinMode(PIN_LCD_BL, OUTPUT);
  analogWrite(PIN_LCD_BL, 220);
  analogReadResolution(12);

  SPI.setMOSI(TFT_MOSI);
  SPI.setSCLK(TFT_SCK);
  tft.initR();

  tim2Fire = new HardwareTimer(TIM2);
  tim2Fire->setPrescaleFactor(32);
  tim2Fire->setOverflow(100, TICK_FORMAT);
  tim2Fire->setMode(2, TIMER_OUTPUT_COMPARE_PWM1, PIN_PWM_FIRE);
  GPIOA->PUPDR = (GPIOA->PUPDR & ~(3UL << 2)) | (2UL << 2); // PA1 Pull-Down giong stock
  tim2Fire->setCaptureCompare(2, 0, TICK_COMPARE_FORMAT);
  tim2Fire->resume();
  pwmAttached = true;

  vbatMv = readAvgMv(PIN_ADC_VBAT, SCALE_VBAT);
  pa6Mv  = readAvgMv(PIN_ADC_PA6, SCALE_OHM_AB);
  pb0Mv  = readAvgMv(PIN_ADC_PB0, SCALE_OHM_AB);

  applyTestOutputs(false, false, millis());
  drawScreen();
  IWatchdog.begin(2500000);
}

void loop() {
  static uint32_t lastBtnMs = 0;
  IWatchdog.reload();
  uint32_t now = millis();

  if (now - lastBtnMs >= 5) {
    lastBtnMs = now;
    updateButton(btnFire, now);
    updateButton(btnLeft, now);
    updateButton(btnRight, now);

    if (btnLeft.stable && btnRight.stable) {
      if (bothHoldStartMs == 0) bothHoldStartMs = now;
      else if (!bothHeldLock && (now - bothHoldStartMs >= 800)) {
        bothHeldLock = true;
        rightHand = !rightHand;
        tft.setRotation(rightHand ? 3 : 1);
        dirty = true;
      }
    } else {
      bothHoldStartMs = 0;
      bothHeldLock = false;
      int8_t step = 0;
      if (btnLeft.pressedEdge)  step = rightHand ? -1 : +1;
      if (btnRight.pressedEdge) step = rightHand ? +1 : -1;
      if (step != 0) {
        int m = ((int)mode + step + 5) % 5;
        mode = (TestMode)m;
        hasSampleOn = false; hasSampleOff = false;
        lastToggleMs = now;
        applyTestOutputs(phaseA, btnFire.stable, now);
      }
    }

    if (mode == MODE_HOLD_BTN) {
      if (btnFire.stable != pa1High) applyTestOutputs(true, btnFire.stable, now);
    } else if (btnFire.pressedEdge) {
      running = !running;
      lastToggleMs = now;
      applyTestOutputs(phaseA, false, now);
    }
  }

  uint32_t periodMs = (mode == MODE_FAST_5HZ) ? 100 : ((mode == MODE_ALT_2LED) ? 700 : 600);
  if (mode != MODE_HOLD_BTN && running && (now - lastToggleMs >= periodMs)) {
    lastToggleMs = now;
    phaseA = !phaseA;
    toggleCount++;
    applyTestOutputs(phaseA, false, now);
  }

  // Doc ap OUT+ / PB0 / B+ sau 45ms de tu loc dau ra kip on dinh
  if (samplePending && (int32_t)(now - sampleReadyAtMs) >= 0) {
    samplePending = false;
    pa6Mv  = readAvgMv(PIN_ADC_PA6, SCALE_OHM_AB);
    pb0Mv  = readAvgMv(PIN_ADC_PB0, SCALE_OHM_AB);
    vbatMv = readAvgMv(PIN_ADC_VBAT, SCALE_VBAT);
    if (pa1High) { vOutOnMv = pa6Mv; hasSampleOn = true; }
    else         { vOutOffMv = pa6Mv; hasSampleOff = true; }
    dirty = true;
  } else if (now - lastUiMs >= 250) {
    lastUiMs = now;
    uint16_t a6 = readAvgMv(PIN_ADC_PA6, SCALE_OHM_AB);
    uint16_t b0 = readAvgMv(PIN_ADC_PB0, SCALE_OHM_AB);
    uint16_t vb = readAvgMv(PIN_ADC_VBAT, SCALE_VBAT);
    if (abs((int)a6 - (int)pa6Mv) > 25 || abs((int)b0 - (int)pb0Mv) > 25 || abs((int)vb - (int)vbatMv) > 40) {
      pa6Mv = a6; pb0Mv = b0; vbatMv = vb;
      dirty = true;
    }
  }

  drawScreen();
}
`;
}

