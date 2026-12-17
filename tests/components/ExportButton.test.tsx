// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ExportButton from "@/app/components/ExportButton/ExportButton";

afterEach(cleanup);

describe("ExportButton", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    URL.createObjectURL = vi.fn(() => "blob:test");
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("keeps the blob URL alive until the download has started, then revokes it", () => {
    render(<ExportButton filename="plan.md" markdown="# hi" />);
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      // The anchor must be in the document when clicked (needed by some browsers).
      expect(document.body.contains(this)).toBe(true);
    });
    fireEvent.click(screen.getByRole("button", { name: "Export Markdown" }));
    expect(click).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test");
    expect(document.querySelectorAll("a[download]").length).toBe(0);
  });
});
