import { describe, expect, it } from "vitest";
import {
  clampLyricsScroll,
  getLyricsScrollBounds,
  translateToAnchor,
  wheelDeltaToPixels,
} from "./lyrics_scroll";

describe("translateToAnchor", () => {
  it("centres the line on the anchor", () => {
    expect(translateToAnchor(200, { top: 500, height: 40 })).toBe(-320);
  });
});

describe("getLyricsScrollBounds", () => {
  it("stops with the first or the last line on the anchor", () => {
    const bounds = getLyricsScrollBounds(
      200,
      { top: 0, height: 40 },
      { top: 1000, height: 60 },
    );
    expect(bounds).toEqual({ min: -830, max: 180 });
  });

  it("collapses to one position for a single line", () => {
    const line = { top: 0, height: 40 };
    expect(getLyricsScrollBounds(200, line, line)).toEqual({
      min: 180,
      max: 180,
    });
  });
});

describe("clampLyricsScroll", () => {
  const bounds = { min: -830, max: 180 };

  it("keeps a position inside the bounds", () => {
    expect(clampLyricsScroll(-100, bounds)).toBe(-100);
  });

  it("cannot scroll past the first line", () => {
    expect(clampLyricsScroll(5000, bounds)).toBe(180);
  });

  it("cannot scroll past the last line", () => {
    expect(clampLyricsScroll(-5000, bounds)).toBe(-830);
  });
});

describe("wheelDeltaToPixels", () => {
  it("passes pixel deltas through", () => {
    expect(wheelDeltaToPixels(100, 0, 40, 600)).toBe(100);
  });

  it("scales line deltas by the line height", () => {
    expect(wheelDeltaToPixels(-3, 1, 40, 600)).toBe(-120);
  });

  it("scales page deltas by the page height", () => {
    expect(wheelDeltaToPixels(1, 2, 40, 600)).toBe(600);
  });
});
