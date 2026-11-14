import LyricsViewer from "@/components/LyricsViewer.vue";
import { MANUAL_SCROLL_RESUME_DELAY_MS } from "@/composables/lyrics/useLyricsManualScroll";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/plugins/i18n", () => ({ $t: (key: string) => key }));

// happy-dom does no layout, so give every lyric line a fixed height stacked
// from the top, and the view a fixed height. With these the anchor sits at
// 140px and line i is centred on it at translateY(115 - 50 * i).
const LINE_HEIGHT = 50;
const VIEW_HEIGHT = 400;
const LRC = [
  "[00:01.00]one",
  "[00:03.00]two",
  "[00:05.00]three",
  "[00:07.00]four",
  "[00:09.00]five",
  "[00:11.00]six",
].join("\n");

const restoreLayout: (() => void)[] = [];

function stubLayout(
  prop: "offsetTop" | "offsetHeight" | "clientHeight",
  get: (el: HTMLElement) => number,
) {
  const proto = HTMLElement.prototype;
  const original = Object.getOwnPropertyDescriptor(proto, prop);
  Object.defineProperty(proto, prop, {
    configurable: true,
    get(this: HTMLElement) {
      return get(this);
    },
  });
  restoreLayout.push(() => {
    if (original) Object.defineProperty(proto, prop, original);
    else Reflect.deleteProperty(proto, prop);
  });
}

// Only timeouts are faked: flushPromises waits on setImmediate.
const useFakeTimeouts = () =>
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

const isLine = (el: HTMLElement) => el.classList.contains("lyrics-line");

let wrapper: VueWrapper | undefined;

async function mountPlaying(props: Record<string, unknown> = {}) {
  wrapper = mount(LyricsViewer, {
    attachTo: document.body,
    props: { lrcLyrics: LRC, position: 0, ...props },
  });
  await flushPromises();
  // 3.5 s plus the half second highlight lead puts "two" (index 1) on.
  await wrapper.setProps({ position: 3.5 });
  await flushPromises();
  return wrapper;
}

const content = () =>
  wrapper!.find<HTMLElement>(".synced-content").element.style;
const container = () => wrapper!.find(".synced-container").element;
const backButton = () => wrapper!.find("button");

async function scrollWheel(deltaY: number) {
  const event = new WheelEvent("wheel", {
    deltaY,
    bubbles: true,
    cancelable: true,
  });
  container().dispatchEvent(event);
  await flushPromises();
  return event;
}

