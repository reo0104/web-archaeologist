"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { HelpCircle } from "lucide-react";

interface HelpTooltipProps {
  title?: string;
  content: string;
  ariaLabel?: string;
  className?: string;
}

interface TooltipCoords {
  top: number;
  left: number;
  placement: "top" | "bottom";
}

const TOOLTIP_WIDTH = 248;
const VIEWPORT_MARGIN = 12;

export default function HelpTooltip({
  title,
  content,
  ariaLabel = "ヘルプを表示",
  className = "",
}: HelpTooltipProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<TooltipCoords | null>(null);
  const [mounted, setMounted] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const estimatedHeight = 104;

    const placeAbove = rect.top > estimatedHeight + 16 || vh - rect.bottom < estimatedHeight + 16;
    const top = placeAbove ? Math.max(VIEWPORT_MARGIN, rect.top - 8) : Math.min(vh - VIEWPORT_MARGIN, rect.bottom + 8);
    const idealLeft = rect.left + rect.width / 2 - TOOLTIP_WIDTH / 2;
    const left = Math.max(
      VIEWPORT_MARGIN,
      Math.min(idealLeft, vw - TOOLTIP_WIDTH - VIEWPORT_MARGIN)
    );

    setCoords({
      top,
      left,
      placement: placeAbove ? "top" : "bottom",
    });
  }, []);

  const openTooltip = useCallback(() => {
    updatePosition();
    setOpen(true);
  }, [updatePosition]);

  useEffect(() => {
    if (!open) return;

    const handleOutsidePointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    const handleReposition = () => updatePosition();

    document.addEventListener("pointerdown", handleOutsidePointer);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);

    return () => {
      document.removeEventListener("pointerdown", handleOutsidePointer);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
  }, [open, updatePosition]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          if (open) {
            setOpen(false);
          } else {
            openTooltip();
          }
        }}
        onMouseEnter={() => {
          if (window.matchMedia("(hover: hover)").matches) {
            openTooltip();
          }
        }}
        onMouseLeave={() => {
          if (window.matchMedia("(hover: hover)").matches) {
            setOpen(false);
          }
        }}
        onFocus={openTooltip}
        onBlur={() => setOpen(false)}
        className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-800 hover:text-amber-300 focus:outline-none focus:ring-1 focus:ring-amber-400/60 ${className}`}
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>

      {mounted &&
        open &&
        coords &&
        createPortal(
          <div
            ref={popoverRef}
            role="tooltip"
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: TOOLTIP_WIDTH,
              transform: coords.placement === "top" ? "translateY(-100%)" : "none",
            }}
            className="pointer-events-auto z-[70] rounded-xl border border-slate-700/90 bg-[#0F172A]/95 p-3 text-left shadow-2xl ring-1 ring-amber-500/15 backdrop-blur-md"
          >
            {title && (
              <div className="mb-1 text-[11px] font-semibold text-amber-300">
                {title}
              </div>
            )}
            <p className="text-[11px] leading-relaxed text-slate-300">{content}</p>
          </div>,
          document.body
        )}
    </>
  );
}
