// Some utilities to align plots, i.e. to have plots that are in the same group share their margins along an axis, so
// that their plotting areas line up along that axis (see the xAxisAlign and yAxisAlign props of PlotWidget.vue).

import type { PlotGroup } from './common';

/**
 * An axis along which plots can be aligned, i.e. along which their plotting areas can line up (e.g., when they are
 * stacked for the X axis, or side by side for the Y axis).
 */

export type AlignAxis = 'x' | 'y';

/**
 * The margins (in pixels) of a plot along an axis, i.e. on either side of its plotting area: its left and right margins
 * along the X axis (i.e. the space taken by its plot title and its legend, if they are on the left or right, and its Y
 * axis (with its title)), or its top and bottom margins along the Y axis (i.e. the space taken by its plot title and
 * its legend, if they are at the top or bottom, and its X axis).
 */

export interface Margins {
  /** The margin before the plotting area, i.e. its left margin along the X axis, or its top margin along the Y axis. */
  start: number;
  /** The margin after the plotting area, i.e. its right margin along the X axis, or its bottom one along the Y axis. */
  end: number;
  /**
   * The outer part of the margin before the plotting area (0 by default), i.e. the part of it that is furthest from the
   * plotting area (e.g., the space taken by a plot title or a legend on the left). It is shared separately from the
   * rest of the margin, so that what is in the rest of the margin (e.g., the title of the Y axis) also lines up.
   */
  outerStart?: number;
  /**
   * The inner part of the margin after the plotting area (0 by default), i.e. the part of it that is closest to the
   * plotting area (e.g., the space taken by a plot title on the right, or by the X axis). It is shared separately from
   * the rest of the margin, so that what is in the rest of the margin (e.g., the legend, or a plot title at the bottom)
   * also lines up.
   */
  innerEnd?: number;
}

/**
 * The sides of the plotting area of a plot along an axis on which it has a legend, i.e. on its left and right along the
 * X axis, or above and below it along the Y axis.
 */

export interface LegendSides {
  /** Whether the plot has a legend before its plotting area, i.e. on its left or above it. */
  start: boolean;
  /** Whether the plot has a legend after its plotting area, i.e. on its right or below it. */
  end: boolean;
}

export const sameMargins = (firstMargins: Margins | undefined, secondMargins: Margins | undefined): boolean => {
  // Return whether the given margins are the same, with no margins only being the same as no margins.

  if (firstMargins === undefined || secondMargins === undefined) {
    return firstMargins === secondMargins;
  }

  return (
    firstMargins.start === secondMargins.start &&
    firstMargins.end === secondMargins.end &&
    (firstMargins.outerStart ?? 0) === (secondMargins.outerStart ?? 0) &&
    (firstMargins.innerEnd ?? 0) === (secondMargins.innerEnd ?? 0)
  );
};

export const usedMargins = (naturalMargins: Margins, sharedMargins: Margins | undefined): Margins => {
  // Return the margins that a plot with the given natural margins uses along an axis when it has the given shared
  // margins, if any, i.e. what its layout depends on. A plot uses its shared margins, but never less than what it
  // needs, and the outer part of its start margin and the inner part of its end margin are shared separately from the
  // rest of them (see Margins), so the rest of what it needs comes on top of the part that it uses.
  // Note: the shared margins of a plot change whenever the natural margins of a plot in its group do, including its
  //       own, which it gives to its aligner once it has been laid out (and drawn) with them. So, a plot that needs to
  //       be laid out again whenever its shared margins change only needs to if the margins that it uses are no longer
  //       the ones that it was last laid out with (see sameMargins()), which is not the case of a plot that is alone in
  //       its group or that needs the biggest margins of its group (e.g., a plot that has just been given some data,
  //       which would otherwise be drawn twice).

  const naturalOuterStart = naturalMargins.outerStart ?? 0;
  const naturalInnerEnd = naturalMargins.innerEnd ?? 0;
  const outerStart = Math.max(naturalOuterStart, sharedMargins?.outerStart ?? 0);
  const innerEnd = Math.max(naturalInnerEnd, sharedMargins?.innerEnd ?? 0);

  return {
    start: Math.max(naturalMargins.start - naturalOuterStart + outerStart, sharedMargins?.start ?? 0),
    end: Math.max(naturalMargins.end - naturalInnerEnd + innerEnd, sharedMargins?.end ?? 0),
    outerStart,
    innerEnd
  };
};

// Our groups for each axis, i.e. the aligners (i.e. plots) that are in each of them.
// Note #1: the groups of our X axes are separate from those of our Y axes, so that the same group can be used for both.
// Note #2: a group gets removed once it is empty, so that we don't keep track of groups that are not used anymore.

const groups: Record<AlignAxis, Map<PlotGroup, Set<MarginsAligner>>> = {
  x: new Map<PlotGroup, Set<MarginsAligner>>(),
  y: new Map<PlotGroup, Set<MarginsAligner>>()
};

export class MarginsAligner {
  // The aligner of a plot along an axis, which keeps track of its natural margins along that axis (i.e. the margins
  // that it needs) and gives it some shared margins (i.e. the biggest natural margins of all the plots in its group, if
  // any), calling the given callback whenever its shared margins change. It also keeps track of the sides of its
  // plotting area on which it has a legend and tells it whether its group has legends on both sides of their plotting
  // areas (calling the given callback whenever this changes too), since their legends then all add up to its margins.
  // Note #1: the natural margins of a plot must not depend on its shared margins, or the plots in a group could keep
  //          adjusting to each other's margins (see updateMarginsAsync() in PlotWidget.vue).
  // Note #2: for the same reason, the sides on which a plot has a legend must not depend on its shared margins, nor on
  //          whether its group has legends on both sides (see legendMaxWidth in PlotWidget.vue).

