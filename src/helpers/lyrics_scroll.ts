/**
 * Geometry for the synced lyrics view, which moves its content with a
 * translateY instead of scrolling a container.
 */

export interface LyricsLineBox {
  top: number;
  height: number;
}

export interface LyricsScrollBounds {
  min: number;
  max: number;
}

// WheelEvent.deltaMode values; named here so the helper does not need a DOM.
const DOM_DELTA_LINE = 1;
const DOM_DELTA_PAGE = 2;

/** The translateY that puts the centre of a line on the anchor. */
export function translateToAnchor(
  anchorY: number,
  line: LyricsLineBox,
): number {
  return anchorY - line.top - line.height / 2;
}

/**
 * The range a manual scroll may move the content in: from the first line on
 * the anchor down to the last line on the anchor, so there is always a line
 * where the current one is shown.
 */
export function getLyricsScrollBounds(
  anchorY: number,
  firstLine: LyricsLineBox,
  lastLine: LyricsLineBox,
): LyricsScrollBounds {
  return {
    min: translateToAnchor(anchorY, lastLine),
    max: translateToAnchor(anchorY, firstLine),
  };
}

export function clampLyricsScroll(
  translateY: number,
  bounds: LyricsScrollBounds,
): number {
  return Math.min(bounds.max, Math.max(bounds.min, translateY));
}

/** Converts a wheel delta to pixels, whatever unit the browser reports. */
export function wheelDeltaToPixels(
  deltaY: number,
  deltaMode: number,
  lineHeight: number,
  pageHeight: number,
): number {
  if (deltaMode === DOM_DELTA_LINE) return deltaY * lineHeight;
  if (deltaMode === DOM_DELTA_PAGE) return deltaY * pageHeight;
  return deltaY;
}
