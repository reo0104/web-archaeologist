"use client";

import dynamic from "next/dynamic";
import type { GraphCanvasProps } from "./GraphCanvasInner";

export type { GraphFocusRequest, GraphCanvasProps } from "./GraphCanvasInner";

const GraphCanvasInner = dynamic(() => import("./GraphCanvasInner"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center archaeologist-grid-bg text-sm text-slate-400">
      グラフエンジンを読み込んでいます...
    </div>
  ),
});

export default function GraphCanvas(props: GraphCanvasProps) {
  return <GraphCanvasInner {...props} />;
}
