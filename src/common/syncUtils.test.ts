import { afterEach, describe, expect, it } from 'bun:test';

import type { PlotGroup, PlotLegendPosition } from './common';
import type { Range } from './rangeUtils';
import {
  AxisSyncer,
  type AxisSyncerHandlers,
  type SyncAxis,
  type SyncAxisState,
  type SyncHover,
  sameRange
} from './syncUtils';

// Note: our groups are shared by all our tests (since they are module-level), so each test uses its own groups and all
//       our syncers leave their group once a test is done.

const syncers: AxisSyncer[] = [];

afterEach(() => {
  for (const syncer of syncers) {
    syncer.setGroup(undefined, { zoomRange: undefined, log: false });
  }

  syncers.length = 0;
});

interface TestSyncer {
  syncer: AxisSyncer;
  zooms: [Range | undefined, number][];
  logs: SyncAxisState[];
  hovers: (SyncHover | undefined)[];
  hoverTooltips: boolean[];
  legendPositions: PlotLegendPosition[];
  nbOfNaturalRangeChanges: () => number;
}

const LINEAR: SyncAxisState = { zoomRange: undefined, log: false };

const testSyncer = (
  group?: PlotGroup,
  state: SyncAxisState = LINEAR,
  axis: SyncAxis = 'x',
  onNaturalRangeChanged?: () => void
): TestSyncer => {
  // Return a syncer that keeps track of what it gets told about the other plots in its group, after having had it join
  // the given group, if any, with the given state.

  const zooms: [Range | undefined, number][] = [];
  const logs: SyncAxisState[] = [];
  const hovers: (SyncHover | undefined)[] = [];
  const hoverTooltips: boolean[] = [];
  const legendPositions: PlotLegendPosition[] = [];
  let nbOfNaturalRangeChanges = 0;
  const handlers: AxisSyncerHandlers = {
    onZoom: (zoomRange: Range | undefined, duration: number) => {
      zooms.push([zoomRange, duration]);
    },
    onLog: (state: SyncAxisState) => {
      logs.push(state);
    },
    onNaturalRangeChanged: () => {
      ++nbOfNaturalRangeChanges;

      onNaturalRangeChanged?.();
    },
    onHover: (hover: SyncHover | undefined) => {
      hovers.push(hover);
    },
    onHoverTooltip: (shown: boolean) => {
      hoverTooltips.push(shown);
    },
    onLegendPosition: (position: PlotLegendPosition) => {
      legendPositions.push(position);
    }
  };
  const syncer = new AxisSyncer(axis, handlers);

  syncers.push(syncer);

  syncer.setGroup(group, state);

  return {
    syncer,
    zooms,
    logs,
    hovers,
    hoverTooltips,
    legendPositions,
    nbOfNaturalRangeChanges: () => nbOfNaturalRangeChanges
  };
};

const sharingTestSyncer = (group?: PlotGroup, axis: SyncAxis = 'x'): TestSyncer => {
  // Return a syncer (see testSyncer()) that shares its legend position with the other plots in its group, which it
  // doesn't do by default.

  const plot = testSyncer(group, LINEAR, axis);

  plot.syncer.setLegendPositionShared(true);

  return plot;
};

// sameRange().

describe('sameRange()', () => {
  it('returns whether some ranges are the same', () => {
    expect(sameRange([1, 2], [1, 2])).toBe(true);
    expect(sameRange([1, 2], [3, 2])).toBe(false);
    expect(sameRange([1, 2], [1, 3])).toBe(false);
  });

  it('returns that no range is only the same as no range', () => {
    expect(sameRange(undefined, undefined)).toBe(true);
    expect(sameRange([1, 2], undefined)).toBe(false);
    expect(sameRange(undefined, [1, 2])).toBe(false);
  });
});

// AxisSyncer.

