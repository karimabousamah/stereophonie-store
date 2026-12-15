import { cortexDocumentScript } from "./cortex-v19-document-script";

// Rendered as the first child of the root document body. The inline script
// executes during HTML parsing; all non-admin routes leave the layer hidden.
export default function CortexDocumentStartup() {
  return (
    <>
      <div
        id="st-cortex-document-overlay"
        data-cortex-startup="v19"
        aria-hidden="true"
        suppressHydrationWarning
        style={{ display: "none", position: "fixed", inset: 0,
          zIndex: 2147483647, background: "#000", overflow: "hidden",
          isolation: "isolate", touchAction: "none", overscrollBehavior: "contain",
          opacity: 1 }}
      >
        <canvas id="st-cortex-document-canvas" suppressHydrationWarning
          style={{ display: "block", width: "100%", height: "100%" }} />
      </div>
      <script id="st-cortex-document-script"
        dangerouslySetInnerHTML={{ __html: cortexDocumentScript }} />
    </>
  );
}
