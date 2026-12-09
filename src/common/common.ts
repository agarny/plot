// A group of plots, i.e. a string or a symbol, which plots use to align or synchronise their axes (see the xAxisAlign,
// xAxisSync, yAxisAlign, and yAxisSync props of PlotWidget.vue).

/**
 * A group of plots (see the `xAxisAlign`, `xAxisSync`, `yAxisAlign`, and `yAxisSync` props), i.e. a string or a symbol.
 * A symbol is unique, so that unrelated parts of a page can't end up in the same group by using the same string.
 */

export type PlotGroup = string | symbol;

/**
 * Where the legend of the plot is, i.e. along which edge of the plot: above it (`'top'`) or below it (`'bottom'`), with
 * its items centred and next to one another (wrapping onto several rows if needed), or to its left (`'left'`) or right
 * (`'right'`), with its items one below the other.
 */

export type PlotLegendPosition = 'top' | 'left' | 'right' | 'bottom';

// A method to format an error into a string.

export const formatError = (error: unknown): string => {
  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
};

// A method to trigger a browser download for a file.

const DOWNLOAD_OBJECT_URL_LIFETIME = 60000; // 60 seconds.

export const downloadFile = (filename: string, content: string | Blob, type: string): void => {
  const link = document.createElement('a');
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);

  link.href = url;
  link.download = filename;

  document.body.appendChild(link);

  link.click();

  document.body.removeChild(link);

  // Revoke our object URL, but only once the download has started.
  // Note: some browsers start the download asynchronously, so revoking our object URL straight away may cancel it. In
  //       Safari, this may even be once the user has allowed downloads from our site (it asks the first time a site
  //       downloads a file), so we give the user plenty of time to do so (like FileSaver.js does).

  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, DOWNLOAD_OBJECT_URL_LIFETIME);
};

// A method to sanitise some HTML that may come from an untrusted source (e.g., the name of a trace or the title of an
// axis), so that it can be rendered as HTML (e.g., using v-html).
// Note #1: only a few formatting elements are kept (e.g., "<i>I<sub>K,r</sub></i>"), without any of their attributes.
//          Any other element is replaced with its contents, unless its contents are not meant to be shown as text
//          (e.g., a script, or an element that the HTML standard hides, like a datalist), in which case it is removed
//          altogether.
// Note #2: our HTML is parsed in a separate document, so that nothing in it gets loaded or run (e.g., an image).
// Note #3: the same HTML tends to be sanitised over and over again (e.g., the name of a trace each time the legend of a
//          plot is rendered), so we cache our results.

const SANITISE_HTML_ALLOWED_ELEMENTS = new Set<string>(['b', 'br', 'code', 'em', 'i', 'strong', 'sub', 'sup']);
const SANITISE_HTML_REMOVED_ELEMENTS = new Set<string>([
  'datalist',
  'embed',
  'iframe',
  'noembed',
  'noframes',
  'noscript',
  'object',
  'rp',
  'script',
  'select',
  'style',
  'template',
  'textarea',
  'title'
]);
const SANITISE_HTML_CACHE_SIZE = 256;

const sanitiseHtmlCache = new Map<string, string>();

const sanitiseHtmlNode = (node: Node, parent: Node, document: Document): void => {
  for (const childNode of Array.from(node.childNodes)) {
    if (childNode.nodeType === Node.TEXT_NODE) {
      parent.appendChild(document.createTextNode(childNode.textContent ?? ''));
    } else if (childNode.nodeType === Node.ELEMENT_NODE) {
      const element = childNode as Element;
      const elementName = element.localName;

      if (SANITISE_HTML_ALLOWED_ELEMENTS.has(elementName)) {
        const sanitisedElement = document.createElement(elementName);

        sanitiseHtmlNode(element, sanitisedElement, document);

        parent.appendChild(sanitisedElement);
      } else if (!SANITISE_HTML_REMOVED_ELEMENTS.has(elementName)) {
        sanitiseHtmlNode(element, parent, document);
      }
    }
  }
};

export const sanitiseHtml = (html: string | undefined): string => {
  // Some text without any markup or character reference is already safe.

  if (!html || !/[<&]/.test(html)) {
    return html ?? '';
  }

  const cachedSanitisedHtml = sanitiseHtmlCache.get(html);

  if (cachedSanitisedHtml !== undefined) {
    return cachedSanitisedHtml;
  }

  const document = new DOMParser().parseFromString(html, 'text/html');
  const container = document.createElement('div');

  sanitiseHtmlNode(document.body, container, document);

  const res = container.innerHTML;

  if (sanitiseHtmlCache.size >= SANITISE_HTML_CACHE_SIZE) {
    sanitiseHtmlCache.clear();
  }

  sanitiseHtmlCache.set(html, res);

  return res;
};

