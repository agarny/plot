import { afterEach, beforeEach, describe, expect, it, type Mock, mock, spyOn } from 'bun:test';

import {
  type ClientBounds,
  cancelFrame,
  cssColor,
  downloadFile,
  EMPTY_FLOAT64_ARRAY,
  formatError,
  isLayoutAncestor,
  layoutShadowRoots,
  observeSize,
  requestFrame,
  sanitiseHtml,
  sleep,
  visibleBounds,
  windowSize,
  waitForNextPaint
} from './common';

afterEach(() => {
  mock.restore();
});

// Some helpers.

const setTimeoutCalls = (): [callback: () => void, delay: number | undefined][] => {
  // Mock setTimeout() and return the calls that are made to it, so that we can check their delay and run their callback
  // when we want.

  const res: [callback: () => void, delay: number | undefined][] = [];

  spyOn(globalThis, 'setTimeout').mockImplementation(((callback: () => void, delay?: number) => {
    res.push([callback, delay]);

    return 0;
  }) as typeof setTimeout);

  return res;
};

// formatError().

describe('formatError()', () => {
  it('returns the message of an error, or converts anything else to a string', () => {
    expect(formatError(new Error('Something went wrong.'))).toBe('Something went wrong.');
    expect(formatError(123)).toBe('123');
  });
});

// downloadFile().

describe('downloadFile()', () => {
  let createObjectURL: Mock<typeof URL.createObjectURL>;
  let revokeObjectURL: Mock<typeof URL.revokeObjectURL>;
  let clickedLinks: HTMLAnchorElement[];

  beforeEach(() => {
    createObjectURL = spyOn(URL, 'createObjectURL').mockReturnValue('blob:url');
    revokeObjectURL = spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    clickedLinks = [];

    spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      // Check that our link is in the document when it gets clicked (some browsers require it).

      expect(document.body.contains(this)).toBe(true);

      clickedLinks.push(this);
    });
  });

  it('downloads some text as a file of the given type', async () => {
    downloadFile('data.csv', 'a,b\n1,2\n', 'text/csv');

    const blob = createObjectURL.mock.calls[0]?.[0] as Blob;

    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe('text/csv');
    expect(await blob.text()).toBe('a,b\n1,2\n');
    expect(clickedLinks.length).toBe(1);
    expect(clickedLinks[0]?.href).toBe('blob:url');
    expect(clickedLinks[0]?.download).toBe('data.csv');
    expect(document.body.contains(clickedLinks[0] as Node)).toBe(false);
  });

  it('downloads a blob as is', () => {
    const blob = new Blob(['<svg/>'], { type: 'image/svg+xml' });

    downloadFile('plot.svg', blob, 'text/plain');

    expect(createObjectURL).toHaveBeenCalledWith(blob);
  });

  it('only revokes its object URL once the download has had plenty of time to start', () => {
    const calls = setTimeoutCalls();

    downloadFile('data.csv', '', 'text/csv');

    expect(revokeObjectURL).not.toHaveBeenCalled();
    expect(calls.length).toBe(1);
    expect(calls[0]?.[1]).toBe(60000);

    calls[0]?.[0]();

    expect(revokeObjectURL).toHaveBeenCalledWith('blob:url');
  });
});

// sanitiseHtml().

