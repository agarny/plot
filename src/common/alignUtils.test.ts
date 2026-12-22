import { afterEach, describe, expect, it } from 'bun:test';

import { type AlignAxis, type Margins, MarginsAligner, sameMargins, usedMargins } from './alignUtils';
import type { PlotGroup } from './common';

// Note: our groups are shared by all our tests (since they are module-level), so each test uses its own groups and all
//       our aligners leave their group once a test is done.

const aligners: MarginsAligner[] = [];

afterEach(() => {
  for (const aligner of aligners) {
    aligner.setGroup(undefined);
  }

  aligners.length = 0;
});

interface TestAligner {
  aligner: MarginsAligner;
  nbOfCalls: () => number;
}

const testAligner = (group?: PlotGroup, naturalMargins?: Margins, axis: AlignAxis = 'x'): TestAligner => {
  // Return an aligner that counts how many times its shared margins have changed, after having given it the given
  // natural margins, if any, and having had it join the given group, if any.

  let nbOfCalls = 0;
  const aligner = new MarginsAligner(axis, () => {
    ++nbOfCalls;
  });

  aligners.push(aligner);

  if (naturalMargins) {
    aligner.setNaturalMargins(naturalMargins);
  }

  aligner.setGroup(group);

  return { aligner, nbOfCalls: () => nbOfCalls };
};

// sameMargins().

describe('sameMargins()', () => {
  it('returns whether some margins are the same', () => {
    expect(sameMargins({ start: 1, end: 2 }, { start: 1, end: 2 })).toBe(true);
    expect(sameMargins({ start: 1, end: 2 }, { start: 3, end: 2 })).toBe(false);
    expect(sameMargins({ start: 1, end: 2 }, { start: 1, end: 3 })).toBe(false);
  });

  it('returns whether the outer part of some start margins is the same', () => {
    expect(sameMargins({ start: 1, end: 2, outerStart: 1 }, { start: 1, end: 2, outerStart: 1 })).toBe(true);
    expect(sameMargins({ start: 1, end: 2, outerStart: 0 }, { start: 1, end: 2 })).toBe(true);
    expect(sameMargins({ start: 1, end: 2, outerStart: 1 }, { start: 1, end: 2 })).toBe(false);
    expect(sameMargins({ start: 1, end: 2, innerEnd: 1 }, { start: 1, end: 2, innerEnd: 1 })).toBe(true);
    expect(sameMargins({ start: 1, end: 2, innerEnd: 0 }, { start: 1, end: 2 })).toBe(true);
    expect(sameMargins({ start: 1, end: 2, innerEnd: 1 }, { start: 1, end: 2 })).toBe(false);
  });

  it('returns that no margins are only the same as no margins', () => {
    expect(sameMargins(undefined, undefined)).toBe(true);
    expect(sameMargins({ start: 1, end: 2 }, undefined)).toBe(false);
    expect(sameMargins(undefined, { start: 1, end: 2 })).toBe(false);
  });
});

// usedMargins().

