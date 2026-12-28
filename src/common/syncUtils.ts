// Some utilities to synchronise the axes of plots, i.e. to have plots that are in the same group share the range and
// the scale (i.e. linear or logarithmic) of an axis, so that zooming, panning, or resetting the zoom of one of them
// does the same to the others (see the xAxisSync and yAxisSync props of PlotWidget.vue). The plots that are in the same
// group for their X axis also share where they are hovered and whether they show their hover tooltip when another of
// them is hovered. Those that opt in (see the syncLegendPosition prop of PlotWidget.vue and setLegendPositionShared())
// also share where their legend is.
// Note: ranges are shared as they are plotted, i.e. as the decimal logarithm of their values along a logarithmic axis
//       (see plotValue() in PlotWidget.vue), which is fine since the plots in a group always share their scale.

import type { PlotGroup, PlotLegendPosition } from './common';
import type { Range } from './rangeUtils';

/** An axis that can be synchronised. */

export type SyncAxis = 'x' | 'y';

/** The state of an axis that the plots in a group share. */

export interface SyncAxisState {
  /** The range into which the axis is zoomed, if any, or `undefined` if the axis is autoranged. */

  zoomRange: Range | undefined;

  /** Whether the axis is logarithmic. */

  log: boolean;
}

/**
 * Where a plot of a group is hovered, so that the other plots in the group can show their hover guide and tooltip there
 * too.
 */

export interface SyncHover {
  /** The X value at which the plot shows its hover guide (as it is plotted, see the note at the top of this file). */

  x: number;

  /** How far down the plotting area the mouse pointer (or finger) is, from 0 at its top to 1 at its bottom. */

  yFraction: number;
}

/** What a plot gets told about the other plots in its group. */

export interface AxisSyncerHandlers {
  /** Another plot zoomed into the given range (or reset its zoom, if `undefined`), animating over the given time. */

  onZoom: (zoomRange: Range | undefined, duration: number) => void;

  /** Another plot changed the scale of the axis, which is now in the given state. */

  onLog: (state: SyncAxisState) => void;

  /** The natural range of the group (see AxisSyncer.naturalRange()) changed because of another plot. */

  onNaturalRangeChanged: () => void;

  /** Another plot is hovered at the given place (or is not hovered anymore, if `undefined`). */

  onHover?: (hover: SyncHover | undefined) => void;

  /** Another plot is to show (or not) its hover tooltip when another plot is hovered, so the plot is to do the same. */

  onHoverTooltip?: (shown: boolean) => void;

  /** Another plot moved its legend to the given position, so the plot is to do the same. */

  onLegendPosition?: (position: PlotLegendPosition) => void;
}

export const sameRange = (firstRange: Range | undefined, secondRange: Range | undefined): boolean => {
  // Return whether the given ranges are the same, with no range only being the same as no range.

  if (firstRange === undefined || secondRange === undefined) {
    return firstRange === secondRange;
  }

  return firstRange[0] === secondRange[0] && firstRange[1] === secondRange[1];
};

const copiedRange = (range: Range | undefined): Range | undefined => {
  return range && [range[0], range[1]];
};

const copiedState = (state: SyncAxisState): SyncAxisState => {
  return { zoomRange: copiedRange(state.zoomRange), log: state.log };
};

interface Group {
  members: Set<AxisSyncer>;
  state: SyncAxisState;
  naturalRange: Range | undefined;
  hoveredMember: AxisSyncer | undefined;
  hover: SyncHover | undefined;
  hoverTooltip: boolean | undefined;
  legendPosition: PlotLegendPosition | undefined;
}

// Our groups for each axis, i.e. the syncers (i.e. plots) that are in each of them, the state of their axis, their
// natural range, which of them is hovered and where, if any, whether they show their hover tooltip when another of them
// is hovered, if any of them has said so yet (see groupHoverTooltip()), and where their legend is, if any of them that
// share it has said so yet (see groupLegendPosition()).
// Note #1: the groups of our X axes are separate from those of our Y axes, so that the same group can be used for both
//          without the X axis of a plot being synchronised with the Y axis of another.
// Note #2: a group gets removed once it is empty, so that we don't keep track of groups that are not used anymore.
//          Similarly, a group forgets where its legend is once none of its plots share it anymore (see
//          setLegendPositionShared()), so that the next plot that shares it gives it its own.

const groups: Record<SyncAxis, Map<PlotGroup, Group>> = {
  x: new Map<PlotGroup, Group>(),
  y: new Map<PlotGroup, Group>()
};

export class AxisSyncer {
  // The syncer of an axis of a plot, which shares the state of that axis with the other plots in its group, if any, and
  // tells it (using the given handlers) when another plot in its group changes that state. It also keeps track of the
  // natural range of its plot (i.e. the range that it would autorange its axis to on its own) and gives it the natural
  // range of its group, i.e. the union of the natural ranges of the plots in its group, so that they all autorange
  // their axis to the same range. Finally, it tells the other plots in its group where its plot is hovered, if
  // anywhere, whether they are to show their hover tooltip when another plot is hovered, and where their legend is (if
  // its plot shares its legend position, which it doesn't by default, as for the syncLegendPosition prop of
  // PlotWidget.vue, see setLegendPositionShared()).
  // Note: a plot doesn't get told about its own changes, so that it doesn't apply them twice.

