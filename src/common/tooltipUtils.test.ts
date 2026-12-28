import { describe, expect, it, mock } from 'bun:test';

import { TOUCH_TARGET_SIZE } from './touchUtils';
import {
  HOVER_TOOLTIP_MARGIN,
  HOVER_TOOLTIP_OFFSET,
  HOVERED_TOOLTIP_WEIGHT,
  type HoverTooltip,
  hoverTooltipBox,
  isHoverTooltipShown,
  layOutTooltips,
  placeTooltip,
  removeTooltip,
  TOOLTIP_GAP,
  type TooltipBox
} from './tooltipUtils';

// Some helpers.

const box = (top: number, height: number, options: Partial<TooltipBox> = {}): TooltipBox => {
  // Return a tooltip that is 100 pixels wide, at the left of our window, anchored at its vertical centre, and that may
  // go anywhere vertically, unless otherwise specified.

  return {
    left: 0,
    width: 100,
    top,
    height,
    anchor: top + 0.5 * height,
    minTop: Number.NEGATIVE_INFINITY,
    maxTop: Number.POSITIVE_INFINITY,
    preferredMinTop: Number.NEGATIVE_INFINITY,
    preferredMaxTop: Number.POSITIVE_INFINITY,
    weight: 1,
    ...options
  };
};

const microtasks = (): Promise<void> => {
  // Wait for the microtasks that have been queued so far (and those that they queue) to have run.

  return new Promise<void>((resolve: () => void) => {
    setTimeout(resolve, 0);
  });
};

// layOutTooltips().

