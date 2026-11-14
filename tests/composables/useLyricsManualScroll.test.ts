import { effectScope, nextTick, ref, type EffectScope } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MANUAL_SCROLL_RESUME_DELAY_MS,
  useLyricsManualScroll,
} from "@/composables/lyrics/useLyricsManualScroll";

const BOUNDS = { min: -1000, max: 200 };
const LIVE_OFFSET = -300;

let scope: EffectScope | undefined;

function setup(
  options: {
    enabled?: boolean;
    autoResume?: boolean;
    liveOffset?: number;
  } = {},
) {
  const enabled = ref(options.enabled ?? true);
  const autoResume = ref(options.autoResume ?? true);
  const liveOffset = ref(options.liveOffset ?? LIVE_OFFSET);
  scope = effectScope();
  const scroll = scope.run(() =>
    useLyricsManualScroll({
      enabled,
      autoResume,
      liveOffset: () => liveOffset.value,
      bounds: () => BOUNDS,
      pageHeight: () => 600,
    }),
  )!;
  return { scroll, enabled, autoResume, liveOffset };
}

function wheel(init: WheelEventInit) {
  return new WheelEvent("wheel", { cancelable: true, ...init });
}

function touch(points: { x: number; y: number }[]) {
  return {
    touches: points.map(({ x, y }) => ({ clientX: x, clientY: y })),
  } as unknown as TouchEvent;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  scope?.stop();
  scope = undefined;
  vi.useRealTimers();
});