describe('sanitiseHtml()', () => {
  it('returns some text without any markup or character reference as is', () => {
    expect(sanitiseHtml(undefined)).toBe('');
    expect(sanitiseHtml('')).toBe('');
    expect(sanitiseHtml('Time (s)')).toBe('Time (s)');
  });

  it('keeps character references and escapes special characters', () => {
    expect(sanitiseHtml('a &amp; b')).toBe('a &amp; b');
    expect(sanitiseHtml('a &lt; b')).toBe('a &lt; b');
    expect(sanitiseHtml('a < b')).toBe('a &lt; b');
    expect(sanitiseHtml('&alpha;')).toBe('α');
  });

  it('keeps formatting elements, without their attributes', () => {
    expect(sanitiseHtml('<i>I<sub>K,r</sub></i>')).toBe('<i>I<sub>K,r</sub></i>');
    expect(sanitiseHtml('<b>b</b><br><code>c</code><em>e</em><strong>s</strong><sup>2</sup>')).toBe(
      '<b>b</b><br><code>c</code><em>e</em><strong>s</strong><sup>2</sup>'
    );
    expect(sanitiseHtml('<b style="color: red" onclick="alert(1)">b</b>')).toBe('<b>b</b>');
    expect(sanitiseHtml('<i class="pi pi-cog">i</i>')).toBe('<i>i</i>');
  });

  it('replaces other elements with their contents', () => {
    expect(sanitiseHtml('<span class="x">a <a href="https://example.com">link</a></span>')).toBe('a link');
    expect(sanitiseHtml('<div><p>a <i>b</i></p></div>')).toBe('a <i>b</i>');
  });

  it('removes elements whose contents are not meant to be shown as text', () => {
    expect(sanitiseHtml('a<script>alert(1)</script>b')).toBe('ab');
    expect(sanitiseHtml('a<style>body { color: red; }</style>b')).toBe('ab');
    expect(sanitiseHtml('a<template><b>t</b></template>b')).toBe('ab');
    expect(sanitiseHtml('a<select><option>o</option></select>b')).toBe('ab');
    expect(sanitiseHtml('a<textarea>t</textarea>b')).toBe('ab');

    // Elements that the HTML standard hides (and whose contents browsers parse as text, in the case of noembed and
    // noframes).

    expect(sanitiseHtml('a<datalist><option>o</option></datalist>b')).toBe('ab');
    expect(sanitiseHtml('a<noembed><b>n</b></noembed>b')).toBe('ab');
    expect(sanitiseHtml('a<noframes><b>n</b></noframes>b')).toBe('ab');
    expect(sanitiseHtml('<ruby>k<rp>(</rp><rt>r</rt><rp>)</rp></ruby>')).toBe('kr');
  });

  it('removes comments', () => {
    // Note: happy-dom drops top-level comments when parsing some HTML (unlike browsers), so we use a comment within an
    //       element.

    expect(sanitiseHtml('<b>a<!-- comment -->b</b>')).toBe('<b>ab</b>');
  });

  it('removes elements that could load or run something', () => {
    expect(sanitiseHtml('a<img src="x" onerror="alert(1)">b')).toBe('ab');
    expect(sanitiseHtml('a<svg><circle onload="alert(1)"/></svg>b')).toBe('ab');
  });

  it('caches its results, and clears its cache once it is full', () => {
    const parseFromString = spyOn(DOMParser.prototype, 'parseFromString');

    expect(sanitiseHtml('<b>cached</b>')).toBe('<b>cached</b>');
    expect(sanitiseHtml('<b>cached</b>')).toBe('<b>cached</b>');
    expect(parseFromString).toHaveBeenCalledTimes(1);

    // Fill our cache (which can hold 256 results), so that it gets cleared, and check that our first result is not
    // cached anymore.

    for (let i = 0; i < 256; ++i) {
      sanitiseHtml(`<b>${i}</b>`);
    }

    parseFromString.mockClear();

    expect(sanitiseHtml('<b>cached</b>')).toBe('<b>cached</b>');
    expect(parseFromString).toHaveBeenCalledTimes(1);
  });
});

// sleep().

describe('sleep()', () => {
  it('resolves after the given number of milliseconds', async () => {
    const calls = setTimeoutCalls();
    let resolved = false;
    const promise = sleep(100).then(() => {
      resolved = true;
    });

    await Bun.sleep(0);

    expect(resolved).toBe(false);
    expect(calls.length).toBe(1);
    expect(calls[0]?.[1]).toBe(100);

    calls[0]?.[0]();

    await promise;

    expect(resolved).toBe(true);
  });
});

// waitForNextPaint().

describe('waitForNextPaint()', () => {
  const visibilityState = (state: DocumentVisibilityState): void => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  };

  afterEach(() => {
    // Remove our own visibility state, so that our document uses its original one again.

    delete (document as { visibilityState?: DocumentVisibilityState }).visibilityState;
  });

  it('waits for two animation frames', async () => {
    const callbacks: FrameRequestCallback[] = [];

    spyOn(globalThis, 'requestAnimationFrame').mockImplementation((callback: FrameRequestCallback) =>
      callbacks.push(callback)
    );
    spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(() => {});

    let resolved = false;
    const promise = waitForNextPaint().then(() => {
      resolved = true;
    });

    expect(callbacks.length).toBe(1);

    callbacks[0]?.(0);

    await Bun.sleep(0);

    expect(callbacks.length).toBe(2);
    expect(resolved).toBe(false);

    callbacks[1]?.(0);

    await promise;

    expect(resolved).toBe(true);
  });

  it('does not wait if our document is hidden', async () => {
    const requestAnimationFrame = spyOn(globalThis, 'requestAnimationFrame');

    visibilityState('hidden');

    await waitForNextPaint();

    expect(requestAnimationFrame).not.toHaveBeenCalled();
  });

  it('stops waiting if our document gets hidden', async () => {
    const cancelAnimationFrame = spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(() => {});

    spyOn(globalThis, 'requestAnimationFrame').mockReturnValue(123);
    visibilityState('visible');

    const promise = waitForNextPaint();

    // A visibility change that doesn't hide our document doesn't stop us from waiting.

    document.dispatchEvent(new Event('visibilitychange'));

    expect(cancelAnimationFrame).not.toHaveBeenCalled();

    visibilityState('hidden');

    document.dispatchEvent(new Event('visibilitychange'));

    await promise;

    expect(cancelAnimationFrame).toHaveBeenCalledWith(123);
  });
});

