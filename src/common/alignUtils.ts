// Some utilities to align plots, i.e. to have plots that are in the same group share their margins, so that their
// plotting areas line up (see the xAxisAlign prop of PlotWidget.vue).

/**
 * A group of plots, i.e. a string or a symbol (which is unique, so that unrelated parts of a page that use the same
 * description for their group can't end up in the same group).
 */

export type AlignGroup = string | symbol;

/** The left and right margins (in pixels) of a plot, i.e. the space taken by its Y axis and its legend. */

export interface Margins {
  left: number;
  right: number;
}

export const sameMargins = (firstMargins: Margins | undefined, secondMargins: Margins | undefined): boolean => {
  // Return whether the given margins are the same, with no margins only being the same as no margins.

  if (firstMargins === undefined || secondMargins === undefined) {
    return firstMargins === secondMargins;
  }

  return firstMargins.left === secondMargins.left && firstMargins.right === secondMargins.right;
};

// Our groups, i.e. the aligners (i.e. plots) that are in each of them.
// Note: a group gets removed once it is empty, so that we don't keep track of groups that are not used anymore.

const groups = new Map<AlignGroup, Set<MarginsAligner>>();

export class MarginsAligner {
  // The aligner of a plot, which keeps track of its natural margins (i.e. the margins that it needs) and gives it some
  // shared margins (i.e. the biggest natural margins of all the plots in its group, if any), calling the given callback
  // whenever its shared margins change.
  // Note: the natural margins of a plot must not depend on its shared margins, or the plots in a group could keep
  //       adjusting to each other's margins (see updateMarginsAsync() in PlotWidget.vue).

  private group: AlignGroup | undefined;
  private natural: Margins | undefined;
  private shared: Margins | undefined;

  constructor(private readonly onSharedMarginsChanged: () => void) {}

  sharedMargins(): Readonly<Margins> | undefined {
    // Return our shared margins, if we are in a group and at least one of its plots knows its natural margins.

    return this.shared;
  }

  setGroup(group: AlignGroup | undefined): void {
    // Leave our current group, if any, and join the given one, if any.

    if (group === this.group) {
      return;
    }

    const oldGroup = this.group;

    this.group = group;

    if (oldGroup !== undefined) {
      const oldMembers = groups.get(oldGroup) as Set<MarginsAligner>;

      oldMembers.delete(this);

      if (oldMembers.size === 0) {
        groups.delete(oldGroup);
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

    let members = groups.get(group);

    if (!members) {
      members = new Set<MarginsAligner>();

      groups.set(group, members);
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
      MarginsAligner.updateMembers(groups.get(this.group) as Set<MarginsAligner>);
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
          left: Math.max(margins?.left ?? 0, member.natural.left),
          right: Math.max(margins?.right ?? 0, member.natural.right)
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