describe('AxisSyncer', () => {
  it('does nothing but return its natural range if it is not in a group', () => {
    const plot = sharingTestSyncer();

    expect(plot.syncer.isInGroup()).toBe(false);

    plot.syncer.setZoom([1, 2], 100);
    plot.syncer.setLog({ zoomRange: undefined, log: true });
    plot.syncer.setHover({ x: 5, yFraction: 0.25 });
    plot.syncer.setHoverTooltip(false);
    plot.syncer.setLegendPosition('top');

    expect(plot.hoverTooltips).toEqual([]);
    expect(plot.legendPositions).toEqual([]);
    expect(plot.syncer.groupLegendPosition('left')).toBe('left');
    expect(plot.syncer.naturalRange([3, 4])).toEqual([3, 4]);
    expect(plot.syncer.naturalRange(undefined)).toBeUndefined();
  });

  it('gives its state to a new group and gets the state of an existing group', () => {
    const group = Symbol('group');
    const plot1 = new AxisSyncer('x', { onZoom: () => {}, onLog: () => {}, onNaturalRangeChanged: () => {} });

    syncers.push(plot1);

    expect(plot1.setGroup(group, { zoomRange: [1, 2], log: true })).toBeUndefined();
    expect(plot1.isInGroup()).toBe(true);

    const plot2 = new AxisSyncer('x', { onZoom: () => {}, onLog: () => {}, onNaturalRangeChanged: () => {} });

    syncers.push(plot2);

    expect(plot2.setGroup(group, LINEAR)).toEqual({ zoomRange: [1, 2], log: true });
  });

  it('gives a copy of the state of its group', () => {
    const group = Symbol('group');
    const state: SyncAxisState = { zoomRange: [1, 2], log: false };

    testSyncer(group, state);

    (state.zoomRange as Range)[0] = 100;

    const plot2 = new AxisSyncer('x', { onZoom: () => {}, onLog: () => {}, onNaturalRangeChanged: () => {} });

    syncers.push(plot2);

    const groupState = plot2.setGroup(group, LINEAR) as SyncAxisState;

    expect(groupState).toEqual({ zoomRange: [1, 2], log: false });

    (groupState.zoomRange as Range)[0] = 100;

    const plot3 = new AxisSyncer('x', { onZoom: () => {}, onLog: () => {}, onNaturalRangeChanged: () => {} });

    syncers.push(plot3);

    expect(plot3.setGroup(group, LINEAR)).toEqual({ zoomRange: [1, 2], log: false });
  });

  it('does nothing if it is to join the group it is already in', () => {
    const group = Symbol('group');
    const plot = testSyncer(group, { zoomRange: [1, 2], log: false });

    expect(plot.syncer.setGroup(group, LINEAR)).toBeUndefined();
    expect(plot.syncer.isInGroup()).toBe(true);
  });

  it('tells the other plots in its group about a zoom', () => {
    const group = Symbol('group');
    const plot1 = testSyncer(group);
    const plot2 = testSyncer(group);
    const plot3 = testSyncer(group);

    plot1.syncer.setZoom([1, 2], 250);

    expect(plot1.zooms).toEqual([]);
    expect(plot2.zooms).toEqual([[[1, 2], 250]]);
    expect(plot3.zooms).toEqual([[[1, 2], 250]]);

    plot2.syncer.setZoom(undefined, 0);

    expect(plot1.zooms).toEqual([[undefined, 0]]);
    expect(plot2.zooms).toEqual([[[1, 2], 250]]);
    expect(plot3.zooms).toEqual([
      [[1, 2], 250],
      [undefined, 0]
    ]);
  });

  it('gives the latest zoom of its group to a plot that joins it', () => {
    const group = Symbol('group');
    const plot1 = testSyncer(group);

    plot1.syncer.setZoom([1, 2], 250);

    const plot2 = new AxisSyncer('x', { onZoom: () => {}, onLog: () => {}, onNaturalRangeChanged: () => {} });

    syncers.push(plot2);

    expect(plot2.setGroup(group, LINEAR)).toEqual({ zoomRange: [1, 2], log: false });
  });

  it('tells the other plots in its group about a change of scale', () => {
    const group = Symbol('group');
    const plot1 = testSyncer(group);
    const plot2 = testSyncer(group);

    plot1.syncer.setLog({ zoomRange: [0, 1], log: true });

    expect(plot1.logs).toEqual([]);
    expect(plot2.logs).toEqual([{ zoomRange: [0, 1], log: true }]);

    const plot3 = new AxisSyncer('x', { onZoom: () => {}, onLog: () => {}, onNaturalRangeChanged: () => {} });

    syncers.push(plot3);

    expect(plot3.setGroup(group, LINEAR)).toEqual({ zoomRange: [0, 1], log: true });
  });

  it('gives the union of the natural ranges of the plots in its group', () => {
    const group = Symbol('group');
    const plot1 = testSyncer(group);
    const plot2 = testSyncer(group);

    expect(plot1.syncer.naturalRange([0, 10])).toEqual([0, 10]);
    expect(plot2.syncer.naturalRange([5, 20])).toEqual([0, 20]);
    expect(plot1.syncer.naturalRange([-5, 10])).toEqual([-5, 20]);
  });

  it('only tells the other plots in its group when the natural range of its group changes', () => {
    const group = Symbol('group');
    const plot1 = testSyncer(group);
    const plot2 = testSyncer(group);

    plot1.syncer.naturalRange([0, 10]);

    expect(plot1.nbOfNaturalRangeChanges()).toBe(0);
    expect(plot2.nbOfNaturalRangeChanges()).toBe(1);

    // Our second plot has a natural range that is within that of our group, so it doesn't change it.

    plot2.syncer.naturalRange([2, 8]);

    expect(plot1.nbOfNaturalRangeChanges()).toBe(0);
    expect(plot2.nbOfNaturalRangeChanges()).toBe(1);

    // Our first plot gives the same natural range again.

    plot1.syncer.naturalRange([0, 10]);

    expect(plot1.nbOfNaturalRangeChanges()).toBe(0);
    expect(plot2.nbOfNaturalRangeChanges()).toBe(1);

    // Our second plot widens the natural range of our group.

    plot2.syncer.naturalRange([2, 30]);

    expect(plot1.nbOfNaturalRangeChanges()).toBe(1);
    expect(plot2.nbOfNaturalRangeChanges()).toBe(1);
  });

  it('ignores the plots that have nothing to autorange to', () => {
    const group = Symbol('group');
    const plot1 = testSyncer(group);
    const plot2 = testSyncer(group);

    expect(plot1.syncer.naturalRange(undefined)).toBeUndefined();
    expect(plot2.syncer.naturalRange([5, 20])).toEqual([5, 20]);
    expect(plot1.syncer.naturalRange(undefined)).toEqual([5, 20]);
  });

  it('forgets the natural ranges of the plots in its group when the scale changes', () => {
    const group = Symbol('group');
    const plot1 = testSyncer(group);
    const plot2 = testSyncer(group);

    plot1.syncer.naturalRange([1, 10]);
    plot2.syncer.naturalRange([1, 1000]);
    plot1.syncer.setLog({ zoomRange: undefined, log: true });

    // Only our first plot has given its natural range in the new scale.

    expect(plot1.syncer.naturalRange([0, 1])).toEqual([0, 1]);
    expect(plot2.syncer.naturalRange([0, 3])).toEqual([0, 3]);
  });

  it('forgets its natural range when joining a group', () => {
    const group = Symbol('group');
    const plot1 = testSyncer(group);
    const plot2 = testSyncer();

    plot1.syncer.naturalRange([0, 10]);
    plot2.syncer.naturalRange([0, 1000]);
    plot2.syncer.setGroup(group, LINEAR);

    expect(plot1.syncer.naturalRange([0, 10])).toEqual([0, 10]);
    expect(plot1.nbOfNaturalRangeChanges()).toBe(0);
  });

  it('updates the natural range of a group when a plot leaves it', () => {
    const group = Symbol('group');
    const plot1 = testSyncer(group);
    const plot2 = testSyncer(group);

    plot1.syncer.naturalRange([0, 10]);
    plot2.syncer.naturalRange([0, 20]);

    expect(plot1.nbOfNaturalRangeChanges()).toBe(1);

    plot2.syncer.setGroup(undefined, LINEAR);

    expect(plot2.syncer.isInGroup()).toBe(false);
    expect(plot1.nbOfNaturalRangeChanges()).toBe(2);
    expect(plot1.syncer.naturalRange([0, 10])).toEqual([0, 10]);
    expect(plot2.syncer.naturalRange([0, 20])).toEqual([0, 20]);

    // Our first plot leaves our group too, but has nobody to tell.

    plot1.syncer.setGroup(undefined, LINEAR);

    expect(plot1.nbOfNaturalRangeChanges()).toBe(2);
  });

  it('can move from one group to another', () => {
    const group1 = Symbol('group1');
    const group2 = Symbol('group2');
    const plot1 = testSyncer(group1, { zoomRange: [1, 2], log: false });
    const plot2 = testSyncer(group2, { zoomRange: [3, 4], log: true });
    const plot3 = testSyncer(group1);

    expect(plot3.syncer.setGroup(group2, LINEAR)).toEqual({ zoomRange: [3, 4], log: true });

    plot3.syncer.setZoom([5, 6], 0);

    expect(plot1.zooms).toEqual([]);
    expect(plot2.zooms).toEqual([[[5, 6], 0]]);
  });

  it('puts plots with the same string in the same group', () => {
    const plot1 = testSyncer('syncUtils.test');
    const plot2 = testSyncer('syncUtils.test');

    plot1.syncer.setZoom([1, 2], 0);

    expect(plot2.zooms).toEqual([[[1, 2], 0]]);
  });

  it('puts plots with different symbols with the same description in different groups', () => {
    const plot1 = testSyncer(Symbol('group'));
    const plot2 = testSyncer(Symbol('group'));

    plot1.syncer.setZoom([1, 2], 0);

    expect(plot2.zooms).toEqual([]);
  });

  it('keeps the groups of different axes separate', () => {
    const plot1 = testSyncer('syncUtils.test.axes', LINEAR, 'x');
    const plot2 = testSyncer('syncUtils.test.axes', LINEAR, 'y');

    plot1.syncer.setZoom([1, 2], 0);

    expect(plot2.zooms).toEqual([]);
  });

  it('forgets about a group once it is empty', () => {
    // Our first plot leaves our group, which becomes empty, so our second plot creates a new group (with its own state)
    // when joining a group with the same name.

    const plot1 = testSyncer('syncUtils.test.empty', { zoomRange: [1, 2], log: true });

    plot1.syncer.setGroup(undefined, LINEAR);

    const plot2 = new AxisSyncer('x', { onZoom: () => {}, onLog: () => {}, onNaturalRangeChanged: () => {} });

    syncers.push(plot2);

    expect(plot2.setGroup('syncUtils.test.empty', LINEAR)).toBeUndefined();
  });

  it('tells the other plots in its group where it is hovered', () => {
    const group = Symbol('group');
    const plot1 = testSyncer(group);
    const plot2 = testSyncer(group);
    const plot3 = testSyncer(group);

    plot1.syncer.setHover({ x: 5, yFraction: 0.25 });
    plot1.syncer.setHover(undefined);

    expect(plot1.hovers).toEqual([]);
    expect(plot2.hovers).toEqual([{ x: 5, yFraction: 0.25 }, undefined]);
    expect(plot3.hovers).toEqual([{ x: 5, yFraction: 0.25 }, undefined]);
  });

  it('gives a copy of where a plot is hovered', () => {
    const group = Symbol('group');
    const plot1 = testSyncer(group);
    const plot2 = testSyncer(group);
    const hover: SyncHover = { x: 5, yFraction: 0.25 };

    plot1.syncer.setHover(hover);

    hover.x = 100;

    expect(plot2.hovers).toEqual([{ x: 5, yFraction: 0.25 }]);
  });

  it('only lets the plot that is hovered stop the hover of its group', () => {
    // The mouse pointer goes from our first plot to our second one, which starts being hovered before our first plot
    // stops being hovered, so our third plot should still show the hover of our second plot.

    const group = Symbol('group');
    const plot1 = testSyncer(group);
    const plot2 = testSyncer(group);
    const plot3 = testSyncer(group);

    plot1.syncer.setHover({ x: 5, yFraction: 0.25 });
    plot2.syncer.setHover({ x: 6, yFraction: 0.5 });
    plot1.syncer.setHover(undefined);

    expect(plot3.hovers).toEqual([
      { x: 5, yFraction: 0.25 },
      { x: 6, yFraction: 0.5 }
    ]);

    // A plot that isn't hovered and doesn't stop being hovered doesn't tell anybody anything.

    plot3.syncer.setHover(undefined);

    expect(plot1.hovers).toEqual([{ x: 6, yFraction: 0.5 }]);
  });

  it('stops the hover of its group when the plot that is hovered leaves it', () => {
    const group = Symbol('group');
    const plot1 = testSyncer(group);
    const plot2 = testSyncer(group);

    plot1.syncer.setHover({ x: 5, yFraction: 0.25 });
    plot1.syncer.setGroup(undefined, LINEAR);

    expect(plot2.hovers).toEqual([{ x: 5, yFraction: 0.25 }, undefined]);

    // A plot that is not in a group has nobody to tell.

    plot1.syncer.setHover({ x: 5, yFraction: 0.25 });

    expect(plot2.hovers).toEqual([{ x: 5, yFraction: 0.25 }, undefined]);
  });

  it('gives where another plot of its group is hovered to a plot that joins it', () => {
    const group = Symbol('group');
    const plot1 = testSyncer(group);

    plot1.syncer.setHover({ x: 5, yFraction: 0.25 });

    const plot2 = testSyncer(group);

    expect(plot2.syncer.groupHover()).toEqual({ x: 5, yFraction: 0.25 });

    // The plot that is hovered is not hovered by another plot of its group.

    expect(plot1.syncer.groupHover()).toBeUndefined();

    // Nobody is hovered once the plot that was hovered stops being hovered.

    plot1.syncer.setHover(undefined);

    expect(plot2.syncer.groupHover()).toBeUndefined();

    // A plot that is not in a group is not hovered by another plot.

    plot1.syncer.setHover({ x: 5, yFraction: 0.25 });
    plot2.syncer.setGroup(undefined, LINEAR);

    expect(plot2.syncer.groupHover()).toBeUndefined();
  });

  it('gives a copy of where another plot of its group is hovered', () => {
    const group = Symbol('group');
    const plot1 = testSyncer(group);
    const plot2 = testSyncer(group);
    const hover: SyncHover = { x: 5, yFraction: 0.25 };

    plot1.syncer.setHover(hover);

    hover.x = 100;

    const groupHover = plot2.syncer.groupHover() as SyncHover;

    groupHover.x = 200;

    expect(plot2.syncer.groupHover()).toEqual({ x: 5, yFraction: 0.25 });
  });

  it('forgets where a plot is hovered when it leaves its group', () => {
    const group = Symbol('group');
    const plot1 = testSyncer(group);
    const plot2 = testSyncer(group);

    plot1.syncer.setHover({ x: 5, yFraction: 0.25 });
    plot1.syncer.setGroup(undefined, LINEAR);

    expect(plot2.syncer.groupHover()).toBeUndefined();
  });

  it('copes with a plot that does not want to know where the other plots are hovered', () => {
    const group = Symbol('group');
    const plot1 = sharingTestSyncer(group);
    const plot2 = new AxisSyncer('x', { onZoom: () => {}, onLog: () => {}, onNaturalRangeChanged: () => {} });

    syncers.push(plot2);
    plot2.setGroup(group, LINEAR);
    plot2.setLegendPositionShared(true);

    expect(() => {
      plot1.syncer.setHover({ x: 5, yFraction: 0.25 });
      plot1.syncer.setHoverTooltip(false);
      plot1.syncer.setLegendPosition('top');
    }).not.toThrow();
  });

  it('tells the other plots in its group whether to show their hover tooltip when another plot is hovered', () => {
    const group = Symbol('group');
    const plot1 = testSyncer(group);
    const plot2 = testSyncer(group);
    const plot3 = testSyncer(group);
    const plot4 = testSyncer(Symbol('otherGroup'));

    plot1.syncer.setHoverTooltip(false);
    plot2.syncer.setHoverTooltip(true);

    expect(plot1.hoverTooltips).toEqual([true]);
    expect(plot2.hoverTooltips).toEqual([false]);
    expect(plot3.hoverTooltips).toEqual([false, true]);
    expect(plot4.hoverTooltips).toEqual([]);
  });

  it('gives its hover tooltip setting to a new group and gets that of an existing group', () => {
    const group = Symbol('group');
    const plot1 = testSyncer(group);
    const plot2 = testSyncer(group);
    const plot3 = testSyncer();

    expect(plot1.syncer.groupHoverTooltip(false)).toBe(false);
    expect(plot2.syncer.groupHoverTooltip(true)).toBe(false);
    expect(plot3.syncer.groupHoverTooltip(true)).toBe(true);

    plot2.syncer.setHoverTooltip(true);

    expect(plot1.syncer.groupHoverTooltip(false)).toBe(true);
  });

  it('gives the hover tooltip setting of a group to a plot that joins it after it was changed', () => {
    // Steps to reproduce https://github.com/opencor/plot/issues/33.

    const group = Symbol('group');
    const plot1 = testSyncer(group);
    const plot2 = testSyncer(group);

    expect(plot1.syncer.groupHoverTooltip(true)).toBe(true);
    expect(plot2.syncer.groupHoverTooltip(true)).toBe(true);

    plot1.syncer.setHoverTooltip(false);

    const plot3 = testSyncer(group);

    expect(plot3.syncer.groupHoverTooltip(true)).toBe(false);
    expect(plot3.hoverTooltips).toEqual([]);
  });

  it('forgets the hover tooltip setting of a group once it is empty', () => {
    const group = Symbol('group');
    const plot1 = testSyncer(group);

    plot1.syncer.setHoverTooltip(false);
    plot1.syncer.setGroup(undefined, LINEAR);

    const plot2 = testSyncer(group);

    expect(plot2.syncer.groupHoverTooltip(true)).toBe(true);
  });

  it('does not share its legend position by default', () => {
    const group = Symbol('group');
    const plot1 = testSyncer(group);
    const plot2 = testSyncer(group);

    expect(plot1.syncer.sharesLegendPosition()).toBe(false);
    expect(plot1.syncer.groupLegendPosition('left')).toBe('left');
    expect(plot2.syncer.groupLegendPosition('right')).toBe('right');

    plot1.syncer.setLegendPosition('top');

    expect(plot2.legendPositions).toEqual([]);
  });

  it('tells the other plots in its group where their legend is to be', () => {
    const group = Symbol('group');
    const plot1 = sharingTestSyncer(group);
    const plot2 = sharingTestSyncer(group);
    const plot3 = sharingTestSyncer(group);
    const plot4 = sharingTestSyncer(Symbol('otherGroup'));

    plot1.syncer.setLegendPosition('top');
    plot2.syncer.setLegendPosition('left');

    expect(plot1.legendPositions).toEqual(['left']);
    expect(plot2.legendPositions).toEqual(['top']);
    expect(plot3.legendPositions).toEqual(['top', 'left']);
    expect(plot4.legendPositions).toEqual([]);
  });

  it('gives its legend position to a new group and gets that of an existing group', () => {
    const group = Symbol('group');
    const plot1 = sharingTestSyncer(group);
    const plot2 = sharingTestSyncer(group);
    const plot3 = sharingTestSyncer();

    expect(plot1.syncer.groupLegendPosition('bottom')).toBe('bottom');
    expect(plot2.syncer.groupLegendPosition('right')).toBe('bottom');
    expect(plot3.syncer.groupLegendPosition('right')).toBe('right');

    plot2.syncer.setLegendPosition('top');

    expect(plot1.syncer.groupLegendPosition('bottom')).toBe('top');

    const plot4 = sharingTestSyncer(group);

    expect(plot4.syncer.groupLegendPosition('right')).toBe('top');
    expect(plot4.legendPositions).toEqual([]);
  });

  it('keeps the legend position of a group separate from that of its Y axis', () => {
    const group = Symbol('group');
    const plot1 = sharingTestSyncer(group);
    const plot2 = sharingTestSyncer(group, 'y');

    plot1.syncer.setLegendPosition('top');

    expect(plot2.legendPositions).toEqual([]);
    expect(plot2.syncer.groupLegendPosition('left')).toBe('left');
  });

  it('forgets the legend position of a group once it is empty', () => {
    const group = Symbol('group');
    const plot1 = sharingTestSyncer(group);

    plot1.syncer.setLegendPosition('top');
    plot1.syncer.setGroup(undefined, LINEAR);

    const plot2 = sharingTestSyncer(group);

    expect(plot2.syncer.groupLegendPosition('right')).toBe('right');
  });

  it('neither gives nor gets the legend position of a group if it does not share it', () => {
    const group = Symbol('group');
    const plot1 = sharingTestSyncer(group);
    const plot2 = sharingTestSyncer(group);
    const plot3 = sharingTestSyncer(group);

    plot2.syncer.setLegendPositionShared(false);

    expect(plot1.syncer.groupLegendPosition('left')).toBe('left');
    expect(plot2.syncer.groupLegendPosition('right')).toBe('right');

    plot1.syncer.setLegendPosition('top');
    plot2.syncer.setLegendPosition('bottom');

    expect(plot2.legendPositions).toEqual([]);
    expect(plot3.legendPositions).toEqual(['top']);
    expect(plot3.syncer.groupLegendPosition('right')).toBe('top');
  });

  it('adopts the legend position of a group once it shares it again', () => {
    const group = Symbol('group');
    const plot1 = sharingTestSyncer(group);
    const plot2 = sharingTestSyncer(group);

    plot1.syncer.setLegendPosition('top');
    plot2.syncer.setLegendPositionShared(false);
    plot2.syncer.setLegendPositionShared(true);

    expect(plot2.syncer.sharesLegendPosition()).toBe(true);
    expect(plot2.syncer.groupLegendPosition('right')).toBe('top');
  });

  it('forgets the legend position of a group once none of its plots share it', () => {
    const group = Symbol('group');
    const plot1 = sharingTestSyncer(group);
    const plot2 = sharingTestSyncer(group);
    const plot3 = sharingTestSyncer(group);

    plot1.syncer.setLegendPosition('top');
    plot2.syncer.setLegendPositionShared(false);
    plot3.syncer.setLegendPositionShared(false);

    expect(plot1.syncer.groupLegendPosition('left')).toBe('top');

    plot1.syncer.setLegendPositionShared(false);
    plot2.syncer.setLegendPositionShared(true);

    expect(plot2.syncer.groupLegendPosition('left')).toBe('left');

    plot2.syncer.setGroup(undefined, LINEAR);
    plot3.syncer.setLegendPositionShared(true);

    expect(plot3.syncer.groupLegendPosition('bottom')).toBe('bottom');
  });

  it('does nothing if it is to share (or not) its legend position as it already does', () => {
    const group = Symbol('group');
    const plot1 = sharingTestSyncer(group);
    const plot2 = testSyncer(group);

    plot1.syncer.setLegendPosition('top');
    plot1.syncer.setLegendPositionShared(true);
    plot2.syncer.setLegendPositionShared(false);

    expect(plot1.syncer.sharesLegendPosition()).toBe(true);
    expect(plot2.syncer.sharesLegendPosition()).toBe(false);
    expect(plot1.syncer.groupLegendPosition('left')).toBe('top');
  });

  it('keeps the natural range of a group right if a plot gives its own while being told about it', () => {
    // Our second plot gives a wider natural range as soon as it gets told that the natural range of our group has
    // changed, which our first plot should end up with.

    const group = Symbol('group');
    let plot2: TestSyncer | undefined;
    const plot1 = testSyncer(group);

    plot2 = testSyncer(group, LINEAR, 'x', () => {
      plot2?.syncer.naturalRange([0, 100]);
    });

    plot1.syncer.naturalRange([0, 10]);

    expect(plot1.syncer.naturalRange([0, 10])).toEqual([0, 100]);
    expect(plot1.nbOfNaturalRangeChanges()).toBe(1);
  });
});