// A method to sleep for a number of milliseconds.
// Note: sleeping for NO_DELAY milliseconds lets the browser handle whatever it has to (e.g., events) before we resume.

export const NO_DELAY: number = 0;

export const sleep = (ms: number): Promise<void> => {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
};

// A method to wait for our UI to be painted.
// Note #1: we wait for two animation frames since the first one is just before the next paint while the second one is
//          after it (i.e. just before the following paint).
// Note #2: there is no need to wait for vue.nextTick() first since Vue updates the DOM in a microtask, i.e. before the
//          next animation frame.
// Note #3: no animation frames are run while our document is hidden (e.g., when our window is minimised), in which case
//          there is nothing to paint for people to see, so we don't wait (or stop waiting) for our UI to be painted.
//          Otherwise, we would wait until our document is visible again (e.g., a simulation run would only finish once
//          our window is restored).

const waitForNextAnimationFrameUnlessHidden = (): Promise<void> => {
  return new Promise((resolve) => {
    if (document.visibilityState === 'hidden') {
      resolve();

      return;
    }

    const onDone = (): void => {
      cancelAnimationFrame(frame);

      document.removeEventListener('visibilitychange', onVisibilityChange);

      resolve();
    };

    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'hidden') {
        onDone();
      }
    };

    const frame = requestAnimationFrame(onDone);

    document.addEventListener('visibilitychange', onVisibilityChange);
  });
};

export const waitForNextPaint = async (): Promise<void> => {
  await waitForNextAnimationFrameUnlessHidden();
  await waitForNextAnimationFrameUnlessHidden();
};

// Some methods to request (and cancel) a call to a callback before the next repaint, like requestAnimationFrame() (and
// cancelAnimationFrame()), except that all of our callbacks get called from the same animation frame callback.
// Note #1: this means that the microtasks that our callbacks queue (e.g., to redraw a plot, which uPlot does in a
//          microtask) only get run once all of our callbacks have been called, rather than after each of them, so that
//          the work that gets done in those microtasks gets batched (e.g., all of our plots get redrawn one after the
//          other).
// Note #2: like with requestAnimationFrame(), a callback that gets requested while our callbacks are being called gets
//          called before the following repaint, a callback that gets cancelled while our callbacks are being called
//          doesn't get called (if it hasn't been called yet), and an error thrown by a callback doesn't prevent our
//          other callbacks from being called (it gets reported once they have been called).

let frameCallbacks = new Map<number, FrameRequestCallback>();
let calledFrameCallbacks: Map<number, FrameRequestCallback> | null = null;
let lastFrameCallbackId = 0;
let frameRequested = false;

const callFrameCallbacks = (time: number): void => {
  calledFrameCallbacks = frameCallbacks;
  frameCallbacks = new Map();
  frameRequested = false;

  for (const callback of calledFrameCallbacks.values()) {
    try {
      callback(time);
    } catch (error: unknown) {
      queueMicrotask(() => {
        throw error;
      });
    }
  }

  calledFrameCallbacks = null;
};

export const requestFrame = (callback: FrameRequestCallback): number => {
  const id = ++lastFrameCallbackId;

  frameCallbacks.set(id, callback);

  if (!frameRequested) {
    frameRequested = true;

    requestAnimationFrame(callFrameCallbacks);
  }

  return id;
};

export const cancelFrame = (id: number): void => {
  frameCallbacks.delete(id);
  calledFrameCallbacks?.delete(id);
};

// A method to observe the size of an element, i.e. to call a callback whenever the size of the element changes, and to
// return a method to stop observing it.
// Note: we use a ResizeObserver that is shared by all the elements that we observe (e.g., those of all of our plots),
//       rather than one per element. Indeed, a browser calls the callback of each ResizeObserver in turn, running
//       microtasks in between. So, with one ResizeObserver per plot, the changes that a plot makes in a microtask
//       (e.g., Vue updating its legend) would get applied before the next plot gets to read its size, which would force
//       the browser to lay out our page again, for every plot. With a shared ResizeObserver, all of our callbacks get
//       called before any of those changes get applied.

let sizeObserver: ResizeObserver | null = null;
const sizeCallbacks = new Map<Element, () => void>();

