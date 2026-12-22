import { describe, expect, it } from 'bun:test';

import { randomGenerator } from '../../test.utils';
import {
  type Extremum,
  isValidRange,
  paddedRange,
  partialRange,
  pinchedRange,
  type Range,
  scaledRange
} from './rangeUtils';

// Some helpers.

const MAX_NB_OF_ZOOMS = 5000;

const zoomUntilDone = (range: Range, centre: number, factor: number): 'invalid' | 'unchanged' => {
  // Scale the given range by the given factor around the given centre until it becomes invalid or stops changing (e.g.
  // once its ends are next to our centre), checking that it remains valid (and keeps the given centre) until then, and
  // return how it ended.

  let currentRange = range;

  for (let i = 0; i < MAX_NB_OF_ZOOMS; ++i) {
    const newRange = scaledRange(currentRange, centre, factor);

    if (!isValidRange(newRange)) {
      return 'invalid';
    }

    if (newRange[0] === currentRange[0] && newRange[1] === currentRange[1]) {
      return 'unchanged';
    }

    expect(newRange[0]).toBeLessThanOrEqual(centre);
    expect(newRange[1]).toBeGreaterThanOrEqual(centre);

    currentRange = newRange;
  }

  throw new Error(`Still zooming after ${MAX_NB_OF_ZOOMS} zooms.`);
};

// isValidRange().

describe('isValidRange()', () => {
  it('accepts a range which minimum is smaller than its maximum', () => {
    expect(isValidRange([0, 1])).toBe(true);
    expect(isValidRange([-1e300, -1e299])).toBe(true);
    expect(isValidRange([1e-300, 2e-300])).toBe(true);
    expect(isValidRange([-0.5 * Number.MAX_VALUE, 0.5 * Number.MAX_VALUE])).toBe(true);
    expect(isValidRange([1, 1 + Number.EPSILON])).toBe(true);
    expect(isValidRange([0, Number.MIN_VALUE])).toBe(true);
  });

  it('rejects a range which ends are the same number or in the wrong order', () => {
    expect(isValidRange([1, 1])).toBe(false);
    expect(isValidRange([0, -0])).toBe(false);
    expect(isValidRange([1, 0])).toBe(false);
  });

  it('rejects a range which ends or length are not finite', () => {
    expect(isValidRange([Number.NaN, 1])).toBe(false);
    expect(isValidRange([0, Number.NaN])).toBe(false);
    expect(isValidRange([Number.NEGATIVE_INFINITY, 0])).toBe(false);
    expect(isValidRange([0, Number.POSITIVE_INFINITY])).toBe(false);
    expect(isValidRange([-Number.MAX_VALUE, Number.MAX_VALUE])).toBe(false);
  });
});

// scaledRange().

describe('scaledRange()', () => {
  it('scales a range around a centre', () => {
    expect(scaledRange([0, 10], 5, 0.5)).toEqual([2.5, 7.5]);
    expect(scaledRange([0, 10], 0, 2)).toEqual([0, 20]);
    expect(scaledRange([0, 10], 8, 0.5)).toEqual([4, 9]);
    expect(scaledRange([-4, 4], 0, 1)).toEqual([-4, 4]);
  });

  it('ends up invalid or unchanged when zooming in, and invalid when zooming out, keeping its centre', () => {
    // Note: zooming in eventually makes the two ends of our range the same number or the numbers next to our centre
    //       (which zooming in further doesn't change), while zooming out eventually makes its length infinite.

    const random = randomGenerator(42);

    for (let i = 0; i < 100; ++i) {
      const min = (random() - 0.5) * 10 ** Math.floor(-20 + 40 * random());
      const max = min + 10 ** Math.floor(-10 + 20 * random()) * (1 + random());
      const centre = min + (max - min) * random();

      expect(['invalid', 'unchanged']).toContain(zoomUntilDone([min, max], centre, 0.5));
      expect(zoomUntilDone([min, max], centre, 2)).toBe('invalid');
    }
  });
});

// pinchedRange().

describe('pinchedRange()', () => {
  it('scales a range so that a value moves from one fraction of it to another', () => {
    expect(pinchedRange([0, 10], 0.5, 0.5, 0.5)).toEqual([2.5, 7.5]);
    expect(pinchedRange([0, 10], 0.5, 0.25, 1)).toEqual([2.5, 12.5]);
    expect(pinchedRange([0, 10], 0, 0, 2)).toEqual([0, 20]);
  });

  it('keeps the pinched value under the fingers', () => {
    const random = randomGenerator(42);

    for (let i = 0; i < 1000; ++i) {
      const range: Range = [random() - 0.5, 1 + random()];
      const startFraction = random();
      const fraction = random();
      const factor = 0.1 + 10 * random();
      const value = range[0] + (range[1] - range[0]) * startFraction;
      const newRange = pinchedRange(range, startFraction, fraction, factor);

      expect(newRange[1] - newRange[0]).toBeCloseTo((range[1] - range[0]) * factor, 9);
      expect(newRange[0] + (newRange[1] - newRange[0]) * fraction).toBeCloseTo(value, 9);
    }
  });
});

// partialRange().