// requestFrame() and cancelFrame().

describe('requestFrame() and cancelFrame()', () => {
  const animationFrames = (): FrameRequestCallback[] => {
    // Mock requestAnimationFrame() and return the callbacks that get passed to it, so that we can run them ourselves.

    const res: FrameRequestCallback[] = [];

    spyOn(globalThis, 'requestAnimationFrame').mockImplementation((callback: FrameRequestCallback) =>
      res.push(callback)
    );

    return res;
  };

  it('calls all of its callbacks from the same animation frame', () => {
    const frames = animationFrames();
    const calls: [name: string, time: number][] = [];

    requestFrame((time: number) => calls.push(['a', time]));
    requestFrame((time: number) => calls.push(['b', time]));

    expect(frames.length).toBe(1);
    expect(calls).toEqual([]);

    frames[0]?.(123);

    expect(calls).toEqual([
      ['a', 123],
      ['b', 123]
    ]);
  });

  it('runs the microtasks queued by its callbacks once all of them have been called', async () => {
    const frames = animationFrames();
    const calls: string[] = [];

    requestFrame(() => {
      calls.push('a');

      queueMicrotask(() => calls.push('microtask a'));
    });
    requestFrame(() => calls.push('b'));

    // Run our animation frame like a browser would, i.e. with a microtask checkpoint once it is done.

    await Promise.resolve().then(() => frames[0]?.(0));

    expect(calls).toEqual(['a', 'b', 'microtask a']);
  });

  it('calls a callback requested while its callbacks are being called in the next animation frame', () => {
    const frames = animationFrames();
    const calls: string[] = [];

    requestFrame(() => {
      calls.push('a');

      requestFrame(() => calls.push('b'));
    });

    frames[0]?.(0);

    expect(calls).toEqual(['a']);
    expect(frames.length).toBe(2);

    frames[1]?.(0);

    expect(calls).toEqual(['a', 'b']);
  });

  it('does not call a cancelled callback, even if it gets cancelled while its callbacks are being called', () => {
    const frames = animationFrames();
    const calls: string[] = [];

    const a = requestFrame(() => calls.push('a'));

    requestFrame(() => {
      calls.push('b');

      cancelFrame(c);
    });

    const c = requestFrame(() => calls.push('c'));

    cancelFrame(a);

    frames[0]?.(0);

    expect(calls).toEqual(['b']);
  });

  it('calls its other callbacks if a callback throws, and reports its error once they have been called', () => {
    const frames = animationFrames();
    const microtasks: VoidFunction[] = [];
    const error = new Error('Some error.');
    const calls: string[] = [];

    spyOn(globalThis, 'queueMicrotask').mockImplementation((callback: VoidFunction) => {
      microtasks.push(callback);
    });

    requestFrame(() => {
      throw error;
    });
    requestFrame(() => calls.push('b'));

    frames[0]?.(0);

    expect(calls).toEqual(['b']);
    expect(microtasks.length).toBe(1);
    expect(() => microtasks[0]?.()).toThrow(error);
  });
});

// observeSize().

