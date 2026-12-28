// Some utilities to stop the hover tooltips of our plots from overlapping one another, as much as possible, e.g. when
// several plots are hovered at once since their X axes are synchronised (see the xAxisSync prop of PlotWidget.vue) and
// their hover tooltips end up next to each other. Like Plotly (which does the same with its hover labels), we move
// tooltips up or down, rather than left or right, so that a tooltip stays next to what it is about.
// Note #1: a tooltip that is shown must be fully visible, as much as possible, so not overlapping other tooltips
//          matters less than being fully visible (e.g. within our window). In between, a tooltip may prefer to be
//          somewhere (e.g. within the visible part of its plot), which it may leave if it can't otherwise avoid other
//          tooltips.
// Note #2: tooltips that overlap one another get stacked in the order of what they are about (see TooltipBox.anchor),
//          e.g. the tooltip of a plot that is above another plot is always above the tooltip of that other plot. If
//          what they are about is at the same height (to within half a pixel, e.g. two plots next to one another that
//          are hovered at the same relative height), then they get stacked from left to right, so that their order
//          doesn't depend on, e.g. which of those plots is hovered.
// Note #3: tooltips get placed at whole pixels, so that their contents are crisp.

import type { ClientBounds } from './common';
import { TOUCH_TARGET_SIZE } from './touchUtils';

/** A tooltip to place, in client coordinates (i.e. CSS pixels). */

export interface TooltipBox {
  /** The left edge of the tooltip, which doesn't change. */

  left: number;

  /** The width of the tooltip. */

  width: number;

  /** Where the tooltip would like its top edge to be. */

  top: number;

  /** The height of the tooltip. */

  height: number;

  /**
   * Where what the tooltip is about is, vertically (e.g. the mouse pointer or, in a plot that is not hovered, the
   * corresponding point of its plotting area), which determines the order in which tooltips get stacked.
   */

  anchor: number;

  /**
   * The smallest top edge that the tooltip may have for it to be fully visible (e.g. so that it stays within its
   * window). If it is larger than `maxTop` (i.e. the tooltip is too tall to be fully visible), then it wins, so that at
   * least the top of the tooltip is visible.
   */

  minTop: number;

  /** The largest top edge that the tooltip may have for it to be fully visible (see `minTop`). */

  maxTop: number;

  /**
   * The smallest top edge that the tooltip would like to have (e.g. so that it stays within the visible part of its
   * plot), between `minTop` and `maxTop`.
   */

  preferredMinTop: number;

  /** The largest top edge that the tooltip would like to have (see `preferredMinTop`). */

  preferredMaxTop: number;

  /**
   * How much the tooltip wants to stay where it would like to be, compared to the tooltips that it overlaps (e.g. the
   * tooltip of the plot that is hovered, which follows the mouse pointer, would have a much larger weight than the
   * others, so that they move rather than it, unless there isn't enough room for them).
   */

  weight: number;
}

interface Cluster {
  indices: number[]; // The indices of our tooltips, from top to bottom.
  offsets: number[]; // The distance between the top edge of our cluster and that of each of our tooltips.
  height: number;
  top: number;
}

const ANCHOR_TOLERANCE = 0.5; // How far apart two anchors may be and still be considered the same (see Note #2 above).

const overlapHorizontally = (box: TooltipBox, otherBox: TooltipBox): boolean => {
  return box.left < otherBox.left + otherBox.width && otherBox.left < box.left + box.width;
};

const clusterTop = (boxes: TooltipBox[], cluster: Cluster): number => {
  // Return the top edge of the given cluster, i.e. where its tooltips would like to be, on (weighted) average, while
  // keeping each of them between its preferred smallest and largest top edges or, if that is not possible, between its
  // smallest and largest top edges. If that is not possible either, then we compromise (see layOutTooltips()).

  let sum = 0;
  let weights = 0;
  let preferredMinTop = Number.NEGATIVE_INFINITY;
  let preferredMaxTop = Number.POSITIVE_INFINITY;
  let minTop = Number.NEGATIVE_INFINITY;
  let maxTop = Number.POSITIVE_INFINITY;

  for (let i = 0; i < cluster.indices.length; ++i) {
    const box = boxes[cluster.indices[i] as number] as TooltipBox;
    const offset = cluster.offsets[i] as number;

    sum += box.weight * (box.top - offset);
    weights += box.weight;
    preferredMinTop = Math.max(preferredMinTop, box.preferredMinTop - offset);
    preferredMaxTop = Math.min(preferredMaxTop, box.preferredMaxTop - offset);
    minTop = Math.max(minTop, box.minTop - offset);
    maxTop = Math.min(maxTop, box.maxTop - offset);
  }

  const top = sum / weights;

  if (preferredMinTop <= preferredMaxTop) {
    return Math.min(Math.max(top, preferredMinTop), preferredMaxTop);
  }

  return minTop <= maxTop ? Math.min(Math.max(top, minTop), maxTop) : 0.5 * (minTop + maxTop);
};

