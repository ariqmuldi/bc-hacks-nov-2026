import { describe, expect, it } from "vitest";
import { cn } from "./cn";

describe("cn", () => {
  it("drops falsy parts", () => {
    expect(cn("a", false, null, undefined, "", "b")).toBe("a b");
    expect(cn()).toBe("");
  });

  it("lets a later custom color replace an earlier one", () => {
    expect(cn("bg-surface", "bg-sunken")).toBe("bg-sunken");
    expect(cn("border-line", "border-brand/30")).toBe("border-brand/30");
    expect(cn("rounded-2xl border border-line bg-surface", "border-info/25 bg-info-soft")).toBe(
      "rounded-2xl border border-info/25 bg-info-soft",
    );
    expect(cn("text-ink", "text-ink-2")).toBe("text-ink-2");
    expect(cn("ring-series-1/20", "ring-brand/30")).toBe("ring-brand/30");
  });

  it("keeps a border width alongside a border color", () => {
    expect(cn("border", "border-line-strong")).toBe("border border-line-strong");
  });

  it("lets a later size replace an earlier one", () => {
    expect(cn("min-h-24", "min-h-10")).toBe("min-h-10");
    expect(cn("py-2.5", "py-2")).toBe("py-2");
  });

  it("doesn't mistake a color token for a font size, or the reverse", () => {
    expect(cn("text-sm", "text-ink-2")).toBe("text-sm text-ink-2");
    expect(cn("text-ink-2", "text-sm")).toBe("text-ink-2 text-sm");
    expect(cn("text-[13px]", "text-muted")).toBe("text-[13px] text-muted");
    expect(cn("text-sm", "text-[13px]")).toBe("text-[13px]");
  });

  it("treats the custom shadows as shadows, not shadow colors", () => {
    expect(cn("shadow-card", "shadow-pop")).toBe("shadow-pop");
    expect(cn("shadow-card", "shadow-none")).toBe("shadow-none");
    expect(cn("shadow-card", "shadow-brand/20")).toBe("shadow-card shadow-brand/20");
  });

  it("knows the custom animations", () => {
    expect(cn("animate-pop", "animate-rise")).toBe("animate-rise");
    expect(cn("animate-pulse", "animate-fade")).toBe("animate-fade");
  });
});