describe("useLyricsManualScroll", () => {
  it("follows playback until the user scrolls", () => {
    const { scroll } = setup();
    expect(scroll.isActive.value).toBe(false);
  });

  it("scrolls with the wheel from the live position", () => {
    const { scroll } = setup();
    const event = wheel({ deltaY: 100 });

    scroll.onWheel(event);

    expect(scroll.isActive.value).toBe(true);
    expect(scroll.offset.value).toBe(LIVE_OFFSET - 100);
    expect(event.defaultPrevented).toBe(true);
  });

  it("converts wheel deltas reported in lines", () => {
    const { scroll } = setup();

    scroll.onWheel(wheel({ deltaY: -3, deltaMode: 1 }));

    expect(scroll.offset.value).toBe(LIVE_OFFSET + 120);
  });

  it("keeps the first and the last line on screen", () => {
    const { scroll } = setup();

    scroll.onWheel(wheel({ deltaY: -5000 }));
    expect(scroll.offset.value).toBe(BOUNDS.max);

    scroll.onWheel(wheel({ deltaY: 50000 }));
    expect(scroll.offset.value).toBe(BOUNDS.min);
  });

  it("stays live when the wheel pushes against an end", () => {
    const { scroll } = setup({ liveOffset: BOUNDS.min });
    const event = wheel({ deltaY: 100 });

    scroll.onWheel(event);

    expect(scroll.isActive.value).toBe(false);
    expect(event.defaultPrevented).toBe(false);
  });

  it("leaves ctrl + wheel to the browser zoom", () => {
    const { scroll } = setup();
    const event = wheel({ deltaY: 100 });
    // happy-dom drops the modifier keys from the WheelEvent init.
    Object.defineProperty(event, "ctrlKey", { value: true });

    scroll.onWheel(event);

    expect(scroll.isActive.value).toBe(false);
    expect(event.defaultPrevented).toBe(false);
  });

  it("ignores input while disabled", () => {
    const { scroll } = setup({ enabled: false });
    const event = wheel({ deltaY: 100 });

    scroll.onWheel(event);
    scroll.onTouchStart(touch([{ x: 0, y: 300 }]));
    scroll.onTouchMove(touch([{ x: 0, y: 100 }]));

    expect(scroll.isActive.value).toBe(false);
    expect(event.defaultPrevented).toBe(false);
  });

  it("returns to the live position after a pause", () => {
    const { scroll } = setup();
    scroll.onWheel(wheel({ deltaY: 100 }));

    vi.advanceTimersByTime(MANUAL_SCROLL_RESUME_DELAY_MS - 1);
    expect(scroll.isActive.value).toBe(true);

    vi.advanceTimersByTime(1);
    expect(scroll.isActive.value).toBe(false);
  });

  it("restarts the pause on every scroll", () => {
    const { scroll } = setup();
    scroll.onWheel(wheel({ deltaY: 100 }));
    vi.advanceTimersByTime(MANUAL_SCROLL_RESUME_DELAY_MS - 1000);

    scroll.onWheel(wheel({ deltaY: 100 }));
    vi.advanceTimersByTime(MANUAL_SCROLL_RESUME_DELAY_MS - 1);

    expect(scroll.isActive.value).toBe(true);
    expect(scroll.offset.value).toBe(LIVE_OFFSET - 200);
  });

  it("returns to the live position on resume", () => {
    const { scroll } = setup();
    scroll.onWheel(wheel({ deltaY: 100 }));

    scroll.resume();

    expect(scroll.isActive.value).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("follows the finger", () => {
    const { scroll } = setup();

    scroll.onTouchStart(touch([{ x: 50, y: 300 }]));
    scroll.onTouchMove(touch([{ x: 52, y: 250 }]));

    expect(scroll.isActive.value).toBe(true);
    expect(scroll.offset.value).toBe(LIVE_OFFSET - 50);
  });

  it("does not leave the live view on a tap", () => {
    const { scroll } = setup();

    scroll.onTouchStart(touch([{ x: 50, y: 300 }]));
    scroll.onTouchMove(touch([{ x: 52, y: 296 }]));
    scroll.onTouchEnd();

    expect(scroll.isActive.value).toBe(false);
  });

  it("leaves a sideways swipe alone", () => {
    const { scroll } = setup();

    scroll.onTouchStart(touch([{ x: 50, y: 300 }]));
    scroll.onTouchMove(touch([{ x: 150, y: 280 }]));
    scroll.onTouchMove(touch([{ x: 150, y: 100 }]));

    expect(scroll.isActive.value).toBe(false);
  });

  it("ignores a pinch", () => {
    const { scroll } = setup();

    scroll.onTouchStart(touch([{ x: 50, y: 300 }]));
    scroll.onTouchMove(
      touch([
        { x: 50, y: 200 },
        { x: 80, y: 400 },
      ]),
    );

    expect(scroll.isActive.value).toBe(false);
  });

  it("holds the view while the finger is down", () => {
    const { scroll } = setup();
    scroll.onTouchStart(touch([{ x: 50, y: 300 }]));
    scroll.onTouchMove(touch([{ x: 50, y: 200 }]));

    vi.advanceTimersByTime(MANUAL_SCROLL_RESUME_DELAY_MS * 2);
    expect(scroll.isActive.value).toBe(true);

    scroll.onTouchEnd();
    vi.advanceTimersByTime(MANUAL_SCROLL_RESUME_DELAY_MS);
    expect(scroll.isActive.value).toBe(false);
  });

  it("continues a second drag from where the first one left", () => {
    const { scroll } = setup();
    scroll.onTouchStart(touch([{ x: 50, y: 300 }]));
    scroll.onTouchMove(touch([{ x: 50, y: 200 }]));
    scroll.onTouchEnd();

    scroll.onTouchStart(touch([{ x: 50, y: 300 }]));
    scroll.onTouchMove(touch([{ x: 50, y: 250 }]));

    expect(scroll.offset.value).toBe(LIVE_OFFSET - 150);
  });

  it("stays put without auto resume", () => {
    const { scroll } = setup({ autoResume: false });
    scroll.onWheel(wheel({ deltaY: 100 }));

    vi.advanceTimersByTime(MANUAL_SCROLL_RESUME_DELAY_MS * 2);

    expect(scroll.isActive.value).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("resumes when auto resume is turned back on", async () => {
    const { scroll, autoResume } = setup({ autoResume: false });
    scroll.onWheel(wheel({ deltaY: 100 }));

    autoResume.value = true;
    await nextTick();

    expect(scroll.isActive.value).toBe(false);
  });

  it("resumes when it gets disabled", async () => {
    const { scroll, enabled } = setup();
    scroll.onWheel(wheel({ deltaY: 100 }));

    enabled.value = false;
    await nextTick();

    expect(scroll.isActive.value).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("clears the pending resume when disposed", () => {
    const { scroll } = setup();
    scroll.onWheel(wheel({ deltaY: 100 }));
    expect(vi.getTimerCount()).toBe(1);

    scope?.stop();

    expect(vi.getTimerCount()).toBe(0);
  });
});