const layOutColumn = (boxes: TooltipBox[], indices: number[], gap: number, res: number[]): void => {
  // Lay out the given tooltips, which form a column (i.e. which overlap one another horizontally, at least in part), by
  // going through them from top to bottom (i.e. in the order of their anchor, see Note #2 above) and adding each of
  // them as a cluster of its own, which we merge with the cluster above it for as long as they overlap (or are closer
  // than the given gap).
  // Note: anchors that should be the same may have been computed differently (e.g. from the mouse pointer in a plot and
  //       from where it is in another plot) and therefore differ by a rounding error, so we consider anchors that are
  //       within ANCHOR_TOLERANCE of the first anchor of a group of anchors to be the same. (We don't just round our
  //       anchors since the mouse pointer may be halfway between two pixels, e.g. on a high-DPI screen, in which case a
  //       rounding error could still result in two different rounded anchors.)

  const sortedIndices = [...indices].sort((index: number, otherIndex: number) => {
    return (boxes[index] as TooltipBox).anchor - (boxes[otherIndex] as TooltipBox).anchor || index - otherIndex;
  });
  const anchorRanks = new Map<number, number>();
  let anchorRank = -1;
  let rankAnchor = Number.NEGATIVE_INFINITY;

  for (const index of sortedIndices) {
    const anchor = (boxes[index] as TooltipBox).anchor;

    if (anchor - rankAnchor > ANCHOR_TOLERANCE) {
      ++anchorRank;

      rankAnchor = anchor;
    }

    anchorRanks.set(index, anchorRank);
  }

  sortedIndices.sort((index: number, otherIndex: number) => {
    return (
      (anchorRanks.get(index) as number) - (anchorRanks.get(otherIndex) as number) ||
      (boxes[index] as TooltipBox).left - (boxes[otherIndex] as TooltipBox).left ||
      index - otherIndex
    );
  });
  const clusters: Cluster[] = [];

  for (const index of sortedIndices) {
    let cluster: Cluster = {
      indices: [index],
      offsets: [0],
      height: (boxes[index] as TooltipBox).height,
      top: 0
    };

    cluster.top = clusterTop(boxes, cluster);

    for (;;) {
      const previousCluster = clusters.at(-1);

      if (!previousCluster || previousCluster.top + previousCluster.height + gap <= cluster.top) {
        break;
      }

      clusters.pop();

      const offset = previousCluster.height + gap;

      cluster = {
        indices: [...previousCluster.indices, ...cluster.indices],
        offsets: [
          ...previousCluster.offsets,
          ...cluster.offsets.map((clusterOffset: number) => offset + clusterOffset)
        ],
        height: offset + cluster.height,
        top: 0
      };

      cluster.top = clusterTop(boxes, cluster);
    }

    clusters.push(cluster);
  }

  for (const cluster of clusters) {
    cluster.indices.forEach((index: number, i: number) => {
      res[index] = cluster.top + (cluster.offsets[i] as number);
    });
  }
};

/**
 * Return the top edge of each of the given tooltips, so that those that overlap one another horizontally, at least in
 * part, are stacked in the order of their anchor and vertically at least the given gap apart, while staying as close as
 * possible to where they would like to be. A tooltip that doesn't overlap any other tooltip horizontally stays where it
 * would like to be. Either way, a tooltip is kept fully visible (i.e. between its smallest and largest top edges), even
 * if it means that it overlaps other tooltips, and its top edge is a whole number of pixels.
 */

export const layOutTooltips = (boxes: TooltipBox[], gap: number): number[] => {
  // Group our tooltips into columns, i.e. into groups of tooltips that overlap one another horizontally (directly or
  // through other tooltips), and lay out each column.

  const res = boxes.map((box: TooltipBox) => box.top);
  const columns = new Map<number, number[]>();
  const column = boxes.map((_box: TooltipBox, index: number) => index);
  const root = (index: number): number => {
    while (column[index] !== index) {
      index = column[index] as number;
    }

    return index;
  };

  for (let i = 0; i < boxes.length; ++i) {
    for (let j = i + 1; j < boxes.length; ++j) {
      if (overlapHorizontally(boxes[i] as TooltipBox, boxes[j] as TooltipBox)) {
        column[root(j)] = root(i);
      }
    }
  }

  boxes.forEach((_box: TooltipBox, index: number) => {
    const columnRoot = root(index);

    columns.set(columnRoot, [...(columns.get(columnRoot) ?? []), index]);
  });

  for (const indices of columns.values()) {
    if (indices.length > 1) {
      layOutColumn(boxes, indices, gap, res);
    }
  }

  // Place our tooltips at whole pixels (see Note #3 above) and make sure that they are fully visible or, if they are
  // too tall for that, that at least their top is visible.

  return res.map((top: number, index: number) => {
    const box = boxes[index] as TooltipBox;

    return Math.max(Math.min(Math.round(top), Math.floor(box.maxTop)), Math.ceil(box.minTop));
  });
};

