import React, { useState } from 'react';
import { Bluetooth, Car, Check, Headphones, Plus, RefreshCw, Save, Speaker } from 'lucide-react';
import { ColorTheme } from '../audio/colorThemes';
import { BluetoothDeviceProfile } from '../audio/eqPresets';
import { eqEngine } from '../audio/eqEngine';

interface BluetoothDevicePanelProps {
  profiles: BluetoothDeviceProfile[];
  activeDeviceId: string;
  theme: ColorTheme;
  onSelectDevice: (id: string) => void;
  onSaveCurrentToDevice: (id: string) => void;
  onAddDevice: (name: string, type: BluetoothDeviceProfile['deviceType']) => void;
}

interface DetectedOutput {
  deviceId: string;
  label: string;
}

export const BluetoothDevicePanel: React.FC<BluetoothDevicePanelProps> = ({
  profiles,
  activeDeviceId,
  theme,
  onSelectDevice,
  onSaveCurrentToDevice,
  onAddDevice,
}) => {
  const [detectedOutputs, setDetectedOutputs] = useState<DetectedOutput[]>([]);
  const [selectedSinkId, setSelectedSinkId] = useState<string>('default');
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [savedNoticeId, setSavedNoticeId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newDeviceName, setNewDeviceName] = useState('');
  const [newDeviceType, setNewDeviceType] =
    useState<BluetoothDeviceProfile['deviceType']>('Over-Ear ANC');

  const scanAudioOutputs = async () => {
    setScanMessage(null);
    if (!navigator.mediaDevices?.enumerateDevices) {
      setScanMessage('Output enumeration is not supported in this browser.');
      return;
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const outputs = devices
        .filter((d) => d.kind === 'audiooutput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Audio Output ${idx + 1}`,
        }));
      setDetectedOutputs(outputs);
      if (outputs.length === 0) {
        setScanMessage('No separate audio outputs exposed by browser.');
      }
    } catch {
      setScanMessage('Browser blocked audio output enumeration.');
    }
  };

  const handleBluetoothScan = async () => {
    setScanMessage(null);
    const nav = navigator as Navigator & {
      bluetooth?: { requestDevice: (opts: { acceptAllDevices: boolean }) => Promise<{ name?: string }> };
    };
    if (!nav.bluetooth) {
      setScanMessage(
        'Web Bluetooth BLE pairing is unavailable in this preview frame. Android automatically routes Web Audio to your paired Bluetooth A2DP headphones.'
      );
      return;
    }
    try {
      const device = await nav.bluetooth.requestDevice({ acceptAllDevices: true });
      if (device.name) {
        onAddDevice(device.name, 'Custom');
        setScanMessage(`Added profile for "${device.name}".`);
      }
    } catch {
      setScanMessage('Bluetooth scan cancelled or restricted in iframe preview.');
    }
  };

  const renderDeviceIcon = (type: BluetoothDeviceProfile['deviceType']) => {
    if (type === 'Speaker') return Speaker;
    if (type === 'Car Audio') return Car;
    return Headphones;
  };

  const handleSaveToDevice = (id: string) => {
    onSaveCurrentToDevice(id);
    setSavedNoticeId(id);
    setTimeout(() => setSavedNoticeId(null), 1800);
  };

  return (
    <section
      className="rounded-2xl border p-5 space-y-5"
      style={{
        backgroundColor: theme.surface,
        borderColor: theme.border,
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold" style={{ color: theme.text }}>
            Bluetooth Profiles
          </h2>
          <p className="text-xs mt-0.5" style={{ color: theme.textMuted }}>
            Per-headphone &amp; speaker curves stored locally
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddForm((v) => !v)}
          className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 rounded-xl border text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
          style={{
            backgroundColor: theme.surfaceAlt,
            borderColor: theme.border,
            color: theme.text,
          }}
        >
          <Plus className="w-4 h-4" style={{ color: theme.accent }} />
          <span>Add Device</span>
        </button>
      </div>

      {showAddForm && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newDeviceName.trim()) return;
            onAddDevice(newDeviceName.trim(), newDeviceType);
            setNewDeviceName('');
            setShowAddForm(false);
          }}
          className="rounded-xl border p-4 space-y-3"
          style={{
            backgroundColor: theme.surfaceAlt,
            borderColor: theme.border,
          }}
        >
          <label className="block text-xs font-medium" style={{ color: theme.text }}>
            Bluetooth Device Name
            <input
              type="text"
              value={newDeviceName}
              onChange={(e) => setNewDeviceName(e.target.value)}
              placeholder="e.g. Sony WH-1000XM5"
              className="mt-1.5 w-full min-h-[44px] px-3 rounded-xl border text-sm focus:outline-none"
              style={{
                backgroundColor: theme.surface,
                borderColor: theme.border,
                color: theme.text,
              }}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            {(['Over-Ear ANC', 'In-Ear TWS', 'Car Audio', 'Speaker'] as const).map((t) => {
              const active = newDeviceType === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setNewDeviceType(t)}
                  className="min-h-[38px] px-3 rounded-lg text-xs font-medium border transition-colors cursor-pointer"
                  style={{
                    backgroundColor: active ? theme.primary : theme.surface,
                    borderColor: active ? theme.primary : theme.border,
                    color: active ? theme.bg : theme.textMuted,
                  }}
                >
                  {t}
                </button>
              );
            })}
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="min-h-[40px] px-3.5 rounded-xl text-xs font-medium cursor-pointer"
              style={{ color: theme.textMuted }}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[40px] px-4 rounded-xl text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: theme.accent,
                color: '#FFFFFF',
              }}
            >
              Create Profile
            </button>
          </div>
        </form>
      )}

      {/* Saved Bluetooth Device List */}
      <div className="space-y-2">
        {profiles.map((device) => {
          const Icon = renderDeviceIcon(device.deviceType);
          const isActive = device.id === activeDeviceId;
          const isSaved = savedNoticeId === device.id;

          return (
            <div
              key={device.id}
              className="rounded-xl border transition-colors"
              style={{
                backgroundColor: isActive ? `${theme.primary}1F` : theme.surfaceAlt,
                borderColor: isActive ? theme.primary : theme.border,
              }}
            >
              <div className="flex items-center justify-between gap-2 p-3">
                <button
                  type="button"
                  onClick={() => onSelectDevice(device.id)}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left min-h-[44px] cursor-pointer"
                >
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: isActive ? theme.accent : theme.surface,
                      color: isActive ? '#FFFFFF' : theme.textMuted,
                    }}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate" style={{ color: theme.text }}>
                      {device.name}
                    </div>
                    <div className="text-xs truncate" style={{ color: theme.textMuted }}>
                      {device.deviceType} · {device.codecHint} ·{' '}
                      {isActive ? 'Active Curve' : 'Tap to load'}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleSaveToDevice(device.id)}
                  title="Save current EQ sliders to this Bluetooth profile"
                  className="min-h-[44px] px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                  style={{
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                    color: isSaved ? '#10B981' : theme.text,
                  }}
                >
                  {isSaved ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Saved</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-3.5 h-3.5" style={{ color: theme.textMuted }} />
                      <span>Update</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Browser Audio Routing & Bluetooth Scan */}
      <div
        className="rounded-xl border p-4 space-y-3"
        style={{
          backgroundColor: theme.surfaceAlt,
          borderColor: theme.border,
        }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={scanAudioOutputs}
            className="inline-flex items-center gap-2 min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer"
            style={{
              backgroundColor: theme.surface,
              borderColor: theme.border,
              color: theme.text,
            }}
          >
            <RefreshCw className="w-3.5 h-3.5" style={{ color: theme.textMuted }} />
            <span>Detect Audio Outputs</span>
          </button>

          <button
            type="button"
            onClick={handleBluetoothScan}
            className="inline-flex items-center gap-2 min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer"
            style={{
              backgroundColor: theme.surface,
              borderColor: theme.border,
              color: theme.text,
            }}
          >
            <Bluetooth className="w-3.5 h-3.5" style={{ color: theme.accent }} />
            <span>Scan BT Device</span>
          </button>
        </div>

        {detectedOutputs.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium" style={{ color: theme.textMuted }}>
              Select Output Route (where supported by Chrome):
            </div>
            <div className="space-y-1.5">
              {detectedOutputs.map((out) => (
                <button
                  key={out.deviceId}
                  type="button"
                  onClick={async () => {
                    setSelectedSinkId(out.deviceId);
                    const ok = await eqEngine.setOutputSinkId(out.deviceId);
                    setScanMessage(
                      ok
                        ? `Audio routed to ${out.label}`
                        : `Active OS route selected (${out.label})`
                    );
                  }}
                  className="w-full min-h-[40px] px-3 rounded-lg text-left text-xs flex items-center justify-between border cursor-pointer"
                  style={{
                    backgroundColor:
                      selectedSinkId === out.deviceId ? `${theme.primary}22` : theme.surface,
                    borderColor:
                      selectedSinkId === out.deviceId ? theme.accent : theme.border,
                    color: theme.text,
                  }}
                >
                  <span className="truncate">{out.label}</span>
                  {selectedSinkId === out.deviceId && (
                    <Check className="w-3.5 h-3.5 shrink-0" style={{ color: theme.accent }} />
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {scanMessage && (
          <p className="text-xs leading-relaxed" style={{ color: theme.textMuted }}>
            {scanMessage}
          </p>
        )}

        <p className="text-xs leading-relaxed" style={{ color: theme.textMuted }}>
          In PWA / browser mode, audio played inside AetherEQ automatically routes to your
          Android phone&apos;s connected Bluetooth A2DP device. For system-wide EQ across Spotify or
          YouTube, build the native Android project in the Android APK tab.
        </p>
      </div>
    </section>
  );
};