describe('observeSize()', () => {
  // A fake ResizeObserver, which keeps track of the elements that it observes and lets us resize some of them.
  // Note: observeSize() creates its ResizeObserver the first time that it gets called, and keeps it, hence our fake is
  //       installed once for all of our tests.

  class FakeResizeObserver {
    static instances: FakeResizeObserver[] = [];

    callback: ResizeObserverCallback;
    observed = new Set<Element>();

    constructor(callback: ResizeObserverCallback) {
      this.callback = callback;

      FakeResizeObserver.instances.push(this);
    }

    observe(element: Element): void {
      this.observed.add(element);
    }

    unobserve(element: Element): void {
      this.observed.delete(element);
    }

    resize(elements: Element[]): void {
      this.callback(
        elements.map((target) => ({ target }) as ResizeObserverEntry),
        this as unknown as ResizeObserver
      );
    }
  }

  globalThis.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver;

  it('observes the size of its elements using one shared ResizeObserver', () => {
    const element1 = document.createElement('div');
    const element2 = document.createElement('div');
    const calls: string[] = [];
    const stop1 = observeSize(element1, () => calls.push('1'));
    const stop2 = observeSize(element2, () => calls.push('2'));
    const observer = FakeResizeObserver.instances[0] as FakeResizeObserver;

    expect(FakeResizeObserver.instances.length).toBe(1);
    expect([...observer.observed]).toEqual([element1, element2]);

    // Only the callbacks of the elements that got resized get called.

    observer.resize([element2]);
    observer.resize([element1, element2]);

    expect(calls).toEqual(['2', '1', '2']);

    // An element that we stop observing doesn't get its callback called anymore.

    stop1();

    observer.resize([element1, element2]);

    expect(calls).toEqual(['2', '1', '2', '2']);
    expect([...observer.observed]).toEqual([element2]);

    stop2();

    expect(observer.observed.size).toBe(0);
  });

  it('calls its other callbacks if a callback throws, and reports its error once they have been called', () => {
    const microtasks: VoidFunction[] = [];
    const error = new Error('Some error.');
    const element1 = document.createElement('div');
    const element2 = document.createElement('div');
    const calls: string[] = [];

    spyOn(globalThis, 'queueMicrotask').mockImplementation((callback: VoidFunction) => {
      microtasks.push(callback);
    });

    const stop1 = observeSize(element1, () => {
      throw error;
    });
    const stop2 = observeSize(element2, () => calls.push('2'));

    (FakeResizeObserver.instances[0] as FakeResizeObserver).resize([element1, element2]);

    expect(calls).toEqual(['2']);
    expect(microtasks.length).toBe(1);
    expect(() => microtasks[0]?.()).toThrow(error);

    stop1();
    stop2();
  });
});

// cssColor().

describe('cssColor()', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('returns a colour that is not a CSS variable as is', () => {
    const element = document.createElement('div');

    expect(cssColor('#4e79a7', element)).toBe('#4e79a7');
    expect(cssColor('rgb(1, 2, 3)', element)).toBe('rgb(1, 2, 3)');
    expect(cssColor('var(--color, red)', element)).toBe('var(--color, red)');
  });

  it('resolves a CSS variable for the given element', () => {
    // Note: happy-dom doesn't support the inheritance of CSS variables, so we define them on the elements themselves
    //       (their inheritance is the job of the browser, not of cssColor()).

    document.body.innerHTML = '<b style="--color: #123456"></b><i style="--color:  #abcdef  "></i>';

    expect(cssColor('var(--color)', document.querySelector('b') as Element)).toBe('#123456');
    expect(cssColor('var(--color)', document.querySelector('i') as Element)).toBe('#abcdef');
  });

  it('returns a CSS variable as is if it is not defined', () => {
    document.body.innerHTML = '<div></div>';

    expect(cssColor('var(--undefined-color)', document.querySelector('div') as Element)).toBe('var(--undefined-color)');
  });
});

// windowSize().

describe('windowSize()', () => {
  const setScrollingElement = (element: Element | null): void => {
    Object.defineProperty(document, 'scrollingElement', { configurable: true, value: element });
  };
  const setClientSize = (element: Element, width: number, height: number): void => {
    Object.defineProperties(element, {
      clientWidth: { configurable: true, value: width },
      clientHeight: { configurable: true, value: height }
    });
  };

  beforeEach(() => {
    setClientSize(document.documentElement, 1000, 3000);
    setClientSize(document.body, 985, 785);
  });

  afterEach(() => {
    Reflect.deleteProperty(document, 'scrollingElement');
  });

  it('returns the client size of the scrolling element of our document', () => {
    // Note: in quirks mode, the scrolling element of our document is its body, and the client size of its root element
    //       is that of our whole page.

    setScrollingElement(document.body);

    expect(windowSize(document)).toEqual({ width: 985, height: 785 });
  });

  it('returns the client size of the root element of our document if it has no scrolling element', () => {
    setScrollingElement(null);

    expect(windowSize(document)).toEqual({ width: 1000, height: 3000 });
  });
});

// visibleBounds().

