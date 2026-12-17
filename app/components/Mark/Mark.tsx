import type { ReactNode } from "react";
import ui from "@/app/styles/ui.module.css";

// Small hand-drawn marks, like pencil ticks in a planner. Decorative only:
// the text next to each mark always says the same thing.
export type MarkKind = "tick" | "partial" | "cross" | "pencil";

const COLOR: Record<MarkKind, string> = {
  tick: ui.markLeaf,
  partial: ui.markAmber,
  cross: ui.markRed,
  pencil: ui.markSoft,
};

// Paths are a little uneven on purpose, so they look drawn rather than set.
const PATHS: Record<MarkKind, ReactNode> = {
  // A ticked box.
  tick: (
    <>
      <path d="M3.2 3.6 L12.6 3.2 L12.9 12.7 L3.4 12.9 Z" />
      <path d="M5.4 8.3 L7.6 10.6 L14.6 2.4" />
    </>
  ),
  // A half-filled box.
  partial: (
    <>
      <path d="M3.2 3.6 L12.6 3.2 L12.9 12.7 L3.4 12.9 Z" />
      <path d="M3.5 12.7 L12.7 3.4 L12.9 12.6 Z" fill="currentColor" stroke="none" opacity="0.55" />
    </>
  ),
  // A circled cross.
  cross: (
    <>
      <path d="M8.1 1.9 C11.7 1.8 14.3 4.6 14.1 8.2 C13.9 11.7 11.2 14.2 7.8 14.1 C4.3 13.9 1.9 11.3 2 7.9 C2.1 4.8 4.6 2.2 8.6 2" />
      <path d="M5.6 5.4 L10.6 10.7 M10.5 5.5 L5.5 10.5" />
    </>
  ),
  // A pencil, for notes someone else added.
  pencil: (
    <>
      <path d="M3 13 L3.6 10.2 L11 2.8 L13.2 5 L5.8 12.4 Z" />
      <path d="M9.6 4.2 L11.8 6.4" />
    </>
  ),
};

export default function Mark({ kind, className }: { kind: MarkKind; className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="16"
      height="16"
      aria-hidden="true"
      focusable="false"
      className={`${ui.mark} ${COLOR[kind]} ${className ?? ""}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {PATHS[kind]}
    </svg>
  );
}
