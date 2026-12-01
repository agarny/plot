import { afterEach, describe, expect, it } from 'bun:test';

import { type Margins, MarginsAligner, sameMargins } from './alignUtils';
import type { PlotGroup } from './common';

// Note: our groups are shared by all our tests (since they are module-level), so each test uses its own groups and
//       all our aligners leave their group once a test is done.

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

const testAligner = (group?: PlotGroup, naturalMargins?: Margins): TestAligner => {
  // Return an aligner that counts how many times its shared margins have changed, after having given it the given
  // natural margins, if any, and having had it join the given group, if any.

  let nbOfCalls = 0;
  const aligner = new MarginsAligner(() => {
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
    expect(sameMargins({ left: 1, right: 2 }, { left: 1, right: 2 })).toBe(true);
    expect(sameMargins({ left: 1, right: 2 }, { left: 3, right: 2 })).toBe(false);
    expect(sameMargins({ left: 1, right: 2 }, { left: 1, right: 3 })).toBe(false);
  });

  it('returns that no margins are only the same as no margins', () => {
    expect(sameMargins(undefined, undefined)).toBe(true);
    expect(sameMargins({ left: 1, right: 2 }, undefined)).toBe(false);
    expect(sameMargins(undefined, { left: 1, right: 2 })).toBe(false);
  });
});

// MarginsAligner.