describe('visibleBounds()', () => {
  // Note: happy-dom doesn't lay out our elements, so we give them the geometry that a browser would give them. It also
  //       doesn't expand the overflow shorthand, so we use overflow-x and overflow-y instead, nor does it assign an
  //       element to a slot, so we do it ourselves.

  const setGeometry = (
    element: Element,
    [left, top, width, height]: [number, number, number, number],
    border = 0,
    scrollbar = 0
  ): void => {
    spyOn(element, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(left, top, width + 2 * border + scrollbar, height + 2 * border + scrollbar)
    );

    Object.defineProperties(element, {
      clientLeft: { configurable: true, value: border },
      clientTop: { configurable: true, value: border },
      clientWidth: { configurable: true, value: width },
      clientHeight: { configurable: true, value: height }
    });
  };

  const bounds = (left: number, top: number, right: number, bottom: number): ClientBounds => {
    return { left, top, right, bottom };
  };

  beforeEach(() => {
    setGeometry(document.documentElement, [0, 0, 1000, 800]);

    Object.defineProperty(document, 'scrollingElement', { configurable: true, value: document.documentElement });
  });

  afterEach(() => {
    document.body.innerHTML = '';

    Reflect.deleteProperty(document, 'scrollingElement');
  });

  it('clips an area to our window', () => {
    document.body.innerHTML = '<div></div>';

    const element = document.querySelector('div') as Element;

    expect(visibleBounds(element, bounds(100, 200, 300, 400))).toEqual(bounds(100, 200, 300, 400));
    expect(visibleBounds(element, bounds(-100, -200, 1100, 900))).toEqual(bounds(0, 0, 1000, 800));
    expect(visibleBounds(element, bounds(900, 700, 1100, 900))).toEqual(bounds(900, 700, 1000, 800));
    expect(visibleBounds(element, bounds(1000, 100, 1100, 200))).toBeUndefined();
    expect(visibleBounds(element, bounds(100, -200, 200, 0))).toBeUndefined();
  });

  it('does not change the given area', () => {
    document.body.innerHTML = '<div></div>';

    const area = bounds(-100, -200, 1100, 900);

    visibleBounds(document.querySelector('div') as Element, area);

    expect(area).toEqual(bounds(-100, -200, 1100, 900));
  });

  it('clips an area to the padding box of an ancestor which overflow is not visible', () => {
    document.body.innerHTML =
      '<div id="scroll" style="overflow-x: auto; overflow-y: auto"><div id="plain"><div id="plot"></div></div></div>';

    const scroll = document.getElementById('scroll') as Element;
    const plain = document.getElementById('plain') as Element;
    const plot = document.getElementById('plot') as Element;

    // Note: an ancestor which overflow is visible doesn't clip anything, whatever its geometry.

    setGeometry(scroll, [100, 100, 300, 200], 2, 15);
    setGeometry(plain, [0, 0, 0, 0]);

    expect(visibleBounds(plot, bounds(150, 150, 250, 250))).toEqual(bounds(150, 150, 250, 250));
    expect(visibleBounds(plot, bounds(50, 250, 500, 600))).toEqual(bounds(102, 250, 402, 302));
    expect(visibleBounds(plot, bounds(150, 400, 250, 500))).toBeUndefined();
  });

  it('only clips an area along an axis which overflow is not visible', () => {
    document.body.innerHTML =
      '<div id="x" style="overflow-x: clip; overflow-y: visible"><div id="y" style="overflow-x: visible; overflow-y: clip"><div id="plot"></div></div></div>';

    const x = document.getElementById('x') as Element;
    const y = document.getElementById('y') as Element;
    const plot = document.getElementById('plot') as Element;

    setGeometry(x, [100, 100, 100, 100]);
    setGeometry(y, [300, 300, 100, 100]);

    expect(visibleBounds(plot, bounds(0, 0, 500, 500))).toEqual(bounds(100, 300, 200, 400));
  });

  it('ignores the overflow of our root element and of our body, which applies to our window', () => {
    document.body.innerHTML = '<div></div>';

    const element = document.querySelector('div') as Element;

    (document.documentElement as HTMLElement).style.overflowY = 'hidden';
    document.body.style.overflowY = 'hidden';
    setGeometry(document.body, [0, 0, 0, 0]);

    try {
      expect(visibleBounds(element, bounds(100, 200, 300, 400))).toEqual(bounds(100, 200, 300, 400));
    } finally {
      (document.documentElement as HTMLElement).style.overflowY = '';
      document.body.style.overflowY = '';
    }
  });

  it('does not clip an area to an ancestor which overflow does not apply', () => {
    for (const display of ['contents', 'inline']) {
      document.body.innerHTML =
        `<div id="clip" style="display: ${display}; overflow-x: hidden; overflow-y: hidden">` +
        '<div id="plot"></div></div>';

      setGeometry(document.getElementById('clip') as Element, [0, 0, 0, 0]);

      expect(visibleBounds(document.getElementById('plot') as Element, bounds(100, 200, 300, 400))).toEqual(
        bounds(100, 200, 300, 400)
      );
    }
  });

  it('does not clip an area to an ancestor that something absolutely positioned is not positioned relative to', () => {
    // Note: our plot (or our panel, which contains our plot) is absolutely positioned, our clip element clips its
    //       contents, and our outer element also clips its contents, but it only clips our plot if our plot is
    //       positioned relative to our clip element or to something in between.

    const visibleBoundsWith = (
      plotStyle: string,
      panelStyle: string,
      clipStyle: string,
      outerStyle = ''
    ): ClientBounds | undefined => {
      document.body.innerHTML =
        `<div id="outer" style="overflow-x: hidden; overflow-y: hidden; ${outerStyle}">` +
        `<div id="clip" style="overflow-x: hidden; overflow-y: hidden; ${clipStyle}">` +
        `<div id="panel" style="${panelStyle}"><div id="plot" style="${plotStyle}"></div></div></div></div>`;

      setGeometry(document.getElementById('outer') as Element, [0, 0, 600, 600]);
      setGeometry(document.getElementById('clip') as Element, [0, 0, 100, 100]);

      return visibleBounds(document.getElementById('plot') as Element, bounds(50, 50, 700, 700));
    };
    const unclipped = bounds(50, 50, 700, 700);
    const clippedByOuter = bounds(50, 50, 600, 600);
    const clipped = bounds(50, 50, 100, 100);

    // Something that is not absolutely positioned is clipped by all of its ancestors.

    expect(visibleBoundsWith('', '', '')).toEqual(clipped);
    expect(visibleBoundsWith('position: relative', '', '')).toEqual(clipped);
    expect(visibleBoundsWith('position: sticky', '', '')).toEqual(clipped);

    // Something which position is absolute is only clipped by what it is positioned relative to and its ancestors.

    expect(visibleBoundsWith('position: absolute', '', '')).toEqual(unclipped);
    expect(visibleBoundsWith('', 'position: absolute', '')).toEqual(unclipped);
    expect(visibleBoundsWith('position: absolute', '', 'position: static')).toEqual(unclipped);
    expect(visibleBoundsWith('position: absolute', '', 'position: relative')).toEqual(clipped);
    expect(visibleBoundsWith('position: absolute', 'position: relative', '')).toEqual(clipped);
    expect(visibleBoundsWith('position: absolute', 'position: absolute', '')).toEqual(unclipped);
    expect(visibleBoundsWith('position: absolute', 'position: absolute', 'position: absolute')).toEqual(clipped);
    expect(visibleBoundsWith('position: absolute', 'position: fixed', 'position: relative')).toEqual(unclipped);

    // Something which position is fixed is not positioned relative to something that is just positioned.

    expect(visibleBoundsWith('position: fixed', '', '')).toEqual(unclipped);
    expect(visibleBoundsWith('position: fixed', '', 'position: relative')).toEqual(unclipped);
    expect(visibleBoundsWith('position: fixed', 'position: relative', 'position: absolute')).toEqual(unclipped);

    // Something which position is absolute or fixed is positioned relative to something that is transformed or filtered
    // (or about to be), or that contains its layout or painting.

    for (const position of ['absolute', 'fixed']) {
      for (const clipStyle of [
        'transform: scale(2)',
        'translate: 10px',
        'rotate: 10deg',
        'scale: 2',
        'perspective: 100px',
        'filter: blur(1px)',
        'backdrop-filter: blur(1px)',
        'contain: paint',
        'contain: size layout',
        'contain: strict',
        'contain: content',
        'will-change: transform',
        'will-change: opacity, filter',
        'content-visibility: auto'
      ]) {
        expect(visibleBoundsWith(`position: ${position}`, '', clipStyle)).toEqual(clipped);
      }

      for (const clipStyle of [
        'transform: none',
        'filter: none',
        'contain: size',
        'contain: none',
        'will-change: opacity',
        'container-type: inline-size',
        'content-visibility: visible'
      ]) {
        expect(visibleBoundsWith(`position: ${position}`, '', clipStyle)).toEqual(unclipped);
      }
    }

    // Something that is positioned relative to an ancestor further up is clipped by that ancestor, but not by the
    // ancestors in between.

    expect(visibleBoundsWith('position: absolute', '', '', 'position: relative')).toEqual(clippedByOuter);
    expect(visibleBoundsWith('position: fixed', '', 'position: relative', 'transform: scale(2)')).toEqual(
      clippedByOuter
    );

    // Something that is positioned relative to an ancestor is then clipped like that ancestor.

    expect(visibleBoundsWith('position: fixed', 'transform: scale(2)', '')).toEqual(clipped);
    expect(visibleBoundsWith('position: absolute', 'position: relative', 'transform: scale(2)')).toEqual(clipped);
    expect(visibleBoundsWith('position: absolute', 'position: absolute', '', 'position: relative')).toEqual(
      clippedByOuter
    );
  });

  it('goes through the slots and the shadow roots in which an element is', () => {
    document.body.innerHTML =
      '<div id="clip" style="overflow-x: hidden; overflow-y: hidden"><div id="host"><div id="plot"></div></div></div>';

    const clip = document.getElementById('clip') as Element;
    const host = document.getElementById('host') as Element;
    const plot = document.getElementById('plot') as Element;
    const shadowRoot = host.attachShadow({ mode: 'open' });

    shadowRoot.innerHTML =
      '<div id="slotClip" style="overflow-x: hidden; overflow-y: hidden"><slot></slot></div><div id="inner"></div>';

    const slotClip = shadowRoot.getElementById('slotClip') as Element;
    const inner = shadowRoot.getElementById('inner') as Element;

    Object.defineProperty(plot, 'assignedSlot', { configurable: true, value: shadowRoot.querySelector('slot') });

    setGeometry(clip, [100, 100, 300, 300]);
    setGeometry(slotClip, [200, 200, 100, 100]);

    // Our slotted plot gets clipped by the ancestors of its slot and then by those of the host, while an element in our
    // shadow root (but not in the slot) only gets clipped by the ancestors of the host.

    expect(visibleBounds(plot, bounds(0, 0, 1000, 800))).toEqual(bounds(200, 200, 300, 300));
    expect(visibleBounds(inner, bounds(0, 0, 1000, 800))).toEqual(bounds(100, 100, 400, 400));
  });
});

