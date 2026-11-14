/**
 * Lets the synced lyrics be scrolled by hand with the mouse wheel or a finger.
 *
 * While the user is scrolling, `isActive` is true and `offset` holds the
 * translateY to show instead of the one that follows playback. The view goes
 * back to following playback when `resume` is called, or on its own once
 * nothing has moved it for `MANUAL_SCROLL_RESUME_DELAY_MS` while `autoResume`
 * is true. It also goes back as soon as `enabled` turns false, such as when
 * the track changes.
 *
 * Bind `onWheel` as a non-passive listener, since it cancels the page scroll.
 * The touch handlers never cancel anything and can be passive; the element
 * should set `touch-action: pan-x` so the browser leaves vertical drags to them.
 */

import { onScopeDispose, readonly, ref, watch, type Ref } from "vue";
import {
  clampLyricsScroll,
  wheelDeltaToPixels,
  type LyricsScrollBounds,
} from "@/helpers/lyrics_scroll";

export const MANUAL_SCROLL_RESUME_DELAY_MS = 5000;
// Pixels per line for wheels that report their delta in lines (Firefox).
const WHEEL_LINE_HEIGHT_PX = 40;
// A finger has to move this far before the touch counts as a scroll, so a
// tap does not leave the live view.
const TOUCH_SLOP_PX = 8;

export interface LyricsManualScrollOptions {
  enabled: Ref<boolean>;
  /** Whether the view returns to playback on its own after a pause. */
  autoResume: Ref<boolean>;
  /** The translateY that follows playback. */
  liveOffset: () => number;
  /** How far the content may move, or undefined while it is not laid out. */
  bounds: () => LyricsScrollBounds | undefined;
  /** The visible height, used for wheels that scroll by page. */
  pageHeight: () => number;
}

export function useLyricsManualScroll(options: LyricsManualScrollOptions) {
  const isActive = ref(false);
  const offset = ref(0);
  let resumeTimer: ReturnType<typeof setTimeout> | undefined;

  let touchStartX = 0;
  let touchStartY = 0;
  let touchStartOffset = 0;
  let touchTracking = false;
  let touchDragging = false;

  const clearResumeTimer = () => {
    if (resumeTimer === undefined) return;
    clearTimeout(resumeTimer);
    resumeTimer = undefined;
  };

  const scheduleResume = () => {
    clearResumeTimer();
    if (!options.autoResume.value) return;
    resumeTimer = setTimeout(resume, MANUAL_SCROLL_RESUME_DELAY_MS);
  };

  const currentOffset = () =>
    isActive.value ? offset.value : options.liveOffset();

  // Returns false when the content cannot move that way, so a wheel at the
  // first or last line does not leave the live view for nothing.
  const scrollTo = (target: number): boolean => {
    const bounds = options.bounds();
    if (!bounds) return false;
    const next = clampLyricsScroll(target, bounds);
    if (!isActive.value && next === options.liveOffset()) return false;
    offset.value = next;
    isActive.value = true;
    return true;
  };

  const resume = () => {
    clearResumeTimer();
    touchTracking = false;
    touchDragging = false;
    isActive.value = false;
  };

  const onWheel = (event: WheelEvent) => {
    // Ctrl + wheel is the browser zoom.
    if (!options.enabled.value || event.ctrlKey || event.deltaY === 0) return;
    const delta = wheelDeltaToPixels(
      event.deltaY,
      event.deltaMode,
      WHEEL_LINE_HEIGHT_PX,
      options.pageHeight(),
    );
    if (!scrollTo(currentOffset() - delta)) return;
    event.preventDefault();
    scheduleResume();
  };

  const onTouchStart = (event: TouchEvent) => {
    touchTracking = options.enabled.value && event.touches.length === 1;
    touchDragging = false;
    if (!touchTracking) return;
    touchStartX = event.touches[0].clientX;
    touchStartY = event.touches[0].clientY;
    touchStartOffset = currentOffset();
    // Keep the view where it is while a finger rests on it.
    clearResumeTimer();
  };

  const onTouchMove = (event: TouchEvent) => {
    if (!touchTracking || !options.enabled.value) return;
    // A second finger is a pinch, not a scroll.
    if (event.touches.length !== 1) {
      touchTracking = false;
      return;
    }
    const touch = event.touches[0];
    const dx = touch.clientX - touchStartX;
    const dy = touch.clientY - touchStartY;
    if (!touchDragging) {
      if (Math.abs(dx) < TOUCH_SLOP_PX && Math.abs(dy) < TOUCH_SLOP_PX) return;
      // A sideways swipe belongs to whatever else listens for it.
      if (Math.abs(dx) > Math.abs(dy)) {
        touchTracking = false;
        return;
      }
      touchDragging = true;
    }
    scrollTo(touchStartOffset + dy);
  };

  const onTouchEnd = () => {
    touchTracking = false;
    touchDragging = false;
    if (isActive.value) scheduleResume();
  };

  watch(options.enabled, (enabled) => {
    if (!enabled) resume();
  });

  // Turning following back on is a request to see the current line now.
  watch(options.autoResume, (autoResume) => {
    if (autoResume) resume();
    else clearResumeTimer();
  });

  onScopeDispose(clearResumeTimer);

  return {
    isActive: readonly(isActive),
    offset: readonly(offset),
    onWheel,
    onTouchStart,
    onTouchMove,
    onTouchEnd,
    resume,
  };
}