describe('layOutTooltips()', () => {
  it('leaves tooltips that do not overlap where they would like to be', () => {
    expect(layOutTooltips([], 4)).toEqual([]);
    expect(layOutTooltips([box(100, 50)], 4)).toEqual([100]);
    expect(layOutTooltips([box(100, 50), box(154, 50)], 4)).toEqual([100, 154]);
    expect(layOutTooltips([box(154, 50), box(100, 50)], 4)).toEqual([154, 100]);
  });

  it('leaves tooltips that do not overlap horizontally where they would like to be', () => {
    expect(layOutTooltips([box(100, 50), box(100, 50, { left: 100 })], 4)).toEqual([100, 100]);
  });

  it('moves tooltips that overlap apart, around where they would like to be on average', () => {
    expect(layOutTooltips([box(100, 50), box(100, 50)], 4)).toEqual([73, 127]);
    expect(layOutTooltips([box(120, 50), box(100, 50)], 4)).toEqual([137, 83]);
    expect(layOutTooltips([box(100, 50), box(110, 50), box(120, 50)], 0)).toEqual([60, 110, 160]);
  });

  it('moves tooltips that overlap horizontally, even if only through other tooltips', () => {
    expect(layOutTooltips([box(100, 50), box(100, 50, { left: 90 }), box(100, 50, { left: 180 })], 0)).toEqual([
      50, 100, 150
    ]);
  });

  it('keeps tooltips that overlap different tooltips apart separately', () => {
    expect(
      layOutTooltips([box(100, 50), box(100, 50), box(100, 50, { left: 200 }), box(100, 50, { left: 200 })], 0)
    ).toEqual([75, 125, 75, 125]);
  });

  it('merges tooltips that overlap once moved', () => {
    // Note: our first two tooltips get moved apart, after which the second one overlaps the third one, so all three of
    //       them get moved apart.

    expect(layOutTooltips([box(100, 50), box(100, 50), box(160, 50)], 0)).toEqual([70, 120, 170]);
  });

  it('keeps tooltips within their preferred smallest and largest top edges', () => {
    expect(layOutTooltips([box(100, 50, { preferredMinTop: 90 }), box(100, 50)], 0)).toEqual([90, 140]);
    expect(layOutTooltips([box(100, 50), box(100, 50, { preferredMaxTop: 110 })], 0)).toEqual([60, 110]);
  });

  it('keeps tooltips within their smallest and largest top edges if they cannot be within their preferred ones', () => {
    expect(
      layOutTooltips(
        [box(100, 50, { minTop: 80, preferredMinTop: 100 }), box(100, 50, { maxTop: 200, preferredMaxTop: 100 })],
        0
      )
    ).toEqual([80, 130]);
  });

  it('compromises if tooltips cannot all be within their smallest and largest top edges', () => {
    expect(layOutTooltips([box(100, 50, { minTop: 100 }), box(100, 50, { maxTop: 100 })], 0)).toEqual([100, 100]);
  });

  it('stacks tooltips in the order of their anchor, wherever they would like to be', () => {
    expect(layOutTooltips([box(100, 50, { anchor: 200 }), box(100, 50, { anchor: 100 })], 4)).toEqual([127, 73]);
    expect(layOutTooltips([box(100, 50, { anchor: 100 }), box(100, 50, { anchor: 100 })], 4)).toEqual([73, 127]);
  });

  it('stacks tooltips with the same anchor (to within half a pixel) from left to right', () => {
    // Note: our tooltips overlap horizontally, but the one on the left is given last, and its anchor is slightly lower
    //       (e.g. due to a rounding error), yet it is still stacked first.

    expect(layOutTooltips([box(100, 50, { left: 50, anchor: 100 }), box(100, 50, { anchor: 100.000001 })], 4)).toEqual([
      127, 73
    ]);
    expect(layOutTooltips([box(100, 50, { left: 50, anchor: 100.6 }), box(100, 50, { anchor: 100.4 })], 4)).toEqual([
      127, 73
    ]);

    // Our tooltips are not stacked from left to right if their anchors are more than half a pixel apart, though, and
    // anchors are compared to the first anchor of their group, so that a series of close anchors doesn't end up in a
    // single group.

    expect(layOutTooltips([box(100, 50, { left: 50, anchor: 100 }), box(100, 50, { anchor: 100.6 })], 4)).toEqual([
      73, 127
    ]);
    expect(
      layOutTooltips(
        [
          box(100, 50, { left: 100, anchor: 100 }),
          box(100, 50, { left: 50, anchor: 100.4 }),
          box(100, 50, { anchor: 100.8 })
        ],
        0
      )
    ).toEqual([100, 50, 150]);
  });

  it('places tooltips at whole pixels, while keeping them fully visible', () => {
    expect(layOutTooltips([box(100.4, 50), box(100.4, 50)], 3)).toEqual([74, 127]);
    expect(layOutTooltips([box(100.6, 50)], 0)).toEqual([101]);
    expect(layOutTooltips([box(100.6, 50, { maxTop: 100.7 })], 0)).toEqual([100]);
    expect(layOutTooltips([box(3.6, 50, { minTop: 3.5 })], 0)).toEqual([4]);
  });

  it('moves tooltips around a tooltip with a larger weight', () => {
    expect(layOutTooltips([box(100, 50), box(100, 50, { weight: 1000 })], 0)).toEqual([50, 100]);
    expect(layOutTooltips([box(100, 50, { weight: 1000 }), box(100, 50)], 0)).toEqual([100, 150]);
  });

  it('moves a tooltip with a larger weight if there is not enough room for the tooltips above it', () => {
    // Note: our window is 800 pixels tall, with a margin of 4 pixels. Our first tooltip (e.g. that of a plot that is
    //       mostly scrolled out of view) would like to be at the top of our window, while our second tooltip (e.g. that
    //       of the plot below it, which is hovered) would like to be just below it, but there is not enough room for
    //       our first tooltip above our second one, so our second tooltip moves down, so that our first tooltip can
    //       still be above it.

    const LIMITS = { minTop: 4, maxTop: 646, preferredMinTop: 4, preferredMaxTop: 646 };

    expect(
      layOutTooltips(
        [box(4, 130, { ...LIMITS, anchor: 10 }), box(70, 140, { ...LIMITS, anchor: 140, weight: 1000 })],
        4
      )
    ).toEqual([4, 138]);
  });

  it('keeps tooltips fully visible, even if they then overlap other tooltips', () => {
    const LIMITS = { minTop: 4, maxTop: 296, preferredMinTop: 4, preferredMaxTop: 296 };

    expect(layOutTooltips([box(100, 500, LIMITS), box(100, 500, LIMITS)], 0)).toEqual([4, 296]);
  });

  it('keeps visible at least the top of tooltips that are too tall to be fully visible', () => {
    expect(layOutTooltips([box(-100, 900, { minTop: 4, maxTop: -104 })], 0)).toEqual([4]);
  });
});

describe('placeTooltip() and removeTooltip()', () => {
  it('lays out the tooltips that are placed, once, in a microtask', async () => {
    const FIRST_KEY = {};
    const SECOND_KEY = {};

    const firstMove = mock((_top: number) => {});
    const secondMove = mock((_top: number) => {});

    placeTooltip(FIRST_KEY, box(100, 50), firstMove);
    placeTooltip(SECOND_KEY, box(100, 50), secondMove);

    expect(firstMove).not.toHaveBeenCalled();
    expect(secondMove).not.toHaveBeenCalled();

    await microtasks();

    expect(firstMove.mock.calls).toEqual([[100 - 25 - 0.5 * TOOLTIP_GAP]]);
    expect(secondMove.mock.calls).toEqual([[100 + 25 + 0.5 * TOOLTIP_GAP]]);

    // Removing a tooltip lays out the others again, so that they can go back to where they would like to be.

    removeTooltip(FIRST_KEY);

    await microtasks();

    expect(firstMove).toHaveBeenCalledTimes(1);
    expect(secondMove.mock.calls.at(-1)).toEqual([100]);

    // Removing a tooltip that is not placed doesn't lay out the others again.

    removeTooltip(FIRST_KEY);

    await microtasks();

    expect(secondMove).toHaveBeenCalledTimes(2);

    removeTooltip(SECOND_KEY);

    await microtasks();

    expect(secondMove).toHaveBeenCalledTimes(2);
  });

  it('uses a copy of the given tooltip', async () => {
    const KEY = {};

    const tooltip = box(100, 50);
    const move = mock((_top: number) => {});

    placeTooltip(KEY, tooltip, move);

    tooltip.top = 200;

    await microtasks();

    expect(move.mock.calls).toEqual([[100]]);

    removeTooltip(KEY);
  });
});

