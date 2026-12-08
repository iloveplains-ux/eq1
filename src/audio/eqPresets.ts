export type EqFilterType = 'peaking' | 'lowshelf' | 'highshelf';

export interface EqBandConfig {
  frequency: number;
  label: string;
  defaultFreq: number;
  type: EqFilterType;
  q: number;
  gain: number;
}

export const DEFAULT_20_BANDS: Omit<EqBandConfig, 'gain'>[] = [
  { frequency: 25, defaultFreq: 25, label: '25', type: 'lowshelf', q: 0.71 },
  { frequency: 32, defaultFreq: 32, label: '32', type: 'peaking', q: 1.6 },
  { frequency: 45, defaultFreq: 45, label: '45', type: 'peaking', q: 1.6 },
  { frequency: 63, defaultFreq: 63, label: '63', type: 'peaking', q: 1.6 },
  { frequency: 90, defaultFreq: 90, label: '90', type: 'peaking', q: 1.6 },
  { frequency: 125, defaultFreq: 125, label: '125', type: 'peaking', q: 1.6 },
  { frequency: 180, defaultFreq: 180, label: '180', type: 'peaking', q: 1.6 },
  { frequency: 250, defaultFreq: 250, label: '250', type: 'peaking', q: 1.6 },
  { frequency: 355, defaultFreq: 355, label: '355', type: 'peaking', q: 1.6 },
  { frequency: 500, defaultFreq: 500, label: '500', type: 'peaking', q: 1.6 },
  { frequency: 710, defaultFreq: 710, label: '710', type: 'peaking', q: 1.6 },
  { frequency: 1000, defaultFreq: 1000, label: '1k', type: 'peaking', q: 1.6 },
  { frequency: 1400, defaultFreq: 1400, label: '1.4k', type: 'peaking', q: 1.6 },
  { frequency: 2000, defaultFreq: 2000, label: '2k', type: 'peaking', q: 1.6 },
  { frequency: 2800, defaultFreq: 2800, label: '2.8k', type: 'peaking', q: 1.6 },
  { frequency: 4000, defaultFreq: 4000, label: '4k', type: 'peaking', q: 1.6 },
  { frequency: 5600, defaultFreq: 5600, label: '5.6k', type: 'peaking', q: 1.6 },
  { frequency: 8000, defaultFreq: 8000, label: '8k', type: 'peaking', q: 1.6 },
  { frequency: 12000, defaultFreq: 12000, label: '12k', type: 'peaking', q: 1.6 },
  { frequency: 16000, defaultFreq: 16000, label: '16k', type: 'highshelf', q: 0.71 },
];

export type SubsonicFilterMode = 0 | 20 | 30;
export type CrossfeedMode = 'off' | 'subtle' | 'studio';

export interface EqPreset {
  id: string;
  name: string;
  category: 'Factory' | 'Custom';
  gains: number[]; // length 20
  preamp: number;
  bassBoost: number;
  stereoWidth: number;
  crossfeed?: CrossfeedMode;
  subsonicHz?: SubsonicFilterMode;
}

