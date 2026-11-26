// 分段选择器，样式来自 open-claude-ui（见同目录 LICENSE）

import React, { useState } from "react";
import { motion } from "framer-motion";

export interface SegmentedTabItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  badge?: string | number;
  bump?: boolean;
}

export interface SegmentedControlProps {
  tabs: (string | SegmentedTabItem)[];
  value?: string | number;
  defaultValue?: string | number;
  onChange?: (value: string | number, index: number) => void;
  size?: "sm" | "md";
  className?: string;
  useFramerMotion?: boolean;
}

export function SegmentedControl({
  tabs,
  value,
  defaultValue,
  onChange,
  size = "md",
  className = "",
  useFramerMotion = true,
}: SegmentedControlProps) {
  const normalizedTabs: SegmentedTabItem[] = tabs.map((tab, idx) =>
    typeof tab === "string" ? { id: String(idx), label: tab } : tab
  );

  const [internalIndex, setInternalIndex] = useState(() => {
    if (defaultValue !== undefined) {
      const idx = normalizedTabs.findIndex((t) => t.id === defaultValue || t.label === defaultValue);
      return idx >= 0 ? idx : 0;
    }
    return 0;
  });

  const activeIndex =
    value !== undefined
      ? normalizedTabs.findIndex((t) => t.id === value || t.label === value)
      : internalIndex;

  const handleSelect = (idx: number) => {
    if (value === undefined) {
      setInternalIndex(idx);
    }
    const selectedTab = normalizedTabs[idx];
    onChange?.(selectedTab.id, idx);
  };

  const isSmall = size === "sm";

  return (
    <div
      className={`relative rounded-full select-none flex items-stretch p-[2px] transition-colors ${
        isSmall ? "h-7 text-xs" : "h-9 text-xs"
      } ${className}`}
      style={{
        backgroundColor: "var(--cds-segmented-track, rgba(0, 0, 0, 0.06))",
        containerType: "inline-size",
      }}
      role="tablist"
    >
      {!useFramerMotion ? (
        <div
          className="absolute top-[2px] bottom-[2px] rounded-full bg-white dark:bg-[#2c2c2a] pointer-events-none transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]"
          style={{
            left: `calc(2px + ${activeIndex} * (100% - 4px) / ${normalizedTabs.length})`,
            width: `calc((100% - 4px) / ${normalizedTabs.length})`,
            boxShadow:
              "inset 0 0 0 1px rgba(0,0,0,0.06), 0 1px 2px 0 rgba(0,0,0,0.08)",
          }}
        />
      ) : null}

      {normalizedTabs.map((tab, idx) => {
        const isActive = activeIndex === idx;

        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => handleSelect(idx)}
            className={`relative z-10 flex-1 h-full flex items-center justify-center gap-1.5 px-3 rounded-full transition-[color,transform] duration-200 active:scale-[0.96] truncate font-[470] ${
              isActive
                ? "text-neutral-900 dark:text-white font-semibold"
                : "text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-300"
            }`}
          >
            {useFramerMotion && isActive && (
              <motion.div
                layoutId="cds-segmented-active-thumb"
                className="absolute inset-0 rounded-full bg-white dark:bg-[#2c2c2a] -z-10"
                style={{
                  boxShadow:
                    "inset 0 0 0 1px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.08)",
                }}
                transition={{
                  type: "spring",
                  stiffness: 500,
                  damping: 35,
                }}
              />
            )}

            {tab.icon && (
              <span className="shrink-0 flex items-center justify-center text-current">
                {tab.icon}
              </span>
            )}

            <span className={`truncate @[max-width:254px]:hidden ${tab.bump ? "ba-bump" : ""}`}>
              {tab.label}
            </span>

            {tab.badge !== undefined && (
              <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-neutral-200/60 dark:bg-neutral-700 text-[10px] font-mono leading-tight">
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
