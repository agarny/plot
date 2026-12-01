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
 * along the X axis (i.e. the space taken by its Y axis and its legend), or its top and bottom margins along the Y axis
 * (i.e. the space taken by its X axis).
 */

export interface Margins {
  /** The margin before the plotting area, i.e. its left margin along the X axis, or its top margin along the Y axis. */
  start: number;
  /** The margin after the plotting area, i.e. its right margin along the X axis, or its bottom one along the Y axis. */
  end: number;
}

export const sameMargins = (firstMargins: Margins | undefined, secondMargins: Margins | undefined): boolean => {
  // Return whether the given margins are the same, with no margins only being the same as no margins.

  if (firstMargins === undefined || secondMargins === undefined) {
    return firstMargins === secondMargins;
  }

  return firstMargins.start === secondMargins.start && firstMargins.end === secondMargins.end;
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
  // any), calling the given callback whenever its shared margins change.
  // Note: the natural margins of a plot must not depend on its shared margins, or the plots in a group could keep
  //       adjusting to each other's margins (see updateMarginsAsync() in PlotWidget.vue).

  private group: PlotGroup | undefined;
  private natural: Margins | undefined;
  private shared: Margins | undefined;

  constructor(
    private readonly axis: AlignAxis,
    private readonly onSharedMarginsChanged: () => void
  ) {}

  sharedMargins(): Readonly<Margins> | undefined {
    // Return our shared margins, if we are in a group and at least one of its plots knows its natural margins.

    return this.shared;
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
      if (this.setShared(undefined)) {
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

  private setShared(margins: Margins | undefined): boolean {
    // Set our shared margins and return whether they have changed (in which case our plot must be told about them).

    if (sameMargins(margins, this.shared)) {
      return false;
    }

    this.shared = margins;

    return true;
  }

  private static updateMembers(members: Set<MarginsAligner>): void {
    // Give the biggest natural margins of the given members to all of them, ignoring the members that don't know their
    // natural margins yet (e.g., a plot that hasn't been laid out yet), and then tell the members which shared margins
    // have changed about them.
    // Note: we first give all our members their new shared margins and only then tell them about them, in case one of
    //       them was to straight away join or leave a group, or change its natural margins. Indeed, this would update
    //       the shared margins of the members of its group, which we would otherwise, for the members that we have yet
    //       to tell, override with our (now outdated) shared margins.

    let margins: Margins | undefined;

    for (const member of members) {
      if (member.natural) {
        margins = {
          start: Math.max(margins?.start ?? 0, member.natural.start),
          end: Math.max(margins?.end ?? 0, member.natural.end)
        };
      }
    }

    const changedMembers: MarginsAligner[] = [];

    for (const member of members) {
      if (member.setShared(margins)) {
        changedMembers.push(member);
      }
    }

    for (const member of changedMembers) {
      member.onSharedMarginsChanged();
    }
  }
}