// isHoverTooltipShown().

describe('isHoverTooltipShown()', () => {
  const BOUNDS = { left: 100, top: 200, right: 300, bottom: 400 };

  it('shows the hover tooltip of a plot that is hovered', () => {
    expect(isHoverTooltipShown(true, undefined, [])).toBe(true);
  });

  it('hides the hover tooltip of a plot that is not hovered and not visible', () => {
    expect(isHoverTooltipShown(false, undefined, [{ x: 200, y: 300 }])).toBe(false);
  });

  it('shows the hover tooltip of a plot that is not hovered if some of its points are visible', () => {
    expect(isHoverTooltipShown(false, BOUNDS, [])).toBe(false);
    expect(isHoverTooltipShown(false, BOUNDS, [{ x: 99, y: 300 }])).toBe(false);
    expect(isHoverTooltipShown(false, BOUNDS, [{ x: 301, y: 300 }])).toBe(false);
    expect(isHoverTooltipShown(false, BOUNDS, [{ x: 200, y: 199 }])).toBe(false);
    expect(isHoverTooltipShown(false, BOUNDS, [{ x: 200, y: 401 }])).toBe(false);
    expect(
      isHoverTooltipShown(false, BOUNDS, [
        { x: 200, y: 401 },
        { x: 200, y: 300 }
      ])
    ).toBe(true);
    expect(isHoverTooltipShown(false, BOUNDS, [{ x: 100, y: 200 }])).toBe(true);
    expect(isHoverTooltipShown(false, BOUNDS, [{ x: 300, y: 400 }])).toBe(true);
  });
});

// hoverTooltipBox().

