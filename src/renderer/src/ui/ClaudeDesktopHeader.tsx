// 顶栏：macOS 上给红绿灯留位置，整条可拖动窗口

import React, { useEffect, useState } from 'react';

interface ClaudeDesktopHeaderProps {
  title?: string;
  children?: React.ReactNode;
}

export const ClaudeDesktopHeader: React.FC<ClaudeDesktopHeaderProps> = ({
  title,
  children
}) => {
  const [isMac, setIsMac] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [zoomFactor, setZoomFactor] = useState(1);

  useEffect(() => {
    const isDarwin = navigator.userAgent.includes('Mac');
    setIsMac(isDarwin);

    const electronAPI = (window as any).electronAPI;
    if (electronAPI) {
      electronAPI.getFullscreen?.().then(setIsFullscreen);
      const unsubFs = electronAPI.onFullscreenChanged?.(setIsFullscreen);
      const unsubZoom = electronAPI.onZoomFactorChanged?.(setZoomFactor);
      return () => {
        unsubFs?.();
        unsubZoom?.();
      };
    }
  }, []);

  const needsTrafficLight = isMac && !isFullscreen;
  const trafficLightSpacerWidth = needsTrafficLight
    ? Math.round(74 / Math.min(zoomFactor, 1))
    : 0;

  return (
    <>
      <div
        aria-hidden="true"
        data-cds-window-drag-strip=""
        className="fixed inset-x-0 top-0 z-40 pointer-events-none"
        style={{
          height: needsTrafficLight ? '45px' : '0px',
          WebkitAppRegion: 'drag' as any
        }}
      />

      <header
        className="relative z-30 flex h-[45px] w-full items-center border-b border-[var(--cds-border)] bg-[var(--cds-surface-1)] px-4 transition-[padding] duration-150 select-none"
        style={{
          WebkitAppRegion: 'drag' as any
        }}
      >
        {trafficLightSpacerWidth > 0 && (
          <div
            aria-hidden="true"
            className="shrink-0 transition-[width] duration-150"
            style={{ width: `${trafficLightSpacerWidth}px` }}
          />
        )}

        <div className="flex min-w-0 flex-1 items-center gap-2">
          {title && (
            <span className="truncate text-caption font-medium text-[var(--cds-text-secondary)]">
              {title}
            </span>
          )}
        </div>

        {/* 按钮区不能参与拖动，否则点不动 */}
        <div
          className="draggable-none flex shrink-0 items-center gap-2"
          style={{ WebkitAppRegion: 'no-drag' as any }}
        >
          {children}
        </div>

        <div
          aria-hidden="true"
          className="shrink-0"
          style={{ width: 'calc(100vw - env(titlebar-area-x, 0px) - env(titlebar-area-width, 100vw))' }}
        />
      </header>
    </>
  );
};