export const observeSize = (element: Element, callback: () => void): (() => void) => {
  sizeObserver ??= new ResizeObserver((entries: ResizeObserverEntry[]) => {
    for (const entry of entries) {
      try {
        sizeCallbacks.get(entry.target)?.();
      } catch (error: unknown) {
        queueMicrotask(() => {
          throw error;
        });
      }
    }
  });

  sizeCallbacks.set(element, callback);
  sizeObserver.observe(element, { box: 'border-box' });

  return () => {
    sizeCallbacks.delete(element);
    sizeObserver?.unobserve(element);
  };
};

// A method to resolve a colour if it is a CSS variable (e.g., "var(--theme-grid-color)"), so that it can be used on a
// canvas. The CSS variable is resolved for the given element, i.e. where it is defined or inherited.
// Note: this must only be called from a browser since it uses the DOM.

export const cssColor = (color: string, element: Element): string => {
  const cssVariable = /^var\((--[\w-]+)\)$/.exec(color)?.[1];

  return cssVariable ? getComputedStyle(element).getPropertyValue(cssVariable).trim() || color : color;
};

// A method to determine the size of our window, i.e. of the part of our viewport that is not covered by its scrollbars,
// if any, which is where something that is fixed (e.g., a hover tooltip) can be seen.
// Note #1: this is the client area of the scrolling element of our document, i.e. of its root element or, in quirks
//          mode (i.e. for a page without a doctype), of its body. (In quirks mode, the client area of the root element
//          of our document is that of the whole page, which may be much taller than our viewport.)
// Note #2: this must only be called from a browser since it uses the DOM.

export interface WindowSize {
  width: number;
  height: number;
}

export const windowSize = (document: Document): WindowSize => {
  const element = document.scrollingElement ?? document.documentElement;

  return { width: element.clientWidth, height: element.clientHeight };
};

// A method to determine the visible part of an area (in client coordinates) of an element, i.e. the part of the area
// that is within our window (see windowSize()) and not clipped by any of the ancestors of the element (e.g., a
// scrollable container that the element got partly or fully scrolled out of), or undefined if none of the area is
// visible.
// Note #1: we go through the ancestors of the element as they are laid out, i.e. through the slot into which it is
//          assigned, if any, and the host of the shadow root that it is in, if any.
// Note #2: we don't check the root element and the body of our document since their overflow (usually) applies to our
//          window, which we check ourselves.
// Note #3: an ancestor clips its contents along an axis if its overflow along that axis is not visible (i.e. if it is
//          auto, clip, hidden, overlay, or scroll), and it clips them to its padding box, i.e. within its borders and
//          without its scrollbars, if any. An ancestor that has no box of its own (i.e. which display is contents) or
//          that is inline doesn't clip anything, though, since its overflow doesn't apply.
// Note #4: an ancestor doesn't clip something that is absolutely positioned (i.e. which position is absolute or fixed)
//          relative to something outside of that ancestor (e.g., a floating panel in a container that clips its
//          contents, but that is not positioned), so we skip the ancestors of something that is absolutely positioned
//          until we reach the one that it is positioned relative to, i.e. its containing block (see
//          containsPositioned()).
// Note #5: this must only be called from a browser since it uses the DOM.

export interface ClientBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const CLIPPING_OVERFLOW = /^(auto|clip|hidden|overlay|scroll)$/;
const NON_CLIPPING_DISPLAY = /^(contents|inline)$/;
const CONTAINING_PROPERTIES = ['transform', 'translate', 'rotate', 'scale', 'perspective', 'filter', 'backdrop-filter'];
const CONTAINING_CONTAIN = /layout|paint|strict|content/;
const CONTAINING_WILL_CHANGE = /transform|translate|rotate|scale|perspective|filter/;

const asShadowRoot = (node: Node | null): ShadowRoot | null => {
  // Return the given node if it is a shadow root, or null otherwise.
  // Note: we don't use instanceof since it would check against the ShadowRoot class of our window, while the node may
  //       be in a document of another window (e.g., an iframe or a window opened with window.open()), which has its own
  //       ShadowRoot class.

  return node?.nodeType === Node.DOCUMENT_FRAGMENT_NODE && 'host' in node ? (node as ShadowRoot) : null;
};

const layoutParent = (element: Element): Element | null => {
  return element.assignedSlot ?? element.parentElement ?? asShadowRoot(element.parentNode)?.host ?? null;
};

const isAbsolutelyPositioned = (position: string): boolean => {
  return position === 'absolute' || position === 'fixed';
};