// isLayoutAncestor().

const withForeignShadowRoots = (test: () => void): void => {
  // Run the given test as if our shadow roots were in a document of another window (e.g., an iframe), i.e. as if they
  // were not instances of the ShadowRoot class of our window, since happy-dom uses the same class for all its windows.

  const shadowRootClass = globalThis.ShadowRoot;

  globalThis.ShadowRoot = class {} as unknown as typeof ShadowRoot;

  try {
    test();
  } finally {
    globalThis.ShadowRoot = shadowRootClass;
  }
};

describe('isLayoutAncestor()', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('accepts an element, its ancestors, and its document, but nothing else', () => {
    document.body.innerHTML = '<div id="outer"><div id="inner"><div id="plot"></div></div></div><div id="other"></div>';

    const outer = document.getElementById('outer') as Element;
    const inner = document.getElementById('inner') as Element;
    const plot = document.getElementById('plot') as Element;
    const other = document.getElementById('other') as Element;

    expect(isLayoutAncestor(plot, plot)).toBe(true);
    expect(isLayoutAncestor(inner, plot)).toBe(true);
    expect(isLayoutAncestor(outer, plot)).toBe(true);
    expect(isLayoutAncestor(document.body, plot)).toBe(true);
    expect(isLayoutAncestor(document, plot)).toBe(true);

    expect(isLayoutAncestor(other, plot)).toBe(false);
    expect(isLayoutAncestor(plot, inner)).toBe(false);
    expect(isLayoutAncestor(window, plot)).toBe(false);
    expect(isLayoutAncestor(null, plot)).toBe(false);
  });

  it('goes through the slots and the shadow roots in which an element is', () => {
    document.body.innerHTML = '<div id="outer"><div id="host"><div id="plot"></div></div></div>';

    const outer = document.getElementById('outer') as Element;
    const host = document.getElementById('host') as Element;
    const plot = document.getElementById('plot') as Element;
    const shadowRoot = host.attachShadow({ mode: 'open' });

    shadowRoot.innerHTML = '<div id="slotParent"><slot></slot></div><div id="inner"><div id="shadowPlot"></div></div>';

    const slotParent = shadowRoot.getElementById('slotParent') as Element;
    const inner = shadowRoot.getElementById('inner') as Element;
    const shadowPlot = shadowRoot.getElementById('shadowPlot') as Element;

    Object.defineProperty(plot, 'assignedSlot', { configurable: true, value: shadowRoot.querySelector('slot') });

    // Our slotted plot is laid out in the parent of its slot, and an element in our shadow root is laid out in the
    // ancestors of the host, which a scroller outside of our shadow root may be (unlike what contains() says).

    expect(isLayoutAncestor(slotParent, plot)).toBe(true);
    expect(isLayoutAncestor(inner, plot)).toBe(false);
    expect(isLayoutAncestor(inner, shadowPlot)).toBe(true);
    expect(isLayoutAncestor(outer, shadowPlot)).toBe(true);
    expect(outer.contains(shadowPlot)).toBe(false);
  });

  it('goes through the shadow roots in which an element is, even if they are in a document of another window', () => {
    document.body.innerHTML = '<div id="outer"><div id="host"></div></div>';

    const outer = document.getElementById('outer') as Element;
    const shadowRoot = (document.getElementById('host') as Element).attachShadow({ mode: 'open' });

    shadowRoot.innerHTML = '<div id="shadowPlot"></div>';

    withForeignShadowRoots(() => {
      expect(shadowRoot instanceof ShadowRoot).toBe(false);
      expect(isLayoutAncestor(outer, shadowRoot.getElementById('shadowPlot') as Element)).toBe(true);
    });
  });
});