describe('hoverTooltipBox()', () => {
  const tooltip = (options: Partial<HoverTooltip> = {}): HoverTooltip => {
    // Return a hover tooltip that is 200 pixels wide and 100 pixels tall, about a point of a plot that is hovered by a
    // mouse pointer, in a window that is 1000 pixels wide and 800 pixels tall, unless otherwise specified.

    return {
      x: 100,
      y: 300,
      width: 200,
      height: 100,
      hovered: true,
      aboveFinger: false,
      bounds: undefined,
      windowWidth: 1000,
      windowHeight: 800,
      ...options
    };
  };
  const WINDOW_LIMITS = {
    minTop: HOVER_TOOLTIP_MARGIN,
    maxTop: 800 - 100 - HOVER_TOOLTIP_MARGIN,
    preferredMinTop: HOVER_TOOLTIP_MARGIN,
    preferredMaxTop: 800 - 100 - HOVER_TOOLTIP_MARGIN
  };

  it('places a hover tooltip to the right of what it is about, vertically centred on it', () => {
    expect(hoverTooltipBox(tooltip())).toEqual({
      left: 100 + HOVER_TOOLTIP_OFFSET,
      width: 200,
      top: 250,
      height: 100,
      anchor: 300,
      ...WINDOW_LIMITS,
      weight: HOVERED_TOOLTIP_WEIGHT
    });
  });

  it('gives a smaller weight to the hover tooltip of a plot that is not hovered', () => {
    expect(hoverTooltipBox(tooltip({ hovered: false })).weight).toBe(1);
  });

  it('places a hover tooltip to the left of what it is about if there is not enough room to its right', () => {
    const X = 1000 - HOVER_TOOLTIP_MARGIN - 200 - HOVER_TOOLTIP_OFFSET;

    expect(hoverTooltipBox(tooltip({ x: X })).left).toBe(X + HOVER_TOOLTIP_OFFSET);
    expect(hoverTooltipBox(tooltip({ x: X + 1 })).left).toBe(X + 1 - HOVER_TOOLTIP_OFFSET - 200);
    expect(hoverTooltipBox(tooltip({ x: 150, windowWidth: 300 })).left).toBe(HOVER_TOOLTIP_MARGIN);
  });

  it('keeps a hover tooltip within our window', () => {
    expect(hoverTooltipBox(tooltip({ y: 20 })).top).toBe(HOVER_TOOLTIP_MARGIN);
    expect(hoverTooltipBox(tooltip({ y: 790 })).top).toBe(800 - 100 - HOVER_TOOLTIP_MARGIN);

    // Our window is what we are given, e.g. the part of our viewport that is not covered by its scrollbars.

    expect(hoverTooltipBox(tooltip({ y: 790, windowHeight: 785 }))).toMatchObject({
      top: 785 - 100 - HOVER_TOOLTIP_MARGIN,
      maxTop: 785 - 100 - HOVER_TOOLTIP_MARGIN,
      preferredMaxTop: 785 - 100 - HOVER_TOOLTIP_MARGIN
    });
  });

  it('keeps the top of a hover tooltip that is too tall for our window visible', () => {
    expect(hoverTooltipBox(tooltip({ height: 900 }))).toMatchObject({
      top: HOVER_TOOLTIP_MARGIN,
      minTop: HOVER_TOOLTIP_MARGIN,
      maxTop: 800 - 900 - HOVER_TOOLTIP_MARGIN,
      preferredMinTop: HOVER_TOOLTIP_MARGIN,
      preferredMaxTop: HOVER_TOOLTIP_MARGIN
    });
  });

  it('keeps a hover tooltip and what it is about within its bounds', () => {
    const BOUNDS = { left: 0, top: 200, right: 500, bottom: 400 };
    const LIMITS = {
      minTop: WINDOW_LIMITS.minTop,
      maxTop: WINDOW_LIMITS.maxTop,
      preferredMinTop: 200,
      preferredMaxTop: 300
    };

    expect(hoverTooltipBox(tooltip({ y: 210, bounds: BOUNDS }))).toMatchObject({ top: 200, anchor: 210, ...LIMITS });
    expect(hoverTooltipBox(tooltip({ y: 150, bounds: BOUNDS }))).toMatchObject({ top: 200, anchor: 200, ...LIMITS });
    expect(hoverTooltipBox(tooltip({ y: 500, bounds: BOUNDS }))).toMatchObject({ top: 300, anchor: 400, ...LIMITS });
  });

  it('vertically centres a hover tooltip on its bounds if they are not tall enough for it', () => {
    expect(hoverTooltipBox(tooltip({ bounds: { left: 0, top: 200, right: 500, bottom: 250 } }))).toMatchObject({
      top: 175,
      anchor: 250,
      ...WINDOW_LIMITS
    });
  });

  it('prefers a hover tooltip to stay where it is if its bounds are not within our window', () => {
    // Note: our hover tooltip fits in its bounds, but only partly within our window (because of its margin).

    expect(hoverTooltipBox(tooltip({ y: 50, bounds: { left: 0, top: 0, right: 500, bottom: 102 } }))).toMatchObject({
      top: HOVER_TOOLTIP_MARGIN,
      anchor: 50,
      minTop: WINDOW_LIMITS.minTop,
      maxTop: WINDOW_LIMITS.maxTop,
      preferredMinTop: HOVER_TOOLTIP_MARGIN,
      preferredMaxTop: HOVER_TOOLTIP_MARGIN
    });
  });

  it('places a hover tooltip above a finger, horizontally centred on it, if there is enough room for it', () => {
    const Y = HOVER_TOOLTIP_MARGIN + 100 + TOUCH_TARGET_SIZE;

    expect(hoverTooltipBox(tooltip({ x: 500, y: Y, aboveFinger: true }))).toEqual({
      left: 400,
      width: 200,
      top: HOVER_TOOLTIP_MARGIN,
      height: 100,
      anchor: Y,
      minTop: HOVER_TOOLTIP_MARGIN,
      maxTop: HOVER_TOOLTIP_MARGIN,
      preferredMinTop: HOVER_TOOLTIP_MARGIN,
      preferredMaxTop: HOVER_TOOLTIP_MARGIN,
      weight: HOVERED_TOOLTIP_WEIGHT
    });
    expect(hoverTooltipBox(tooltip({ x: 50, y: Y, aboveFinger: true })).left).toBe(HOVER_TOOLTIP_MARGIN);
    expect(hoverTooltipBox(tooltip({ x: 950, y: Y, aboveFinger: true })).left).toBe(1000 - 200 - HOVER_TOOLTIP_MARGIN);

    // There is not enough room above our finger, so our hover tooltip is placed as if hovered by a mouse pointer.

    expect(hoverTooltipBox(tooltip({ x: 500, y: Y - 1, aboveFinger: true }))).toMatchObject({
      left: 500 + HOVER_TOOLTIP_OFFSET,
      top: Y - 1 - 50
    });
  });
});