describe('usedMargins()', () => {
  it('uses its natural margins if it has no shared margins', () => {
    expect(usedMargins({ start: 1, end: 2 }, undefined)).toEqual({ start: 1, end: 2, outerStart: 0, innerEnd: 0 });
    expect(usedMargins({ start: 5, end: 6, outerStart: 3, innerEnd: 4 }, undefined)).toEqual({
      start: 5,
      end: 6,
      outerStart: 3,
      innerEnd: 4
    });
  });

  it('uses its shared margins if they are bigger than its natural margins', () => {
    expect(usedMargins({ start: 1, end: 2 }, { start: 3, end: 4 })).toEqual({
      start: 3,
      end: 4,
      outerStart: 0,
      innerEnd: 0
    });
    expect(
      usedMargins({ start: 5, end: 6, outerStart: 3, innerEnd: 4 }, { start: 9, end: 10, outerStart: 7, innerEnd: 8 })
    ).toEqual({ start: 9, end: 10, outerStart: 7, innerEnd: 8 });
  });

  it('never uses less than its natural margins', () => {
    // Note: this is the case of a plot which natural margins have grown, but which hasn't shared them yet.

    expect(usedMargins({ start: 3, end: 4 }, { start: 1, end: 2 })).toEqual({
      start: 3,
      end: 4,
      outerStart: 0,
      innerEnd: 0
    });
    expect(usedMargins({ start: 3, end: 2 }, { start: 1, end: 4 })).toEqual({
      start: 3,
      end: 4,
      outerStart: 0,
      innerEnd: 0
    });
    expect(
      usedMargins({ start: 9, end: 10, outerStart: 7, innerEnd: 8 }, { start: 5, end: 6, outerStart: 3, innerEnd: 4 })
    ).toEqual({ start: 9, end: 10, outerStart: 7, innerEnd: 8 });
  });

  it('uses the outer part of its start margin on its own', () => {
    // Our plot needs 50 pixels for its Y axis (and its title) and 10 pixels for its plot title, while another plot of
    // its group needs 40 pixels for its Y axis and 30 pixels for its legend. So, it uses 30 pixels for its plot title
    // and still needs 50 pixels for its Y axis, i.e. more than its shared start margin.

    expect(usedMargins({ start: 60, end: 0, outerStart: 10 }, { start: 70, end: 0, outerStart: 30 })).toEqual({
      start: 80,
      end: 0,
      outerStart: 30,
      innerEnd: 0
    });

    // The other plot of its group now needs 60 pixels for its Y axis, so it uses its shared start margin.

    expect(usedMargins({ start: 60, end: 0, outerStart: 10 }, { start: 90, end: 0, outerStart: 30 })).toEqual({
      start: 90,
      end: 0,
      outerStart: 30,
      innerEnd: 0
    });

    // Our plot needs more room for its plot title than its group shares, so it uses what it needs.

    expect(usedMargins({ start: 60, end: 0, outerStart: 40 }, { start: 50, end: 0, outerStart: 30 })).toEqual({
      start: 60,
      end: 0,
      outerStart: 40,
      innerEnd: 0
    });
  });

  it('uses the inner part of its end margin on its own', () => {
    // Our plot needs 20 pixels for its X axis and 15 pixels for its plot title, while another plot of its group needs
    // 30 pixels for its X axis and nothing else. So, it uses 30 pixels for its X axis and still needs 15 pixels for its
    // plot title, i.e. more than its shared end margin.

    expect(usedMargins({ start: 0, end: 35, innerEnd: 20 }, { start: 0, end: 35, innerEnd: 30 })).toEqual({
      start: 0,
      end: 45,
      outerStart: 0,
      innerEnd: 30
    });

    // The other plot of its group now also has a legend at the bottom, so it uses its shared end margin.

    expect(usedMargins({ start: 0, end: 35, innerEnd: 20 }, { start: 0, end: 80, innerEnd: 30 })).toEqual({
      start: 0,
      end: 80,
      outerStart: 0,
      innerEnd: 30
    });

    // Our plot needs more room for its X axis than its group shares, so it uses what it needs.

    expect(usedMargins({ start: 0, end: 35, innerEnd: 20 }, { start: 0, end: 25, innerEnd: 10 })).toEqual({
      start: 0,
      end: 35,
      outerStart: 0,
      innerEnd: 20
    });
  });

  it('uses the same margins once a plot that is alone in its group shares the margins it was laid out with', () => {
    // Our plot gets laid out with its new natural margins, which are bigger than its shared margins, i.e. the natural
    // margins that it last shared.

    const NATURAL_MARGINS: Margins = { start: 70, end: 90, outerStart: 30, innerEnd: 5 };

    const { aligner, nbOfCalls } = testAligner(Symbol('group'), { start: 50, end: 20, outerStart: 10, innerEnd: 5 });
    const laidOutMargins = usedMargins(NATURAL_MARGINS, aligner.sharedMargins());
    const nbOfCallsSoFar = nbOfCalls();

    expect(laidOutMargins).toEqual({ start: 70, end: 90, outerStart: 30, innerEnd: 5 });

    // It then shares its new natural margins, so its shared margins change, but not the margins that it uses, i.e. it
    // doesn't need to be laid out again.

    aligner.setNaturalMargins(NATURAL_MARGINS);

    expect(nbOfCalls()).toBe(nbOfCallsSoFar + 1);
    expect(aligner.sharedMargins()).toEqual({ start: 70, end: 90, outerStart: 30, innerEnd: 5 });
    expect(sameMargins(usedMargins(NATURAL_MARGINS, aligner.sharedMargins()), laidOutMargins)).toBe(true);
  });

  it('uses the same margins once a plot that needs the biggest margins of its group shares them', () => {
    const NATURAL_MARGINS: Margins = { start: 60, end: 30 };
    const OTHER_NATURAL_MARGINS: Margins = { start: 40, end: 10 };

    const group = Symbol('group');
    const { aligner } = testAligner(group, { start: 50, end: 20 });
    const { aligner: otherAligner } = testAligner(group, { start: 40, end: 10 });
    const laidOutMargins = usedMargins(NATURAL_MARGINS, aligner.sharedMargins());
    const otherLaidOutMargins = usedMargins(OTHER_NATURAL_MARGINS, otherAligner.sharedMargins());

    aligner.setNaturalMargins(NATURAL_MARGINS);

    // Our plot doesn't need to be laid out again, but the other plot of its group does.

    expect(sameMargins(usedMargins(NATURAL_MARGINS, aligner.sharedMargins()), laidOutMargins)).toBe(true);
    expect(sameMargins(usedMargins(OTHER_NATURAL_MARGINS, otherAligner.sharedMargins()), otherLaidOutMargins)).toBe(
      false
    );
  });

  it('uses other margins once another plot of its group shares bigger or smaller margins', () => {
    const NATURAL_MARGINS: Margins = { start: 50, end: 20 };

    const group = Symbol('group');
    const { aligner } = testAligner(group, NATURAL_MARGINS);
    const { aligner: otherAligner } = testAligner(group, { start: 40, end: 10 });
    let laidOutMargins = usedMargins(NATURAL_MARGINS, aligner.sharedMargins());

    // The other plot of its group needs a bigger start margin, so our plot needs to be laid out again.

    otherAligner.setNaturalMargins({ start: 60, end: 10 });

    expect(sameMargins(usedMargins(NATURAL_MARGINS, aligner.sharedMargins()), laidOutMargins)).toBe(false);

    laidOutMargins = usedMargins(NATURAL_MARGINS, aligner.sharedMargins());

    expect(laidOutMargins).toEqual({ start: 60, end: 20, outerStart: 0, innerEnd: 0 });

    // The other plot of its group needs a smaller start margin again, so our plot needs to be laid out again.

    otherAligner.setNaturalMargins({ start: 40, end: 10 });

    expect(sameMargins(usedMargins(NATURAL_MARGINS, aligner.sharedMargins()), laidOutMargins)).toBe(false);

    laidOutMargins = usedMargins(NATURAL_MARGINS, aligner.sharedMargins());

    // The other plot of its group needs other margins that are still smaller than ours, so our shared margins don't
    // change and our plot doesn't need to be laid out again.

    otherAligner.setNaturalMargins({ start: 45, end: 15 });

    expect(sameMargins(usedMargins(NATURAL_MARGINS, aligner.sharedMargins()), laidOutMargins)).toBe(true);
  });

  it('uses its natural margins again once it has left its group', () => {
    const NATURAL_MARGINS: Margins = { start: 50, end: 20 };

    const group = Symbol('group');
    const { aligner } = testAligner(group, NATURAL_MARGINS);

    testAligner(group, { start: 60, end: 30 });

    const laidOutMargins = usedMargins(NATURAL_MARGINS, aligner.sharedMargins());

    aligner.setGroup(undefined);

    expect(sameMargins(usedMargins(NATURAL_MARGINS, aligner.sharedMargins()), laidOutMargins)).toBe(false);
    expect(usedMargins(NATURAL_MARGINS, aligner.sharedMargins())).toEqual({
      start: 50,
      end: 20,
      outerStart: 0,
      innerEnd: 0
    });
  });
});