// layoutShadowRoots().

describe('layoutShadowRoots()', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('returns nothing for an element that is not in a shadow tree', () => {
    document.body.innerHTML = '<div id="outer"><div id="plot"></div></div>';

    expect(layoutShadowRoots(document.getElementById('plot') as Element)).toEqual([]);
  });

  it('goes through the slots and the shadow roots in which an element is, from the innermost one outwards', () => {
    document.body.innerHTML = '<div id="outerHost"></div><div id="host"><div id="plot"></div></div>';

    const outerHost = document.getElementById('outerHost') as Element;
    const host = document.getElementById('host') as Element;
    const plot = document.getElementById('plot') as Element;
    const outerShadowRoot = outerHost.attachShadow({ mode: 'open' });
    const shadowRoot = host.attachShadow({ mode: 'open' });

    outerShadowRoot.innerHTML = '<div id="innerHost"></div>';

    const innerHost = outerShadowRoot.getElementById('innerHost') as Element;
    const innerShadowRoot = innerHost.attachShadow({ mode: 'open' });

    innerShadowRoot.innerHTML = '<div id="shadowPlot"></div>';
    shadowRoot.innerHTML = '<div style="overflow: auto"><slot></slot></div>';

    Object.defineProperty(plot, 'assignedSlot', { configurable: true, value: shadowRoot.querySelector('slot') });

    // Our slotted plot is in our document, but it is laid out in the shadow root of its slot, while an element in a
    // nested shadow root is laid out in that shadow root and in the one of its host.

    expect(layoutShadowRoots(plot)).toEqual([shadowRoot]);
    expect(layoutShadowRoots(innerShadowRoot.getElementById('shadowPlot') as Element)).toEqual([
      innerShadowRoot,
      outerShadowRoot
    ]);
  });

  it('goes through the shadow roots in which an element is, even if they are in a document of another window', () => {
    document.body.innerHTML = '<div id="host"><div id="plot"></div></div>';

    const host = document.getElementById('host') as Element;
    const plot = document.getElementById('plot') as Element;
    const shadowRoot = host.attachShadow({ mode: 'open' });

    shadowRoot.innerHTML = '<div style="overflow: auto"><slot></slot></div><div id="shadowPlot"></div>';

    Object.defineProperty(plot, 'assignedSlot', { configurable: true, value: shadowRoot.querySelector('slot') });

    withForeignShadowRoots(() => {
      expect(shadowRoot instanceof ShadowRoot).toBe(false);
      expect(layoutShadowRoots(plot)).toEqual([shadowRoot]);
      expect(layoutShadowRoots(shadowRoot.getElementById('shadowPlot') as Element)).toEqual([shadowRoot]);
    });
  });
});

// EMPTY_FLOAT64_ARRAY.

describe('EMPTY_FLOAT64_ARRAY', () => {
  it('is an empty array that cannot be changed', () => {
    expect(EMPTY_FLOAT64_ARRAY).toBeInstanceOf(Float64Array);
    expect(EMPTY_FLOAT64_ARRAY.length).toBe(0);
    expect(Object.isFrozen(EMPTY_FLOAT64_ARRAY)).toBe(true);
  });
});
