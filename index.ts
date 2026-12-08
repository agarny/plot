// Our plotting component, which is our plot widget (see PlotWidget.vue), as well as the types that are needed to use it
// (e.g., to provide it with some data or to handle its events).

export type { PlotGroup } from './src/common/common';
export type { IconName } from './src/common/icons';
export type {
  ContextMenuAction,
  ContextMenuHeader,
  ContextMenuItem,
  ContextMenuSeparator
} from './src/widgets/ContextMenuWidget.vue';
export type {
  PlotAxesSettings,
  PlotAxis,
  PlotAxisLabels,
  PlotAxisSettings,
  PlotTheme,
  PlotContextMenuEvent,
  PlotCsvExportEvent,
  PlotCsvExportFinishedEvent,
  PlotCsvExportProgressEvent,
  PlotCsvExportStartedEvent,
  PlotData,
  PlotImageExportEvent,
  PlotLegendPosition,
  PlotLineStyle,
  PlotLineType,
  PlotMarkerStyle,
  PlotMarkerType,
  PlotMemoryUsage,
  PlotPointCounts,
  PlotRanges,
  PlotRangesToSet,
  PlotTitlePosition,
  PlotTrace
} from './src/widgets/PlotWidget.vue';
export { default, default as OpenCORPlot } from './src/widgets/PlotWidget.vue';
