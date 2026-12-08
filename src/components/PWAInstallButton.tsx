import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, WifiOff, X } from 'lucide-react';
import { ColorTheme } from '../audio/colorThemes';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  theme: ColorTheme;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ theme }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
        style={{
          backgroundColor: theme.accent,
          color: '#FFFFFF',
        }}
      >
        <Download className="w-3.5 h-3.5" />
        <span>Install App</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-medium hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
        style={{
          backgroundColor: theme.surface,
          borderColor: theme.border,
          color: theme.text,
        }}
      >
        <Download className="w-3.5 h-3.5" style={{ color: theme.accent }} />
        <span>Install</span>
      </button>

      {showGuide &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
            onClick={() => setShowGuide(false)}
          >
            <div
              className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border p-6 shadow-2xl"
              style={{
                backgroundColor: theme.surface,
                borderColor: theme.border,
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div
                className="w-10 h-1.5 rounded-full mx-auto mb-4 sm:hidden"
                style={{ backgroundColor: theme.border }}
              />
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-semibold" style={{ color: theme.text }}>
                  {isIOS ? 'Install on iPhone or iPad' : 'Install AetherEQ on Android'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl cursor-pointer"
                  style={{ color: theme.textMuted }}
                  aria-label="Close install instructions"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {isIOS ? (
                <ol className="space-y-2 text-sm leading-relaxed" style={{ color: theme.textMuted }}>
                  <li>1. Open this app in Safari and tap the Share icon in the toolbar.</li>
                  <li>2. Scroll down and select Add to Home Screen.</li>
                  <li>3. Launch AetherEQ directly from your home screen in standalone mode.</li>
                </ol>
              ) : (
                <ol className="space-y-2 text-sm leading-relaxed" style={{ color: theme.textMuted }}>
                  <li>1. Open this URL in Chrome on your Android phone.</li>
                  <li>2. Tap the browser menu (three dots) and choose Install app or Add to Home screen.</li>
                  <li>3. Connect your Bluetooth headphones or speaker and play local audio files directly through the 20-band EQ.</li>
                </ol>
              )}
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="mt-5 w-full min-h-[44px] rounded-xl text-sm font-semibold cursor-pointer"
                style={{
                  backgroundColor: theme.primary,
                  color: theme.bg,
                }}
              >
                Got it
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

export const OfflineIndicator: React.FC<{ theme: ColorTheme }> = ({ theme }) => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      className="fixed bottom-20 lg:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium shadow-lg"
      style={{
        backgroundColor: theme.surface,
        borderColor: theme.accent,
        color: theme.text,
      }}
    >
      <WifiOff className="w-3.5 h-3.5" style={{ color: theme.accent }} />
      <span>Offline Mode — Local EQ and presets active</span>
    </div>
  );
};