// MarginsAligner.

describe('MarginsAligner', () => {
  it('has no shared margins if it is not in a group', () => {
    const plot = testAligner(undefined, { start: 10, end: 20 });

    expect(plot.aligner.sharedMargins()).toBeUndefined();
    expect(plot.nbOfCalls()).toBe(0);
  });

  it('has no shared margins if no plot in its group knows its natural margins', () => {
    const group = Symbol('group');
    const plot1 = testAligner(group);
    const plot2 = testAligner(group);

    expect(plot1.aligner.sharedMargins()).toBeUndefined();
    expect(plot2.aligner.sharedMargins()).toBeUndefined();
    expect(plot1.nbOfCalls()).toBe(0);
    expect(plot2.nbOfCalls()).toBe(0);
  });

  it('shares its natural margins if it is alone in its group', () => {
    const plot = testAligner(Symbol('group'));

    plot.aligner.setNaturalMargins({ start: 10, end: 20 });

    expect(plot.aligner.sharedMargins()).toEqual({ start: 10, end: 20 });
    expect(plot.nbOfCalls()).toBe(1);
  });

  it('shares the biggest natural margins of the plots in its group', () => {
    const group = Symbol('group');
    const plot1 = testAligner(group, { start: 30, end: 20 });
    const plot2 = testAligner(group, { start: 10, end: 40 });
    const plot3 = testAligner(group);

    for (const plot of [plot1, plot2, plot3]) {
      expect(plot.aligner.sharedMargins()).toEqual({ start: 30, end: 40 });
    }

    expect(plot1.nbOfCalls()).toBe(2);
    expect(plot2.nbOfCalls()).toBe(1);
    expect(plot3.nbOfCalls()).toBe(1);
  });

  it('shares the outer part of the start margins separately from the rest of them', () => {
    // Our first plot has a wide Y axis, while our second plot has a narrow Y axis and a plot title on the left. So,
    // both plots must leave room for a plot title on the left and a wide Y axis, so that their Y axis titles line up.

    const group = Symbol('group');
    const plot1 = testAligner(group, { start: 60, end: 20 });
    const plot2 = testAligner(group, { start: 50, end: 10, outerStart: 24 });

    for (const plot of [plot1, plot2]) {
      expect(plot.aligner.sharedMargins()).toEqual({ start: 84, end: 20, outerStart: 24 });
    }

    // Our second plot no longer has a plot title on the left.

    plot2.aligner.setNaturalMargins({ start: 26, end: 10 });

    for (const plot of [plot1, plot2]) {
      expect(plot.aligner.sharedMargins()).toEqual({ start: 60, end: 20 });
    }

    expect(plot1.nbOfCalls()).toBe(3);
    expect(plot2.nbOfCalls()).toBe(2);
  });

  it('shares the inner part of the end margins separately from the rest of them', () => {
    // Our first plot has a wide legend, while our second plot has a narrow legend and a plot title on the right
    // (between its plotting area and its legend). So, both plots must leave room for a plot title on the right and for
    // a wide legend, so that their legends line up.

    const group = Symbol('group');
    const plot1 = testAligner(group, { start: 10, end: 100 });
    const plot2 = testAligner(group, { start: 10, end: 80, innerEnd: 24 });

    for (const plot of [plot1, plot2]) {
      expect(plot.aligner.sharedMargins()).toEqual({ start: 10, end: 124, innerEnd: 24 });
    }

    // Our second plot no longer has a plot title on the right.

    plot2.aligner.setNaturalMargins({ start: 10, end: 56 });

    for (const plot of [plot1, plot2]) {
      expect(plot.aligner.sharedMargins()).toEqual({ start: 10, end: 100 });
    }

    expect(plot1.nbOfCalls()).toBe(3);
    expect(plot2.nbOfCalls()).toBe(2);
  });

  it('shares the X axis part of the bottom margins separately from the rest of them', () => {
    // Our first plot has an X axis without a title and a plot title at the bottom (below its X axis), while our second
    // plot has an X axis with a title. So, both plots must leave room for an X axis with a title and for a plot title
    // at the bottom, so that their plot titles line up.

    const group = Symbol('group');
    const plot1 = testAligner(group, { start: 0, end: 44, innerEnd: 20 });
    const plot2 = testAligner(group, { start: 0, end: 37, innerEnd: 37 });

    for (const plot of [plot1, plot2]) {
      expect(plot.aligner.sharedMargins()).toEqual({ start: 0, end: 61, innerEnd: 37 });
    }

    expect(plot1.nbOfCalls()).toBe(2);
    expect(plot2.nbOfCalls()).toBe(1);
  });

  it('only lets its plot know when its shared margins change', () => {
    const group = Symbol('group');
    const plot1 = testAligner(group, { start: 30, end: 40 });
    const plot2 = testAligner(group, { start: 10, end: 20 });

    // The natural margins of our second plot change, but they are still smaller than those of our first plot.

    plot2.aligner.setNaturalMargins({ start: 20, end: 30 });

    expect(plot1.nbOfCalls()).toBe(1);
    expect(plot2.nbOfCalls()).toBe(1);

    // The natural margins of our second plot don't change.

    plot2.aligner.setNaturalMargins({ start: 20, end: 30 });

    expect(plot1.nbOfCalls()).toBe(1);
    expect(plot2.nbOfCalls()).toBe(1);

    // The natural margins of our second plot become the biggest ones.

    plot2.aligner.setNaturalMargins({ start: 50, end: 30 });

    expect(plot1.aligner.sharedMargins()).toEqual({ start: 50, end: 40 });
    expect(plot2.aligner.sharedMargins()).toEqual({ start: 50, end: 40 });
    expect(plot1.nbOfCalls()).toBe(2);
    expect(plot2.nbOfCalls()).toBe(2);
  });

  it('keeps a copy of the natural margins it is given', () => {
    const naturalMargins = { start: 10, end: 20 };
    const plot = testAligner(Symbol('group'), naturalMargins);

    naturalMargins.start = 100;

    plot.aligner.setNaturalMargins(naturalMargins);

    expect(plot.aligner.sharedMargins()).toEqual({ start: 100, end: 20 });
    expect(plot.nbOfCalls()).toBe(2);
  });

  it('shrinks the shared margins of a group when a plot leaves it', () => {
    const group = Symbol('group');
    const plot1 = testAligner(group, { start: 10, end: 20 });
    const plot2 = testAligner(group, { start: 30, end: 40 });

    plot2.aligner.setGroup(undefined);

    expect(plot1.aligner.sharedMargins()).toEqual({ start: 10, end: 20 });
    expect(plot2.aligner.sharedMargins()).toBeUndefined();
    expect(plot1.nbOfCalls()).toBe(3);
    expect(plot2.nbOfCalls()).toBe(2);
  });

  it('does nothing if it is to join the group it is already in', () => {
    const group = Symbol('group');
    const plot = testAligner(group, { start: 10, end: 20 });

    plot.aligner.setGroup(group);

    expect(plot.aligner.sharedMargins()).toEqual({ start: 10, end: 20 });
    expect(plot.nbOfCalls()).toBe(1);
  });

  it('can move from one group to another', () => {
    const group1 = Symbol('group1');
    const group2 = Symbol('group2');
    const plot1 = testAligner(group1, { start: 10, end: 20 });
    const plot2 = testAligner(group2, { start: 30, end: 40 });
    const plot3 = testAligner(group1, { start: 50, end: 60 });

    plot3.aligner.setGroup(group2);

    expect(plot1.aligner.sharedMargins()).toEqual({ start: 10, end: 20 });
    expect(plot2.aligner.sharedMargins()).toEqual({ start: 50, end: 60 });
    expect(plot3.aligner.sharedMargins()).toEqual({ start: 50, end: 60 });
  });

  it('shares its natural margins with a group it joins later', () => {
    const group = Symbol('group');
    const plot1 = testAligner(group, { start: 10, end: 20 });
    const plot2 = testAligner(undefined, { start: 30, end: 40 });

    plot2.aligner.setGroup(group);

    expect(plot1.aligner.sharedMargins()).toEqual({ start: 30, end: 40 });
    expect(plot2.aligner.sharedMargins()).toEqual({ start: 30, end: 40 });
  });

  it('puts plots with the same string in the same group', () => {
    const plot1 = testAligner('alignUtils.test', { start: 10, end: 20 });
    const plot2 = testAligner('alignUtils.test', { start: 30, end: 40 });

    expect(plot1.aligner.sharedMargins()).toEqual({ start: 30, end: 40 });
    expect(plot2.aligner.sharedMargins()).toEqual({ start: 30, end: 40 });
  });

  it('puts plots with different symbols with the same description in different groups', () => {
    const plot1 = testAligner(Symbol('group'), { start: 10, end: 20 });
    const plot2 = testAligner(Symbol('group'), { start: 30, end: 40 });

    expect(plot1.aligner.sharedMargins()).toEqual({ start: 10, end: 20 });
    expect(plot2.aligner.sharedMargins()).toEqual({ start: 30, end: 40 });
  });

  it('keeps the groups of different axes separate', () => {
    const plot1 = testAligner('alignUtils.test.axes', { start: 10, end: 20 }, 'x');
    const plot2 = testAligner('alignUtils.test.axes', { start: 30, end: 40 }, 'y');
    const plot3 = testAligner('alignUtils.test.axes', { start: 0, end: 35 }, 'y');

    expect(plot1.aligner.sharedMargins()).toEqual({ start: 10, end: 20 });
    expect(plot2.aligner.sharedMargins()).toEqual({ start: 30, end: 40 });
    expect(plot3.aligner.sharedMargins()).toEqual({ start: 30, end: 40 });
  });

  it('forgets about a group once it is empty', () => {
    // Our first plot leaves our group, which becomes empty, so our second plot only gets its own margins when joining a
    // group with the same name.

    const plot1 = testAligner('alignUtils.test.empty', { start: 30, end: 40 });

    plot1.aligner.setGroup(undefined);

    const plot2 = testAligner('alignUtils.test.empty', { start: 10, end: 20 });

    expect(plot2.aligner.sharedMargins()).toEqual({ start: 10, end: 20 });
  });

  it('keeps the plots of a group in agreement if a plot joins it while they are told about their margins', () => {
    // Our first plot makes a third plot join our group as soon as it gets told about the shared margins that our second
    // plot gives it. Our third plot has the biggest natural margins, which all our plots should end up with, including
    // our second plot, which only gets told about its new shared margins after our first plot.

    const group = Symbol('group');
    let joinGroup = false;
    let plot3: TestAligner | undefined;
    const plot1Aligner = new MarginsAligner('x', () => {
      if (joinGroup) {
        joinGroup = false;

        plot3 = testAligner(group, { start: 50, end: 60 });
      }
    });

    aligners.push(plot1Aligner);

    plot1Aligner.setNaturalMargins({ start: 10, end: 20 });
    plot1Aligner.setGroup(group);

    joinGroup = true;

    const plot2 = testAligner(group, { start: 30, end: 40 });

    expect(plot3).toBeDefined();
    expect(plot1Aligner.sharedMargins()).toEqual({ start: 50, end: 60 });
    expect(plot2.aligner.sharedMargins()).toEqual({ start: 50, end: 60 });
    expect(plot3?.aligner.sharedMargins()).toEqual({ start: 50, end: 60 });
  });

  it('tells whether its group has legends on both sides', () => {
    // Our first plot has a legend on the left, which is only on one side, even once our second plot has one on the left
    // too.

    const group = Symbol('group');
    const plot1 = testAligner(group);
    const plot2 = testAligner(group);

    plot1.aligner.setLegendSides({ start: true, end: false });
    plot2.aligner.setLegendSides({ start: true, end: false });

    expect(plot1.aligner.legendsOnBothSides()).toBe(false);
    expect(plot2.aligner.legendsOnBothSides()).toBe(false);
    expect(plot1.nbOfCalls()).toBe(0);
    expect(plot2.nbOfCalls()).toBe(0);

    // Our second plot moves its legend to the right, so our group has legends on both sides.

    plot2.aligner.setLegendSides({ start: false, end: true });

    expect(plot1.aligner.legendsOnBothSides()).toBe(true);
    expect(plot2.aligner.legendsOnBothSides()).toBe(true);
    expect(plot1.nbOfCalls()).toBe(1);
    expect(plot2.nbOfCalls()).toBe(1);

    // Telling our second plot the same sides again changes nothing.

    plot2.aligner.setLegendSides({ start: false, end: true });

    expect(plot1.nbOfCalls()).toBe(1);
    expect(plot2.nbOfCalls()).toBe(1);

    // Our second plot leaves our group, so our group has a legend on one side only again, and our second plot is no
    // longer in a group.

    plot2.aligner.setGroup(undefined);

    expect(plot1.aligner.legendsOnBothSides()).toBe(false);
    expect(plot2.aligner.legendsOnBothSides()).toBe(false);
    expect(plot1.nbOfCalls()).toBe(2);
    expect(plot2.nbOfCalls()).toBe(2);
  });

  it('has no legends on both sides if it is not in a group', () => {
    const plot = testAligner();

    plot.aligner.setLegendSides({ start: true, end: false });

    expect(plot.aligner.legendsOnBothSides()).toBe(false);
    expect(plot.nbOfCalls()).toBe(0);
  });

  it('tells whether its group has legends on both sides independently of its shared margins', () => {
    // Our plots don't know their natural margins yet, but they already know whether they have legends on both sides,
    // and our shared margins don't affect it once they are known.

    const group = Symbol('group');
    const plot1 = testAligner(group);
    const plot2 = testAligner(group);

    plot1.aligner.setLegendSides({ start: true, end: false });
    plot2.aligner.setLegendSides({ start: false, end: true });

    expect(plot1.aligner.sharedMargins()).toBeUndefined();
    expect(plot1.aligner.legendsOnBothSides()).toBe(true);

    plot1.aligner.setNaturalMargins({ start: 10, end: 20 });

    expect(plot1.aligner.sharedMargins()).toEqual({ start: 10, end: 20 });
    expect(plot2.aligner.sharedMargins()).toEqual({ start: 10, end: 20 });
    expect(plot1.aligner.legendsOnBothSides()).toBe(true);
    expect(plot2.aligner.legendsOnBothSides()).toBe(true);
  });
});
