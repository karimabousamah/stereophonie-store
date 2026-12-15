"use client";

import { useLayoutEffect } from "react";

type CortexWindow = Window & {
  __stCortexBootV19?: { shellReady: () => void };
};

export default function AdminCortexStartup() {
  useLayoutEffect(() => {
    (window as CortexWindow).__stCortexBootV19?.shellReady();
  }, []);
  return null;
}