  private groupKey: PlotGroup | undefined;
  private natural: Range | undefined;
  private legendPositionShared = false;

  constructor(
    private readonly axis: SyncAxis,
    private readonly handlers: AxisSyncerHandlers
  ) {}

  private group(): Group | undefined {
    return this.groupKey === undefined ? undefined : groups[this.axis].get(this.groupKey);
  }

  private otherMembers(group: Group): AxisSyncer[] {
    return [...group.members].filter((member: AxisSyncer) => member !== this);
  }

  isInGroup(): boolean {
    return this.groupKey !== undefined;
  }

  sharesLegendPosition(): boolean {
    return this.legendPositionShared;
  }

  setGroup(groupKey: PlotGroup | undefined, state: SyncAxisState): SyncAxisState | undefined {
    // Leave our current group, if any, and join the given one, if any. If it already has some plots, then return its
    // state, which our plot must adopt. Otherwise, our group gets the given state (i.e. that of our plot).
    // Note: we forget our natural range when joining a group, since it may be in the wrong scale for our group (e.g. if
    //       our axis is linear while the axis of our group is logarithmic), so that our plot gives it again once it has
    //       adopted the state of our group (see naturalRange()).

    if (groupKey === this.groupKey) {
      return undefined;
    }

    const oldGroup = this.group();

    if (oldGroup) {
      this.setHover(undefined);

      oldGroup.members.delete(this);

      if (oldGroup.members.size === 0) {
        groups[this.axis].delete(this.groupKey as PlotGroup);
      } else {
        AxisSyncer.updateNaturalRange(oldGroup, []);
        AxisSyncer.forgetUnsharedLegendPosition(oldGroup);
      }
    }

    this.groupKey = groupKey;

    if (groupKey === undefined) {
      return undefined;
    }

    this.natural = undefined;

    const group = groups[this.axis].get(groupKey);

    if (!group) {
      groups[this.axis].set(groupKey, {
        members: new Set<AxisSyncer>([this]),
        state: copiedState(state),
        naturalRange: undefined,
        hoveredMember: undefined,
        hover: undefined,
        hoverTooltip: undefined,
        legendPosition: undefined
      });

      return undefined;
    }

    group.members.add(this);

    return copiedState(group.state);
  }

  groupHover(): SyncHover | undefined {
    // Return where another plot of our group is hovered, if any, e.g. so that our plot can show its hover guide and
    // tooltip there too when it joins a group while another plot of that group is hovered.

    const group = this.group();

    if (!group?.hover || group.hoveredMember === this) {
      return undefined;
    }

    return { x: group.hover.x, yFraction: group.hover.yFraction };
  }

  setHover(hover: SyncHover | undefined): void {
    // Our plot is hovered at the given place (or is not hovered anymore, if undefined), so tell the other plots in our
    // group, if any, so that they can show their hover guide and tooltip there too (or hide them).
    // Note: only the plot that is hovered can stop the hover of our group, so that a plot that stops being hovered
    //       after another one has started being hovered (e.g. when the mouse pointer goes from one plot to another)
    //       doesn't stop the hover of that other plot.

    const group = this.group();

    if (!group || (!hover && group.hoveredMember !== this)) {
      return;
    }

    group.hoveredMember = hover ? this : undefined;
    group.hover = hover && { x: hover.x, yFraction: hover.yFraction };

    for (const member of this.otherMembers(group)) {
      member.handlers.onHover?.(hover && { x: hover.x, yFraction: hover.yFraction });
    }
  }

  groupHoverTooltip(shown: boolean): boolean {
    // Return whether the plots of our group show their hover tooltip when another plot of our group is hovered, which
    // our plot must adopt (e.g. when it joins a group whose setting the user has changed using the context menu of one
    // of its plots). If our group doesn't have that setting yet (i.e. our plot is its first plot to ask), then it gets
    // the given one (i.e. that of our plot). If we are not in a group, then return the given setting.
    // Note: this is not part of SyncAxisState since it only makes sense for an X axis (see the hover functionality
    //       section of PlotWidget.vue).

    const group = this.group();

    if (!group) {
      return shown;
    }

    group.hoverTooltip ??= shown;

    return group.hoverTooltip;
  }

  setHoverTooltip(shown: boolean): void {
    // Our plot is to show (or not) its hover tooltip when another plot of our group is hovered (e.g. because the user
    // chose so using its context menu), so keep track of it, so that a plot that joins our group later on adopts it
    // (see groupHoverTooltip()), and tell the other plots in our group, if any, so that they do the same.

    const group = this.group();

    if (!group) {
      return;
    }

    group.hoverTooltip = shown;

    for (const member of this.otherMembers(group)) {
      member.handlers.onHoverTooltip?.(shown);
    }
  }