export const FACTORY_PRESETS: EqPreset[] = [
  {
    id: 'flat',
    name: 'Flat Reference',
    category: 'Factory',
    gains: new Array(20).fill(0),
    preamp: 0,
    bassBoost: 0,
    stereoWidth: 100,
    crossfeed: 'off',
    subsonicHz: 0,
  },
  {
    id: 'moondrop-chu2-bass',
    name: 'Moondrop Chu II (Bass+)',
    category: 'Factory',
    gains: [
      5.0, 4.5, 3.0, 1.0, -1.5, -2.5, -2.0, -1.0, 0.0, 0.5,
      1.0, 1.5, 2.0, 2.5, 2.0, 1.0, -1.0, 0.0, 1.0, 1.5,
    ],
    preamp: -5.5,
    bassBoost: 1.0,
    stereoWidth: 105,
    crossfeed: 'subtle',
    subsonicHz: 20,
  },
  {
    id: 'harman-oe',
    name: 'Harman Target OE',
    category: 'Factory',
    gains: [
      3.5, 4.0, 4.5, 3.5, 2.0, 0.5, -0.5, -1.0, -0.5, 0.0,
      0.5, 1.0, 1.5, 2.5, 3.0, 2.0, 0.5, -0.5, -1.0, -1.5,
    ],
    preamp: -4.5,
    bassBoost: 0,
    stereoWidth: 100,
    crossfeed: 'subtle',
    subsonicHz: 20,
  },
  {
    id: 'harman-ie',
    name: 'Harman IEM 2019',
    category: 'Factory',
    gains: [
      4.5, 5.0, 4.5, 3.0, 1.5, 0.0, -1.0, -1.5, -0.5, 0.0,
      0.5, 1.0, 2.0, 3.5, 4.0, 2.5, 0.0, -1.5, -1.0, 0.5,
    ],
    preamp: -5.0,
    bassBoost: 0,
    stereoWidth: 105,
    crossfeed: 'subtle',
    subsonicHz: 20,
  },
  {
    id: 'diffuse-field',
    name: 'Diffuse Field',
    category: 'Factory',
    gains: [
      0.5, 0.5, 0.0, -0.5, -1.0, -1.5, -1.5, -1.0, -0.5, 0.0,
      0.5, 1.5, 2.5, 3.5, 3.0, 2.0, 1.0, 0.5, 1.0, 0.5,
    ],
    preamp: -3.5,
    bassBoost: 0,
    stereoWidth: 100,
    crossfeed: 'off',
    subsonicHz: 20,
  },
  {
    id: 'sub-extension',
    name: 'Sub-Bass Precision',
    category: 'Factory',
    gains: [
      5.5, 5.0, 4.0, 2.5, 1.0, -0.5, -1.0, -1.0, -0.5, 0.0,
      0.0, 0.5, 1.0, 1.5, 1.5, 1.0, 0.5, 1.0, 1.5, 1.0,
    ],
    preamp: -4.5,
    bassBoost: 1.5,
    stereoWidth: 105,
    crossfeed: 'off',
    subsonicHz: 20,
  },
  {
    id: 'vocal-acoustic',
    name: 'Vocal & Acoustic',
    category: 'Factory',
    gains: [
      -1.5, -1.5, -1.0, -0.5, 0.0, 0.5, 0.5, -1.0, -1.5, 0.0,
      1.0, 2.0, 3.0, 3.5, 3.0, 2.0, 1.0, 1.5, 2.0, 1.0,
    ],
    preamp: -3.0,
    bassBoost: 0,
    stereoWidth: 108,
    crossfeed: 'subtle',
    subsonicHz: 30,
  },
  {
    id: 'air-microdetail',
    name: 'Air & Micro-Detail',
    category: 'Factory',
    gains: [
      0.0, 0.0, 0.0, 0.0, -0.5, -0.5, -0.5, 0.0, 0.0, 0.0,
      0.5, 0.5, 1.0, 1.5, 1.5, 1.0, -1.5, 2.0, 4.0, 4.5,
    ],
    preamp: -3.5,
    bassBoost: 0,
    stereoWidth: 112,
    crossfeed: 'off',
    subsonicHz: 0,
  },
  {
    id: 'fletcher-munson',
    name: 'Low-Volume Loudness',
    category: 'Factory',
    gains: [
      4.5, 4.0, 3.5, 2.5, 1.5, 0.5, 0.0, -0.5, -1.0, -0.5,
      0.0, 0.5, 1.0, 1.5, 2.0, 2.5, 2.0, 1.5, 2.5, 2.0,
    ],
    preamp: -3.5,
    bassBoost: 1.5,
    stereoWidth: 95,
    crossfeed: 'studio',
    subsonicHz: 0,
  },
];

export interface BluetoothDeviceProfile {
  id: string;
  name: string;
  deviceType: 'Over-Ear ANC' | 'In-Ear TWS' | 'Car Audio' | 'Speaker' | 'Custom';
  codecHint: string;
  presetId: string;
  gains: number[];
  preamp: number;
  bassBoost: number;
  stereoWidth: number;
  autoConnect: boolean;
}

export const DEFAULT_BLUETOOTH_PROFILES: BluetoothDeviceProfile[] = [
  {
    id: 'bt-anc-overear',
    name: 'Over-Ear ANC Headphones',
    deviceType: 'Over-Ear ANC',
    codecHint: 'LDAC 990kbps',
    presetId: 'harman-oe',
    gains: [...FACTORY_PRESETS[1].gains],
    preamp: FACTORY_PRESETS[1].preamp,
    bassBoost: 0,
    stereoWidth: 100,
    autoConnect: true,
  },
  {
    id: 'bt-tws-buds',
    name: 'True Wireless IEMs',
    deviceType: 'In-Ear TWS',
    codecHint: 'aptX Adaptive',
    presetId: 'harman-ie',
    gains: [...FACTORY_PRESETS[2].gains],
    preamp: FACTORY_PRESETS[2].preamp,
    bassBoost: 0,
    stereoWidth: 105,
    autoConnect: true,
  },
  {
    id: 'bt-car-audio',
    name: 'Car Bluetooth DSP',
    deviceType: 'Car Audio',
    codecHint: 'AAC / SBC',
    presetId: 'vocal-acoustic',
    gains: [...FACTORY_PRESETS[5].gains],
    preamp: FACTORY_PRESETS[5].preamp,
    bassBoost: 0.5,
    stereoWidth: 100,
    autoConnect: false,
  },
  {
    id: 'bt-studio-bt',
    name: 'Open-Back Planar (BT DAC)',
    deviceType: 'Speaker',
    codecHint: 'LDAC / aptX HD',
    presetId: 'sub-extension',
    gains: [...FACTORY_PRESETS[4].gains],
    preamp: FACTORY_PRESETS[4].preamp,
    bassBoost: 1.5,
    stereoWidth: 105,
    autoConnect: false,
  },
];

export function formatFreqLabel(hz: number): string {
  if (hz >= 1000) {
    const k = hz / 1000;
    return Number.isInteger(k) ? `${k}k` : `${k.toFixed(1)}k`;
  }
  return `${Math.round(hz)}`;
}