const containsPositioned = (style: CSSStyleDeclaration, position: string): boolean => {
  // Return whether an element with the given (computed) style is what its descendants with the given position (i.e.
  // absolute or fixed) are positioned relative to, i.e. whether it is their containing block. This is the case if it is
  // positioned itself (but only for descendants which position is absolute), if it is transformed or filtered (or about
  // to be), or if it contains its layout or painting.
  // Note: a property that is not set may be an empty string (rather than its initial value), depending on our DOM.

  const isSet = (value: string, initialValue: string): boolean => value !== '' && value !== initialValue;

  return (
    (position === 'absolute' && isSet(style.position, 'static')) ||
    CONTAINING_PROPERTIES.some((property: string) => isSet(style.getPropertyValue(property), 'none')) ||
    CONTAINING_CONTAIN.test(style.contain) ||
    CONTAINING_WILL_CHANGE.test(style.willChange) ||
    style.getPropertyValue('content-visibility') === 'auto'
  );
};

export const visibleBounds = (element: Element, bounds: ClientBounds): ClientBounds | undefined => {
  const res: ClientBounds = { left: bounds.left, top: bounds.top, right: bounds.right, bottom: bounds.bottom };
  const clip = (clipsX: boolean, clipsY: boolean, left: number, top: number, width: number, height: number): void => {
    if (clipsX) {
      res.left = Math.max(res.left, left);
      res.right = Math.min(res.right, left + width);
    }

    if (clipsY) {
      res.top = Math.max(res.top, top);
      res.bottom = Math.min(res.bottom, top + height);
    }
  };
  const document = element.ownerDocument;
  const { width, height } = windowSize(document);

  clip(true, true, 0, 0, width, height);

  let position = getComputedStyle(element).position; // The position of what our ancestors may clip.

  for (let ancestor = layoutParent(element); ancestor; ancestor = layoutParent(ancestor)) {
    if (ancestor === document.documentElement || ancestor === document.body) {
      continue;
    }

    const style = getComputedStyle(ancestor);

    if (isAbsolutelyPositioned(position) && !containsPositioned(style, position)) {
      continue;
    }

    position = style.position;

    const clips = !NON_CLIPPING_DISPLAY.test(style.display);
    const clipsX = clips && CLIPPING_OVERFLOW.test(style.overflowX);
    const clipsY = clips && CLIPPING_OVERFLOW.test(style.overflowY);

    if (clipsX || clipsY) {
      const rect = ancestor.getBoundingClientRect();

      clip(
        clipsX,
        clipsY,
        rect.left + ancestor.clientLeft,
        rect.top + ancestor.clientTop,
        ancestor.clientWidth,
        ancestor.clientHeight
      );
    }
  }

  return res.left < res.right && res.top < res.bottom ? res : undefined;
};

// Return whether the given event target is the given element, one of its ancestors as they are laid out (see
// layoutParent() and Note #1 of visibleBounds()), or its document, i.e. whether a scroll event that has the given
// target may be that of a scroller that has moved the element (e.g., the page or one of the containers of the element,
// as opposed to an unrelated side panel).
// Note: this must only be called from a browser since it uses the DOM.

export const isLayoutAncestor = (target: EventTarget | null, element: Element): boolean => {
  if (target === element.ownerDocument) {
    return true;
  }

  for (let ancestor: Element | null = element; ancestor; ancestor = layoutParent(ancestor)) {
    if (ancestor === target) {
      return true;
    }
  }

  return false;
};

// Return the shadow roots in which the given element and its ancestors as they are laid out (see layoutParent() and
// Note #1 of visibleBounds()) are, from the innermost one to the outermost one, i.e. the shadow roots that a scroll
// event of a scroller that has moved the element (see isLayoutAncestor()) may not get out of.
// Note #1: a scroll event is not composed, so if it gets fired in a shadow tree, then it doesn't get out of its shadow
//          root, i.e. it can only be listened to on that shadow root (or on something in it), and not on our window.
// Note #2: an element may be assigned to a slot (e.g., of a web component that scrolls its contents), in which case its
//          layout ancestors from that slot are in the shadow root of the slot rather than in that of the element.
// Note #3: this must only be called from a browser since it uses the DOM.

export const layoutShadowRoots = (element: Element): ShadowRoot[] => {
  const res: ShadowRoot[] = [];

  for (let ancestor: Element | null = element; ancestor; ancestor = layoutParent(ancestor)) {
    const root = asShadowRoot(ancestor.getRootNode());

    if (root && !res.includes(root)) {
      res.push(root);
    }
  }

  return res;
};

// An empty array of values (e.g., for a plot without any trace).

export const EMPTY_FLOAT64_ARRAY = Object.freeze(new Float64Array(0));