describe('MarginsAligner', () => {
  it('has no shared margins if it is not in a group', () => {
    const plot = testAligner(undefined, { left: 10, right: 20 });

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

    plot.aligner.setNaturalMargins({ left: 10, right: 20 });

    expect(plot.aligner.sharedMargins()).toEqual({ left: 10, right: 20 });
    expect(plot.nbOfCalls()).toBe(1);
  });

  it('shares the biggest natural margins of the plots in its group', () => {
    const group = Symbol('group');
    const plot1 = testAligner(group, { left: 30, right: 20 });
    const plot2 = testAligner(group, { left: 10, right: 40 });
    const plot3 = testAligner(group);

    for (const plot of [plot1, plot2, plot3]) {
      expect(plot.aligner.sharedMargins()).toEqual({ left: 30, right: 40 });
    }

    expect(plot1.nbOfCalls()).toBe(2);
    expect(plot2.nbOfCalls()).toBe(1);
    expect(plot3.nbOfCalls()).toBe(1);
  });

  it('only lets its plot know when its shared margins change', () => {
    const group = Symbol('group');
    const plot1 = testAligner(group, { left: 30, right: 40 });
    const plot2 = testAligner(group, { left: 10, right: 20 });

    // The natural margins of our second plot change, but they are still smaller than those of our first plot.

    plot2.aligner.setNaturalMargins({ left: 20, right: 30 });

    expect(plot1.nbOfCalls()).toBe(1);
    expect(plot2.nbOfCalls()).toBe(1);

    // The natural margins of our second plot don't change.

    plot2.aligner.setNaturalMargins({ left: 20, right: 30 });

    expect(plot1.nbOfCalls()).toBe(1);
    expect(plot2.nbOfCalls()).toBe(1);

    // The natural margins of our second plot become the biggest ones.

    plot2.aligner.setNaturalMargins({ left: 50, right: 30 });

    expect(plot1.aligner.sharedMargins()).toEqual({ left: 50, right: 40 });
    expect(plot2.aligner.sharedMargins()).toEqual({ left: 50, right: 40 });
    expect(plot1.nbOfCalls()).toBe(2);
    expect(plot2.nbOfCalls()).toBe(2);
  });

  it('keeps a copy of the natural margins it is given', () => {
    const naturalMargins = { left: 10, right: 20 };
    const plot = testAligner(Symbol('group'), naturalMargins);

    naturalMargins.left = 100;

    plot.aligner.setNaturalMargins(naturalMargins);

    expect(plot.aligner.sharedMargins()).toEqual({ left: 100, right: 20 });
    expect(plot.nbOfCalls()).toBe(2);
  });

  it('shrinks the shared margins of a group when a plot leaves it', () => {
    const group = Symbol('group');
    const plot1 = testAligner(group, { left: 10, right: 20 });
    const plot2 = testAligner(group, { left: 30, right: 40 });

    plot2.aligner.setGroup(undefined);

    expect(plot1.aligner.sharedMargins()).toEqual({ left: 10, right: 20 });
    expect(plot2.aligner.sharedMargins()).toBeUndefined();
    expect(plot1.nbOfCalls()).toBe(3);
    expect(plot2.nbOfCalls()).toBe(2);
  });

  it('does nothing if it is to join the group it is already in', () => {
    const group = Symbol('group');
    const plot = testAligner(group, { left: 10, right: 20 });

    plot.aligner.setGroup(group);

    expect(plot.aligner.sharedMargins()).toEqual({ left: 10, right: 20 });
    expect(plot.nbOfCalls()).toBe(1);
  });

  it('can move from one group to another', () => {
    const group1 = Symbol('group1');
    const group2 = Symbol('group2');
    const plot1 = testAligner(group1, { left: 10, right: 20 });
    const plot2 = testAligner(group2, { left: 30, right: 40 });
    const plot3 = testAligner(group1, { left: 50, right: 60 });

    plot3.aligner.setGroup(group2);

    expect(plot1.aligner.sharedMargins()).toEqual({ left: 10, right: 20 });
    expect(plot2.aligner.sharedMargins()).toEqual({ left: 50, right: 60 });
    expect(plot3.aligner.sharedMargins()).toEqual({ left: 50, right: 60 });
  });

  it('shares its natural margins with a group it joins later', () => {
    const group = Symbol('group');
    const plot1 = testAligner(group, { left: 10, right: 20 });
    const plot2 = testAligner(undefined, { left: 30, right: 40 });

    plot2.aligner.setGroup(group);

    expect(plot1.aligner.sharedMargins()).toEqual({ left: 30, right: 40 });
    expect(plot2.aligner.sharedMargins()).toEqual({ left: 30, right: 40 });
  });

  it('puts plots with the same string in the same group', () => {
    const plot1 = testAligner('alignUtils.test', { left: 10, right: 20 });
    const plot2 = testAligner('alignUtils.test', { left: 30, right: 40 });

    expect(plot1.aligner.sharedMargins()).toEqual({ left: 30, right: 40 });
    expect(plot2.aligner.sharedMargins()).toEqual({ left: 30, right: 40 });
  });

  it('puts plots with different symbols with the same description in different groups', () => {
    const plot1 = testAligner(Symbol('group'), { left: 10, right: 20 });
    const plot2 = testAligner(Symbol('group'), { left: 30, right: 40 });

    expect(plot1.aligner.sharedMargins()).toEqual({ left: 10, right: 20 });
    expect(plot2.aligner.sharedMargins()).toEqual({ left: 30, right: 40 });
  });

  it('forgets about a group once it is empty', () => {
    // Our first plot leaves our group, which becomes empty, so our second plot only gets its own margins when joining
    // a group with the same name.

    const plot1 = testAligner('alignUtils.test.empty', { left: 30, right: 40 });

    plot1.aligner.setGroup(undefined);

    const plot2 = testAligner('alignUtils.test.empty', { left: 10, right: 20 });

    expect(plot2.aligner.sharedMargins()).toEqual({ left: 10, right: 20 });
  });

  it('keeps the plots of a group in agreement if a plot joins it while they are told about their new shared margins', () => {
    // Our first plot makes a third plot join our group as soon as it gets told about the shared margins that our second
    // plot gives it. Our third plot has the biggest natural margins, which all our plots should end up with, including
    // our second plot, which only gets told about its new shared margins after our first plot.

    const group = Symbol('group');
    let joinGroup = false;
    let plot3: TestAligner | undefined;
    const plot1Aligner = new MarginsAligner(() => {
      if (joinGroup) {
        joinGroup = false;

        plot3 = testAligner(group, { left: 50, right: 60 });
      }
    });

    aligners.push(plot1Aligner);

    plot1Aligner.setNaturalMargins({ left: 10, right: 20 });
    plot1Aligner.setGroup(group);

    joinGroup = true;

    const plot2 = testAligner(group, { left: 30, right: 40 });

    expect(plot3).toBeDefined();
    expect(plot1Aligner.sharedMargins()).toEqual({ left: 50, right: 60 });
    expect(plot2.aligner.sharedMargins()).toEqual({ left: 50, right: 60 });
    expect(plot3?.aligner.sharedMargins()).toEqual({ left: 50, right: 60 });
  });
});
