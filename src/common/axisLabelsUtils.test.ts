import { describe, expect, it } from 'bun:test';

import {
  type SortedAxisLabels,
  labelIndicesBetween,
  labelOf,
  nearestLabelIndex,
  pickLabelIndices,
  sortedAxisLabels
} from './axisLabelsUtils';

// Some helpers.

const textsOf = (labels: SortedAxisLabels): string[] =>
  Array.from({ length: labels.length }, (_value, index: number) => labels.text(index));

// sortedAxisLabels().

describe('sortedAxisLabels()', () => {
  it('keeps sorted labels as they are', () => {
    const res = sortedAxisLabels({ values: [1, 2, 3], texts: ['a', 'b', 'c'] });

    expect(Array.from(res.values).slice(0, res.length)).toEqual([1, 2, 3]);
    expect(textsOf(res)).toEqual(['a', 'b', 'c']);
  });

  it('sorts unsorted labels', () => {
    const res = sortedAxisLabels({ values: Float64Array.from([3, 1, 2]), texts: ['c', 'a', 'b'] });

    expect(Array.from(res.values).slice(0, res.length)).toEqual([1, 2, 3]);
    expect(textsOf(res)).toEqual(['a', 'b', 'c']);
  });

  it('ignores non-finite values, missing texts, and repeated values', () => {
    const res = sortedAxisLabels({
      values: [2, Number.NaN, 1, 2, Number.POSITIVE_INFINITY, 3, 4],
      texts: ['b', 'nan', 'a', 'b2', 'inf', 'c']
    });

    expect(Array.from(res.values).slice(0, res.length)).toEqual([1, 2, 3]);
    expect(textsOf(res)).toEqual(['a', 'b', 'c']);
  });

  it('uses sorted values as they are and only reads the texts that are needed', () => {
    const values = Float64Array.from({ length: 1_000_000 }, (_value, index: number) => index);
    const readIndices: number[] = [];
    const texts = new Proxy({ length: values.length } as ArrayLike<string>, {
      get: (target: ArrayLike<string>, property: string | symbol): unknown => {
        if (property === 'length') {
          return target.length;
        }

        readIndices.push(Number(property));

        return `#${String(property)}`;
      }
    });
    const res = sortedAxisLabels({ values, texts });

    expect(res.values).toBe(values);
    expect(readIndices).toEqual([]);
    expect(labelOf(res, 123_456)).toBe('#123456');
    expect(readIndices).toEqual([123_456]);
  });

  it('only sorts a labels object once', () => {
    const LABELS = { values: [2, 1], texts: ['b', 'a'] };

    expect(sortedAxisLabels(LABELS)).toBe(sortedAxisLabels(LABELS));
  });

  it('only sorts the same values and texts once, even if they are given through a new labels object', () => {
    const values = [2, 1];
    const texts = ['b', 'a'];
    const res = sortedAxisLabels({ values, texts });

    expect(sortedAxisLabels({ values, texts })).toBe(res);

    values.push(3);
    texts.push('c');

    const newRes = sortedAxisLabels({ values, texts });

    expect(newRes).not.toBe(res);
    expect(textsOf(newRes)).toEqual(['a', 'b', 'c']);
    expect(sortedAxisLabels({ values, texts })).toBe(newRes);
  });

  it('takes into account texts that are replaced for the same values', () => {
    const VALUES = [2, 1];

    const res = sortedAxisLabels({ values: VALUES, texts: ['b', 'a'] });
    const newRes = sortedAxisLabels({ values: VALUES, texts: ['B', 'A'] });

    expect(newRes).not.toBe(res);
    expect(textsOf(newRes)).toEqual(['A', 'B']);
  });

  it('only sorts the same values once per texts, even if they are given with other texts in between', () => {
    const VALUES = [2, 1];
    const X_TEXTS = ['b', 'a'];
    const Y_TEXTS = ['B', 'A'];

    const xRes = sortedAxisLabels({ values: VALUES, texts: X_TEXTS });
    const yRes = sortedAxisLabels({ values: VALUES, texts: Y_TEXTS });

    expect(yRes).not.toBe(xRes);
    expect(sortedAxisLabels({ values: VALUES, texts: X_TEXTS })).toBe(xRes);
    expect(sortedAxisLabels({ values: VALUES, texts: Y_TEXTS })).toBe(yRes);
    expect(textsOf(xRes)).toEqual(['a', 'b']);
    expect(textsOf(yRes)).toEqual(['A', 'B']);
  });

  it('only sorts the same values and texts once when their texts are a string', () => {
    const VALUES = [2, 1];

    const res = sortedAxisLabels({ values: VALUES, texts: 'ba' });

    expect(sortedAxisLabels({ values: VALUES, texts: ['B', 'A'] })).not.toBe(res);
    expect(sortedAxisLabels({ values: VALUES, texts: 'ba' })).toBe(res);
    expect(textsOf(res)).toEqual(['a', 'b']);
  });

  it('takes into account labels that are appended to a labels object', () => {
    const labels = { values: [1, 2], texts: ['a', 'b'] };
    const res = sortedAxisLabels(labels);

    labels.values.push(3);
    labels.texts.push('c');

    const newRes = sortedAxisLabels(labels);

    expect(newRes).not.toBe(res);
    expect(newRes.length).toBe(3);
    expect(labelOf(newRes, 3)).toBe('c');
    expect(sortedAxisLabels(labels)).toBe(newRes);
  });

  it('returns the same object when only values or only texts are appended to a labels object', () => {
    const labels = { values: [1, 2], texts: ['a', 'b'] };
    const res = sortedAxisLabels(labels);

    labels.texts.push('c');

    expect(sortedAxisLabels(labels)).toBe(res);

    labels.values.push(3, 4);

    const newRes = sortedAxisLabels(labels);

    expect(newRes).not.toBe(res);
    expect(newRes.length).toBe(3);
    expect(labelOf(newRes, 3)).toBe('c');

    labels.values.push(5);

    expect(sortedAxisLabels(labels)).toBe(newRes);
  });

  it('only checks the values that are appended to sorted values', () => {
    const readIndices: number[] = [];
    const rawValues = [1, 2, 3];
    const values = new Proxy(rawValues, {
      get: (target: number[], property: string | symbol): unknown => {
        if (typeof property === 'string' && /^\d+$/.test(property)) {
          readIndices.push(Number(property));
        }

        return Reflect.get(target, property);
      }
    });
    const labels = { values, texts: ['a', 'b', 'c', 'd', 'e'] };

    sortedAxisLabels(labels);

    readIndices.length = 0;

    rawValues.push(4, 5);

    expect(sortedAxisLabels(labels).length).toBe(5);
    expect([...new Set(readIndices)].sort()).toEqual([2, 3, 4]);
  });

  it('takes into account values and texts that are replaced in a labels object', () => {
    const labels = { values: Float64Array.from([1, 2]), texts: ['a', 'b'] };
    const res = sortedAxisLabels(labels);

    labels.values = Float64Array.from([1, 2, 3]);
    labels.texts = ['a', 'b', 'c'];

    const newRes = sortedAxisLabels(labels);

    expect(newRes).not.toBe(res);
    expect(newRes.values).toBe(labels.values);
    expect(labelOf(newRes, 3)).toBe('c');
  });

  it('merges the labels that are appended to unsorted values', () => {
    const labels = { values: [3, 1, 2], texts: ['c', 'a', 'b'] };

    sortedAxisLabels(labels);

    labels.values.push(0, 2.5, 1, Number.NaN, 4);
    labels.texts.push('z', 'bc', 'a2', 'nan', 'd');

    const res = sortedAxisLabels(labels);

    expect(Array.from(res.values)).toEqual([0, 1, 2, 2.5, 3, 4]);
    expect(textsOf(res)).toEqual(['z', 'a', 'b', 'bc', 'c', 'd']);
  });

  it('appends in place the labels that come after sorted labels with a non-finite or repeated value', () => {
    const labels = { values: [1, Number.NaN, 2, 2, 3], texts: ['a', 'nan', 'b', 'b2', 'c'] };
    const res = sortedAxisLabels(labels);

    labels.values.push(3, 4, Number.NaN);
    labels.texts.push('c2', 'd', 'nan2');

    const newRes = sortedAxisLabels(labels);

    expect(Array.from(newRes.values)).toEqual([1, 2, 3, 4]);
    expect(textsOf(newRes)).toEqual(['a', 'b', 'c', 'd']);
    expect(Array.from(res.values)).toEqual([1, 2, 3]);

    labels.values.push(5);
    labels.texts.push('e');

    const newerRes = sortedAxisLabels(labels);

    expect(Array.from(newerRes.values)).toEqual([1, 2, 3, 4, 5]);
    expect(textsOf(newerRes)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect((newerRes.values as Float64Array).buffer).toBe((newRes.values as Float64Array).buffer);
    expect(Array.from(newRes.values)).toEqual([1, 2, 3, 4]);

    labels.values.push(0);
    labels.texts.push('z');

    const mergedRes = sortedAxisLabels(labels);

    expect(Array.from(mergedRes.values)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(textsOf(mergedRes)).toEqual(['z', 'a', 'b', 'c', 'd', 'e']);
  });

  it('merges appended labels as if all the labels had been sorted at once', () => {
    let seed = 42;
    const random = (): number => {
      seed = (seed * 16_807) % 2_147_483_647;

      return seed / 2_147_483_647;
    };
    const labels = { values: [] as number[], texts: [] as string[] };

    for (let i = 0; i < 50; ++i) {
      const nbOfNewLabels = Math.floor(10 * random());

      for (let j = 0; j < nbOfNewLabels; ++j) {
        // Note: we use few distinct values, so that some values are labelled more than once.

        labels.values.push(random() < 0.05 ? Number.NaN : Math.floor(100 * random()));
        labels.texts.push(`#${labels.texts.length}`);
      }

      const res = sortedAxisLabels(labels);
      const expected = sortedAxisLabels({ values: [...labels.values], texts: [...labels.texts] });

      expect(Array.from(res.values)).toEqual(Array.from(expected.values));
      expect(textsOf(res)).toEqual(textsOf(expected));
    }
  });

  it('appends or merges appended labels as if all the labels had been sorted at once', () => {
    let seed = 7;
    const random = (): number => {
      seed = (seed * 16_807) % 2_147_483_647;

      return seed / 2_147_483_647;
    };
    const labels = { values: [] as number[], texts: [] as string[] };
    let value = 0;

    for (let i = 0; i < 200; ++i) {
      const nbOfNewLabels = Math.floor(5 * random());

      for (let j = 0; j < nbOfNewLabels; ++j) {
        // Note: our values mostly increase, but some of them are not finite, repeated, or smaller than the previous
        //       one, so that our appended labels are sometimes appended and sometimes merged.

        const someRandom = random();

        if (someRandom < 0.03) {
          labels.values.push(Number.NaN);
        } else if (someRandom < 0.06) {
          labels.values.push(value - Math.floor(10 * random()));
        } else {
          value += someRandom < 0.2 ? 0 : 1;

          labels.values.push(value);
        }

        labels.texts.push(`#${labels.texts.length}`);
      }

      const res = sortedAxisLabels(labels);
      const expected = sortedAxisLabels({ values: [...labels.values], texts: [...labels.texts] });

      expect(Array.from(res.values)).toEqual(Array.from(expected.values));
      expect(textsOf(res)).toEqual(textsOf(expected));
    }
  });

  it('sorts again sorted values to which unsorted values are appended', () => {
    const labels = { values: [1, 3], texts: ['a', 'c'] };

    sortedAxisLabels(labels);

    labels.values.push(2);
    labels.texts.push('b');

    const res = sortedAxisLabels(labels);

    expect(Array.from(res.values)).toEqual([1, 2, 3]);
    expect(labelOf(res, 2)).toBe('b');
  });
});

// labelIndicesBetween().

describe('labelIndicesBetween()', () => {
  const labels = sortedAxisLabels({ values: [0, 10, 20, 30, 40], texts: ['a', 'b', 'c', 'd', 'e'] });

  it('returns the labels in range', () => {
    expect(labelIndicesBetween(labels, 5, 35)).toEqual([1, 3]);
    expect(labelIndicesBetween(labels, 10, 30)).toEqual([1, 3]);
    expect(labelIndicesBetween(labels, -100, 100)).toEqual([0, 4]);
  });

  it('allows for floating point errors at the ends of the range', () => {
    expect(labelIndicesBetween(labels, 10 + 1e-12, 30 - 1e-12)).toEqual([1, 3]);
  });

  it('returns an empty range if there are no labels in range', () => {
    const [first, last] = labelIndicesBetween(labels, 11, 19);

    expect(first).toBeGreaterThan(last);
  });

  it('returns the labels in range along a logarithmic axis, whatever its range', () => {
    const logLabels = sortedAxisLabels({
      values: Array.from({ length: 17 }, (_value, i: number) => 10 ** (i - 6)),
      texts: Array.from({ length: 17 }, (_value, i: number) => `1e${i - 6}`)
    });

    expect(labelIndicesBetween(logLabels, 0, 10, true)).toEqual([6, 16]);
    expect(labelIndicesBetween(logLabels, Math.log10(1e-3), Math.log10(1e3), true)).toEqual([3, 9]);
    expect(labelIndicesBetween(logLabels, -400, 2, true)).toEqual([0, 8]);
    expect(labelIndicesBetween(logLabels, 5, 400, true)).toEqual([11, 16]);
    expect(labelIndicesBetween(logLabels, -400, 400, true)).toEqual([0, 16]);

    const [first, last] = labelIndicesBetween(logLabels, Math.log10(1.5), Math.log10(9.5), true);

    expect(first).toBeGreaterThan(last);
  });

  it('never returns labels which value is 0 or less along a logarithmic axis', () => {
    const logLabels = sortedAxisLabels({ values: [-10, 0, 1, 10, 100], texts: ['-10', '0', '1', '10', '100'] });

    expect(labelIndicesBetween(logLabels, -400, 3, true)).toEqual([2, 4]);
    expect(labelIndicesBetween(logLabels, -1e6, 1e6, true)).toEqual([2, 4]);

    const [first, last] = labelIndicesBetween(logLabels, -800, -400, true);

    expect(first).toBeGreaterThan(last);
  });
});

// labelOf().

describe('labelOf()', () => {
  const labels = sortedAxisLabels({ values: [0, 0.1, 1e9 + 0.001, 1e9 + 0.002], texts: ['zero', 'a', 'b', 'c'] });

  it('returns the label of a value', () => {
    expect(labelOf(labels, 0)).toBe('zero');
    expect(labelOf(labels, 0.1)).toBe('a');
    expect(labelOf(labels, 1e9 + 0.002)).toBe('c');
  });

  it('allows for floating point errors', () => {
    expect(labelOf(labels, 10 ** Math.log10(0.1))).toBe('a');
  });

  it('allows for the floating point errors of a value along a logarithmic axis, whatever its magnitude', () => {
    for (const exponent of [-300, -200, -100, -50, 50, 100, 200, 300]) {
      const values = Array.from({ length: 100 }, (_value, i: number) => (1 + 0.09 * i) * 10 ** exponent);
      const someLabels = sortedAxisLabels({ values, texts: values.map(String) });

      for (const value of values) {
        expect(labelOf(someLabels, 10 ** Math.log10(value))).toBe(String(value));
      }
    }
  });

  it('returns nothing for a value without a label', () => {
    expect(labelOf(labels, 0.05)).toBeUndefined();
    expect(labelOf(labels, 1e9 + 0.0015)).toBeUndefined();
    expect(labelOf(labels, 2e9)).toBeUndefined();
    expect(labelOf(labels, Number.NaN)).toBeUndefined();
  });
});

// nearestLabelIndex().

describe('nearestLabelIndex()', () => {
  const labels = sortedAxisLabels({ values: [0, 1, 10, 11, 12], texts: ['a', 'b', 'c', 'd', 'e'] });

  it('returns the index of the label nearest the given value', () => {
    expect(nearestLabelIndex(labels, 4, 0, 4)).toBe(1);
    expect(nearestLabelIndex(labels, 7, 0, 4)).toBe(2);
    expect(nearestLabelIndex(labels, 11.2, 0, 4)).toBe(3);
  });

  it('returns the index of the first label when two labels are as near', () => {
    expect(nearestLabelIndex(labels, 5.5, 0, 4)).toBe(1);
  });

  it('only returns an index between the given first and last ones', () => {
    expect(nearestLabelIndex(labels, -5, 1, 3)).toBe(1);
    expect(nearestLabelIndex(labels, 0, 1, 3)).toBe(1);
    expect(nearestLabelIndex(labels, 20, 1, 3)).toBe(3);
  });

  it('returns the given first index, without reading any label, when there is at most one label in range', () => {
    const readIndices: number[] = [];
    const values = new Proxy([0, 1, 10, 11, 12], {
      get: (target: number[], property: string | symbol): unknown => {
        if (typeof property === 'string' && /^-?\d+$/.test(property)) {
          readIndices.push(Number(property));
        }

        return Reflect.get(target, property);
      }
    });
    const someLabels = sortedAxisLabels({ values, texts: ['a', 'b', 'c', 'd', 'e'] });

    readIndices.length = 0;

    expect(nearestLabelIndex(someLabels, -5, 0, -1)).toBe(0);
    expect(nearestLabelIndex(someLabels, 5, 2, 1)).toBe(2);
    expect(nearestLabelIndex(someLabels, 20, 5, 4)).toBe(5);
    expect(nearestLabelIndex(someLabels, 5, 3, 3)).toBe(3);
    expect(readIndices).toEqual([]);
  });

  it('compares decimal logarithms along a logarithmic axis', () => {
    const logLabels = sortedAxisLabels({ values: [1, 1000], texts: ['a', 'b'] });

    expect(nearestLabelIndex(logLabels, 1.4, 0, 1, true)).toBe(0);
    expect(nearestLabelIndex(logLabels, 1.5, 0, 1, true)).toBe(0);
    expect(nearestLabelIndex(logLabels, 1.6, 0, 1, true)).toBe(1);
    expect(nearestLabelIndex(logLabels, 2, 0, 1, true)).toBe(1);
  });

  it('returns the first or last label when ten to the power of the given value underflows or overflows', () => {
    const logLabels = sortedAxisLabels({ values: [1e-300, 1, 1e300], texts: ['a', 'b', 'c'] });

    expect(nearestLabelIndex(logLabels, -1000, 0, 2, true)).toBe(0);
    expect(nearestLabelIndex(logLabels, 1000, 0, 2, true)).toBe(2);
  });
});

// pickLabelIndices().

describe('pickLabelIndices()', () => {
  it('returns all the labels if they fit', () => {
    expect(pickLabelIndices(0, 4, 10, () => true)).toEqual([0, 1, 2, 3, 4]);
  });

  it('returns no labels if there are none', () => {
    expect(pickLabelIndices(3, 2, 10, () => true)).toEqual([]);
  });

  it('returns every nth label, with n a nice step, until they fit', () => {
    expect(pickLabelIndices(0, 20, 100, (indices: number[]) => indices.length <= 5)).toEqual([0, 5, 10, 15, 20]);
    expect(pickLabelIndices(3, 27, 100, (indices: number[]) => indices.length <= 3)).toEqual([10, 20]);
  });

  it('picks the same labels when panning', () => {
    const fit = (indices: number[]): boolean => indices.length <= 4;

    expect(pickLabelIndices(0, 30, 100, fit)).toEqual([0, 10, 20, 30]);
    expect(pickLabelIndices(7, 37, 100, fit)).toEqual([10, 20, 30]);
  });

  it('only looks at as many labels as there can be', () => {
    let maxNbOfIndices = 0;

    expect(
      pickLabelIndices(0, 999_999, 10, (indices: number[]) => {
        maxNbOfIndices = Math.max(maxNbOfIndices, indices.length);

        return true;
      })
    ).toHaveLength(10);
    expect(maxNbOfIndices).toBeLessThanOrEqual(10);
  });

  it('shows the middle label when no labels fit', () => {
    expect(pickLabelIndices(6, 8, 100, () => false)).toEqual([7]);
    expect(pickLabelIndices(6, 9, 100, () => false)).toEqual([8]);
  });

  it('shows the given middle label when no labels fit', () => {
    expect(pickLabelIndices(6, 8, 100, () => false, 8)).toEqual([8]);
    expect(pickLabelIndices(6, 8, 100, () => false, 42)).toEqual([8]);
  });

  it('shows the middle label rather than the single label of a step, without checking that it fits', () => {
    let fitCalled = false;
    const fit = (indices: number[]): boolean => {
      fitCalled ||= indices.length === 1;

      return false;
    };

    expect(pickLabelIndices(0, 3, 100, fit)).toEqual([2]);
    expect(pickLabelIndices(0, 3, 100, fit, 1)).toEqual([1]);
    expect(pickLabelIndices(11, 19, 100, fit)).toEqual([15]);
    expect(pickLabelIndices(41, 59, 100, fit)).toEqual([50]);
    expect(pickLabelIndices(5, 5, 100, fit, 7)).toEqual([5]);
    expect(fitCalled).toBe(false);
  });

  it('also shows the last label, if it is in view and fits', () => {
    const fit = (indices: number[]): boolean => {
      for (let i = 1; i < indices.length; ++i) {
        if ((indices[i] as number) - (indices[i - 1] as number) < 101) {
          return false;
        }
      }

      return true;
    };

    // The last label is neither a multiple of our step nor, for the last view, alongside another multiple that fits.

    expect(pickLabelIndices(0, 999, 10, fit, undefined, 999)).toEqual([0, 200, 400, 600, 800, 999]);
    expect(pickLabelIndices(529, 999, 10, fit, undefined, 999)).toEqual([600, 800, 999]);
    expect(pickLabelIndices(614, 999, 10, fit, 999, 999)).toEqual([800, 999]);

    // The last label is not in view.

    expect(pickLabelIndices(0, 950, 10, fit, undefined, 999)).toEqual([0, 200, 400, 600, 800]);

    // The last label is a multiple of our step.

    expect(pickLabelIndices(0, 1000, 10, fit, undefined, 1000)).toEqual([0, 200, 400, 600, 800, 1000]);
  });

  it('only shows the last label on top of the multiples of our step', () => {
    const fit = (indices: number[]): boolean => {
      for (let i = 1; i < indices.length; ++i) {
        if ((indices[i] as number) - (indices[i - 1] as number) < 2) {
          return false;
        }
      }

      return true;
    };

    // The last label is too close to the last multiple, so we don't show it rather than drop that multiple.

    expect(pickLabelIndices(0, 9, 10, fit, undefined, 9)).toEqual([0, 2, 4, 6, 8]);

    // There would be too many labels with the last label.

    expect(pickLabelIndices(0, 9, 5, () => true, undefined, 9)).toEqual([0, 2, 4, 6, 8]);
  });

  it('shows the middle label rather than the last label alone', () => {
    expect(pickLabelIndices(6, 9, 100, () => false, undefined, 9)).toEqual([8]);
    expect(pickLabelIndices(11, 19, 100, (indices: number[]) => indices.length <= 1, 15, 19)).toEqual([15]);
  });

  it('shows the middle label when there can only be one, without checking that it fits', () => {
    let fitCalled = false;

    expect(
      pickLabelIndices(6, 8, 1, () => {
        fitCalled = true;

        return false;
      })
    ).toEqual([7]);
    expect(fitCalled).toBe(false);
  });
});