// Our tooltips that are shown, i.e. where each of them would like to be and how to move it to where it should be. They
// all get laid out again whenever one of them gets placed or removed, coalescing multiple requests into a single
// microtask, so that, e.g. the tooltips of all the plots that get hovered at once get laid out together.
// Note #1: a tooltip is identified by a key (e.g. an object that is specific to the plot that shows it).
// Note #2: tooltips only get moved once they have all been placed, so a tooltip that gets placed may be measured (e.g.
//          using getBoundingClientRect()) without the browser having to lay out the page again because another tooltip
//          has just been moved. So, a tooltip should only get positioned when it gets moved.

export const TOOLTIP_GAP = 4; // The minimum vertical distance between two tooltips that overlap horizontally.

interface PlacedTooltip {
  box: TooltipBox;
  move: (top: number) => void;
}

const placedTooltips = new Map<object, PlacedTooltip>();
let layoutPending = false;

const layOutPlacedTooltips = (): void => {
  if (layoutPending) {
    return;
  }

  layoutPending = true;

  queueMicrotask(() => {
    layoutPending = false;

    const tooltips = [...placedTooltips.values()];
    const tops = layOutTooltips(
      tooltips.map((tooltip: PlacedTooltip) => tooltip.box),
      TOOLTIP_GAP
    );

    tooltips.forEach((tooltip: PlacedTooltip, index: number) => {
      tooltip.move(tops[index] as number);
    });
  });
};

/**
 * Place the tooltip with the given key where it would like to be (see `TooltipBox`), and lay out our tooltips again,
 * moving each of them to where it should be (using its `move()` method) so that they don't overlap one another (with at
 * least `TOOLTIP_GAP` between them).
 */

export const placeTooltip = (key: object, box: TooltipBox, move: (top: number) => void): void => {
  placedTooltips.set(key, { box: { ...box }, move });

  layOutPlacedTooltips();
};

/**
 * Remove the tooltip with the given key, if it is placed, and lay out our other tooltips again, so that they can go
 * back to where they would like to be.
 */

export const removeTooltip = (key: object): void => {
  if (placedTooltips.delete(key)) {
    layOutPlacedTooltips();
  }
};

// Some utilities to place the hover tooltip of a plot (see the hover functionality section of PlotWidget.vue), i.e. to
// determine whether it is shown and where it would like to be, before it gets laid out with the hover tooltips of the
// other plots that are shown (see placeTooltip()).
// Note #1: a plot that is not hovered itself, but which shows where another plot of its X axis synchronisation group is
//          hovered, only shows its hover tooltip if some of its highlighted points are within the visible part of its
//          plotting area, and keeps it within that visible part, as much as possible (see Note #3 of the hover
//          functionality section of PlotWidget.vue).
// Note #2: our window is the part of our viewport that is not covered by its scrollbars, if any (see
//          common.windowSize(), which common.visibleBounds() also uses), so that a hover tooltip doesn't end up under
//          one of those scrollbars.

export const HOVER_TOOLTIP_OFFSET = 16; // Distance between the mouse pointer and a hover tooltip.
export const HOVER_TOOLTIP_MARGIN = 4; // Minimum distance between a hover tooltip and the edges of our window.
export const HOVERED_TOOLTIP_WEIGHT = 1000; // How much more the hover tooltip of the hovered plot wants to stay put.

/** A point, in client coordinates (i.e. CSS pixels). */

export interface ClientPoint {
  x: number;
  y: number;
}

/**
 * Return whether a plot shows its hover tooltip, i.e. whether it is hovered itself or some of the given highlighted
 * points (e.g. those of the plot, when it shows where another plot is hovered) are within the given bounds (e.g. the
 * visible part of its plotting area, if any).
 */

export const isHoverTooltipShown = (
  hovered: boolean,
  bounds: ClientBounds | undefined,
  points: ClientPoint[]
): boolean => {
  return (
    hovered ||
    (bounds !== undefined &&
      points.some((point: ClientPoint) => {
        return point.x >= bounds.left && point.x <= bounds.right && point.y >= bounds.top && point.y <= bounds.bottom;
      }))
  );
};