  private group: PlotGroup | undefined;
  private natural: Margins | undefined;
  private shared: Margins | undefined;
  private legendSides: LegendSides | undefined;
  private sharedLegendsOnBothSides = false;

  constructor(
    private readonly axis: AlignAxis,
    private readonly onSharedMarginsChanged: () => void
  ) {}

  sharedMargins(): Readonly<Margins> | undefined {
    // Return our shared margins, if we are in a group and at least one of its plots knows its natural margins.

    return this.shared;
  }

  legendsOnBothSides(): boolean {
    // Return whether our group has legends on both sides of their plotting areas (i.e. at least one before and at least
    // one after), if we are in a group.

    return this.sharedLegendsOnBothSides;
  }

  setGroup(group: PlotGroup | undefined): void {
    // Leave our current group, if any, and join the given one, if any.

    if (group === this.group) {
      return;
    }

    const oldGroup = this.group;

    this.group = group;

    if (oldGroup !== undefined) {
      const oldMembers = groups[this.axis].get(oldGroup) as Set<MarginsAligner>;

      oldMembers.delete(this);

      if (oldMembers.size === 0) {
        groups[this.axis].delete(oldGroup);
      } else {
        MarginsAligner.updateMembers(oldMembers);
      }
    }

    if (group === undefined) {
      if (this.setShared(undefined, false)) {
        this.onSharedMarginsChanged();
      }

      return;
    }

    let members = groups[this.axis].get(group);

    if (!members) {
      members = new Set<MarginsAligner>();

      groups[this.axis].set(group, members);
    }

    members.add(this);

    MarginsAligner.updateMembers(members);
  }

  setNaturalMargins(margins: Margins): void {
    // Keep track of our natural margins and, if they have changed and we are in a group, update the shared margins of
    // our group.

    if (sameMargins(margins, this.natural)) {
      return;
    }

    this.natural = { ...margins };

    if (this.group !== undefined) {
      MarginsAligner.updateMembers(groups[this.axis].get(this.group) as Set<MarginsAligner>);
    }
  }

  setLegendSides(sides: LegendSides): void {
    // Keep track of the sides on which we have a legend and, if they have changed and we are in a group, update whether
    // our group has legends on both sides.

    if (this.legendSides?.start === sides.start && this.legendSides.end === sides.end) {
      return;
    }

    this.legendSides = { ...sides };

    if (this.group !== undefined) {
      MarginsAligner.updateMembers(groups[this.axis].get(this.group) as Set<MarginsAligner>);
    }
  }

  private setShared(margins: Margins | undefined, legendsOnBothSides: boolean): boolean {
    // Set our shared margins and whether our group has legends on both sides, and return whether either of them has
    // changed (in which case our plot must be told about them).

    if (sameMargins(margins, this.shared) && legendsOnBothSides === this.sharedLegendsOnBothSides) {
      return false;
    }

    this.shared = margins;
    this.sharedLegendsOnBothSides = legendsOnBothSides;

    return true;
  }

  private static updateMembers(members: Set<MarginsAligner>): void {
    // Give the biggest natural margins of the given members to all of them, ignoring the members that don't know their
    // natural margins yet (e.g., a plot that hasn't been laid out yet), and then tell the members which shared margins
    // have changed about them. The outer part of our shared start margin is the biggest outer part of the natural start
    // margins and the rest of it is the biggest rest of them, so that what is in the outer part of the start margin of
    // one plot (e.g., its plot title) doesn't end up being where something else is in the start margin of another plot
    // (e.g., its Y axis title). The same goes for the inner part of our shared end margin (e.g., a plot title on the
    // right, which is between the plotting area and the legend, or the X axis, which is between the plotting area and a
    // plot title at the bottom). We also give all of them whether some of the given members have a legend before their
    // plotting area and others after it.
    // Note: we first give all our members their new shared margins and only then tell them about them, in case one of
    //       them was to straight away join or leave a group, or change its natural margins. Indeed, this would update
    //       the shared margins of the members of its group, which we would otherwise, for the members that we have yet
    //       to tell, override with our (now outdated) shared margins.

    let margins: Margins | undefined;
    let innerStart = 0;
    let outerStart = 0;
    let innerEnd = 0;
    let outerEnd = 0;
    let anyStartLegend = false;
    let anyEndLegend = false;

    for (const member of members) {
      anyStartLegend ||= member.legendSides?.start ?? false;
      anyEndLegend ||= member.legendSides?.end ?? false;

      if (member.natural) {
        const memberOuterStart = member.natural.outerStart ?? 0;
        const memberInnerEnd = member.natural.innerEnd ?? 0;

        innerStart = Math.max(innerStart, member.natural.start - memberOuterStart);
        outerStart = Math.max(outerStart, memberOuterStart);
        innerEnd = Math.max(innerEnd, memberInnerEnd);
        outerEnd = Math.max(outerEnd, member.natural.end - memberInnerEnd);

        margins = {
          start: innerStart + outerStart,
          end: innerEnd + outerEnd,
          ...(outerStart ? { outerStart } : {}),
          ...(innerEnd ? { innerEnd } : {})
        };
      }
    }

    const changedMembers: MarginsAligner[] = [];

    for (const member of members) {
      if (member.setShared(margins, anyStartLegend && anyEndLegend)) {
        changedMembers.push(member);
      }
    }

    for (const member of changedMembers) {
      member.onSharedMarginsChanged();
    }
  }
}
