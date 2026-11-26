// 按钮，样式来自 open-claude-ui（见同目录 LICENSE）

import React, { forwardRef } from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost";
export type ButtonSize = "xs" | "sm" | "md";

export interface CdsButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: React.ReactNode;
}

const SIZE_STYLES: Record<ButtonSize, string> = {
  xs: "h-6 px-2 rounded-md text-[11.5px] gap-1",
  sm: "h-7 px-2.5 rounded-lg text-xs gap-1.5",
  md: "h-8 px-3.5 rounded-lg text-sm gap-1.5",
};

const VARIANT_STYLES: Record<ButtonVariant, string> = {
  primary:
    "bg-clay hover:bg-clay-hover text-white border-0 shadow-2xs font-medium active:scale-[0.95]",
  secondary:
    "bg-[var(--cds-fill-secondary,rgba(0,0,0,0.06))] hover:bg-[var(--cds-fill-secondary-hover,rgba(0,0,0,0.1))] dark:bg-white/10 dark:hover:bg-white/15 text-neutral-800 dark:text-neutral-200 border-0 font-medium active:scale-[0.95]",
  ghost:
    "bg-transparent hover:bg-neutral-100 dark:hover:bg-neutral-800/80 text-neutral-600 dark:text-neutral-300 border-0 active:scale-[0.95]",
};

export const CdsButton = forwardRef<HTMLButtonElement, CdsButtonProps>(
  (
    {
      variant = "secondary",
      size = "md",
      icon,
      disabled = false,
      children,
      className = "",
      ...props
    },
    ref
  ) => {
    return (
      <button
        ref={ref}
        disabled={disabled}
        className={`inline-flex items-center justify-center font-sans transition-all duration-150 ease-[cubic-bezier(0.32,0.72,0,1)] select-none outline-none focus-visible:ring-2 focus-visible:ring-clay/50 disabled:opacity-35 disabled:cursor-not-allowed disabled:pointer-events-none ${
          SIZE_STYLES[size]
        } ${VARIANT_STYLES[variant]} ${className}`}
        {...props}
      >
        {icon && (
          <span className="shrink-0 flex items-center justify-center leading-none">
            {icon}
          </span>
        )}

        {children && <span>{children}</span>}
      </button>
    );
  }
);

CdsButton.displayName = "CdsButton";
