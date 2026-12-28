// The visibility of our traces, as changed through our legend (see setTraceVisibilities() in PlotWidget.vue).
// Note #1: a trace with no visibility (e.g. a trace that was just added) is visible.
// Note #2: only the traces that are displayed (i.e. that have a line or markers, see isTraceDisplayed() in
//          PlotWidget.vue) have an item in our legend, so a trace that is not displayed is ignored when isolating a
//          trace (and keeps its visibility). A trace with no displayed flag is displayed.

export const toggledTraceVisibilities = (visibilities: boolean[], index: number): boolean[] => {
  // Return the given visibilities, with the visibility of the given trace toggled.

  const res = visibilities.slice();

  res[index] = !(res[index] ?? true);

  return res;
};

export const isSoleVisibleTrace = (visibilities: boolean[], index: number, displayedTraces?: boolean[]): boolean => {
  // Return whether the given trace is the only visible one among our displayed traces, given the visibilities of our
  // traces.

  return visibilities.every(
    (visible: boolean, i: number) => !(displayedTraces?.[i] ?? true) || visible === (i === index)
  );
};

export const isolatedTraceVisibilities = (
  visibilities: boolean[],
  index: number,
  displayedTraces?: boolean[]
): boolean[] => {
  // Return the given visibilities, with the given trace isolated (i.e. with all the other displayed traces hidden) or,
  // if it is already the only visible displayed trace, with all our displayed traces shown again.

  const isSoleVisible = isSoleVisibleTrace(visibilities, index, displayedTraces);

  return visibilities.map((visible: boolean, i: number) =>
    (displayedTraces?.[i] ?? true) ? isSoleVisible || i === index : visible
  );
};

export interface LegendTraceAction {
  /** The label of the action. */

  label: string;

  /** The visibilities of our traces once the action has been chosen. */

  visibilities: boolean[];
}

export const legendTraceAction = (
  visibilities: boolean[],
  nbOfDisplayedTraces: number,
  index: number,
  displayedTraces?: boolean[]
): LegendTraceAction => {
  // Return the action that the context menu of the given legend item starts with, i.e. to isolate its trace (or to show
  // all our displayed traces again) or, if there is only one displayed trace (in which case isolating it makes no
  // sense), to show or hide it.

  if (nbOfDisplayedTraces === 1) {
    const visible = visibilities[index] ?? true;

    return {
      label: visible ? 'Hide Trace' : 'Show Trace',
      visibilities: toggledTraceVisibilities(visibilities, index)
    };
  }

  return {
    label: isSoleVisibleTrace(visibilities, index, displayedTraces) ? 'Show All Traces' : 'Show Only This Trace',
    visibilities: isolatedTraceVisibilities(visibilities, index, displayedTraces)
  };
};
