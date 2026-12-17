"use client";

import ui from "@/app/styles/ui.module.css";

export default function ExportButton({ filename, markdown }: { filename: string; markdown: string }) {
  function download() {
    const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    // Attach the link so every browser starts the download, and revoke the URL
    // only after the click has been handled.
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <button type="button" onClick={download} className={ui.secondary}>
      Export Markdown
    </button>
  );
}