  groupLegendPosition(position: PlotLegendPosition): PlotLegendPosition {
    // Return where the plots of our group have their legend, which our plot must adopt (e.g. when it joins a group
    // whose plots have had their legend moved using the context menu of one of them). If our group doesn't have that
    // setting yet (i.e. our plot is its first plot to ask), then it gets the given one (i.e. that of our plot). If we
    // are not in a group or if our plot doesn't share its legend position, then return the given position.
    // Note: this is not part of SyncAxisState since it is not about an axis, but it is shared by the plots of an X axis
    //       synchronisation group (see the position of our legend in PlotWidget.vue), as is the hover tooltip setting
    //       (see groupHoverTooltip()).

    const group = this.group();

    if (!group || !this.legendPositionShared) {
      return position;
    }

    group.legendPosition ??= position;

    return group.legendPosition;
  }

  setLegendPosition(position: PlotLegendPosition): void {
    // Our plot moved its legend to the given position (e.g. because the user chose so using its context menu), so keep
    // track of it, so that a plot that joins our group later on adopts it (see groupLegendPosition()), and tell the
    // other plots in our group that share their legend position, if any, so that they do the same. Nothing gets shared
    // if our plot doesn't share its legend position.

    const group = this.group();

    if (!group || !this.legendPositionShared) {
      return;
    }

    group.legendPosition = position;

    for (const member of this.otherMembers(group)) {
      if (member.legendPositionShared) {
        member.handlers.onLegendPosition?.(position);
      }
    }
  }

  setLegendPositionShared(shared: boolean): void {
    // Have our plot share (or not) its legend position with the other plots in our group (e.g. so that plots that are
    // stacked can have their legends on different sides while their X axes are synchronised). If it stops sharing it,
    // then our group forgets its legend position if no other plot shares it (see Note #2 of groups).
    // Note: our plot is to adopt the legend position of our group (see groupLegendPosition()) once it shares it again.

    if (shared === this.legendPositionShared) {
      return;
    }

    this.legendPositionShared = shared;

    const group = this.group();

    if (group && !shared) {
      AxisSyncer.forgetUnsharedLegendPosition(group);
    }
  }

  setZoom(zoomRange: Range | undefined, duration: number): void {
    // Our plot zoomed into the given range (or reset its zoom, if undefined), so tell the other plots in our group, if
    // any, so that they do the same.

    const group = this.group();

    if (!group) {
      return;
    }

    group.state.zoomRange = copiedRange(zoomRange);

    for (const member of this.otherMembers(group)) {
      member.handlers.onZoom(copiedRange(zoomRange), duration);
    }
  }

  setLog(state: SyncAxisState): void {
    // Our plot changed the scale of its axis, which is now in the given state, so tell the other plots in our group, if
    // any, so that they do the same.
    // Note: the natural ranges of the plots in our group are in the wrong scale now, so we forget them, and the plots
    //       give them again once they have changed their scale (see naturalRange()).

    const group = this.group();

    if (!group) {
      return;
    }

    group.state = copiedState(state);
    group.naturalRange = undefined;

    for (const member of group.members) {
      member.natural = undefined;
    }

    for (const member of this.otherMembers(group)) {
      member.handlers.onLog(copiedState(state));
    }
  }

  naturalRange(naturalRange: Range | undefined): Range | undefined {
    // Keep track of the given natural range of our plot (undefined if it has nothing to autorange to, e.g. if it has no
    // data) and return the natural range of our group, if any, i.e. the union of the natural ranges of the plots in our
    // group, or the given natural range otherwise. If the natural range of our group has changed, then tell the other
    // plots in our group, so that they can autorange their axis to it.

    this.natural = copiedRange(naturalRange);

    const group = this.group();

    if (!group) {
      return copiedRange(naturalRange);
    }

    AxisSyncer.updateNaturalRange(group, [this]);

    return copiedRange(group.naturalRange);
  }

  private static forgetUnsharedLegendPosition(group: Group): void {
    // Forget where the plots of the given group have their legend if none of them shares it (see Note #2 of groups).

    if (![...group.members].some((member: AxisSyncer) => member.legendPositionShared)) {
      group.legendPosition = undefined;
    }
  }

  private static updateNaturalRange(group: Group, ignoredMembers: AxisSyncer[]): void {
    // Update the natural range of the given group and, if it has changed, tell its members about it, except for the
    // given ones.
    // Note: we first update the natural range of our group and only then tell its members about it, in case one of them
    //       was to straight away change our group (e.g. by giving its own natural range).

    let naturalRange: Range | undefined;

    for (const member of group.members) {
      if (member.natural) {
        naturalRange = naturalRange
          ? [Math.min(naturalRange[0], member.natural[0]), Math.max(naturalRange[1], member.natural[1])]
          : [member.natural[0], member.natural[1]];
      }
    }

    if (sameRange(naturalRange, group.naturalRange)) {
      return;
    }

    group.naturalRange = naturalRange;

    for (const member of [...group.members]) {
      if (!ignoredMembers.includes(member)) {
        member.handlers.onNaturalRangeChanged();
      }
    }
  }
}
