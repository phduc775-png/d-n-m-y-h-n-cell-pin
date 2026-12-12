import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_WELDER_CONFIG,
  DEFAULT_DIAGNOSTIC,
  calculateWelderPhysics,
  classifyProbeState,
  evaluateBoardDiagnostic,
} from './welderPhysics';
import {
  generateOutTestFirmware,
  generateSpotWelderFirmware,
} from './firmwareGenerator';

test('1S3P A123 physics computes realistic peak current, sag, and energy', () => {
  const res = calculateWelderPhysics(DEFAULT_WELDER_CONFIG);
  assert.ok(res.peakCurrentA > 250 && res.peakCurrentA < 550, `Expected 250-550A, got ${res.peakCurrentA}`);
  assert.ok(res.vLoadMinV >= 1.8 && res.vLoadMinV < 3.32, `Unexpected sag voltage ${res.vLoadMinV}`);
  assert.equal(res.gateDriveWarning, false);
  assert.ok(res.totalEnergyJ > 5);
  assert.ok(res.waveform.length > 20);
});

test('Gate drive voltage below 8V triggers MOSFET Rds(on) warning and increases effective Rds', () => {
  const lowGate = calculateWelderPhysics({
    ...DEFAULT_WELDER_CONFIG,
    gateDriveVoltageV: 3.3,
  });
  const highGate = calculateWelderPhysics({
    ...DEFAULT_WELDER_CONFIG,
    gateDriveVoltageV: 12.0,
  });
  assert.equal(lowGate.gateDriveWarning, true);
  assert.equal(highGate.gateDriveWarning, false);
  assert.ok(lowGate.mosfetBankMohm > highGate.mosfetBankMohm * 2);
});

test('Probe resistance classifier separates open, short, contact, and high resistance', () => {
  assert.equal(classifyProbeState(-1, 500, 20), 'OPEN');
  assert.equal(classifyProbeState(10, 500, 20), 'SHORT_FAULT');
  assert.equal(classifyProbeState(180, 500, 20), 'CONTACT_READY');
  assert.equal(classifyProbeState(950, 500, 20), 'HIGH_RES');
});

test('Board diagnostic recommends external MOSFET bank even when onboard FET works', () => {
  const verdict = evaluateBoardDiagnostic({
    ...DEFAULT_DIAGNOSTIC,
    pa1PulsesWithMultimeter: 'yes',
    onboardFetSwitchesLoad: 'yes',
    pa5ReadsA123: 'yes',
  });
  assert.equal(verdict.code, 'ONBOARD_OK_USE_EXT_DRIVER');
  assert.equal(verdict.canDirectWeldOnboardFet, false);
});

test('Board diagnostic routes to PA4 when PA1 is dead', () => {
  const verdict = evaluateBoardDiagnostic({
    ...DEFAULT_DIAGNOSTIC,
    pa1PulsesWithMultimeter: 'no',
  });
  assert.equal(verdict.code, 'PA1_DEAD_USE_PA4_EXT');
});

test('Firmware generator injects configured pulse timings and pin flags', () => {
  const ino = generateSpotWelderFirmware({
    ...DEFAULT_WELDER_CONFIG,
    pulse1Ms: 7,
    pulse2Ms: 22,
    preDelayMs: 650,
    outputPinMode: 'pa4',
    pa5Connected: false,
  });
  assert.match(ino, /DEF_PULSE1_MS\s*=\s*7;/);
  assert.match(ino, /DEF_PULSE2_MS\s*=\s*22;/);
  assert.match(ino, /DEF_PRE_DELAY_MS\s*=\s*650;/);
  assert.match(ino, /#define DRIVE_GATE_PA1\s+0/);
  assert.match(ino, /#define DRIVE_GATE_PA4\s+1/);
  assert.match(ino, /#define PA5_VBAT_SENSE\s+0/);
  assert.match(ino, /#define PROBE_SENSE_DRAIN\s+1/);
  assert.match(ino, /readDrainTouchMv\(\)/);
  assert.match(ino, /PIN_PWR_LATCH/);
  assert.match(ino, /WELD_FET_TEST/);

  const inoOhm = generateSpotWelderFirmware({
    ...DEFAULT_WELDER_CONFIG,
    probeSenseMode: 'ohm_scan',
  });
  assert.match(inoOhm, /#define PROBE_SENSE_DRAIN\s+0/);
  assert.equal(DEFAULT_WELDER_CONFIG.driverTopology, 'bom_ne555');
});

test('OUT+ 3-pin LED 820-ohm test sketch matches stock firmware PA1 PWM, PA4=LOW in PWM modes, and B+ verdict', () => {
  const testIno = generateOutTestFirmware();
  assert.match(testIno, /MODE_SLOW_1HZ/);
  assert.match(testIno, /MODE_FAST_5HZ/);
  assert.match(testIno, /MODE_PWM_20K/);
  assert.match(testIno, /MODE_ALT_2LED/);
  assert.match(testIno, /MODE_HOLD_BTN/);
  assert.match(testIno, /TestMode mode = MODE_PWM_20K/);
  assert.match(testIno, /PIN_BTN_LEFT/);
  assert.match(testIno, /PIN_BTN_RIGHT/);
  assert.match(testIno, /PIN_BTN_FIRE/);
  assert.match(testIno, /PIN_ADC_VBAT/);
  assert.match(testIno, /GPIOA->PUPDR/);
  assert.match(testIno, /digitalWrite\(PIN_AUX_PA4, LOW\); \/\/ Firmware goc luon giu PA4 = LOW/);
  assert.match(testIno, /PA4: LOW \(STOCK\)/);
  assert.match(testIno, /THIEU B\+! CAP 3\.3V VAO B\+/);
  assert.match(testIno, /OUT\+ YEU \(<1\.8V\) FET SUT!/);
  assert.match(testIno, /FET ONBOARD: SONG!/);
  assert.match(testIno, /FET CHAP! LUON CO AP OUT\+/);
});