beforeEach(() => {
  stubLayout("offsetTop", (el) =>
    isLine(el) && el.parentElement
      ? Array.prototype.indexOf.call(el.parentElement.children, el) *
        LINE_HEIGHT
      : 0,
  );
  stubLayout("offsetHeight", (el) => (isLine(el) ? LINE_HEIGHT : 0));
  stubLayout("clientHeight", (el) =>
    el.classList.contains("synced-container") ? VIEW_HEIGHT : 0,
  );
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  restoreLayout.splice(0).forEach((restore) => restore());
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe("LyricsViewer manual scroll", () => {
  it("follows playback without a back button by default", async () => {
    await mountPlaying({ allowManualScroll: true });

    expect(content().transform).toBe("translateY(65px)");
    expect(backButton().exists()).toBe(false);
    expect(wrapper!.findAll(".lyrics-line--hidden")).toHaveLength(2);
  });

  it("scrolls with the wheel and shows every line", async () => {
    await mountPlaying({ allowManualScroll: true });

    const event = await scrollWheel(100);

    expect(event.defaultPrevented).toBe(true);
    expect(content().transform).toBe("translateY(-35px)");
    expect(content().transition).toBe("none");
    expect(wrapper!.findAll(".lyrics-line--hidden")).toHaveLength(0);
    expect(wrapper!.findAll(".lyrics-line--far")).toHaveLength(0);
    expect(wrapper!.find(".lyrics-line.active").text()).toBe("two");
    expect(backButton().text()).toBe("lyrics_back_to_current");
  });

  it("stops with the last line on the anchor", async () => {
    await mountPlaying({ allowManualScroll: true });

    await scrollWheel(100000);

    expect(content().transform).toBe(`translateY(${115 - 5 * LINE_HEIGHT}px)`);
  });

  it("goes back to the current line from the button", async () => {
    await mountPlaying({ allowManualScroll: true });
    await scrollWheel(100);

    await backButton().trigger("click");

    expect(content().transform).toBe("translateY(65px)");
    expect(content().transition).toBe("");
    expect(backButton().exists()).toBe(false);
  });

  it("goes back to the current line on its own", async () => {
    useFakeTimeouts();
    await mountPlaying({ allowManualScroll: true });
    await scrollWheel(100);
    expect(backButton().exists()).toBe(true);

    vi.advanceTimersByTime(MANUAL_SCROLL_RESUME_DELAY_MS);
    await flushPromises();

    expect(content().transform).toBe("translateY(65px)");
    expect(backButton().exists()).toBe(false);
  });

  it("keeps the view while sync is off", async () => {
    useFakeTimeouts();
    // Sync is turned off from the player while a line is already showing.
    await mountPlaying({ allowManualScroll: true });
    await wrapper!.setProps({ syncDisabled: true });
    await scrollWheel(100);

    vi.advanceTimersByTime(MANUAL_SCROLL_RESUME_DELAY_MS * 2);
    await flushPromises();

    expect(backButton().exists()).toBe(true);

    await wrapper!.setProps({ syncDisabled: false });
    await flushPromises();

    expect(backButton().exists()).toBe(false);
  });

  it("goes back to the current line on a new track", async () => {
    await mountPlaying({ allowManualScroll: true });
    await scrollWheel(100);
    expect(backButton().exists()).toBe(true);

    await wrapper!.setProps({ lrcLyrics: `${LRC}\n[00:13.00]seven` });
    await flushPromises();

    expect(backButton().exists()).toBe(false);
  });

  it("clears its timer when unmounted mid-scroll", async () => {
    useFakeTimeouts();
    await mountPlaying({ allowManualScroll: true });
    await scrollWheel(100);
    expect(vi.getTimerCount()).toBeGreaterThan(0);

    wrapper!.unmount();
    wrapper = undefined;

    expect(vi.getTimerCount()).toBe(0);
  });

  it("leaves the wheel alone unless enabled", async () => {
    await mountPlaying();

    const event = await scrollWheel(100);

    expect(event.defaultPrevented).toBe(false);
    expect(content().transform).toBe("translateY(65px)");
    expect(container().hasAttribute("data-no-panel-drag")).toBe(false);
    expect(container().classList.contains("touch-pan-x")).toBe(false);
  });

  it("claims vertical drags when enabled", async () => {
    await mountPlaying({ allowManualScroll: true });

    expect(container().hasAttribute("data-no-panel-drag")).toBe(true);
    expect(container().classList.contains("touch-pan-x")).toBe(true);
  });

  it("keeps plain lyrics in their own scroll area", async () => {
    wrapper = mount(LyricsViewer, {
      attachTo: document.body,
      props: { lyrics: "one\ntwo\nthree", allowManualScroll: true },
    });
    await flushPromises();

    expect(wrapper.find(".synced-container").exists()).toBe(false);
    expect(wrapper.find(".static-lyrics").exists()).toBe(true);
    expect(backButton().exists()).toBe(false);
  });
});

describe("LyricsViewer seek", () => {
  const line = (text: string) =>
    wrapper!.findAll(".lyrics-line").find((el) => el.text() === text)!;

  it("asks for the time of the line that was clicked", async () => {
    await mountPlaying({ allowSeek: true });

    await line("four").trigger("click");

    expect(wrapper!.emitted("seek")).toEqual([[7]]);
  });

  it("takes the lyrics offset back out", async () => {
    await mountPlaying({ allowSeek: true, offset: 2 });

    await line("four").trigger("click");
    await line("one").trigger("click");

    expect(wrapper!.emitted("seek")).toEqual([[5], [0]]);
  });

  it("follows playback again after a click", async () => {
    await mountPlaying({ allowManualScroll: true, allowSeek: true });
    await scrollWheel(100);
    expect(backButton().exists()).toBe(true);

    await line("five").trigger("click");

    expect(wrapper!.emitted("seek")).toEqual([[9]]);
    expect(backButton().exists()).toBe(false);
  });

  it("ignores clicks unless enabled", async () => {
    await mountPlaying();

    await line("four").trigger("click");

    expect(wrapper!.emitted("seek")).toBeUndefined();
    expect(wrapper!.findAll(".lyrics-line--seekable")).toHaveLength(0);
  });
});