describe('partialRange()', () => {
  it('uses both ends if they are given, in increasing order', () => {
    expect(partialRange([0, 10], undefined)).toEqual([0, 10]);
    expect(partialRange([10, 0], undefined)).toEqual([0, 10]);
    expect(partialRange([0, 10], [-5, 5])).toEqual([0, 10]);
  });

  it('widens a zero-width range by 1 or 1ppm, whichever is bigger', () => {
    expect(partialRange([3, 3], undefined)).toEqual([2, 4]);
    expect(partialRange([0, 0], [-5, 5])).toEqual([-1, 1]);
    expect(partialRange([-1e9, -1e9], undefined)).toEqual([-1e9 - 1000, -1e9 + 1000]);
  });

  it('uses the autorange if no end is given', () => {
    expect(partialRange([undefined, undefined], [-5, 5])).toEqual([-5, 5]);
    expect(partialRange([undefined, undefined], undefined)).toBeUndefined();
  });

  it('returns a copy of the autorange', () => {
    const AUTO_RANGE: Range = [-5, 5];

    const range = partialRange([undefined, undefined], AUTO_RANGE);

    expect(range).toEqual(AUTO_RANGE);
    expect(range).not.toBe(AUTO_RANGE);
  });

  it('takes the missing end from the autorange', () => {
    expect(partialRange([0, undefined], [-5, 5])).toEqual([0, 5]);
    expect(partialRange([undefined, 0], [-5, 5])).toEqual([-5, 0]);
    expect(partialRange([-10, undefined], [-5, 5])).toEqual([-10, 5]);
    expect(partialRange([undefined, 10], [-5, 5])).toEqual([-5, 10]);
  });

  it('extends from the given end if the autorange is on the wrong side of it or if there is no autorange', () => {
    expect(partialRange([10, undefined], [-5, 5])).toEqual([10, 11]);
    expect(partialRange([5, undefined], [-5, 5])).toEqual([5, 6]);
    expect(partialRange([undefined, -10], [-5, 5])).toEqual([-11, -10]);
    expect(partialRange([undefined, -5], [-5, 5])).toEqual([-6, -5]);
    expect(partialRange([0, undefined], undefined)).toEqual([0, 1]);
    expect(partialRange([undefined, 1e9], undefined)).toEqual([1e9 - 1000, 1e9]);
  });
});

// paddedRange().

describe('paddedRange()', () => {
  it('returns a tight range without any padding', () => {
    expect(paddedRange([{ value: 0, padding: 0 }], [{ value: 10, padding: 0 }], 100)).toEqual([0, 10]);
  });

  it('pads both ends so that the extrema are their padding away from the ends of the axis', () => {
    // Note: 10 units over 100 - 2 * 10 = 80 pixels, i.e. 0.125 unit per pixel, so 10 pixels is 1.25 units.

    expect(paddedRange([{ value: 0, padding: 10 }], [{ value: 10, padding: 10 }], 100)).toEqual([-1.25, 11.25]);
  });

  it('pads only the end that has some padding (e.g. when the other end is given)', () => {
    // Note: 10 units over 100 - 20 = 80 pixels, i.e. 0.125 unit per pixel, so 20 pixels is 2.5 units.

    expect(paddedRange([{ value: 0, padding: 0 }], [{ value: 10, padding: 20 }], 100)).toEqual([0, 12.5]);
    expect(paddedRange([{ value: 0, padding: 20 }], [{ value: 10, padding: 0 }], 100)).toEqual([-2.5, 10]);
  });

  it('fits all the extrema, each with its own padding', () => {
    const MIN_EXTREMA: Extremum[] = [
      { value: 0, padding: 5 },
      { value: 2, padding: 30 }
    ];
    const MAX_EXTREMA: Extremum[] = [
      { value: 10, padding: 5 },
      { value: 8, padding: 30 }
    ];

    const range = paddedRange(MIN_EXTREMA, MAX_EXTREMA, 100);

    expect(range).toBeDefined();

    if (range) {
      const valuePerPixel = (range[1] - range[0]) / 100;

      for (const extremum of MIN_EXTREMA) {
        expect(extremum.value - range[0]).toBeGreaterThanOrEqual(extremum.padding * valuePerPixel - 1e-12);
      }

      for (const extremum of MAX_EXTREMA) {
        expect(range[1] - extremum.value).toBeGreaterThanOrEqual(extremum.padding * valuePerPixel - 1e-12);
      }
    }
  });

  it('ignores the maximum extrema that are not above a minimum extremum', () => {
    expect(
      paddedRange(
        [{ value: 0, padding: 0 }],
        [
          { value: 10, padding: 0 },
          { value: -5, padding: 50 }
        ],
        100
      )
    ).toEqual([0, 10]);
  });

  it('returns undefined if there is no room for the padding or no valid pair of extrema', () => {
    expect(paddedRange([{ value: 0, padding: 60 }], [{ value: 10, padding: 60 }], 100)).toBeUndefined();
    expect(paddedRange([{ value: 10, padding: 0 }], [{ value: 0, padding: 0 }], 100)).toBeUndefined();
    expect(paddedRange([{ value: 5, padding: 0 }], [{ value: 5, padding: 0 }], 100)).toBeUndefined();
  });
});