/** A hover tooltip to place, in client coordinates (i.e. CSS pixels). */

export interface HoverTooltip {
  /** Where the hover tooltip is about, horizontally (e.g. the mouse pointer or the guide line of a plot). */

  x: number;

  /** Where the hover tooltip is about, vertically (e.g. the mouse pointer or its relative height in a plot). */

  y: number;

  /** The width of the hover tooltip. */

  width: number;

  /** The height of the hover tooltip. */

  height: number;

  /** Whether the plot of the hover tooltip is hovered itself (rather than another plot of its group). */

  hovered: boolean;

  /** Whether the plot is hovered by a finger (or a pen), in which case the hover tooltip goes above it, if possible. */

  aboveFinger: boolean;

  /** The visible part of the plotting area of the plot, if it is not hovered itself (see isHoverTooltipShown()). */

  bounds: ClientBounds | undefined;

  /** The width of our window (see Note #2 above). */

  windowWidth: number;

  /** The height of our window (see Note #2 above). */

  windowHeight: number;
}

/**
 * Return where the given hover tooltip would like to be and where it may go (see `TooltipBox` and `placeTooltip()`).
 */

export const hoverTooltipBox = (tooltip: HoverTooltip): TooltipBox => {
  // Determine what our hover tooltip is about, vertically, i.e. where it is anchored, keeping it within its bounds, if
  // any, so that the tooltips of plots that are partly scrolled out of view are still stacked in the order of their
  // plots (see Note #2 at the top of this file).

  const { x, width, height, bounds, windowWidth, windowHeight } = tooltip;
  const anchor = bounds ? Math.min(Math.max(tooltip.y, bounds.top), bounds.bottom) : tooltip.y;

  // Place our hover tooltip above a finger (or a pen), horizontally centred on it, so that it doesn't get hidden by it,
  // if there is enough room for it. Our hover tooltip may then be moved up, but not down, so that it still doesn't get
  // hidden by our finger.

  const aboveTop = anchor - TOUCH_TARGET_SIZE - height;

  if (tooltip.aboveFinger && aboveTop >= HOVER_TOOLTIP_MARGIN) {
    return {
      left: Math.max(Math.min(x - 0.5 * width, windowWidth - width - HOVER_TOOLTIP_MARGIN), HOVER_TOOLTIP_MARGIN),
      width,
      top: aboveTop,
      height,
      anchor,
      minTop: HOVER_TOOLTIP_MARGIN,
      maxTop: aboveTop,
      preferredMinTop: HOVER_TOOLTIP_MARGIN,
      preferredMaxTop: aboveTop,
      weight: HOVERED_TOOLTIP_WEIGHT
    };
  }

  // Otherwise, place our hover tooltip to the right of what it is about or, if there isn't enough room for it, to its
  // left, and vertically centred on it, while keeping it within its bounds, if any (or vertically centred on them if
  // they are not tall enough for it), and within our window (or, if it is too tall for our window, with its top at the
  // top of our window). Our hover tooltip may then be moved up or down, preferably within its bounds, if it fits in
  // them, but always within our window.

  const rightLeft = x + HOVER_TOOLTIP_OFFSET;
  const left = rightLeft + width + HOVER_TOOLTIP_MARGIN <= windowWidth ? rightLeft : x - HOVER_TOOLTIP_OFFSET - width;
  const fitsInBounds = bounds !== undefined && height <= bounds.bottom - bounds.top;
  let top = anchor - 0.5 * height;

  if (bounds) {
    top = fitsInBounds
      ? Math.min(Math.max(top, bounds.top), bounds.bottom - height)
      : 0.5 * (bounds.top + bounds.bottom - height);
  }

  const MIN_TOP = HOVER_TOOLTIP_MARGIN;

  const maxTop = windowHeight - height - HOVER_TOOLTIP_MARGIN;

  top = Math.max(Math.min(top, maxTop), MIN_TOP);

  let preferredMinTop = MIN_TOP;
  let preferredMaxTop = maxTop;

  if (fitsInBounds) {
    preferredMinTop = Math.max(preferredMinTop, bounds.top);
    preferredMaxTop = Math.min(preferredMaxTop, bounds.bottom - height);
  }

  if (preferredMinTop > preferredMaxTop) {
    preferredMinTop = top;
    preferredMaxTop = top;
  }

  return {
    left: Math.max(left, HOVER_TOOLTIP_MARGIN),
    width,
    top,
    height,
    anchor,
    minTop: MIN_TOP,
    maxTop,
    preferredMinTop,
    preferredMaxTop,
    weight: tooltip.hovered ? HOVERED_TOOLTIP_WEIGHT : 1
  };
};
