<template>
  <div class="opencor-plot-theme plot-widget" :class="{ 'opencor-plot-dark-mode': isDarkMode }">
    <div ref="mainDivRef" class="plot-panel"
      :style="{
        backgroundColor: THEME_COLORS.background,
        color: THEME_COLORS.text
      }"
      @contextmenu="onContextMenu"
      @pointerdown.capture="onPanelPointerDown"
      @pointermove.capture="onPanelPointerMove"
      @pointerleave="onPanelPointerLeave"
      @touchstart.passive="onPanelTouchStart"
      @touchend="onPanelTouchEnd"
      @click.capture="onPanelClick"
    >
      <!--
      Note: our legend gets moved here when it is above or to the left of our plot (see the Teleport of our legend
            below), so that it comes before our plot when using the keyboard or assistive technologies, like it does on
            screen.
      -->

      <div ref="legendAnchorRef" class="legend-anchor" />
      <!--
      Note: our plot can be focused, so that it can be used with the keyboard (see onPlotKeyDown()), in which case it is
            described to assistive technologies as an application (i.e. a plot, see aria-roledescription), so that they
            pass our keys (e.g. the arrow keys to pan) to us rather than use them to navigate the page.
      -->

      <div ref="plotDivRef" class="plot-area"
        :class="{ 'pen-pointer': penPointer }"
        tabindex="0"
        role="application"
        aria-roledescription="plot"
        :aria-label="plotLabel"
        :aria-describedby="plotDescriptionId"
        @keydown="onPlotKeyDown"
      />
      <span :id="plotDescriptionId" class="visually-hidden">Press + or − to zoom in or out, 0 to reset the zoom, the arrow keys to pan, and Shift+F10 for more options (e.g. to edit the range of an axis or to export the plotted data to CSV).</span>
      <span :id="legendDescriptionId" class="visually-hidden">Press Shift+F10 to show only this trace (or all the traces again).</span>
      <svg v-if="zoomBox && plotRect" class="zoom-box"
        :style="{ left: `${plotRect.left}px`, top: `${plotRect.top}px` }"
        :width="plotRect.width"
        :height="plotRect.height"
      >
        <rect
          :x="zoomBox.x"
          :y="zoomBox.y"
          :width="zoomBox.width"
          :height="zoomBox.height"
          :style="{ fill: THEME_COLORS.zoomFill, stroke: THEME_COLORS.zoomStroke }"
          :stroke-width="zoomBox.strokeWidth"
        />
      </svg>
      <template v-if="plotRect">
        <div v-for="dragger in draggers" :key="dragger.type" class="dragger"
          :style="{
            left: `${dragger.left}px`,
            top: `${dragger.top}px`,
            width: `${dragger.width}px`,
            height: `${dragger.height}px`,
            cursor: `${dragger.type}-resize`,
            '--touch-inset': dragger.touchInset
          }"
          @pointerdown="onDragStart($event, dragger.type)"
          @mousedown="onPressMouseDown"
          @dblclick="onDoubleClickEvent(dragger.type)"
          @wheel="onWheel($event, dragger.type)"
        />
        <div v-if="rangeEditor" ref="rangeEditorRef" class="range-editor"
          contenteditable="true"
          role="textbox"
          :aria-label="rangeEditorLabel"
          spellcheck="false"
          enterkeyhint="done"
          :style="{
            left: `${rangeEditor.left}px`,
            top: `${rangeEditor.top}px`,
            transform: rangeEditor.transform,
            color: THEME_COLORS.text,
            backgroundColor: THEME_COLORS.background
          }"
          @keydown="onRangeEditorKeyDown"
          @blur="closeRangeEditor(true)"
        >{{ rangeEditor.text }}</div>
        <div v-if="data.xAxis?.title" ref="xAxisTitleRef" class="axis-title"
          :style="{
            left: `${plotRect.left + 0.5 * plotRect.width}px`,
            top: `${plotRect.top + plotRect.height + X_AXIS_SIZE_WITH_TITLE}px`,
            maxWidth: `${plotRect.width}px`,
            fontSize: `${TITLE_FONT_SIZE}px`,
            transform: 'translateX(-50%)'
          }"
          v-html="common.sanitiseHtml(data.xAxis?.title)"
        />
        <div v-if="data.yAxis?.title" ref="yAxisTitleRef" class="axis-title"
          :style="{
            left: `${plotLeftPadding + Y_AXIS_TITLE_SIZE - Y_AXIS_TITLE_GAP - TITLE_FONT_SIZE}px`,
            top: `${plotRect.top + 0.5 * plotRect.height}px`,
            maxHeight: `${plotRect.height}px`,
            fontSize: `${TITLE_FONT_SIZE}px`,
            writingMode: 'vertical-rl',
            transform: 'translateY(-50%) rotate(180deg)'
          }"
          v-html="common.sanitiseHtml(data.yAxis?.title)"
        />
        <div v-if="plotTitlePosition" ref="plotTitleRef" class="axis-title"
          :style="plotTitleStyle(plotRect, plotTitlePosition)"
          v-html="common.sanitiseHtml(data.title)"
        />
      </template>
      <div v-if="longPressIndicator" class="long-press-indicator"
        :style="{
          left: `${longPressIndicator.left}px`,
          top: `${longPressIndicator.top}px`,
          width: `${TOUCH_TARGET_SIZE}px`,
          height: `${TOUCH_TARGET_SIZE}px`,
          borderColor: THEME_COLORS.zoomStroke
        }"
      />
      <PlotLivePointsWidget ref="livePointsRef" :backgroundColor="THEME_COLORS.background" :textColor="THEME_COLORS.text" />
      <svg v-if="hover && plotRect" class="hover-overlay"
        :style="{ left: `${plotRect.left}px`, top: `${plotRect.top}px` }"
        :width="plotRect.width"
        :height="plotRect.height"
      >
        <line :x1="hover.guideX" :x2="hover.guideX" y1="0" :y2="plotRect.height"
          :style="{ stroke: THEME_COLORS.hoverGuide }"
          :stroke-width="hover.guideWidth"
        />
        <template v-for="point in hover.points" :key="point.seriesIndex">
          <g v-if="point.marker">
            <path :d="point.marker.path" fill="none"
              :style="{ stroke: THEME_COLORS.background }"
              :stroke-width="point.marker.lineWidth + 2 * HOVER_HALO_WIDTH"
              stroke-linejoin="round"
              stroke-linecap="round"
            />
            <path :d="point.marker.path"
              :fill="point.marker.fill ?? 'none'"
              :stroke="point.marker.stroke ?? 'none'"
              :stroke-width="point.marker.lineWidth || undefined"
              stroke-linejoin="miter"
            />
          </g>
          <circle v-else :cx="point.x" :cy="point.y" :r="HOVER_POINT_RADIUS"
            :style="{ fill: point.color, stroke: THEME_COLORS.background }"
            :stroke-width="HOVER_HALO_WIDTH"
          />
        </template>
      </svg>
      <!--
      Note: our legend is rendered here, i.e. after our plot, unless it is above or to the left of our plot, in which
            case it gets moved before our plot (see legendAnchorRef). It is also rendered here until we have that anchor
            (i.e. until we have been mounted), which doesn't matter since where it is in our panel doesn't affect its
            position or size on screen.
      -->

      <Teleport :to="legendAnchorRef" :disabled="!legendBeforePlot || !legendAnchorRef">
        <div v-if="legendShown" ref="legendRef" class="legend" :class="{ 'legend-horizontal': isLegendHorizontal }"
          :style="{
            ...legendStyle,
            backgroundColor: THEME_COLORS.background,
            fontSize: `${LEGEND_FONT_SIZE}px`
          }"
        >
          <!--
          Note: our legend items are toggle buttons, which are pressed when their trace is shown, so that they can be
                used with the keyboard and their state is known to assistive technologies.
          -->

          <button v-for="legendItem in legendItems" :key="legendItem.index" class="legend-item" :class="{ 'legend-item-hidden': !legendItem.visible }"
            type="button"
            :aria-pressed="legendItem.visible"
            :aria-describedby="legendDescriptionId"
            :data-legend-index="legendItem.index"
            @click="onLegendClick($event, legendItem.index)"
            @keydown="onLegendKeyDown($event, legendItem.index)"
            @dblclick="onLegendDoubleClickEvent(legendItem.index)"
            @pointerdown="onLegendPointerDown($event, legendItem.index)"
            @pointerenter="onLegendPointerEnter($event, legendItem.index, legendItem.name)"
            @pointerleave="highlightTrace(null)"
            @focus="onLegendFocus($event, legendItem.index)"
            @blur="highlightTrace(null)"
          >
            <PlotSwatchWidget class="legend-swatch" :line="legendItem.line" :lineColor="legendItem.lineColor" :marker="legendItem.marker"
              :hiddenColor="legendItem.visible ? undefined : THEME_COLORS.hiddenTrace"
            />
            <span v-html="common.sanitiseHtml(legendItem.name)" />
          </button>
        </div>
      </Teleport>
    </div>
    <ContextMenuWidget v-if="!customContextMenu" ref="contextMenuRef" :items="menuItems" :appendTo="appendTo" :darkMode="isDarkMode" :themeStyle="overlayThemeStyle" @hide="onContextMenuHide" />
    <Teleport v-if="hover?.tooltip" :to="appendTo ?? 'body'">
      <div ref="hoverTooltipRef" class="opencor-plot-theme hover-tooltip" :class="{ 'opencor-plot-dark-mode': isDarkMode }" :style="overlayThemeStyle">
        <div class="hover-tooltip-header">
          <span v-if="data.xAxis?.title" class="hover-tooltip-name" v-html="common.sanitiseHtml(data.xAxis?.title)" />
          <span class="hover-tooltip-value">{{ hover.x }}</span>
        </div>
        <div v-for="row in hover.rows" :key="row.seriesIndex" class="hover-tooltip-row">
          <PlotSwatchWidget class="hover-tooltip-swatch" :line="row.legendItem.line" :lineColor="row.legendItem.lineColor" :marker="row.legendItem.marker" />
          <span class="hover-tooltip-name" v-html="common.sanitiseHtml(row.name)" />
          <span class="hover-tooltip-value">{{ row.value }}</span>
        </div>
        <div v-if="hover.otherRows" class="hover-tooltip-other-rows">+{{ hover.otherRows }} more</div>
      </div>
    </Teleport>
    <Teleport v-if="dragCursor" :to="appendTo ?? 'body'">
      <div class="drag-cursor-overlay" :style="{ cursor: dragCursor }" @wheel.prevent />
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import uPlot from 'uplot';
import * as vue from 'vue';

import 'uplot/dist/uPlot.min.css';

import { type Margins, MarginsAligner, sameMargins, usedMargins } from '../common/alignUtils';
import * as axisLabelsUtils from '../common/axisLabelsUtils';
import { createChunkedPath, createStrokedPath, MAX_PATH_POINTS } from '../common/chunkedPathUtils';
import { DashedPath } from '../common/dashedPathUtils';
import * as common from '../common/common';
import type { PlotGroup, PlotLegendPosition } from '../common/common';
import * as levelOfDetailUtils from '../common/levelOfDetailUtils';
import * as lineStyleUtils from '../common/lineStyleUtils';
import * as pathLevelOfDetailUtils from '../common/pathLevelOfDetailUtils';
import {
  type Extremum,
  isValidRange,
  type PartialRange,
  paddedRange,
  partialRange,
  pinchedRange,
  type Range,
  scaledRange
} from '../common/rangeUtils';
import * as markerStyleUtils from '../common/markerStyleUtils';
import { SimplifiedPath, TraceSmoothness } from '../common/simplifiedPathUtils';
import { AxisSyncer, type SyncAxisState, type SyncHover, sameRange } from '../common/syncUtils';
import { roundDTick, ticksBetween } from '../common/ticksUtils';
import * as tooltipUtils from '../common/tooltipUtils';
import {
  type LogValues,
  type ValuesStatistics,
  isContinuationOf,
  logValues,
  valuesStatistics
} from '../common/traceValues';
import { isolatedTraceVisibilities, legendTraceAction, toggledTraceVisibilities } from '../common/traceVisibilityUtils';
import {
  axisEndSize,
  isDirectPointer,
  isDoubleTap,
  LongPress,
  pinchShift,
  TOUCH_TARGET_SIZE,
  type Tap
} from '../common/touchUtils';

import '../assets/theme.css';

import ContextMenuWidget, { type ContextMenuItem } from './ContextMenuWidget.vue';
import PlotLivePointsWidget, { type PlotLivePoint } from './PlotLivePointsWidget.vue';
import PlotSwatchWidget from './PlotSwatchWidget.vue';

/**
 * A trace to plot, which can be a function of X (e.g. against time) or not (e.g. a phase plot), drawn using a line
 * and/or markers. A trace that has neither (i.e. whose line and markers are of type `'none'`) is not displayed at all.
 */

export interface PlotTrace {
  /**
   * The name of the trace, as shown in the legend, the hover tooltip, and the CSV export. It can contain a little HTML
   * (`b`, `br`, `code`, `em`, `i`, `strong`, `sub`, and `sup`). Anything else is removed.
   */

  name: string;

  /**
   * An optional identifier that keeps the visibility of the trace when the data is updated. Otherwise, the trace is
   * identified by its `name`, `xValue`, `yValue`, and `runLabel` (and, among traces that have the same ones, by their
   * order), or by its position if it doesn't have a `name`, `xValue`, and `yValue`.
   */

  traceId?: string;

  /** What the X values are (e.g. the name of a model variable), used in the CSV export. */

  xValue: string;

  /**
   * The X values of the trace. A point with a non-finite X value (e.g. `NaN`) is a gap in the trace. For live data, see
   * {@link https://github.com/opencor/plot#large-and-live-data | Large and live data}.
   */

  x: Float64Array;

  /** What the Y values are (e.g. the name of a model variable), used in the CSV export. */

  yValue: string;

  /**
   * The Y values of the trace. A point with a non-finite Y value (e.g. `NaN`) is a gap in the trace. For live data, see
   * {@link https://github.com/opencor/plot#large-and-live-data | Large and live data}.
   */

  y: Float64Array;

  /**
   * The optional style of the line of the trace, which also gives the colour of its markers (a solid line, 2 pixels
   * thick, of one of our default colours, by default).
   */

  line?: PlotLineStyle;

  /**
   * The optional style of the markers of the trace. Without it, a trace with fewer than 20 points is drawn with circle
   * markers, like Plotly, while a trace with more points has no markers. With it, the trace has markers, unless they
   * are of type `'none'`.
   */

  marker?: PlotMarkerStyle;

  /** The optional rank of the trace in the legend (lower ranks first, 1000 by default). */

  legendRank?: number;

  /** An optional label that tells apart the X column of the trace from those of other runs in the CSV export. */

  runLabel?: string;
}

/**
 * The type of the line of a trace: no line at all, a solid line, or a dashed line (with dashes, dots, dashes and dots,
 * or dashes and pairs of dots). The dashes, dots, and gaps of a dashed line are in proportion to its thickness, i.e.
 * respectively 4, 1, and 2 times its thickness (or 8, 2, and 4 pixels if it is less than 2 pixels thick, so that it
 * still looks dashed).
 */

export type PlotLineType = lineStyleUtils.LineType;

/** The style of the line of a trace. */

export interface PlotLineStyle {
  /** The type of the line (`'solid'` by default). */

  type?: PlotLineType;

  /**
   * The colour of the line (and, by default, of the markers of its trace), as a CSS colour, which can be transparent
   * (e.g. `'#1f77b4'`, `'#1f77b480'`, or `'rgba(31, 119, 180, 0.5)'`). By default, it is one of Tableau 10's colours,
   * based on the position of its trace in `PlotData.traces` (i.e. `'#4e79a7'` for the first trace, `'#f28e2b'` for the
   * second one, etc., and `'#4e79a7'` again for the eleventh one).
   */

  color?: string;

  /** The thickness of the line, in pixels (2 by default). */

  thickness?: number;
}

/**
 * The type of the markers of a trace: no markers at all, a shape with a fill and an outline (a square, circle, diamond,
 * or triangle pointing up, down, left, or right), or a shape that is only made of lines (an X cross, plus, star, or
 * horizontal or vertical dash).
 */

export type PlotMarkerType = markerStyleUtils.MarkerType;

/**
 * The style of the markers of a trace. A trace has at most one marker per pixel, so that a trace with many points (e.g.
 * noisy data) can be drawn quickly, while looking the same.
 */

export interface PlotMarkerStyle {
  /** The type of the markers (`'circle'` by default). */

  type?: PlotMarkerType;

  /**
   * The size of the markers, i.e. the width and height of the square in which their shape fits, outline excluded, in
   * pixels (6 by default).
   */

  size?: number;

  /**
   * The colour of the fill of the markers (if they have one), as a CSS colour, which can be transparent (e.g.
   * `'transparent'` for hollow markers). By default, it is the colour of the line of the trace.
   */

  fill?: string;

  /**
   * The colour of the outline of the markers (or of the lines of a marker that is only made of lines, e.g. a plus), as
   * a CSS colour, which can be transparent. By default, it is the colour of the line of the trace.
   */

  lineColor?: string;

  /**
   * The thickness of the outline of the markers, in pixels, which is centred on the edge of their shape (1 by default,
   * or 0 if the outline has the same colour as the fill, since it would then only make the markers look bigger). A
   * marker that is only made of lines (e.g. an X cross) is drawn using lines of that thickness.
   */

  lineThickness?: number;
}

/**
 * Where the title of the plot is, i.e. above (`'top'`) or below (`'bottom'`) the plot, centred on its plotting area, or
 * to its left (`'left'`), centred on its plotting area and reading from bottom to top (like the title of the Y axis),
 * or to its right (`'right'`), centred on its plotting area and reading from top to bottom. If the legend is on the
 * same side of the plot, then the title is between the plotting area and the legend.
 */

export type PlotTitlePosition = 'top' | 'left' | 'right' | 'bottom';

// Where the legend of the plot is (see PlotLegendPosition in common.ts, where it lives since our synchronisation
// utilities also need it), which we also export from here, like our other types, so that code that imports it from here
// keeps working.

export type { PlotLegendPosition } from '../common/common';

/**
 * The labels of some values of an axis (e.g. times, dates, or categories), i.e. the text (`texts[i]`) of each value
 * (`values[i]`). They are plain text (i.e. not HTML). A value that is not finite is ignored, as is any label of a value
 * after its first one.
 */

export interface PlotAxisLabels {
  /**
   * The values that have a label, ideally sorted in ascending order, as they are then used as they are (otherwise, they
   * get sorted, once).
   */

  values: ArrayLike<number>;

  /**
   * The labels of the values. A label is only read when it may be shown (as a tick label or in the hover tooltip), so
   * it can be computed when it is read (e.g. using a `Proxy`), rather than be created for every value up front.
   */

  texts: ArrayLike<string>;
}

/** An axis of the plot. */

export interface PlotAxis {
  /** The title of the axis. It can contain a little HTML (see `PlotTrace.name`). */

  title?: string;

  /**
   * The labels of some values of the axis (e.g. times, dates, or categories). If given, the ticks of the axis are
   * picked among these values (every nth one, as many as fit without their labels overlapping, but no more than the
   * number of ticks the axis would have without labels, as well as the last value if it fits, or the one nearest the
   * middle of the view if not even two of them fit, picked again when zooming or panning) and labelled with their
   * labels rather than with numbers (unless none of these values is in view, in which case the axis has the ticks it
   * would have without labels), and the hover tooltip shows the label of a hovered value that has one rather than the
   * value itself. When the data gets updated (e.g. with live data), give the same values and texts (in the same or a
   * new object), so that they only get processed again if they change. Labels can be added to them, by appending them
   * to the values and texts or by replacing them, but a label must not be changed in place. Either way, like the rest
   * of the data, the labels are only taken into account when the data is updated.
   */

  labels?: PlotAxisLabels;

  /**
   * The range of the axis when the zoom is reset. By default, it fits the data. An end that is `null` (or that can't be
   * plotted, e.g. a non-positive end along a logarithmic axis) fits the data, while the other end is kept. If there is
   * no data to fit or it is all beyond the end that is kept, then the axis extends from that end by 1 or 1ppm of it,
   * whichever is bigger.
   */

  range?: [number | null, number | null];

  /**
   * Whether to show the grid lines along the axis, i.e. the vertical grid lines for the X axis and the horizontal grid
   * lines for the Y axis. It is used when the plot is created and whenever it changes. In between, the user can still
   * show or hide the grid lines using the context menu, even while the data gets updated (see the `axesUpdated` event
   * to keep the data in sync). By default, the grid lines are shown. The zero line of the axis, if any, is always
   * shown.
   */

  grid?: boolean;

  /**
   * Whether the axis is logarithmic. It is used when the plot is created (unless the plot joins a synchronisation group
   * that already has some plots, in which case it takes on the scale of the group) and whenever it changes (in which
   * case the plots of the synchronisation group of the axis, if any, do the same, as if the user had made the axis
   * logarithmic, or not, using the context menu). In between, the user can still make the axis logarithmic, or not,
   * using the context menu, even while the data gets updated (see the `axesUpdated` event to keep the data in sync). By
   * default, the axis is linear.
   */

  log?: boolean;
}

/**
 * The data to plot. It is not watched, so to update it, give the plot a new `PlotData` object (see
 * {@link https://github.com/opencor/plot#large-and-live-data | Large and live data}).
 */

export interface PlotData {
  /** The title of the plot. It can contain a little HTML (see `PlotTrace.name`). */

  title?: string;

  /** Where the title of the plot is (`'top'` by default). */

  titlePosition?: PlotTitlePosition;

  /** The X axis. */

  xAxis?: PlotAxis;

  /** The Y axis. */

  yAxis?: PlotAxis;

  /** The traces to plot. */

  traces: PlotTrace[];
}

/** The payload of the `csvExport` event when an export to CSV has started. */

export interface PlotCsvExportStartedEvent {
  type: 'started';
}

/** The payload of the `csvExport` event when an export to CSV has made some progress. */

export interface PlotCsvExportProgressEvent {
  type: 'progress';

  /** How far the export to CSV has got, from 0 to 100 (an integer). */

  percent: number;
}

/** The payload of the `csvExport` event when an export to CSV has finished. */

export interface PlotCsvExportFinishedEvent {
  type: 'finished';

  /** Whether the export to CSV was successful (and the file was downloaded). */

  success: boolean;
}

/**
 * The payload of the `csvExport` event, which can be used to show the progress of an export to CSV. Use its `type` to
 * tell which one it is.
 */

export type PlotCsvExportEvent = PlotCsvExportStartedEvent | PlotCsvExportProgressEvent | PlotCsvExportFinishedEvent;

/**
 * The payload of the `imageExport` event, which is emitted once the plot has been copied to the clipboard or exported
 * to an image (or has failed to be), so that the user can be told about it.
 */

export interface PlotImageExportEvent {
  /** Whether the plot was copied to the clipboard (`'copy'`) or exported to an image file (`'export'`). */

  action: 'copy' | 'export';

  /** The format of the image, which is always PNG when copying to the clipboard. */

  format: 'jpeg' | 'png' | 'svg' | 'webp';

  /** Whether the plot was copied to the clipboard or exported (and its file downloaded). */

  success: boolean;
}

/**
 * The payload of the `rangesUpdated` event, i.e. the current ranges of the axes (in actual units, even along a
 * logarithmic axis) and whether each axis is zoomed (rather than autoranged). To restore them later, give
 * `{ x: zoomed.x ? x : null, y: zoomed.y ? y : null }` to the `setRanges()` method, so that an autoranged axis stays
 * autoranged.
 */

export interface PlotRanges {
  /** The range of the X axis. */

  x: [number, number];

  /** The range of the Y axis. */

  y: [number, number];

  /** Whether each axis is zoomed, i.e. whether it has been zoomed or panned rather than autoranged. */

  zoomed: { x: boolean; y: boolean };
}

/** The settings of an axis that the user can change using the context menu (see `PlotAxesSettings`). */

export interface PlotAxisSettings {
  /** Whether the grid lines along the axis are shown. */

  grid: boolean;

  /** Whether the axis is logarithmic. */

  log: boolean;
}

/**
 * The payload of the `axesUpdated` event, i.e. the current settings of the axes, which the user can change using the
 * context menu, so that the data can say the same (see `PlotAxis.grid` and `PlotAxis.log`).
 */

export interface PlotAxesSettings {
  /** The settings of the X axis. */

  x: PlotAxisSettings;

  /** The settings of the Y axis. */

  y: PlotAxisSettings;
}

/**
 * The ranges to give to the `setRanges()` method, i.e. the range (in actual units, even along a logarithmic axis) into
 * which to zoom an axis, `null` to reset the zoom of an axis, or nothing to leave an axis as it is.
 */

export interface PlotRangesToSet {
  /** The range into which to zoom the X axis, or `null` to reset its zoom. */

  x?: [number, number] | null;

  /** The range into which to zoom the Y axis, or `null` to reset its zoom. */

  y?: [number, number] | null;
}

/** The value of the `theme` prop, i.e. whether to use light or dark mode, or whatever the system uses. */

export type PlotTheme = 'system' | 'light' | 'dark';

/**
 * The value returned by the `pointCounts()` method, i.e. how much drawing only the points that are needed for the
 * traces to look the same helps. Mainly meant for testing and benchmarking.
 */

export interface PlotPointCounts {
  /** The number of points of the visible traces. */

  nbOfPoints: number;

  /** The number of those points that got drawn the last time the plot got drawn. */

  nbOfDrawnPoints: number;
}

/**
 * The value returned by the `memoryUsage()` method, i.e. the memory (in bytes) used by the plot itself, not counting
 * its data. Mainly meant for testing and benchmarking.
 */

export interface PlotMemoryUsage {
  /** The memory used by the levels of detail of the traces and the buffers of their selected points. */

  levelOfDetail: number;

  /** The memory used by the decimal logarithm of the values along logarithmic axes. */

  logValues: number;
}

/**
 * The payload of the `contextMenu` event, which is emitted rather than showing our context menu when the
 * `customContextMenu` prop is set, so that a custom context menu can be shown instead. Once it has been hidden, call
 * the `contextMenuHidden()` method, so that the plot can get the keyboard focus back, if needed.
 *
 * The custom context menu should show the actions that are `disabled` (see `ContextMenuAction`) as such, and not let
 * them (or their submenu items) be chosen.
 *
 * The custom context menu should call the `command` of the chosen item while handling the user interaction (e.g. a
 * click) that chose it, and it shouldn't move the keyboard focus afterwards (calling `contextMenuHidden()` instead),
 * since some commands (e.g. to edit the range of an axis) give the keyboard focus to an editor that gets closed when it
 * loses it, and iOS only shows its virtual keyboard for such an editor while handling a user interaction. If the
 * command is called while handling a key press (e.g. Enter or Space), then the default action of that key should be
 * prevented (using `preventDefault()`), since that key would otherwise also be typed into such an editor (replacing its
 * value, which is selected).
 */

export interface PlotContextMenuEvent {
  /** The X coordinate (in client coordinates) where the context menu was requested. */

  clientX: number;

  /** The Y coordinate (in client coordinates) where the context menu was requested. */

  clientY: number;

  /**
   * Whether the context menu was requested using the keyboard (i.e. Shift+F10 or the context menu key), in which case
   * the custom context menu should get the keyboard focus, so that it can be used with the keyboard straight away.
   */

  usingKeyboard: boolean;

  /**
   * The items of our context menu, including their state (e.g. whether an axis is logarithmic) and their command (e.g.
   * to zoom in around where the context menu was requested). They reflect the plot as it was when the context menu was
   * requested and don't get updated if the data changes while the custom context menu is shown, but their commands
   * always act on the plot as it is when they are chosen.
   */

  items: ContextMenuItem[];
}

const props = withDefaults(
  defineProps<{
    /** The data to plot (see `PlotData`). */

    data: PlotData;

    /**
     * The group of plots (a string or a symbol) whose X axes are to line up with ours, i.e. whose plotting areas are to
     * have the same left and right edges as ours (e.g. when they are stacked). A symbol is unique, so that unrelated
     * parts of a page can't end up in the same group by using the same string.
     */

    xAxisAlign?: PlotGroup;

    /**
     * The group of plots (a string or a symbol) whose X axis is to be synchronised with ours, i.e. which share the
     * range and the scale of their X axis, so that zooming, panning, or resetting the zoom of one of them does the same
     * to the others, as does making its X axis logarithmic (or not). Their X axes always show the same range, which,
     * until one of them gets zoomed or panned, fits the data of all of them. Hovering one of them also shows the hover
     * guide and tooltip (see `syncHoverTooltip`) of the others at the same X value (or, for a plot that has no point
     * there, at its closest point, as when it is hovered itself), so that the values of all of them can be read at
     * once. For a trace whose X values are not sorted (e.g. a phase plot), the others show the point that is closest to
     * where the mouse pointer would be (i.e. at their guide line and at the same relative height as the mouse pointer),
     * if any is close enough to it. A symbol is unique, so that unrelated parts of a page can't end up in the same
     * group by using the same string.
     */

    xAxisSync?: PlotGroup;

    /**
     * Whether to show our hover tooltip when another plot of our X axis synchronisation group (see `xAxisSync`) is
     * hovered (`true` by default). Either way, our hover guide and highlighted points are shown then, and our hover
     * tooltip is shown when we are hovered ourselves. Not showing it makes hovering many synchronised plots less busy.
     * It is the setting of the plot when it gets created, whereas the setting of its group applies while it is in one,
     * whatever this prop says. The first plot of a group gives it its setting, which then changes for all the plots of
     * the group whenever the user changes it using the context menu of any of them or this prop of any of them changes.
     * A plot that joins a group adopts its setting, even if it is created with this prop set, so that what the user
     * chose for the group isn't lost. Similarly, a plot that leaves its group (be it to join another group, to create a
     * new one, or not to be in a group anymore) keeps its setting, i.e. that of the group that it left. This prop is
     * otherwise only used when it changes, so use `v-model:syncHoverTooltip` to keep it in sync, since setting it to
     * the value it already has (e.g. `false` after the plot adopted the `true` setting of its group) would otherwise do
     * nothing. Similarly, if the parent doesn't apply `update:syncHoverTooltip`, then this prop and the setting of the
     * plot differ until this prop changes.
     */

    syncHoverTooltip?: boolean;

    /**
     * The group of plots (a string or a symbol) whose Y axes are to line up with ours, i.e. whose plotting areas are to
     * have the same top and bottom edges as ours (e.g. when they are side by side). A symbol is unique, so that
     * unrelated parts of a page can't end up in the same group by using the same string.
     */

    yAxisAlign?: PlotGroup;

    /**
     * The group of plots (a string or a symbol) whose Y axis is to be synchronised with ours, i.e. which share the
     * range and the scale of their Y axis, so that zooming, panning, or resetting the zoom of one of them does the same
     * to the others, as does making its Y axis logarithmic (or not). Their Y axes always show the same range, which,
     * until one of them gets zoomed or panned, fits the data of all of them. A symbol is unique, so that unrelated
     * parts of a page can't end up in the same group by using the same string.
     */

    yAxisSync?: PlotGroup;

    /**
     * Whether to show the legend (`true` by default). To the left or right of the plot (see `legendPosition`), the
     * legend takes at most 40% of the width of the plot (with long trace names truncated, and shown in full when
     * hovered or in the context menu of their legend item), and is hidden if the plot is too narrow for it to be
     * useful. It is used when the plot is created and whenever it changes. In between, the user can still show or hide
     * the legend using the context menu (use `v-model:showLegend` to keep it in sync).
     */

    showLegend?: boolean;

    /**
     * Where the legend is (`'right'` by default), i.e. along which edge of the plot (see `PlotLegendPosition`). To the
     * left or right of the plot, the legend takes at most 40% of the width of the plot (see `showLegend`). Above or
     * below the plot, it is as wide as the plot, less a small margin on both sides (rather than as wide as the plotting
     * area), with long trace names truncated, takes at most 40% of the height of the plot (and can be scrolled if it
     * needs more room), and is hidden if the plot is too short or too narrow for it to be useful. The legend is always
     * on the outer side of the plot title (see `PlotTitlePosition`), if they are on the same side of the plot. In a
     * group of aligned plots that have legends on both sides of their plotting areas (e.g. some on the left and others
     * on the right, see `xAxisAlign` and `yAxisAlign`), each legend takes at most half as much room. It is used when
     * the plot is created (unless the plot shares its legend position with an X axis synchronisation group that already
     * has some plots that share theirs, in which case it takes on their legend position, see `xAxisSync` and
     * `syncLegendPosition`) and whenever it changes (in which case the plots with which it shares its legend position,
     * if any, do the same, as if the user had moved the legend using the context menu). In between, the user can still
     * move the legend using the context menu, which also moves the legends of the plots with which it shares its legend
     * position, if any (use `v-model:legendPosition` to keep it in sync).
     */

    legendPosition?: PlotLegendPosition;

    /**
     * Whether to share our legend position with the other plots of our X axis synchronisation group (see `xAxisSync`)
     * that also share theirs (`false` by default, so that each plot of the group keeps its own `legendPosition`), i.e.
     * whether moving our legend moves theirs, and the other way round. Sharing it lets synchronised plots keep their
     * legends on the same side (e.g. so that the legends of stacked plots line up), while not sharing it lets them have
     * their legends on different sides (e.g. some on the left and others on the right). A plot that starts sharing its
     * legend position (be it when it joins a group or when this prop becomes `true`) adopts that of the plots of its
     * group that already share theirs, if any, or gives them its own otherwise (as for `syncHoverTooltip`), unless its
     * `legendPosition` prop changes at the same time, in which case the plots of its group adopt its new legend
     * position. A plot that stops sharing its legend position goes back to what its `legendPosition` prop says if its
     * legend position came from its group (i.e. from another plot of its group), rather than keep that of its group
     * (unless `v-model:legendPosition` is used, in which case its `legendPosition` prop already says it). It otherwise
     * keeps its legend where it is (e.g. where the user moved it using the context menu).
     */

    syncLegendPosition?: boolean;

    /** Whether to use light or dark mode, or whatever the system uses (`'system'` by default). */

    theme?: PlotTheme;

    /** Where to append our overlays, i.e. our context menu, hover tooltip, and drag cursor (`'body'` by default). */

    appendTo?: HTMLElement | string;

    /**
     * Whether to emit a `contextMenu` event rather than show our own context menu (`false` by default). To have no
     * context menu at all, set it and don't handle the `contextMenu` event.
     */

    customContextMenu?: boolean;

    /**
     * A function that customises the items of our context menu, i.e. that is given our items and returns the items to
     * show, e.g. to add an item that lets the user choose whether the X axis of the plot is synchronised with that of
     * other plots (by setting the `xAxisSync` prop accordingly). Our actions have an ID, so that they can be found
     * whatever their label (see `ContextMenuAction`): `'traceVisibility'` (only when requested from a legend item),
     * `'zoomIn'`, `'zoomOut'`, `'resetZoom'`, `'legend'`, `'legendPosition'` (with `'legendPositionTop'`,
     * `'legendPositionLeft'`, `'legendPositionRight'`, and `'legendPositionBottom'`), `'xAxis'` (with `'xAxisMinimum'`,
     * `'xAxisMaximum'`, `'xGridLines'`, `'logarithmicXAxis'`, and, if the X axis is synchronised,
     * `'syncHoverTooltip'`), `'yAxis'` (with `'yAxisMinimum'`, `'yAxisMaximum'`, `'yGridLines'`, and
     * `'logarithmicYAxis'`), `'copyToClipboard'`, `'exportPlot'` (with `'exportPlotAsJpeg'`, `'exportPlotAsPng'`,
     * `'exportPlotAsSvg'`, and `'exportPlotAsWebp'`), and `'exportDataToCsv'`. It gets called whenever our items are
     * built (e.g. when our context menu is requested), so the items that it adds can reflect the current state of the
     * app (e.g. whether an item is checked). Its items are also those of the `contextMenu` event.
     */

    contextMenuItems?: (items: ContextMenuItem[]) => ContextMenuItem[];

    /**
     * Whether to only go through the points that are needed for a trace to look the same when drawing it, and to only
     * draw as many segments as are needed for it to look the same (`true` by default). Hovering a trace whose X values
     * are sorted always does the former. Only meant to be disabled to see how much it helps.
     */

    levelOfDetail?: boolean;

    /**
     * Whether the data is live (e.g. while a simulation is running), in which case the last point of each visible trace
     * is marked, making its latest value easy to spot (`false` by default).
     */

    live?: boolean;
  }>(),
  {
    showLegend: true,
    legendPosition: 'right',
    theme: 'system',
    syncHoverTooltip: true,
    syncLegendPosition: false,
    customContextMenu: false,
    levelOfDetail: true,
    live: false
  }
);

// Note: the JSDoc comments of our events don't make it into our type declarations (since Vue transforms their type),
//       which is why those of their payload types (e.g. PlotCsvExportEvent) also describe them.

const emit = defineEmits<{
  /**
   * Whether an axis is logarithmic or has its grid lines shown has changed (see `PlotAxesSettings`), e.g. because the
   * user changed it using the context menu or because the plot joined a synchronisation group whose axis has another
   * scale. It is not emitted when the plot is created.
   */

  axesUpdated: [settings: PlotAxesSettings];

  /**
   * Only with the `customContextMenu` prop: the context menu was requested, so that a custom context menu can be shown
   * instead of ours (see `PlotContextMenuEvent`).
   */

  contextMenu: [event: PlotContextMenuEvent];

  /** An export to CSV has started, made some progress, or finished, so that its progress can be shown. */

  csvExport: [event: PlotCsvExportEvent];

  /**
   * The plot has been copied to the clipboard or exported to an image (or has failed to be), so that the user can be
   * told about it (see `PlotImageExportEvent`).
   */

  imageExport: [event: PlotImageExportEvent];

  /**
   * The range of an axis has changed, or whether it is zoomed has (see `PlotRanges`). It is emitted at most once per
   * frame, including while the plot is being zoomed, panned, or animated, and while its data gets updated.
   */

  rangesUpdated: [ranges: PlotRanges];

  /**
   * The user has shown or hidden the legend using the context menu, so that the `showLegend` prop can say the same
   * (e.g. using `v-model:showLegend`).
   */

  'update:showLegend': [shown: boolean];

  /**
   * The legend has moved, be it because the user moved it using the context menu of the plot or, if the plot shares its
   * legend position with its X axis synchronisation group (see `syncLegendPosition`), because the legend of another
   * plot of its group that shares its own got moved (using the context menu of that plot or its `legendPosition` prop)
   * or because the plot adopted the legend position of its group (when joining it or when starting to share its legend
   * position with it), so that the `legendPosition` prop can say the same (e.g. using `v-model:legendPosition`).
   */

  'update:legendPosition': [position: PlotLegendPosition];

  /**
   * Whether the plot shows its hover tooltip when another plot of its X axis synchronisation group is hovered has
   * changed, be it because the user changed it using the context menu of the plot or of another plot of its group,
   * because the `syncHoverTooltip` prop of another plot of its group changed, or because the plot joined a group whose
   * setting differs, so that the `syncHoverTooltip` prop can say the same (e.g. using `v-model:syncHoverTooltip`).
   */

  'update:syncHoverTooltip': [shown: boolean];
}>();

// Some constants (in CSS pixels, where relevant).
// Note: we want to behave like Plotly, so many of these constants are either Plotly's defaults (see
//       https://plotly.com/javascript/reference/) or what we used to give Plotly. However, we want to look more modern,
//       so we use OpenCOR's font (rather than Plotly's) with font sizes of our own.

const TICK_FONT_SIZE = 11; // Font size of our tick labels.
const TITLE_FONT_SIZE = 13; // Font size of our axis titles.
const LEGEND_FONT_SIZE = 12; // Font size of our legend items.
const LEGEND_INNER_MARGIN = 8; // Margin between our legend and what is next to it towards our plotting area.
const LEGEND_OUTER_MARGIN = 8; // Minimum margin between our legend and the outer edge of the space that it takes.
const X_TICK_LABEL_LEFT_MARGIN = 8; // Minimum gap between our first X tick label and the left edge of our container.
const X_TICK_LABEL_RIGHT_MARGIN = 8; // Minimum gap between our last X tick label and the right edge of our container.
const LEGEND_MAX_WIDTH_RATIO = 0.4; // Maximum width of our legend, relative to the width of our container.
const LEGEND_MIN_WIDTH = 96; // Minimum width of our legend (i.e. about 8 characters), or we hide it.
const LEGEND_MAX_HEIGHT_RATIO = 0.4; // Maximum height of our legend above/below our plot, relative to our container's.
const LEGEND_MIN_HEIGHT = 28; // Minimum height of our legend above/below our plot, or we hide it (see legendShown).
const DEFAULT_LEGEND_RANK = 1000; // Like Plotly's default legend rank.
const X_TICK_LABEL_BASELINE = TICK_FONT_SIZE + 1; // Like Plotly, the distance to the baseline of our X tick labels.
const Y_TICK_LABEL_GAP = 1; // Like Plotly, the gap between our plotting area and our Y tick labels.
const Y_TICK_LABEL_BASELINE = 0.35 * TICK_FONT_SIZE; // Like Plotly, the distance from a tick to its label's baseline.
const TICK_LABEL_HALF_HEIGHT = 6; // Used to hide a Y tick label that would (partly) be above our container.
const X_AXIS_SIZE_WITH_TITLE = 18; // Size of our X axis (without its title) if it has a title.
const X_AXIS_SIZE_WITHOUT_TITLE = 20; // Size of our X axis if it doesn't have a title.
const X_AXIS_TITLE_SIZE = 17; // Size of our X axis title.
const Y_AXIS_TITLE_SIZE = 17; // Size of our Y axis title.
const Y_AXIS_TITLE_GAP = 1.5; // Gap between our Y axis title and (the left edge of) our Y axis.
const PLOT_TITLE_FONT_SIZE = 15; // Font size of our plot title.
const PLOT_TITLE_SIZE = 24; // Size of our plot title.
const PLOT_TITLE_GAP = 3; // Gap between our plot title and the outer edge of the space that it takes.
const Y_AXIS_EXTRA_SIZE = 5; // Extra size of our Y axis, on top of the width of its tick labels.
const TICK_MIN_X_SPACING = 80; // Target spacing between two consecutive ticks along the X axis.
const TICK_MIN_Y_SPACING = 40; // Target spacing between two consecutive ticks along the Y axis.
const TICK_LABEL_MIN_SPACING = 10; // Minimum spacing between two consecutive tick labels.
const MIN_NB_OF_POINTS_WITHOUT_MARKERS = 20; // Like Plotly, traces with fewer than 20 points also have markers.
const AUTORANGE_PADDING = 0.05; // Autorange padding (as a fraction of the length of an axis).
const DEFAULT_X_RANGE: [number, number] = [-1, 6]; // Like Plotly, the default X range.
const DEFAULT_Y_RANGE: [number, number] = [-1, 4]; // Like Plotly, the default Y range.
const MIN_DRAG = 8; // Like Plotly, the minimum distance that we must drag for it not to be a click (e.g. to zoom).
const MIN_ZOOM = 20; // Like Plotly, the distance below which a drag is considered to be along one axis only.
const ZOOM_FACTOR = 0.5; // Factor by which our ranges get scaled when zooming in (or its inverse when zooming out).
const ZOOM_ANIMATION_DURATION = 250; // Duration of our zoom animations (in milliseconds).
const WHEEL_ZOOM_ANIMATION_DURATION = 100; // Duration of our wheel zoom animations (in milliseconds).
const DRAGGER_SIZE = 20; // Like Plotly, the thickness of our axis (and corner) draggers.
const AXIS_DRAGGER_OFFSET = 0.5; // Like Plotly, the distance between our plotting area and our axis draggers.
const HIGHLIGHT_FADED_ALPHA = 0.2; // Opacity of our traces that are not highlighted when one of them is.
const HOVER_DISTANCE = 20; // Like Plotly, the maximum distance between the mouse pointer and a point to hover it.
const HOVER_LINE_RADIUS = 0.5; // Like Plotly, the "radius" of a point without a marker when hovering it.
const HOVER_POINT_RADIUS = 4; // Radius of the points that we highlight when hovering our traces without markers.
const HOVER_MARKER_SCALE = 4 / 3; // How much bigger a marker that we highlight is (e.g. 8 pixels for a 6-pixel one).
const HOVER_MARKER_MIN_SIZE = 2 * HOVER_POINT_RADIUS; // Minimum size of a marker that we highlight.
const HOVER_HALO_WIDTH = 2; // Width of the halo (in our background colour) around a point that we highlight.
const HOVER_TOOLTIP_MAX_ROWS = 12; // Maximum number of traces listed in our hover tooltip.
const CSV_EXPORT_YIELD_INTERVAL = 25; // Time (in milliseconds) after which we yield to the browser in a CSV export.

// Resize handling.

const resize = (): boolean => {
  // Resize our plot to fit its container, if it has a valid size, and return whether we had to update our plot or its
  // size.

  const width = mainDivRef.value?.clientWidth || 0;
  const height = mainDivRef.value?.clientHeight || 0;

  if (width <= 0 || height <= 0) {
    return false;
  }

  containerWidth.value = width;
  containerHeight.value = height;

  // Update our plot or its size, if needed.

  if (!plot || isPlotOutdated) {
    updatePlot();

    return true;
  }

  if (plot.width !== width || plot.height !== height) {
    setPlotSize(plot, width, height);

    return true;
  }

  return false;
};

const relayoutPlot = (): void => {
  // Lay out our plot again (e.g. when one of our margins changes), at the size of our container rather than at its
  // current size, since our plot may have been enlarged for our previous layout (see our setSize hook in createPlot()),
  // in which case it would otherwise remain enlarged (e.g. if our legend gets hidden when our container gets narrower).

  const width = mainDivRef.value?.clientWidth || 0;
  const height = mainDivRef.value?.clientHeight || 0;

  if (plot && width > 0 && height > 0) {
    setPlotSize(plot, width, height);
  }
};

const contextMenuHidden = (): void => {
  // Our custom context menu has been hidden (see PlotContextMenuEvent), so do as if it was our context menu.

  onContextMenuHide();
};

const pointCounts = (): PlotPointCounts => {
  // Return the number of points of our visible traces and the number of them that actually got drawn the last time our
  // plot got drawn (see PlotPointCounts).
  // Note #1: this is not reactive since it would otherwise trigger a Vue update every time our plot gets drawn (e.g.
  //          while zooming or panning), i.e. it is meant to be polled.
  // Note #2: the points of a trace that got drawn are those that we went through to build its path and/or its markers,
  //          since that is what drawing it costs, even if only some of them end up in its path (see linearPath()) or
  //          get a marker (see markerPoints()).

  const res: PlotPointCounts = { nbOfPoints: 0, nbOfDrawnPoints: 0 };

  if (!plot) {
    return res;
  }

  for (let seriesIndex = 1; seriesIndex < plot.series.length; ++seriesIndex) {
    const [xValues, yValues] = seriesData(plot, seriesIndex) ?? [];

    if (!plot.series[seriesIndex]?.show || !xValues || !yValues) {
      continue;
    }

    const nbOfPoints = Math.min(xValues.length, yValues.length);

    // Note: uPlot only builds the markers of a trace when it has some (see the points property of our series in
    //       createPlot()), so we only account for the drawn points of its markers if it has some, since they would
    //       otherwise be those of the last time that it had some.

    const nbOfDrawnMarkerPoints =
      seriesMarkers(seriesIndex) !== undefined ? (drawnMarkerPoints[seriesIndex - 1] ?? 0) : 0;

    res.nbOfPoints += nbOfPoints;
    res.nbOfDrawnPoints += Math.max(drawnPoints[seriesIndex - 1] ?? 0, nbOfDrawnMarkerPoints);
  }

  return res;
};

const memoryUsage = (): PlotMemoryUsage => {
  // Return the number of bytes that we use for our own purposes (see PlotMemoryUsage).
  // Note #1: like pointCounts(), this is not reactive, i.e. it is meant to be polled.
  // Note #2: our statistics (see plotValues()) only use a few bytes per trace, so we don't count them.

  const res: PlotMemoryUsage = {
    levelOfDetail: selectionXValues.byteLength + selectionYValues.byteLength,
    logValues: 0
  };

  for (const lod of traceLods) {
    if (lod) {
      res.levelOfDetail += levelOfDetailUtils.memoryUsage(lod);
    }
  }

  for (const lod of pathLods) {
    if (lod) {
      res.levelOfDetail += pathLevelOfDetailUtils.memoryUsage(lod);
    }
  }

  for (const arrays of Object.values(plottedArrays)) {
    for (const arrayValues of arrays.values()) {
      for (const offsetValues of arrayValues.values()) {
        for (const plotted of offsetValues) {
          res.logValues += plotted.log?.buffer.byteLength ?? 0;
        }
      }
    }
  }

  return res;
};

const setRanges = (ranges: PlotRangesToSet, options: { animate?: boolean } = {}): void => {
  // Zoom our axes into the given ranges (which are in actual units) and/or reset their zoom (see PlotRangesToSet), as
  // if the user had done it, so that the plots with which an axis is synchronised, if any, do the same with it.
  // Note: a range is ignored if it can't be plotted (e.g. if it has a non-positive end along a logarithmic axis, or if
  //       its two ends are the same), while its two ends can be given in any order.

  const duration = options.animate ? ZOOM_ANIMATION_DURATION : 0;
  const newZoomRanges: Partial<Record<AxisKey, Range>> = {};
  const resetAxisKeys: AxisKey[] = [];

  for (const axisKey of ['x', 'y'] as AxisKey[]) {
    const range = ranges[axisKey];

    if (range === null) {
      resetAxisKeys.push(axisKey);
    } else if (range) {
      const plotRange: Range = [
        plotValue(axisKey, Math.min(range[0], range[1])),
        plotValue(axisKey, Math.max(range[0], range[1]))
      ];

      if (isValidRange(plotRange)) {
        newZoomRanges[axisKey] = plotRange;
      }
    }
  }

  if (Object.keys(newZoomRanges).length) {
    zoomTo(newZoomRanges, duration);
  }

  if (resetAxisKeys.length) {
    resetZoom(resetAxisKeys, duration);
  }
};

// Note: we give the type of our methods explicitly, so that their JSDoc comments make it into our type declarations.

/** The methods of the plot, which are available through a template ref. */

interface PlotMethods {
  /**
   * Tell the plot that a custom context menu (see the `contextMenu` event) has been hidden, so that it can get the
   * keyboard focus back, if needed.
   */

  contextMenuHidden: () => void;

  /**
   * Return the memory (in bytes) used by the plot itself, not counting its data. It is not reactive, i.e. it is meant
   * to be polled. Mainly meant for testing and benchmarking.
   */

  memoryUsage: () => PlotMemoryUsage;

  /**
   * Return the number of points of the visible traces and how many of them got drawn the last time the plot got drawn.
   * It is not reactive, i.e. it is meant to be polled. Mainly meant for testing and benchmarking.
   */

  pointCounts: () => PlotPointCounts;

  /**
   * Zoom the axes into the given ranges (in actual units, even along a logarithmic axis) and/or reset their zoom (see
   * `PlotRangesToSet`), as if the user had done it (so, a synchronised axis gets updated in all the plots of its
   * group), animating the change if `options.animate` is set (`false` by default). A range that can't be plotted (e.g.
   * with a non-positive end along a logarithmic axis, or with two ends that are the same) is ignored.
   */

  setRanges: (ranges: PlotRangesToSet, options?: { animate?: boolean }) => void;
}

defineExpose<PlotMethods>({
  contextMenuHidden,
  memoryUsage,
  pointCounts,
  setRanges
});

const mainDivRef = vue.shallowRef<HTMLElement | null>(null);
const plotDivRef = vue.shallowRef<HTMLElement | null>(null);
const legendRef = vue.shallowRef<HTMLElement | null>(null);
const legendAnchorRef = vue.shallowRef<HTMLElement | null>(null);
const xAxisTitleRef = vue.shallowRef<HTMLElement | null>(null);
const yAxisTitleRef = vue.shallowRef<HTMLElement | null>(null);
const plotTitleRef = vue.shallowRef<HTMLElement | null>(null);
const rangeEditorRef = vue.shallowRef<HTMLElement | null>(null);
const hoverTooltipRef = vue.shallowRef<HTMLElement | null>(null);
const contextMenuRef = vue.ref<InstanceType<typeof ContextMenuWidget> | null>(null);
let plot: uPlot | undefined;
let plotSignature: string | undefined;
let plotLabels: Record<AxisKey, axisLabelsUtils.SortedAxisLabels | undefined> = { x: undefined, y: undefined };
let isPlotOutdated = false;
let isUnmounted = false;
let stopTrackingContainerSize: (() => void) | undefined;
let stopTrackingLegendSize: (() => void) | undefined;
let marginsUpdatePending = false;
let marginsRelayoutPending = false;
let groupLegendsOnBothSidesChanged = false;
let laidOutMargins: Record<AxisKey, Margins> | undefined; // The margins that our plot was last laid out with, if ever.

// Our margins aligners, which share our margins along each axis with the other plots in the alignment group of that
// axis, if any, and let us know when our shared margins change, so that we can update our layout (see
// updateMarginsAsync()). Along our X axis, our margins are our left margin (i.e. the space taken by our plot title and
// our legend, if they are on the left, our Y axis, and its title) and our right margin (i.e. the space taken by our
// plot title and our legend, if they are on the right), with the space taken by our plot title and our legend, if they
// are on the left, or by our plot title, if it is on the right, also being shared on its own (as the outer part of our
// left margin or the inner part of our right margin), so that our Y axis titles and our legends on the right also line
// up. Along our Y axis, our margins are our top margin (i.e. the space taken by our plot title and our legend, if they
// are at the top) and our bottom margin (i.e. the space taken by our X axis, and by our plot title and our legend, if
// they are at the bottom), with the space taken by our X axis also being shared on its own (as the inner part of our
// bottom margin), so that our plot titles at the bottom also line up (see Margins in alignUtils.ts). Our margins
// aligners also tell us whether the plots in the alignment group of each axis have legends on both sides of their
// plotting areas along that axis (see Note #4 of the position and size of our legend).
// Note #1: we relayout our plot on the next tick, so that we use our new shared margins once Vue has applied any other
//          changes (e.g. to our data).
// Note #2: our plot gets fully drawn again whenever it gets laid out again, which takes time if it has many points to
//          go through, so we only relayout it if we have to. Our shared margins along both of our axes usually change
//          together (e.g. whenever we get some data that needs other margins), so we relayout our plot once for both of
//          them. Also, our shared margins change whenever our natural margins do if we are alone in our groups or if we
//          are the plot that needs the biggest margins, in which case we have already been laid out with them (see
//          updateMarginsAsync()). So, we only relayout our plot if the margins that it uses are no longer the ones that
//          it was last laid out with (see usedMargins() in alignUtils.ts and our padding in createPlot()), or if
//          whether our groups have legends on both sides has changed. Otherwise, a plot would be drawn three times
//          rather than once whenever it gets some data that needs other margins.

const groupLegendsOnBothSides = vue.reactive<Record<AxisKey, boolean>>({ x: false, y: false });

const onSharedMarginsChanged = (): void => {
  const xLegendsOnBothSides = marginsAligners.x.legendsOnBothSides();
  const yLegendsOnBothSides = marginsAligners.y.legendsOnBothSides();

  groupLegendsOnBothSidesChanged ||=
    xLegendsOnBothSides !== groupLegendsOnBothSides.x || yLegendsOnBothSides !== groupLegendsOnBothSides.y;

  groupLegendsOnBothSides.x = xLegendsOnBothSides;
  groupLegendsOnBothSides.y = yLegendsOnBothSides;

  if (isUnmounted || marginsRelayoutPending) {
    return;
  }

  marginsRelayoutPending = true;

  void vue.nextTick().then(() => {
    const needsRelayout =
      groupLegendsOnBothSidesChanged ||
      !sameMargins(currentMargins('x'), laidOutMargins?.x) ||
      !sameMargins(currentMargins('y'), laidOutMargins?.y);

    marginsRelayoutPending = false;
    groupLegendsOnBothSidesChanged = false;

    if (needsRelayout) {
      relayoutPlot();
    }
  });
};

const marginsAligners: Record<AxisKey, MarginsAligner> = {
  x: new MarginsAligner('x', onSharedMarginsChanged),
  y: new MarginsAligner('y', onSharedMarginsChanged)
};

// What our data says about our axes (see PlotAxis).

const dataAxis = (axisKey: AxisKey): PlotAxis | undefined => {
  // Return what our data says about the given axis, if anything.

  return axisKey === 'x' ? props.data.xAxis : props.data.yAxis;
};

// Whether our axes are logarithmic, which is initially what our data says, if anything, and which can be changed using
// our context menu (see menuItems and Logarithmic axes below) or our data (see the watcher of our data below).
// Note #1: we keep track of what our data last said, so that it only changes whether an axis is logarithmic when it
//          says something else (rather than whenever our data gets updated, e.g. while a simulation is running), i.e.
//          so that it doesn't undo what the user did using our context menu.
// Note #2: our axes are made logarithmic before our synchronisation groups get joined (see the watchers of our
//          xAxisSync and yAxisSync properties below), so that a plot that joins a group that already has some plots
//          takes on the scale of that group, while a plot that is the first one of a group gives it ours.

const dataLog = (axisKey: AxisKey): boolean | undefined => {
  // Return whether our data says that the given axis is logarithmic, if it says anything.

  return dataAxis(axisKey)?.log;
};

const dataLogs: Record<AxisKey, boolean | undefined> = { x: dataLog('x'), y: dataLog('y') };
const logAxes = vue.ref<Record<AxisKey, boolean>>({ x: dataLogs.x ?? false, y: dataLogs.y ?? false });

// Whether the grid lines along our axes are shown, which is initially what our data says, if anything, and which can be
// changed using our context menu (see menuItems) or our data (see the watcher of our data below).
// Note: like for logAxes, we keep track of what our data last said, so that it only changes whether the grid lines
//       along an axis are shown when it says something else.

const dataGrid = (axisKey: AxisKey): boolean | undefined => {
  // Return whether our data says that the grid lines along the given axis are shown, if it says anything.

  return dataAxis(axisKey)?.grid;
};

const dataGrids: Record<AxisKey, boolean | undefined> = { x: dataGrid('x'), y: dataGrid('y') };
const gridAxes = vue.ref<Record<AxisKey, boolean>>({ x: dataGrids.x ?? true, y: dataGrids.y ?? true });

const toggleGridAxis = (axisKey: AxisKey): void => {
  // Show or hide the grid lines along the given axis.
  // Note: we don't redraw our plot here since we do it whenever our grid lines are shown or hidden (see the watcher of
  //       gridAxes below).

  gridAxes.value = { ...gridAxes.value, [axisKey]: !gridAxes.value[axisKey] };
};

// Whether we use dark mode, i.e. whether our theme is dark or our theme is system and the system uses dark mode.
// Note: we only access window if it exists, so that we can be imported without it (e.g. when rendering on a server). We
//       also keep track of whether the system uses light mode (see onPrefersColorSchemeChange()), but only while we are
//       mounted.

const prefersColorScheme = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: light)') : null;
const systemUsesLightMode = vue.ref<boolean>(prefersColorScheme?.matches ?? true);

const onPrefersColorSchemeChange = (event: MediaQueryListEvent): void => {
  systemUsesLightMode.value = event.matches;
};

const isDarkMode = vue.computed<boolean>(() => {
  return props.theme === 'dark' || (!systemUsesLightMode.value && props.theme !== 'light');
});

// Whether a coarse pointer (e.g. a finger) is available, even if it isn't the primary one (e.g. on a laptop with a
// touchscreen or an iPad with a trackpad), in which case we make our axis (and corner) draggers easier to touch (see
// the pointer interaction section below). Like for whether the system uses light mode, we only keep track of it while
// we are mounted.

const anyCoarsePointer = typeof window !== 'undefined' ? window.matchMedia('(any-pointer: coarse)') : null;
const hasCoarsePointer = vue.ref<boolean>(anyCoarsePointer?.matches ?? false);

const onAnyCoarsePointerChange = (event: MediaQueryListEvent): void => {
  hasCoarsePointer.value = event.matches;
};

// The public CSS variables of our theme (see theme.css) that are set on our ancestors, which our overlays (i.e. our
// hover tooltip and our context menu) get from us, since they may be appended elsewhere (see appendTo) and would
// therefore not inherit them. They are updated whenever an overlay is shown (see updateOverlayThemeStyle()).

const THEME_VARIABLES = [
  '--opencor-plot-background',
  '--opencor-plot-text-color',
  '--opencor-plot-muted-text-color',
  '--opencor-plot-primary-color',
  '--opencor-plot-grid-color',
  '--opencor-plot-zero-line-color',
  '--opencor-plot-hidden-trace-color',
  '--opencor-plot-hover-background',
  '--opencor-plot-overlay-background',
  '--opencor-plot-overlay-border-color',
  '--opencor-plot-overlay-text-color',
  '--opencor-plot-overlay-shadow',
  '--opencor-plot-border-radius',
  '--opencor-plot-focus-ring-width',
  '--opencor-plot-focus-ring-color'
];

const overlayThemeStyle = vue.shallowRef<Record<string, string>>({});

const updateOverlayThemeStyle = (): void => {
  const mainDiv = mainDivRef.value;

  if (!mainDiv) {
    return;
  }

  const computedStyle = getComputedStyle(mainDiv);
  const style: Record<string, string> = {};
  let changed = false;

  for (const variable of THEME_VARIABLES) {
    const value = computedStyle.getPropertyValue(variable);

    if (value) {
      style[variable] = value;
    }

    if (value !== (overlayThemeStyle.value[variable] ?? '')) {
      changed = true;
    }
  }

  if (changed) {
    overlayThemeStyle.value = style;
  }
};

// Our theme colours, which use our theme's CSS variables (see theme.css), so that they can be customised.
// Note: a canvas doesn't understand CSS variables, so we resolve them (see resolvedColor()) for what gets drawn on
//       uPlot's canvas (i.e. our grid lines, zero lines, and tick labels). This is fine since we resolve them whenever
//       our plot gets created (which it does whenever our theme changes, see updatePlot()) or drawn, and our CSS
//       variables get updated as soon as our theme changes (see theme.css). Our exports, however, always use our light
//       colours, whatever our current theme (see exportColors()).

interface ThemeColors {
  background: string;
  text: string;
  tickLabel: string;
  grid: string;
  zeroLine: string;
  zoomFill: string;
  zoomStroke: string;
  hiddenTrace: string;
  hoverGuide: string;
}

const THEME_COLORS: ThemeColors = {
  background: 'var(--theme-background)',
  text: 'var(--theme-text-color)',
  tickLabel: 'var(--theme-muted-text-color)',
  grid: 'var(--theme-grid-color)',
  zeroLine: 'var(--theme-zero-line-color)',
  zoomFill: 'color-mix(in srgb, var(--theme-primary-color) 12%, transparent)',
  zoomStroke: 'var(--theme-primary-color)',
  hiddenTrace: 'var(--theme-hidden-trace-color)',
  hoverGuide: 'color-mix(in srgb, var(--theme-muted-text-color) 60%, transparent)'
};

// Resolve the given colour if it is a CSS variable, using our main div since that is where our theme's CSS variables
// are defined (rather than on our document).

const resolvedColor = (color: string): string => {
  return common.cssColor(color, mainDivRef.value ?? document.documentElement);
};

// The theme colours that we draw on uPlot's canvas, which we resolve once per draw (see resolveCanvasColors()) rather
// than every time that we need them, since resolving a colour calls getComputedStyle().

const canvasColors = {
  grid: '',
  zeroLine: '',
  tickLabel: ''
};

const resolveCanvasColors = (): void => {
  // Note: this gets called before our plot gets drawn (see the drawClear hook in createPlot()).

  canvasColors.grid = resolvedColor(THEME_COLORS.grid);
  canvasColors.zeroLine = resolvedColor(THEME_COLORS.zeroLine);
  canvasColors.tickLabel = resolvedColor(THEME_COLORS.tickLabel);
};

// Our traces' visibility, which we keep track of across data updates (e.g. while a simulation is running or when runs
// get tracked in interactive mode).
// Note: a trace is identified by its id, if it has one, or by its name, X and Y values, and run label, if it has them,
//       or by its position otherwise. Several traces may have the same identification (e.g. the same variables for
//       several runs that don't have a run label), so we also identify a trace by its rank among the traces that have
//       the same identification, so that each trace keeps its own visibility.

const traceVisibilityKeys = (traces: PlotTrace[]): string[] => {
  // Return the keys that identify the given traces across data updates.

  const nbOfTracesByKey = new Map<string, number>();

  return traces.map((trace: PlotTrace, index: number) => {
    let key: string;

    if (trace.traceId) {
      key = `id::${trace.traceId}`;
    } else if (trace.name && trace.xValue && trace.yValue) {
      key = `expr::${trace.xValue}::${trace.yValue}::${trace.name}::${trace.runLabel ?? ''}`;
    } else {
      key = `index::${index}`;
    }

    const rank = nbOfTracesByKey.get(key) ?? 0;

    nbOfTracesByKey.set(key, rank + 1);

    return `${key}::${rank}`;
  });
};

const traceVisibilities = vue.shallowRef<boolean[]>([]);

// Trace highlighting through our legend, i.e. hovering a legend item highlights its trace by fading our other traces.
// Note #1: we keep track of the trace which legend item is hovered, so that we can highlight it once it becomes visible
//          (e.g. by clicking on its legend item) and stop highlighting it if it gets hidden or removed (e.g. when runs
//          get tracked in interactive mode, in which case its legend item may be removed without us being told that it
//          is no longer hovered).
// Note #2: this must come before the watcher of our traces (below) since that watcher runs immediately and calls
//          highlightTrace().

let hoveredTrace: number | null = null;
let highlightedTrace: number | null = null;

const seriesAlpha = (index: number): number => {
  // Return the opacity of the given trace, depending on whether a trace is highlighted.

  return highlightedTrace === null || highlightedTrace === index ? 1 : HIGHLIGHT_FADED_ALPHA;
};

const highlightTrace = (index: number | null): void => {
  // Keep track of the trace which legend item is hovered, if any and if it still exists, and highlight it if it is
  // visible, or stop highlighting a trace otherwise.

  hoveredTrace = index !== null && index < props.data.traces.length ? index : null;

  const newHighlightedTrace =
    hoveredTrace !== null && (traceVisibilities.value[hoveredTrace] ?? true) ? hoveredTrace : null;

  if (newHighlightedTrace === highlightedTrace) {
    return;
  }

  highlightedTrace = newHighlightedTrace;

  // Update the opacity of our traces and redraw our plot (without rebuilding the paths of our traces).

  const currentPlot = plot;

  if (!currentPlot) {
    return;
  }

  for (let i = 1; i < currentPlot.series.length; ++i) {
    const plotSeries = currentPlot.series[i];

    if (plotSeries) {
      plotSeries.alpha = seriesAlpha(i - 1);
    }
  }

  currentPlot.redraw(false);
};

const onLegendPointerEnter = (event: PointerEvent, index: number, name: string): void => {
  // Highlight the trace of the given legend item, but only if it is hovered using a mouse or a pen, i.e. not if it is
  // touched since a touch only "hovers" a legend item while it is being touched, so our traces would only flash. Also,
  // show the full name of the trace as a tooltip if our legend is too narrow for it (see legendStyle).

  if (event.pointerType !== 'touch') {
    highlightTrace(index);
  }

  if (event.currentTarget instanceof HTMLElement) {
    const legendItem = event.currentTarget;

    legendItem.title = legendItem.scrollWidth > legendItem.clientWidth ? plainText(name) : '';
  }
};

const onLegendFocus = (event: FocusEvent, index: number): void => {
  // Highlight the trace of the given legend item, but only if it is focused using the keyboard (as if it was hovered),
  // i.e. not if it is clicked (in which case it is already hovered, or touched, see onLegendPointerEnter()).

  if (event.target instanceof Element && event.target.matches(':focus-visible')) {
    highlightTrace(index);
  }
};

vue.watch(
  () => props.data.traces,
  (traces: PlotTrace[], oldTraces: PlotTrace[] | undefined) => {
    // Keep the visibility of the traces that we already know about and make any new trace visible.

    const previousVisibilityByKey = new Map<string, boolean>();

    traceVisibilityKeys(oldTraces ?? []).forEach((key: string, index: number) => {
      previousVisibilityByKey.set(key, traceVisibilities.value[index] ?? true);
    });

    traceVisibilities.value = traceVisibilityKeys(traces).map(
      (key: string) => previousVisibilityByKey.get(key) ?? true
    );

    // Highlight the trace which legend item is hovered, if any, if it still exists and is visible, or stop highlighting
    // it otherwise (see highlightTrace()).

    highlightTrace(hoveredTrace);
  },
  { immediate: true }
);

// Our legend, which, like Plotly's, is to the right of our plotting area by default (but can be along any other edge of
// our plot, see currentLegendPosition) and lets the user toggle the visibility of a trace (by clicking on it) or
// isolate a trace (by double-clicking on it).
// Note #1: our legend lists our traces by increasing legend rank (and then in the order in which they are given), while
//          our traces are drawn in the order in which they are given.
// Note #2: the swatch of a legend item (see PlotSwatchWidget.vue), which our hover tooltip also uses, shows the line of
//          its trace, if any, and its markers, if any.

interface LegendItem {
  index: number;
  color: string; // The colour of our trace (see traceColor()), e.g. for its hover points.
  lineColor: string;
  line: lineStyleUtils.LegendLine | undefined;
  marker: markerStyleUtils.LegendMarker | undefined;
  name: string;
  visible: boolean;
}

const legendOrder = vue.computed<number[]>(() => {
  // Return the indices of all of our traces in the order in which our legend lists them (see Note #1 above), including
  // those that are not displayed (and therefore not in our legend), so that our export to CSV can also use that order
  // (see exportToCsv()).

  const legendRanks = props.data.traces.map((trace: PlotTrace) => trace.legendRank ?? DEFAULT_LEGEND_RANK);

  return legendRanks
    .map((_legendRank: number, index: number) => index)
    .sort(
      (index1: number, index2: number) => (legendRanks[index1] ?? 0) - (legendRanks[index2] ?? 0) || index1 - index2
    );
});

const legendItems = vue.computed<LegendItem[]>(() => {
  const visibilities = traceVisibilities.value;
  const lineStyles = traceLineStyles.value;

  return legendOrder.value.flatMap((index: number) => {
    // Make sure that our trace is displayed (see isTraceDisplayed()).

    const trace = props.data.traces[index];

    if (!trace || !isTraceDisplayed(index)) {
      return [];
    }

    const lineStyle = lineStyles[index] ?? NO_LINE_STYLE;

    return [
      {
        index,
        color: traceColor(index),
        lineColor: lineStyle.color,
        line: lineStyleUtils.legendLine(lineStyle.type, lineStyle.thickness),
        marker: markerStyleUtils.legendMarker(traceMarkers(index)),
        name: trace.name,
        visible: visibilities[index] ?? true
      }
    ];
  });
});

// Our plotting area, which we use to position our axis titles, plot title, axis draggers, zoom box, hover guide line,
// hover points, hover tooltip, and legend.

interface PlotRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const plotRect = vue.shallowRef<PlotRect | undefined>();
const plotHeight = vue.ref<number>(0); // The height of our plot, which may be more than that of our container.
const plotLeftPadding = vue.ref<number>(0); // The space to the left of our Y axis title (see leftPadding()).
const plotRightTitleSpace = vue.ref<number>(0); // The space for our plot title on the right (see rightTitleSpace()).
const plotXAxisSpace = vue.ref<number>(0); // The space below our plotting area for our X axis (see xAxisSpace()).

const updatePlotRect = (u: uPlot): void => {
  // Keep track of our plotting area (in CSS pixels, relative to our container), of the height of our plot, of the space
  // to the left of our Y axis title, of the space for our plot title on the right, and of the space between our
  // plotting area and our plot title, if it is at the bottom, which may change without our plotting area changing (e.g.
  // if a plot in our X axis alignment group gets a plot title on the left while another plot in our group has a wider Y
  // axis than us).

  plotHeight.value = u.height;
  plotLeftPadding.value = leftPadding();
  plotRightTitleSpace.value = rightTitleSpace();
  plotXAxisSpace.value = xAxisSpace();

  const pxRatio = uPlot.pxRatio;
  const newPlotRect = {
    left: u.bbox.left / pxRatio,
    top: u.bbox.top / pxRatio,
    width: u.bbox.width / pxRatio,
    height: u.bbox.height / pxRatio
  };
  const oldPlotRect = plotRect.value;

  if (
    !oldPlotRect ||
    oldPlotRect.left !== newPlotRect.left ||
    oldPlotRect.top !== newPlotRect.top ||
    oldPlotRect.width !== newPlotRect.width ||
    oldPlotRect.height !== newPlotRect.height
  ) {
    plotRect.value = newPlotRect;
  }
};

// Whether our legend is to be shown (if it has items and there is room for it, see legendShown), i.e. what our
// showLegend prop says, unless the user has since shown or hidden our legend using our context menu.
// Note: we tell our parent when the user shows or hides our legend, so that our showLegend prop can say the same (e.g.
//       using v-model:showLegend), but only if our showLegend prop doesn't already say it (e.g. because it has just
//       changed).

const legendEnabled = vue.ref<boolean>(props.showLegend);

const toggleLegend = (): void => {
  legendEnabled.value = !legendEnabled.value;
};

vue.watch(
  () => props.showLegend,
  (showLegend: boolean) => {
    legendEnabled.value = showLegend;
  }
);

vue.watch(legendEnabled, (enabled: boolean) => {
  if (enabled !== props.showLegend) {
    emit('update:showLegend', enabled);
  }
});

// The position and size of our legend.
// Note #1: to the left or right of our plotting area, our legend is at most LEGEND_MAX_WIDTH_RATIO times as wide as our
//          container (with the names of our traces truncated if needed, see onLegendPointerEnter()), so that it doesn't
//          take most of the width of a narrow plot (e.g. with many instances side by side, or with long trace names),
//          and it is hidden altogether if it can't be at least LEGEND_MIN_WIDTH wide. Until we know the width of our
//          container (i.e. until we have been laid out), our legend is neither limited nor hidden, so that it doesn't
//          make our plot get laid out again.
// Note #2: above or below our plot, our legend is as wide as our container (less a margin on both sides), with its
//          items centred and next to one another (wrapping onto several rows if needed). It is at most
//          LEGEND_MAX_HEIGHT_RATIO times as tall as our container and no taller than our plotting area, i.e. at most
//          half the height that our X axis, plot title, and legend margins leave (scrolling if needed), and it is
//          hidden altogether if it can't be at least LEGEND_MIN_HEIGHT tall and, as in Note #1, LEGEND_MIN_WIDTH wide.
//          So, a plot that is too short for our legend doesn't get left with next to no plotting area.
//          LEGEND_MIN_HEIGHT is the height of a row of items with a coarse pointer (see the legend-item class), but we
//          also use it with a fine pointer (with which a row is shorter), so that our plotting area is never shorter
//          than that either. The same goes for the height of our container as for its width in Note #1. Other than as
//          in Note #4, these limits don't account for the margins that we may share with the other plots in our Y axis
//          alignment group (see marginsAligners), which only get known once we have been laid out. Our legend is not as
//          wide as our plotting area since its height would then depend on the width of our plotting area, which
//          depends on the width of our Y axis, which depends on the height of our plotting area (see yAxisSize()),
//          which depends on the height of our legend, i.e. our layout might never settle.
// Note #3: our legend is always on the outer side of our plot title, if they are on the same side of our plot. To the
//          right of our plotting area, it is next to our plot title (or to the space that we leave for that of the
//          other plots in our X axis alignment group, see rightTitleSpace()), so that our legends line up. Elsewhere,
//          it is at the edge of our container (so that our legends also line up, as long as our containers do) and,
//          above or below our plot, it is as wide as our container (see Note #2). Our plot may, however, have had to be
//          made wider or taller than our container (see our setSize hook in createPlot()), in which case whatever
//          doesn't fit in our container gets clipped. Our legend then follows our plot if it is to the right of or
//          below it, so that it gets clipped too rather than overlap our plotting area, X axis, or plot title.
//          Otherwise, it remains within our container, i.e. above or below our plot, it is only as wide as the part of
//          our plot that can be seen.
// Note #4: if the plots in an alignment group have legends on both sides of their plotting areas (e.g. some on the left
//          and others on the right in our X axis alignment group), then their shared margins include the legends on
//          both sides. So, each of those legends is at most half as wide (or tall) as in Note #1 (or Note #2), so that
//          together they take no more room than a single legend would, rather than leave next to no plotting area. We
//          don't limit our legend using our shared margins since our legends would then depend on each other's size, so
//          they could keep adjusting to each other (see Note #2 of updateMarginsAsync()). Instead, we only share the
//          sides on which our legends are (see marginsAligners), which don't depend on their size, i.e. a legend that
//          is hidden for lack of room still counts.

// Where our legend is, i.e. what our legendPosition prop says (if it says something valid) when we get created, and
// what our X axis synchronisation group says while we are in one and share our legend position with it (see
// shareLegendPosition()), unless the user has since moved our legend using the context menu of a plot of our group (see
// setLegendPosition()) or our legendPosition prop has since changed, in which case the plots of our group that share
// their legend position get it, as for whether our X axis is logarithmic.
// Note #1: we tell our parent when our legend moves (e.g. because the user moved it or because we adopted the legend
//          position of a group that we joined), so that our legendPosition prop can say the same (e.g. using
//          v-model:legendPosition), but only if our legendPosition prop doesn't already say it (e.g. because it has
//          just changed), as for our showLegend prop (see legendEnabled).
// Note #2: our legend position is shared with our group in the same way as whether we show our hover tooltip when
//          another plot of our group is hovered (see hoverTooltipSynced and its notes), i.e. our group has the legend
//          position of its first plot, a plot that joins our group adopts it (even if its parent set its legendPosition
//          prop when it got created), a plot that leaves our group keeps it (unless it stops sharing it at the same
//          time, see Note #3), and our legendPosition prop changing at the same time as our xAxisSync (or
//          syncLegendPosition) prop gives our new group our new legend position (see legendPositionPropPending). We
//          only share a valid legend position (see currentLegendPosition).
// Note #3: unlike whether we show our hover tooltip when another plot of our group is hovered, our legend position is
//          only shared with our group if our syncLegendPosition prop says so, which it doesn't by default, so that
//          plots that are in a group keep the legend position that their parent gives them (e.g. so that stacked plots
//          can have their legends on different sides while their X axes are synchronised). Otherwise, our group neither
//          gives us its legend position nor gets ours, and it forgets its legend position once none of its plots share
//          it anymore (see Note #2 of groups in syncUtils.ts), so that a plot that starts sharing its legend position
//          then doesn't adopt the one that its group had before. Similarly, a plot that stops sharing its legend
//          position goes back to what its legendPosition prop says if its legend position came from its group (see
//          legendPositionFromGroup), rather than keep that of its group (unless its parent uses v-model:legendPosition,
//          in which case its legendPosition prop already says it). It otherwise keeps its legend where it is, i.e.
//          where its legendPosition prop or the user (using the context menu of our plot) put it, even if it is not in
//          a group anymore.

const LEGEND_POSITIONS: PlotLegendPosition[] = ['top', 'left', 'right', 'bottom'];

const legendPositionSetting = vue.ref<PlotLegendPosition>(props.legendPosition);

const currentLegendPosition = vue.computed<PlotLegendPosition>(() =>
  LEGEND_POSITIONS.includes(legendPositionSetting.value) ? legendPositionSetting.value : 'right'
);

let legendPositionPropPending = false;
let legendPositionFromGroup = false; // Whether our legend position came from our group (see Note #3 above).

const setLegendPosition = (position: PlotLegendPosition): void => {
  // Move our legend to the given position, and have the plots of our X axis synchronisation group with which we share
  // our legend position, if any, do the same (see Note #3 of currentLegendPosition), since the user then most likely
  // wants it for the whole group (e.g. to have the legends of stacked plots line up).

  legendPositionSetting.value = position;
  legendPositionFromGroup = false;

  axisSyncers.x.setLegendPosition(position);
};

const setLegendPositionShared = (shared: boolean): void => {
  // Share (or not) our legend position with our X axis synchronisation group, going back to what our legendPosition
  // prop says if we stop sharing it and it came from our group, even one that we left (see Note #3 of
  // currentLegendPosition).

  const wasShared = axisSyncers.x.sharesLegendPosition();

  axisSyncers.x.setLegendPositionShared(shared);

  if (wasShared && !shared && legendPositionFromGroup) {
    legendPositionSetting.value = props.legendPosition;
    legendPositionFromGroup = false;
  }
};

const shareLegendPosition = (): void => {
  // Adopt where the plots of our X axis synchronisation group that share their legend position have their legend (or
  // give them ours if none of them has said so yet), unless our legendPosition prop changed at the same time as our
  // xAxisSync or syncLegendPosition prop, in which case we give our group ours (see Note #2 of currentLegendPosition).
  // Nothing gets shared if we don't share our legend position (see Note #3 of currentLegendPosition).
  // Note: we only change our legend position if it differs from that of our group, so that an invalid legendPosition
  //       prop doesn't get replaced with its fallback (and reported to our parent) when there is nothing to adopt.

  const propPending = legendPositionPropPending;

  legendPositionPropPending = false;

  if (!axisSyncers.x.sharesLegendPosition()) {
    return;
  }

  const position = currentLegendPosition.value;
  const groupPosition = axisSyncers.x.groupLegendPosition(position);

  if (groupPosition !== position) {
    if (propPending) {
      axisSyncers.x.setLegendPosition(position);
    } else {
      legendPositionSetting.value = groupPosition;
      legendPositionFromGroup = true;
    }
  }
};

vue.watch(
  () => props.legendPosition,
  (position: PlotLegendPosition) => {
    // Use our new legend position and give it to our group, unless our group already has it (see Note #6 of
    // hoverTooltipSynced), or let joinAxisSyncGroup() or our syncLegendPosition prop watcher give it to our group if
    // our xAxisSync or syncLegendPosition prop changed at the same time (see Note #4 of hoverTooltipSynced).

    const oldPosition = currentLegendPosition.value;

    legendPositionSetting.value = position;
    legendPositionFromGroup = false;

    if (props.xAxisSync === xAxisSyncGroup && props.syncLegendPosition === axisSyncers.x.sharesLegendPosition()) {
      if (currentLegendPosition.value !== oldPosition) {
        axisSyncers.x.setLegendPosition(currentLegendPosition.value);
      }
    } else {
      legendPositionPropPending = true;
    }
  }
);

vue.watch(
  () => props.syncLegendPosition,
  (syncLegendPosition: boolean) => {
    // Share (or not) our legend position with our group, unless our xAxisSync prop changed at the same time, in which
    // case joinAxisSyncGroup() takes care of it (and may already have done so).

    if (props.xAxisSync !== xAxisSyncGroup || syncLegendPosition === axisSyncers.x.sharesLegendPosition()) {
      return;
    }

    setLegendPositionShared(syncLegendPosition);

    shareLegendPosition();
  }
);

vue.watch(legendPositionSetting, (position: PlotLegendPosition) => {
  if (position !== props.legendPosition) {
    emit('update:legendPosition', position);
  }
});

const isLegendHorizontal = vue.computed<boolean>(
  () => currentLegendPosition.value === 'top' || currentLegendPosition.value === 'bottom'
);

const legendBeforePlot = vue.computed<boolean>(
  () => currentLegendPosition.value === 'top' || currentLegendPosition.value === 'left'
);

const containerWidth = vue.ref<number>(0);
const containerHeight = vue.ref<number>(0);

const legendMaxWidth = vue.computed<number>(() => {
  // Return the maximum width of our legend to the left or right of our plot (see Notes #1 and #4 above), or zero if we
  // don't know the width of our container yet (in which case it is not limited).

  const ratio = groupLegendsOnBothSides.x ? 0.5 * LEGEND_MAX_WIDTH_RATIO : LEGEND_MAX_WIDTH_RATIO;

  return Math.floor(ratio * containerWidth.value);
});

const legendMaxHeight = vue.computed<number>(() => {
  // Return the maximum height of our legend above or below our plot (see Notes #2 and #4 above), or zero if there is no
  // room for it (in which case it is hidden, see legendShown) or if we don't know the height of our container yet (in
  // which case it is not limited).

  const plottingAreaAndLegendHeight =
    containerHeight.value -
    xAxisSize() -
    plotTitleSize('top') -
    plotTitleSize('bottom') -
    LEGEND_INNER_MARGIN -
    LEGEND_OUTER_MARGIN;

  const factor = groupLegendsOnBothSides.y ? 0.5 : 1;

  return Math.max(
    0,
    Math.floor(factor * Math.min(LEGEND_MAX_HEIGHT_RATIO * containerHeight.value, 0.5 * plottingAreaAndLegendHeight))
  );
});

const legendShown = vue.computed<boolean>(
  () =>
    legendEnabled.value &&
    legendItems.value.length > 0 &&
    (isLegendHorizontal.value
      ? containerHeight.value === 0 ||
        (legendMaxHeight.value >= LEGEND_MIN_HEIGHT &&
          containerWidth.value - 2 * LEGEND_OUTER_MARGIN >= LEGEND_MIN_WIDTH)
      : containerWidth.value === 0 || legendMaxWidth.value >= LEGEND_MIN_WIDTH)
);

const legendStyle = vue.computed<vue.CSSProperties>(() => {
  // Return the position and size of our legend (see the notes above).
  // Note: until we know where our plotting area is, our legend is hidden, but it is still positioned and limited in
  //       size as much as it can be, since we measure it to lay out our plot for the first time (see updatePlot() and
  //       measureLegendExtent()), i.e. above or below our plot, it is fully positioned and limited (so that its items
  //       wrap as they will once it is shown), while to the left or right of our plotting area, only its width is.

  const rect = plotRect.value;
  const visibility = rect ? undefined : 'hidden';

  if (isLegendHorizontal.value) {
    return {
      left: `${LEGEND_OUTER_MARGIN}px`,
      right: `${LEGEND_OUTER_MARGIN}px`,
      ...(currentLegendPosition.value === 'top'
        ? { top: `${LEGEND_OUTER_MARGIN}px` }
        : { bottom: `calc(100% - ${plotHeight.value - LEGEND_OUTER_MARGIN}px)` }),
      maxHeight: legendMaxHeight.value ? `${legendMaxHeight.value}px` : undefined,
      visibility
    };
  }

  const maxWidth = legendMaxWidth.value ? `${legendMaxWidth.value}px` : undefined;

  if (!rect) {
    return { maxWidth, visibility };
  }

  const left =
    currentLegendPosition.value === 'left'
      ? LEGEND_OUTER_MARGIN
      : rect.left + rect.width + plotRightTitleSpace.value + LEGEND_INNER_MARGIN;

  return {
    left: `${left}px`,
    top: `${rect.top}px`,
    maxWidth,
    maxHeight: `${rect.height}px`
  };
});

let legendExtent = 0; // The width of our legend to the left or right of our plot, or its height above or below it.
let legendExtentPosition: PlotLegendPosition = 'right'; // The position of our legend when we measured its extent.

const measureLegendExtent = (): number => {
  // Return the extent of our legend (see legendExtent), if it is shown.
  // Note #1: we round up its exact size rather than use its offsetWidth or offsetHeight, which are rounded to the
  //          nearest integer (and could therefore be smaller than its exact size, in which case our legend would
  //          overflow our container).
  // Note #2: we limit its extent ourselves since we may be measuring it before Vue has applied its limits (see
  //          legendStyle), e.g. when we first lay out our plot, since we then learn the size of our container (see
  //          updatePlot()) in the same tick as we measure our legend. This is exact since our legend's limits include
  //          its padding (see the box-sizing of our elements).

  const rect = legendShown.value ? legendRef.value?.getBoundingClientRect() : undefined;

  if (!rect) {
    return 0;
  }

  const extent = Math.ceil(isLegendHorizontal.value ? rect.height : rect.width);
  const maxExtent = isLegendHorizontal.value ? legendMaxHeight.value : legendMaxWidth.value;

  return maxExtent ? Math.min(extent, maxExtent) : extent;
};

const updateLegendExtent = (): boolean => {
  // Keep track of the extent of our legend and of its position, and return whether either of them has changed.
  // Note: our legend may not have been rendered at its current position yet, e.g. if the user has just moved it (see
  //       setLegendPosition()) and one of our axes gets made logarithmic (e.g. by the other plots in its
  //       synchronisation group, see setLogAxis()) before Vue gets to render it there, since our plot then gets updated
  //       straight away. If our legend is to go from the left or right of our plot to above or below it (or vice
  //       versa), then we would measure it along the wrong axis, so we leave its extent and position as they are and
  //       let the watcher of currentLegendPosition measure it once it has been rendered there. Otherwise, its extent
  //       doesn't depend on which side of our plot it is on, so we can measure it.

  if (legendRef.value && legendRef.value.classList.contains('legend-horizontal') !== isLegendHorizontal.value) {
    return false;
  }

  const newLegendExtent = measureLegendExtent();
  const newLegendExtentPosition = currentLegendPosition.value;

  if (newLegendExtent === legendExtent && newLegendExtentPosition === legendExtentPosition) {
    return false;
  }

  legendExtent = newLegendExtent;
  legendExtentPosition = newLegendExtentPosition;

  return true;
};

const syncLegendExtent = (): void => {
  // Get our plot to recompute its layout if the extent of our legend (or its position) has changed since our legend is
  // part of one of our margins.

  if (updateLegendExtent()) {
    relayoutPlot();
  }
};

// Trace visibility handling through our legend.

const setTraceVisibilities = (visibilities: boolean[]): void => {
  // Set the visibility of our traces, both in our legend and in our plot.
  // Note: uPlot autoranges our axes again when the visibility of a trace changes, in which case we animate our axes
  //       that are not zoomed from their current range to their new (natural) range (see animateScales()).

  traceVisibilities.value = visibilities;

  // Highlight the trace which legend item is hovered, if any, if it is now visible, or stop highlighting it if it is
  // now hidden (see highlightTrace()).

  highlightTrace(hoveredTrace);

  // Update the visibility of our traces in our plot, if needed.

  const currentPlot = plot;

  if (!currentPlot) {
    return;
  }

  // Determine the traces which visibility has changed in our plot, if any, and leave if there are none (so that we
  // don't animate our axes for nothing).

  const seriesIndices: number[] = [];

  visibilities.forEach((_visible: boolean, index: number) => {
    const plotSeries = currentPlot.series[index + 1];

    if (plotSeries && plotSeries.show !== isTraceShown(index, visibilities)) {
      seriesIndices.push(index + 1);
    }
  });

  if (!seriesIndices.length) {
    return;
  }

  // Keep our axes that are not zoomed at their current range while updating the visibility of our traces (by making
  // them use their current range as their animated range, see scaleRange()), so that we can then animate them to their
  // new range.

  const axisKeys = (['x', 'y'] as AxisKey[]).filter((axisKey: AxisKey) => !zoomRanges[axisKey]);

  for (const axisKey of axisKeys) {
    const range = currentRange(axisKey);

    if (range) {
      animatedRanges[axisKey] = range;
    }
  }

  currentPlot.batch(() => {
    for (const seriesIndex of seriesIndices) {
      currentPlot.setSeries(seriesIndex, {
        show: isTraceShown(seriesIndex - 1, visibilities)
      });
    }
  });

  // Animate our axes that are not zoomed to their new range.

  if (axisKeys.length) {
    animateScales(
      Object.fromEntries(axisKeys.map((axisKey: AxisKey) => [axisKey, null])) as Partial<Record<AxisKey, null>>,
      ZOOM_ANIMATION_DURATION
    );
  }
};

interface LegendToggle {
  index: number;
  previousVisibility: boolean;
}

let lastLegendToggle: LegendToggle | undefined;

const onLegendClick = (event: MouseEvent, index: number): void => {
  // Toggle the visibility of the clicked trace, unless this is the second click of a double-click (see
  // onLegendDoubleClick()).

  if (event.detail > 1) {
    return;
  }

  lastLegendToggle = {
    index,
    previousVisibility: traceVisibilities.value[index] ?? true
  };

  setTraceVisibilities(toggledTraceVisibilities(traceVisibilities.value, index));
};

const onLegendDoubleClick = (index: number): void => {
  // Like Plotly, isolate the double-clicked trace (i.e. hide all the other displayed traces) or, if it is already the
  // only visible displayed trace, show all the displayed traces again (see isTraceDisplayed()).
  // Note: the first click of this double-click has already toggled the visibility of the clicked trace (see
  //       onLegendClick()), so we use the visibility that it had before that click. Otherwise, double-clicking the only
  //       visible trace would isolate it again rather than show all the traces again.

  const firstClickToggle = lastLegendToggle?.index === index ? lastLegendToggle : undefined;

  lastLegendToggle = undefined;

  setTraceVisibilities(
    isolatedTraceVisibilities(
      traceVisibilities.value.map((visible: boolean, i: number) =>
        i === index && firstClickToggle ? firstClickToggle.previousVisibility : visible
      ),
      index,
      displayedTraces()
    )
  );
};

const onLegendKeyDown = (event: KeyboardEvent, index: number): void => {
  // Show our context menu for the given legend item (so that, for instance, its trace can be isolated using the
  // keyboard) when Shift+F10 (or the context menu key) is pressed.

  if (
    (event.key === 'F10' && event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) ||
    event.key === 'ContextMenu'
  ) {
    event.preventDefault();

    showContextMenuUsingKeyboard(event.currentTarget as HTMLElement, index);
  }
};

// A long press of a legend item using a finger (or a pen) shows our context menu for it once released (see the long
// presses section below), which, among other things, shows the full name of its trace (since it may be truncated in our
// legend, and its title doesn't get shown on touch devices, see onLegendPointerEnter()). Like on our plotting area and
// axes, we also detect double-taps ourselves (see the double-taps section below).
// Note #1: each tap of a double-tap gets clicked, so the first one toggles the visibility of our trace (which
//          onLegendDoubleClick() takes into account), while the click of the second one gets swallowed (see the long
//          presses section below), since it would otherwise toggle it again once our trace has been isolated.
// Note #2: we keep track of the trace of a pressed legend item using its key rather than its index, for the same reason
//          as for our context menu (see Note #3 of the context menu section below), since our data may get updated
//          while our legend item is pressed (e.g. held for a long press), in which case our legend item may then be
//          that of another trace.

interface LegendPress {
  pointerId: number;
  key: string | null;
  pressTime: number;
  clientX: number;
  clientY: number;
  legendItemElement: HTMLElement;
  longPress: LongPress;
}

let legendPress: LegendPress | undefined;
let lastLegendTap: (Tap & { key: string }) | undefined;

const onLegendDoubleClickEvent = (index: number): void => {
  if (!handlesDoubleTaps(lastPointerType)) {
    onLegendDoubleClick(index);
  }
};

const onLegendPointerDown = (event: PointerEvent, index: number): void => {
  // Start tracking a press of a legend item using the main button of a finger (or a pen), in case it becomes a long
  // press.

  if (!isDirectPointer(event.pointerType) || !event.isPrimary || event.button !== 0) {
    return;
  }

  stopLegendPress();

  const { clientX, clientY } = event;

  legendPress = {
    pointerId: event.pointerId,
    key: legendKey(index),
    pressTime: event.timeStamp,
    clientX,
    clientY,
    legendItemElement: event.currentTarget as HTMLElement,
    longPress: new LongPress(clientX, clientY, MIN_DRAG, () => {
      onLongPress(event.pointerId, clientX, clientY);
    })
  };

  window.addEventListener('pointermove', onLegendPressMove);
  window.addEventListener('pointerup', onLegendPressEnd);
  window.addEventListener('pointercancel', onLegendPressCancel);
  window.addEventListener('pointerout', onLegendPressCancel);
  window.addEventListener('blur', stopLegendPress);
};

const onLegendPressMove = (event: PointerEvent): void => {
  // Keep track of how far our pointer has moved, in case it can't become a long press anymore or, if it already has, in
  // case it has moved far enough for its long press to be cancelled (e.g. to back out of showing our context menu),
  // since, unlike on our plotting area and axes, a drag doesn't mean anything else on a legend item.
  // Note: the click that may follow the release of our pointer still gets swallowed (see onLongPress()), so that it
  //       doesn't toggle the visibility of a trace (or do anything else).

  if (event.pointerId !== legendPress?.pointerId) {
    return;
  }

  if (
    legendPress.longPress.fired &&
    !isNearStart(event.clientX, event.clientY, legendPress.clientX, legendPress.clientY)
  ) {
    stopLegendPress();
  } else {
    legendPress.longPress.move(event.clientX, event.clientY);
  }
};

const onLegendPressEnd = (event: PointerEvent): void => {
  // Show our context menu for our legend item if it was pressed long enough, or isolate its trace if it was double-
  // tapped.

  const currentLegendPress = legendPress;

  if (event.pointerId !== currentLegendPress?.pointerId) {
    return;
  }

  const tapped = currentLegendPress.longPress.pending;

  stopLegendPress();

  // Do nothing if the trace of our legend item has been removed while it was pressed (see Note #2 above). Otherwise,
  // use the legend item of that trace, which may not be the one that was pressed anymore.

  const { key } = currentLegendPress;
  const index = legendTraceIndex(key);

  if (key === null || index === -1) {
    lastLegendTap = undefined;

    return;
  }

  if (currentLegendPress.longPress.fired) {
    requestContextMenu(event, legendRef.value?.querySelector(`[data-legend-index="${index}"]`) ?? null);

    return;
  }

  if (!tapped) {
    lastLegendTap = undefined;

    return;
  }

  const tap: Tap = {
    pressTime: currentLegendPress.pressTime,
    releaseTime: event.timeStamp,
    x: currentLegendPress.clientX,
    y: currentLegendPress.clientY
  };
  const doubleTapped =
    handlesDoubleTaps(event.pointerType) && lastLegendTap?.key === key && isDoubleTap(lastLegendTap, tap);

  lastLegendTap = doubleTapped ? undefined : { ...tap, key };

  if (doubleTapped) {
    swallowClick = true;
    releaseTime = event.timeStamp;

    onLegendDoubleClick(index);
  }
};

const onLegendPressCancel = (event: PointerEvent): void => {
  // Stop tracking our press if the browser has taken over its pointer (e.g. to scroll our legend) or if its pointer has
  // left the window, in which case it may get released without us knowing (e.g. a pen without implicit pointer
  // capture). Otherwise, we would keep ignoring the context menus requested from our legend item (see onContextMenu()).
  // Note: we also stop tracking our press if the window loses the focus (see onLegendPointerDown()), as for a drag.

  if (event.pointerId === legendPress?.pointerId && (event.type !== 'pointerout' || !event.relatedTarget)) {
    stopLegendPress();
  }
};

const stopLegendPress = (): void => {
  window.removeEventListener('pointermove', onLegendPressMove);
  window.removeEventListener('pointerup', onLegendPressEnd);
  window.removeEventListener('pointercancel', onLegendPressCancel);
  window.removeEventListener('pointerout', onLegendPressCancel);
  window.removeEventListener('blur', stopLegendPress);

  legendPress?.longPress.cancel();

  legendPress = undefined;
  longPressIndicator.value = null;
};

// Context menu.

// Note #1: when requested from a legend item, our context menu starts with an item to isolate the trace of that legend
//          item (or to show all our displayed traces again), which is also how a trace can be isolated using the
//          keyboard. If there is only one displayed trace (i.e. only one legend item, see isTraceDisplayed()), then
//          isolating it makes no sense, so that item shows or hides that trace instead (see legendTraceAction()).
// Note #2: our range editor is opened straight away, i.e. while the item that opens it is being chosen, since iOS only
//          shows its virtual keyboard if our range editor gets the keyboard focus while handling a user interaction
//          (e.g. a tap). Our range editor gets the keyboard focus once it has been rendered, which is after our context
//          menu has been hidden, so it keeps the keyboard focus (and remains open, since it gets closed when it loses
//          it) since our context menu only gives the keyboard focus back if nothing else has it (see
//          onContextMenuHide()). A custom context menu must behave the same, i.e. not move the keyboard focus once it
//          has called the command of the chosen item (see PlotContextMenuEvent). Also, our range editor gets the
//          keyboard focus while the key press that chose our item (if any) is being handled, so our context menu
//          prevents the default action of that key (see ContextMenuWidget's onKeyDown()), and a custom context menu
//          must do the same, since that key would otherwise also be typed into our range editor.
// Note #3: we keep track of the trace of the legend item from which our context menu was requested using its key (see
//          traceVisibilityKeys()) rather than its index, since our data may get updated while our context menu is
//          shown, in which case the index of that trace may change (e.g. if a trace that comes before it gets removed)
//          or that trace may get removed, in which case we hide our context menu (rather than remove the item for that
//          trace, which would shift our other items and might result in the wrong item being chosen using the
//          keyboard).

const contextMenuLegendKey = vue.shallowRef<string | null>(null);

const legendKey = (index: number | undefined): string | null => {
  // Return the key of the trace of the given legend item, if any.

  return index === undefined ? null : (traceVisibilityKeys(props.data.traces)[index] ?? null);
};

const legendTraceIndex = (key: string | null): number => {
  // Return the current index of the trace with the given key, or -1 if there is no such trace (anymore).

  return key === null ? -1 : traceVisibilityKeys(props.data.traces).indexOf(key);
};

const contextMenuLegendTraceIndex = vue.computed<number>(() => legendTraceIndex(contextMenuLegendKey.value));

vue.watch(contextMenuLegendTraceIndex, (index: number) => {
  // Hide our context menu if the trace of the legend item from which it was requested has been removed, giving the
  // keyboard focus back to our plot rather than to that legend item, which may now be the legend item of another trace.

  if (index === -1 && contextMenuLegendKey.value !== null) {
    contextMenuFocusTarget = null;

    contextMenuRef.value?.hide();
  }
});

const legendTraceMenuItem = (key: string, index: number): ContextMenuItem => {
  // Return the item that our context menu starts with when it is requested from the legend item of the trace with the
  // given key, which is currently at the given index.
  // Note: our data may get updated while our context menu is shown (see Note #3). Our context menu then gets our new
  //       items (see ContextMenuWidget's updateLevels()), but a custom context menu keeps the items that it was given,
  //       so the action of our item is determined again when our item is chosen, so that it applies to our trace (if it
  //       still exists) and to the visibility of our traces at that time.

  return {
    id: 'traceVisibility',
    icon: 'eye',
    label: legendTraceAction(traceVisibilities.value, legendItems.value.length, index, displayedTraces()).label,
    command: () => {
      const currentIndex = legendTraceIndex(key);

      if (currentIndex !== -1) {
        setTraceVisibilities(
          legendTraceAction(traceVisibilities.value, legendItems.value.length, currentIndex, displayedTraces())
            .visibilities
        );
      }
    }
  };
};

const legendTraceMenuHeader = (index: number): ContextMenuItem[] => {
  // Return the header that our context menu starts with when it is requested from the legend item of the trace at the
  // given index, i.e. the full name of that trace (if it has one), which may be truncated in our legend.

  const name = props.data.traces[index]?.name;

  return name ? [{ header: name }] : [];
};

const axisMenuItem = (axisKey: AxisKey): ContextMenuItem => {
  // Return the item of our context menu for the given axis, i.e. a submenu to edit the range of that axis, and to show
  // or hide its grid lines and make it logarithmic (or not). If our X axis is synchronised with that of other plots,
  // then its submenu also lets the user choose whether the plots of our group show their hover tooltip when another
  // plot of our group is hovered (see toggleSyncHoverTooltip()).

  const axisName = axisKey.toUpperCase();
  const isXAxis = axisKey === 'x';

  return {
    id: `${axisKey}Axis`,
    icon: isXAxis ? 'arrows-h' : 'arrows-v',
    label: `${axisName} Axis`,
    items: [
      {
        id: `${axisKey}AxisMinimum`,
        label: 'Edit Minimum',
        command: () => openRangeEditor(isXAxis ? 'w' : 's')
      },
      {
        id: `${axisKey}AxisMaximum`,
        label: 'Edit Maximum',
        command: () => openRangeEditor(isXAxis ? 'e' : 'n')
      },
      {
        separator: true
      },
      {
        id: `${axisKey}GridLines`,
        label: 'Grid Lines',
        checked: gridAxes.value[axisKey],
        command: () => toggleGridAxis(axisKey)
      },
      {
        id: `logarithmic${axisName}Axis`,
        label: 'Logarithmic',
        checked: logAxes.value[axisKey],
        command: () => toggleLogAxis(axisKey)
      },
      ...(isXAxis && props.xAxisSync !== undefined
        ? [
            {
              separator: true as const
            },
            {
              id: 'syncHoverTooltip',
              label: 'Linked Hover Tooltips',
              checked: hoverTooltipSynced.value,
              command: () => toggleSyncHoverTooltip()
            }
          ]
        : [])
    ]
  };
};

const LEGEND_POSITION_NAMES: Record<PlotLegendPosition, string> = {
  top: 'Top',
  left: 'Left',
  right: 'Right',
  bottom: 'Bottom'
};

const legendPositionMenuItem = (): ContextMenuItem => {
  // Return the item of our context menu to move our legend, i.e. a submenu with one (radio) item per legend position.
  // Note: our legend can be moved even if it is hidden, so that it is where the user wants it once it gets shown.

  return {
    id: 'legendPosition',
    icon: 'arrows-alt',
    label: 'Legend Position',
    items: LEGEND_POSITIONS.map((position: PlotLegendPosition) => ({
      id: `legendPosition${LEGEND_POSITION_NAMES[position]}`,
      label: LEGEND_POSITION_NAMES[position],
      checked: currentLegendPosition.value === position,
      radio: true,
      command: () => setLegendPosition(position)
    }))
  };
};

const menuItems = vue.computed<ContextMenuItem[]>(() => {
  // Our items, customised by the app, if needed (see the contextMenuItems prop).
  // Note: the app gets a new array of items each time, so that it can modify it.

  const items: ContextMenuItem[] = [
    ...(contextMenuLegendKey.value === null || contextMenuLegendTraceIndex.value === -1
      ? []
      : [
          ...legendTraceMenuHeader(contextMenuLegendTraceIndex.value),
          legendTraceMenuItem(contextMenuLegendKey.value, contextMenuLegendTraceIndex.value),
          {
            separator: true as const
          }
        ]),
    {
      id: 'zoomIn',
      icon: 'search-plus',
      label: 'Zoom In',
      command: () => zoomIn()
    },
    {
      id: 'zoomOut',
      icon: 'search-minus',
      label: 'Zoom Out',
      command: () => zoomOut()
    },
    {
      id: 'resetZoom',
      icon: 'refresh',
      label: 'Reset Zoom',
      command: () => resetZoom()
    },
    {
      separator: true
    },
    {
      id: 'legend',
      icon: 'list',
      label: 'Legend',
      checked: legendEnabled.value,
      command: () => toggleLegend()
    },
    legendPositionMenuItem(),
    {
      separator: true
    },
    axisMenuItem('x'),
    axisMenuItem('y'),
    {
      separator: true
    },
    {
      id: 'copyToClipboard',
      icon: 'copy',
      label: 'Copy to Clipboard',
      command: () => copyToClipboard()
    },
    {
      id: 'exportPlot',
      icon: 'chart-line',
      label: 'Export Plot',
      items: [
        {
          id: 'exportPlotAsJpeg',
          icon: 'image',
          label: 'JPEG',
          command: () => exportToImage('jpeg')
        },
        {
          id: 'exportPlotAsPng',
          icon: 'image',
          label: 'PNG',
          command: () => exportToImage('png')
        },
        {
          id: 'exportPlotAsSvg',
          icon: 'image',
          label: 'SVG',
          command: () => exportToImage('svg')
        },
        {
          id: 'exportPlotAsWebp',
          icon: 'image',
          label: 'WebP',
          command: () => exportToImage('webp')
        }
      ]
    },
    {
      separator: true
    },
    {
      id: 'exportDataToCsv',
      icon: 'download',
      label: 'Export Data to CSV',
      command: () => exportToCsv()
    }
  ];

  return props.contextMenuItems ? props.contextMenuItems(items) : items;
});

let contextMenuShownUsingKeyboard = false;
let contextMenuFocusTarget: HTMLElement | null = null;

const showContextMenu = (event: MouseEvent): void => {
  // Show our context menu or, if we are to use a custom context menu, let people know that it should be shown (see
  // PlotContextMenuEvent).

  if (props.customContextMenu) {
    emit('contextMenu', {
      clientX: event.clientX,
      clientY: event.clientY,
      usingKeyboard: contextMenuShownUsingKeyboard,
      items: menuItems.value
    });
  } else {
    // Note: our context menu items may just have changed (e.g. if our context menu is requested from a legend item, see
    //       menuItems), so we wait for our context menu to have been updated before showing it.

    const usingKeyboard = contextMenuShownUsingKeyboard;

    updateOverlayThemeStyle();

    void vue.nextTick().then(() => contextMenuRef.value?.show(event, usingKeyboard));
  }
};

const onContextMenu = (event: MouseEvent): void => {
  // Leave a context menu that is requested from our range editor to the browser (e.g. to copy/paste some text), so that
  // our range editor doesn't get closed by our context menu taking the keyboard focus away from it.
  // Note: this also happens when our range editor gets opened using a tap, in which case it is opened under the finger,
  //       with its text selected, so the tap is then considered as being on selected text, which gets a mobile browser
  //       to show its text selection menu (and therefore to request a context menu).

  if (event.target instanceof Node && rangeEditorRef.value?.contains(event.target)) {
    return;
  }

  // Prevent the default context menu from being shown.

  event.preventDefault();

  // Ignore a context menu that is requested using a long press of a finger (or a pen) on our plotting area, one of our
  // axes, or a legend item, whether while it is held (e.g. on Android) or once it has been released (e.g. on Windows),
  // since we handle such long presses ourselves, so that they behave the same on all platforms (see the long presses
  // section below).
  // Note: a context menu that is requested while a legend item is pressed may come from something else than that press
  //       (e.g. a mouse right-click on our plotting area while a finger rests on that legend item), so we only ignore
  //       it if it is requested from that legend item.

  if (
    (drag && isDirectPointer(drag.pointerType)) ||
    (legendPress && event.target instanceof Node && legendPress.legendItemElement.contains(event.target))
  ) {
    return;
  }

  if (ignoreNextContextMenu) {
    ignoreNextContextMenu = false;

    if (followsRelease(event)) {
      return;
    }
  }

  // Show our context menu.

  requestContextMenu(event);
};

const requestContextMenu = (event: MouseEvent, target: EventTarget | null = event.target): void => {
  // Hide our hover tooltip, if any, so that it doesn't get in the way of our context menu.

  hover.value = null;

  contextMenuShownUsingKeyboard = false;

  // Keep track of whether our context menu was requested from a legend item (see menuItems), and of where the keyboard
  // focus should go once our context menu has been hidden (see onContextMenuHide()).

  const legendItemElement = target instanceof Element ? target.closest<HTMLElement>('[data-legend-index]') : null;

  contextMenuLegendKey.value = legendKey(legendItemElement ? Number(legendItemElement.dataset.legendIndex) : undefined);
  contextMenuFocusTarget = legendItemElement;

  // Keep track of where our context menu was requested, so that we can zoom in/out around that position (see zoomIn()
  // and zoomOut()).
  // Note: we only consider the position along an axis if it is within our plotting area along that axis (e.g. not if
  //       our context menu was requested on our Y axis, in which case we use the middle of our X axis).

  const rect = plotRect.value;

  contextMenuCentreFractions = {};

  if (rect) {
    const position = plotPosition(event, rect);
    const xFraction = position.x / rect.width;
    const yFraction = (rect.height - position.y) / rect.height;

    if (xFraction >= 0 && xFraction <= 1) {
      contextMenuCentreFractions.x = xFraction;
    }

    if (yFraction >= 0 && yFraction <= 1) {
      contextMenuCentreFractions.y = yFraction;
    }
  }

  // Show our context menu.

  showContextMenu(event);
};

const showContextMenuUsingKeyboard = (legendItemElement?: HTMLElement, legendIndex?: number): void => {
  // Make sure that our plot has been laid out.

  const rect = plotRect.value;
  const mainDivRect = mainDivRef.value?.getBoundingClientRect();

  if (!rect || !mainDivRect) {
    return;
  }

  // Show our context menu at the centre of our plotting area (which is also where we zoom in/out, see zoomIn() and
  // zoomOut()) or, if it is for a legend item, at the centre of that legend item, and keep track of the fact that it
  // was shown using the keyboard (see onContextMenuHide()).
  // Note: our context menu gets the keyboard focus when it is shown, so that it can be used with the keyboard straight
  //       away.

  const legendItemRect = legendItemElement?.getBoundingClientRect();

  hover.value = null;
  contextMenuCentreFractions = {};
  contextMenuShownUsingKeyboard = true;
  contextMenuLegendKey.value = legendKey(legendIndex);
  contextMenuFocusTarget = legendItemElement ?? null;

  showContextMenu(
    new MouseEvent('contextmenu', {
      clientX: legendItemRect
        ? legendItemRect.left + 0.5 * legendItemRect.width
        : mainDivRect.left + rect.left + 0.5 * rect.width,
      clientY: legendItemRect
        ? legendItemRect.top + 0.5 * legendItemRect.height
        : mainDivRect.top + rect.top + 0.5 * rect.height
    })
  );
};

const onContextMenuHide = (): void => {
  // Give the keyboard focus back to our plot (or to the legend item from which our context menu was requested, see
  // contextMenuFocusTarget), whether our context menu was shown using the keyboard or the mouse (since it takes the
  // keyboard focus in both cases, e.g. so that it can be hidden using Escape), unless the keyboard focus has gone
  // somewhere else in the meantime (i.e. somewhere else than <body> or our context menu, which may keep the keyboard
  // focus while it is being hidden).

  const focusTarget = contextMenuFocusTarget;

  contextMenuShownUsingKeyboard = false;
  contextMenuFocusTarget = null;

  void vue.nextTick().then(() => {
    const activeElement = document.activeElement;

    if (
      !isUnmounted &&
      (!activeElement || activeElement === document.body || activeElement.closest('.opencor-context-menu'))
    ) {
      (focusTarget?.isConnected ? focusTarget : plotDivRef.value)?.focus();
    }
  });
};

// Copy and export, like Plotly, i.e. an image of our plot and of our legend (but not of what we show when hovering or
// zooming, i.e. our hover tooltip, guide line, and highlighted points, and our zoom box).
// Note: we build an SVG document from what we currently show, which we either export as is or rasterise. For our axis
//       titles and legend, we use where the browser renders their text, so that any HTML they contain (e.g. subscripts
//       and superscripts) gets rendered as it is in our panel.

type ImageFormat = PlotImageExportEvent['format'];
type RasterImageFormat = Exclude<ImageFormat, 'svg'>;

interface SvgPath extends Path {
  data: string[];
}

interface SvgDocument {
  svg: Blob;
  width: number;
  height: number;
}

const SVG_TEXT_ANCHORS: Record<TickLabel['align'], string> = { left: 'start', center: 'middle', right: 'end' };

const svgNumber = (value: number): string => {
  // Return the given number with at most two decimals, which is more than precise enough for an SVG document.
  // Note: we divide by 100 rather than multiply by 0.01 since the latter would introduce some floating point errors
  //       (e.g. 0.01 * 57 is 0.5700000000000001 while 57 / 100 is 0.57).

  return String(Math.round(100 * value) / 100);
};

let colorContext: CanvasRenderingContext2D | null | undefined;

const svgPaint = (attribute: 'fill' | 'stroke', color: string): string => {
  // Return the given paint attribute (i.e. fill or stroke) for the given colour, and its opacity attribute, if it has
  // some transparency, since SVG 1.1 has no colours with some transparency (e.g. #RRGGBBAA or rgba() colours, see
  // colorOpacity() in lineStyleUtils.ts). We serialise our colour using a canvas, so that whatever CSS colour we are
  // given (e.g. hsl(0 100% 50% / 0.5)) is understood by colorOpacity() (e.g. as rgba(255, 0, 0, 0.5)).

  colorContext ??= document.createElement('canvas').getContext('2d');

  let serialisedColor = color;

  if (colorContext) {
    colorContext.fillStyle = '#000000';
    colorContext.fillStyle = color;

    serialisedColor = String(colorContext.fillStyle);
  }

  const [opaqueColor, opacity] = lineStyleUtils.colorOpacity(serialisedColor);
  const res = `${attribute}="${escapeXml(opaqueColor)}"`;

  return opacity < 1 ? `${res} ${attribute}-opacity="${Math.round(1000 * opacity) / 1000}"` : res;
};

const escapeXml = (text: string): string => {
  // Escape the given text, so that it can be used in an SVG document (as some text or as the value of an attribute).

  return text.replace(/[&<>"']/g, (character: string) => `&#${character.charCodeAt(0)};`);
};

const svgPath = (): SvgPath => {
  // Return a path that builds some SVG path data.

  const data: string[] = [];

  return {
    data,
    moveTo: (x: number, y: number) => {
      data.push(`M${svgNumber(x)} ${svgNumber(y)}`);
    },
    lineTo: (x: number, y: number) => {
      data.push(`L${svgNumber(x)} ${svgNumber(y)}`);
    }
  };
};

const svgMarkerAttributes = (fill: string | undefined, stroke: string | undefined, lineWidth: number): string => {
  // Return the attributes of markers with the given fill, stroke, and line width (see markerDrawing()).

  return [
    fill ? svgPaint('fill', fill) : 'fill="none"',
    stroke ? `${svgPaint('stroke', stroke)} stroke-width="${svgNumber(lineWidth)}" stroke-linejoin="miter"` : ''
  ]
    .filter(Boolean)
    .join(' ');
};

const svgPathElement = (path: SvgPath, attributes: string): string => {
  // Return an SVG path element for the given path, if it isn't empty.

  return path.data.length ? `<path d="${path.data.join('')}" ${attributes}/>` : '';
};

type TextDirection = 'leftToRight' | 'bottomToTop' | 'topToBottom';

const svgHtmlText = (element: HTMLElement | null, origin: DOMRect, direction: TextDirection, color: string): string => {
  // Return the text of the given (rendered) element as SVG text elements (one per text node), positioned relative to
  // the given origin, using the given colour (see exportColors()).
  // Note: the client rectangle of a text node is the content area of its font, i.e. its alphabetic baseline is the
  //       font's ascent below its top. However, if our text reads from bottom to top (e.g. our Y axis title), then its
  //       baseline is the font's ascent to the right of its left, while if it reads from top to bottom (e.g. our plot
  //       title on the right), then its baseline is the font's ascent to the left of its right.

  // Make sure that we have a valid element.

  if (!element) {
    return '';
  }

  // Walk the text nodes of our element and add an SVG text element for each one that has some rendered text.

  const res: string[] = [];
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const range = document.createRange();

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    // Make sure that our text node has some text (other than whitespace) and that it is rendered.
    // Note: we only consider the whitespace that the browser collapses (i.e. not non-breaking spaces).

    const text = node.textContent ?? '';
    const start = text.search(/[^ \t\n\r\f]/);
    const end = text.search(/[ \t\n\r\f]*$/);
    const parent = node.parentElement;

    if (start === -1 || !parent) {
      continue;
    }

    // Get the client rectangle of our text node and skip it if it has no width or height (e.g. if it is hidden).

    range.setStart(node, start);
    range.setEnd(node, end);

    const rect = range.getBoundingClientRect();

    if (!rect.width || !rect.height) {
      continue;
    }

    // Determine the decorations of our text, which, unlike its other styles, are not inherited, so we must also look at
    // the ancestors of our text node.

    const style = getComputedStyle(parent);
    const decorations = new Set<string>();

    for (let ancestor: HTMLElement | null = parent; ancestor; ancestor = ancestor.parentElement) {
      for (const decoration of getComputedStyle(ancestor).textDecorationLine.split(' ')) {
        if (decoration !== 'none') {
          decorations.add(decoration);
        }
      }

      if (ancestor === element) {
        break;
      }
    }

    // Add an SVG text element for our text node.

    const ascent = fontAscent(`${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`);
    const x =
      direction === 'bottomToTop'
        ? rect.left - origin.left + ascent
        : direction === 'topToBottom'
          ? rect.right - origin.left - ascent
          : rect.left - origin.left;
    const y =
      direction === 'bottomToTop'
        ? rect.bottom - origin.top
        : direction === 'topToBottom'
          ? rect.top - origin.top
          : rect.top - origin.top + ascent;
    const rotation = direction === 'bottomToTop' ? -90 : direction === 'topToBottom' ? 90 : 0;

    res.push(
      `<text ${rotation ? `transform="translate(${svgNumber(x)} ${svgNumber(y)}) rotate(${rotation})"` : `x="${svgNumber(x)}" y="${svgNumber(y)}"`}` +
        ` font-family="${escapeXml(style.fontFamily)}" font-size="${style.fontSize}" font-style="${style.fontStyle}"` +
        ` font-weight="${style.fontWeight}" fill="${escapeXml(color)}"` +
        (decorations.size ? ` text-decoration="${[...decorations].join(' ')}"` : '') +
        `>${escapeXml(text.slice(start, end).replace(/[ \t\n\r\f]+/g, ' '))}</text>`
    );
  }

  // Return our SVG text elements.

  return res.join('');
};

const svgTitle = (
  element: HTMLElement | null,
  id: string,
  origin: DOMRect,
  direction: TextDirection,
  color: string
): string => {
  // Return the given title (i.e. one of our axis titles or our plot title), if any, as an SVG group with the given clip
  // path id, clipped along its length like on screen (see the axis-title class).
  // Note: unlike on screen, we don't add an ellipsis to our title if it is truncated, since the ellipsis is not part of
  //       its text (the same goes for the name of our legend items, see svgLegend()).

  // Make sure that we have a title to export.

  if (!element) {
    return '';
  }

  // Clip our title along its length, at its padding box like on screen, so that the ink of its first and last glyphs
  // doesn't get clipped (see the axis-title class).

  const rect = element.getBoundingClientRect();
  const clipRect =
    direction === 'leftToRight'
      ? `x="${svgNumber(rect.left - origin.left)}" y="0" width="${svgNumber(rect.width)}" height="${svgNumber(origin.height)}"`
      : `x="0" y="${svgNumber(rect.top - origin.top)}" width="${svgNumber(origin.width)}" height="${svgNumber(rect.height)}"`;

  return (
    `<clipPath id="${id}"><rect ${clipRect}/></clipPath>` +
    `<g clip-path="url(#${id})">${svgHtmlText(element, origin, direction, color)}</g>`
  );
};

const svgLegend = (origin: DOMRect, scale: number, colors: ExportColors, idPrefix: string): string => {
  // Return our legend, if it is shown, as an SVG group, clipped to what can currently be seen of it (e.g. if it is
  // scrollable), using a clip path whose id starts with the given prefix (see svgDocument()).

  // Make sure that we have a legend to export.

  const legend = legendRef.value;

  if (!legendEnabled.value || !legend) {
    return '';
  }

  // Clip our legend to its client area, i.e. to what can currently be seen of it.

  const legendRect = legend.getBoundingClientRect();
  const res: string[] = [
    `<clipPath id="${idPrefix}legend"><rect x="${svgNumber(legendRect.left - origin.left + legend.clientLeft)}" y="${svgNumber(legendRect.top - origin.top + legend.clientTop)}" width="${legend.clientWidth}" height="${legend.clientHeight}"/></clipPath>`,
    `<g clip-path="url(#${idPrefix}legend)">`
  ];

  // Like the browser, we snap the swatch of our legend items to whole (scaled) pixels, so that it is where the browser
  // renders it.

  const snap = (value: number): number => Math.round(scale * value) / scale;

  Array.from(legend.children).forEach((legendItemElement: Element, index: number) => {
    // Make sure that we have a legend item to export.

    const legendItem = legendItems.value[index];

    if (!legendItem) {
      return;
    }

    const opacity = getComputedStyle(legendItemElement).opacity;

    res.push(opacity === '1' ? '<g>' : `<g opacity="${escapeXml(opacity)}">`);

    // Add the swatch of our legend item, i.e. its line and its marker, if any (see Note #2 of our legend).
    // Note: the colours of our line and marker are their own, or our hidden trace colour (in our export colours) if our
    //       trace is hidden, except for a transparent colour (see PlotSwatchWidget.vue).

    const swatch = legendItemElement.querySelector('.legend-swatch')?.getBoundingClientRect();
    const swatchColor = (color: string): string =>
      legendItem.visible || lineStyleUtils.colorOpacity(color)[1] === 0 ? color : colors.hiddenTrace;

    if (swatch) {
      const swatchLeft = snap(swatch.left - origin.left);
      const swatchTop = snap(swatch.top - origin.top);
      const swatchMiddle = swatchTop + 0.5 * lineStyleUtils.LEGEND_SWATCH_HEIGHT;
      const line = legendItem.line;
      const marker = legendItem.marker;

      if (line) {
        const dashAttributes = line.dash.length ? ` stroke-dasharray="${line.dash.map(svgNumber).join(' ')}"` : '';

        res.push(
          `<line x1="${svgNumber(swatchLeft + line.x1)}" y1="${svgNumber(swatchMiddle)}" x2="${svgNumber(swatchLeft + line.x2)}" y2="${svgNumber(swatchMiddle)}" ${svgPaint('stroke', swatchColor(legendItem.lineColor))} stroke-width="${svgNumber(line.thickness)}"${dashAttributes} stroke-linecap="round"/>`
        );
      }

      if (marker) {
        res.push(
          `<path d="${marker.path}" transform="translate(${svgNumber(swatchLeft)} ${svgNumber(swatchTop)})" ${svgMarkerAttributes(marker.fill && swatchColor(marker.fill), marker.stroke && swatchColor(marker.stroke), marker.lineWidth)}/>`
        );
      }
    }

    // Add the text of our legend item, which is the last child of our legend item element.

    res.push(
      svgHtmlText(legendItemElement.lastElementChild as HTMLElement | null, origin, 'leftToRight', colors.text),
      '</g>'
    );
  });

  res.push('</g>');

  // Return our legend as an SVG group.

  return res.join('');
};

// The colours of our exports, which are those of our light theme (whatever our current theme), since an exported image
// is typically used in a document (e.g. a paper or some slides) that is light. They are our default light colours, i.e.
// they ignore our public CSS variables, since those may customise our current theme (e.g. our dark theme).
// Note: we resolve our colours using a temporary element, which has our (light) theme and resets our public CSS
//       variables, so that our default colours get used (see theme.css).

interface ExportColors {
  background: string;
  text: string;
  tickLabel: string;
  grid: string;
  zeroLine: string;
  hiddenTrace: string;
}

const exportColors = (): ExportColors => {
  const element = document.createElement('div');

  element.className = 'opencor-plot-theme';
  element.style.display = 'none';

  for (const variable of THEME_VARIABLES) {
    element.style.setProperty(variable, 'initial');
  }

  document.body.append(element);

  try {
    const color = (themeColor: string): string => common.cssColor(themeColor, element);

    return {
      background: color(THEME_COLORS.background),
      text: color(THEME_COLORS.text),
      tickLabel: color(THEME_COLORS.tickLabel),
      grid: color(THEME_COLORS.grid),
      zeroLine: color(THEME_COLORS.zeroLine),
      hiddenTrace: color(THEME_COLORS.hiddenTrace)
    };
  } finally {
    element.remove();
  }
};

const svgIdPrefix = (): string => {
  // Return a prefix for the ids of the clip paths of an SVG document, unique to that document.
  // Note: the ids of an SVG document are global to the HTML page in which it is inlined, so if several of our SVG
  //       documents were inlined in the same page and used the same ids, a url(#id) reference in one of them would
  //       resolve to the clip path of the first of them (e.g. a title would get clipped to the length of another
  //       title). So, we prefix our ids with something that is unique to each export rather than to each instance of
  //       our component, since the same plot may be exported several times (e.g. at different sizes).

  return `opencor-plot-${Math.random().toString(36).slice(2, 10)}-`;
};

const svgDocument = (scale: number = 1): SvgDocument => {
  // Return our SVG document, which is the size of our container times the given scale.

  // Make sure that we have a plot to export.

  const mainDiv = mainDivRef.value;
  const u = plot;
  const canvasArea = u ? pathArea(u) : undefined;

  if (!mainDiv || !u || !canvasArea) {
    throw new Error('There is no plot to export.');
  }

  // Our plotting area and the ranges of our axes, in scaled pixels (i.e. in CSS pixels times the given scale).
  // Note: we draw our plot in scaled pixels (and the rest in CSS pixels, scaled using a transform), so that if the
  //       given scale is our device pixel ratio, our grid lines, traces, and markers are drawn exactly as uPlot draws
  //       them (e.g. our grid lines are aligned to the same pixels).

  const factor = scale / canvasArea.pxRatio;
  const area: PathArea = {
    ...canvasArea,
    left: factor * canvasArea.left,
    top: factor * canvasArea.top,
    width: factor * canvasArea.width,
    height: factor * canvasArea.height,
    pxRatio: scale
  };
  const { left, top, width, height } = area;
  const origin = mainDiv.getBoundingClientRect();
  const scaledWidth = Math.round(scale * mainDiv.clientWidth);
  const scaledHeight = Math.round(scale * mainDiv.clientHeight);
  const colors = exportColors();
  const idPrefix = svgIdPrefix();
  const res: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${scaledWidth}" height="${scaledHeight}" viewBox="0 0 ${scaledWidth} ${scaledHeight}">`,
    `<clipPath id="${idPrefix}markers"><rect x="${svgNumber(left)}" y="${svgNumber(top)}" width="${svgNumber(width)}" height="${svgNumber(height)}"/></clipPath>`,
    `<rect width="${scaledWidth}" height="${scaledHeight}" fill="${escapeXml(colors.background)}"/>`
  ];

  // Our grid lines, if they are shown (see gridAxes), and zero lines, which get drawn in that order on uPlot's canvas
  // (see drawZeroLines()).
  // Note: uPlot draws all our grid lines, including one that is at the right (or bottom) edge of our plotting area,
  //       i.e. that is just outside of it once aligned (if our line width is an odd number of pixels).

  const [xAxis, yAxis] = u.axes as unknown as AxisInternals[];
  const xSplits = gridAxes.value.x ? (xAxis?._splits ?? []) : [];
  const ySplits = gridAxes.value.y ? (yAxis?._splits ?? []) : [];

  const lines = (color: string, xValues: number[], yValues: number[], withinPlottingArea?: boolean): string => {
    const path = svgPath();

    linesPath(path, xValues, yValues, area, withinPlottingArea);

    return svgPathElement(path, `stroke="${escapeXml(color)}" stroke-width="${lineWidth(scale)}" fill="none"`);
  };

  res.push(lines(colors.grid, xSplits, ySplits, false), lines(colors.zeroLine, zeroLines('x'), zeroLines('y')));

  // Our visible traces and their markers, if any, which uPlot draws in that order, trace by trace.
  // Note #1: like uPlot, we clip a trace to our plotting area, give or take half its line width, so we have a clip path
  //          for each line width.
  // Note #2: we don't simplify our trace, so that it is exactly what we would draw without our level of detail, but we
  //          still use a SimplifiedPath (see Note #4 of simplifiedPathUtils.ts).
  // Note #3: a dashed trace (see PlotLineStyle) may get split into several paths (see chunkedPathUtils.ts), each with
  //          its own dash offset, so that its dash pattern carries on from one path to the next.

  const traceClipPaths = new Map<number, string>();

  const traceClipPath = (traceLineWidth: number): string => {
    let id = traceClipPaths.get(traceLineWidth);

    if (id === undefined) {
      id = `${idPrefix}traces${traceClipPaths.size || ''}`;

      traceClipPaths.set(traceLineWidth, id);

      res.push(
        `<clipPath id="${id}"><rect x="${svgNumber(left - 0.5 * traceLineWidth)}" y="${svgNumber(top - 0.5 * traceLineWidth)}" width="${svgNumber(width + traceLineWidth)}" height="${svgNumber(height + traceLineWidth)}"/></clipPath>`
      );
    }

    return id;
  };

  for (let seriesIndex = 1; seriesIndex < u.series.length; ++seriesIndex) {
    const [xValues, yValues] = seriesData(u, seriesIndex) ?? [];
    const lineStyle = traceLineStyles.value[seriesIndex - 1];

    if (!u.series[seriesIndex]?.show || !xValues || !yValues || !lineStyle) {
      continue;
    }

    if (lineStyle.type !== 'none') {
      const traceLineWidth = lineStyle.thickness * scale;
      const dash = lineStyleUtils.dashPattern(lineStyle.type, lineStyle.thickness, scale);
      const tracePath = createChunkedPath(svgPath, MAX_PATH_POINTS, dash.length > 0);
      const dashAttributes = dash.length ? ` stroke-dasharray="${dash.map(svgNumber).join(' ')}"` : '';
      const traceAttributes = `${svgPaint('stroke', lineStyle.color)} stroke-width="${svgNumber(traceLineWidth)}"${dashAttributes} stroke-linejoin="round" fill="none" clip-path="url(#${traceClipPath(traceLineWidth)})"`;
      const simplifiedPath = new SimplifiedPath(tracePath, 0);

      linearPath(
        simplifiedPath,
        xValues,
        yValues,
        0,
        Math.min(xValues.length, yValues.length) - 1,
        area,
        traceLineWidth
      );

      simplifiedPath.end();

      tracePath.paths.forEach((path: SvgPath, index: number) => {
        const dashOffset = tracePath.dashOffsets[index] ?? 0;

        res.push(
          svgPathElement(
            path,
            dashOffset ? `${traceAttributes} stroke-dashoffset="${svgNumber(dashOffset)}"` : traceAttributes
          )
        );
      });
    }

    const markers = seriesMarkers(seriesIndex);
    const drawing = markers ? markerStyleUtils.markerDrawing(markers, scale) : undefined;

    if (drawing) {
      const { positions } = markerPositions(drawing, undefined, xValues, yValues, area);
      const markersPaths: string[] = [];

      for (let i = 0; i < positions.length; i += 2) {
        markersPaths.push(
          `<path d="${markerStyleUtils.markerPathData(drawing.type, positions[i] as number, positions[i + 1] as number, drawing.half, drawing.grow)}"/>`
        );
      }

      if (markersPaths.length) {
        res.push(
          `<g ${svgMarkerAttributes(drawing.fill, drawing.stroke, drawing.lineWidth)} clip-path="url(#${idPrefix}markers)">${markersPaths.join('')}</g>`
        );
      }
    }
  }

  // The rest of our document is in CSS pixels.

  res.push(`<g transform="scale(${scale})">`);

  // Our tick labels (see tickLabels()), with the font size that we draw them with (see tickFontSize()).

  const svgTickLabels = tickLabels(u, area).map(
    (tickLabel: TickLabel) =>
      `<text x="${svgNumber(tickLabel.x / scale)}" y="${svgNumber(tickLabel.y / scale)}" text-anchor="${SVG_TEXT_ANCHORS[tickLabel.align]}">${escapeXml(tickLabel.text)}</text>`
  );

  res.push(
    `<g font-family="${escapeXml(fontFamily)}" font-size="${svgNumber(tickFontSize(scale))}" fill="${escapeXml(colors.tickLabel)}">${svgTickLabels.join('')}</g>`
  );

  // Our axis titles, plot title, and legend, which we render on top of our plot.

  res.push(
    svgTitle(xAxisTitleRef.value, `${idPrefix}xAxisTitle`, origin, 'leftToRight', colors.text),
    svgTitle(yAxisTitleRef.value, `${idPrefix}yAxisTitle`, origin, 'bottomToTop', colors.text),
    svgTitle(plotTitleRef.value, `${idPrefix}plotTitle`, origin, plotTitleDirection(), colors.text),
    svgLegend(origin, scale, colors, idPrefix),
    '</g></svg>'
  );

  // Return our SVG document and its size in scaled pixels.
  // Note: our SVG document is a blob of its parts rather than one string, since it can be longer than a string can be
  //       (e.g. about 536,000,000 characters in Chrome) if our traces have many points.

  return {
    svg: new Blob(res, { type: 'image/svg+xml' }),
    width: scaledWidth,
    height: scaledHeight
  };
};

const rasterImage = async (format: RasterImageFormat): Promise<Blob> => {
  // Rasterise our SVG document at our device pixel ratio, so that our image is as sharp as our plot (unlike Plotly,
  // which rasterises its SVG document at the size of its container).

  const { svg, width, height } = svgDocument(uPlot.pxRatio);
  const url = URL.createObjectURL(svg);

  try {
    // Load our SVG document as an image and wait for it to be decoded.

    const image = new Image();

    image.src = url;

    await image.decode();

    // Draw our image on a canvas, so that we can get it in the given format.

    const canvas = document.createElement('canvas');

    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext('2d');

    if (!context) {
      throw new Error('Failed to create a canvas context.');
    }

    context.drawImage(image, 0, 0, width, height);

    // Get our image in the given format.
    // Note: a browser falls back to PNG if it can't encode an image in the given format (e.g. WebP in Safari).

    const type = `image/${format}`;
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, type);
    });

    if (blob?.type !== type) {
      throw new Error(`Failed to generate a ${format.toUpperCase()} image.`);
    }

    // Return our image as a blob.

    return blob;
  } finally {
    // Revoke the URL that we created for our SVG document, so that it can be garbage collected.

    URL.revokeObjectURL(url);
  }
};

const copyToClipboard = (): void => {
  // Copy our plot to the clipboard as a PNG image, and let people know whether it worked (see PlotImageExportEvent).
  // Note #1: we give ClipboardItem a promise (rather than a blob) since Safari requires navigator.clipboard.write() to
  //          be called straight away, i.e. while handling the user's action.
  // Note #2: navigator.clipboard and ClipboardItem may not be available (e.g. in an insecure context), in which case an
  //          error gets thrown straight away, hence our try...catch.

  const failed = (error: unknown): void => {
    console.warn('@opencor/plot: failed to copy to clipboard:', common.formatError(error));

    emit('imageExport', { action: 'copy', format: 'png', success: false });
  };

  try {
    navigator.clipboard
      .write([
        new ClipboardItem({
          'image/png': rasterImage('png')
        })
      ])
      .then(() => {
        emit('imageExport', { action: 'copy', format: 'png', success: true });
      })
      .catch(failed);
  } catch (error: unknown) {
    failed(error);
  }
};

const exportToImage = async (format: ImageFormat): Promise<void> => {
  // Export our plot to an image in the given format, and let people know whether it worked (see PlotImageExportEvent).

  try {
    if (format === 'svg') {
      common.downloadFile('plot.svg', svgDocument().svg, 'image/svg+xml');
    } else {
      common.downloadFile(`plot.${format}`, await rasterImage(format), `image/${format}`);
    }

    emit('imageExport', { action: 'export', format, success: true });
  } catch (error: unknown) {
    console.warn('@opencor/plot: failed to export image:', common.formatError(error));

    emit('imageExport', { action: 'export', format, success: false });
  }
};

// Some helpers for our export to CSV.
// Note: a CSV field must be quoted if it contains a comma, a double quote, or a line break, in which case any double
//       quote must be doubled (see RFC 4180).

const sameValues = (values1: Float64Array, values2: Float64Array): boolean => {
  if (values1 === values2) {
    return true;
  }

  if (values1.length !== values2.length) {
    return false;
  }

  for (let i = 0; i < values1.length; ++i) {
    if (!Object.is(values1[i], values2[i])) {
      return false;
    }
  }

  return true;
};

const csvField = (field: string): string => {
  return /[",\r\n]/.test(field) ? `"${field.replace(/"/g, '""')}"` : field;
};

const csvValue = (value: number | undefined): string => {
  return value !== undefined ? String(value) : '';
};

const exportToCsv = async (): Promise<void> => {
  // Make sure that we have at least one trace to export.

  const firstTrace = props.data.traces[0];

  if (!firstTrace) {
    return;
  }

  // Let people know that we have started exporting to CSV.

  emit('csvExport', { type: 'started' });

  let successfulExport: boolean = true;

  try {
    // Allow the UI to update (e.g. to show some progress) before actually starting the export to CSV.

    await common.waitForNextPaint();

    // Perform the export itself.
    // Note: to efficiently export to CSV, we build an array of CSV lines, which we join together for each chunk of rows
    //       (see below), rather than concatenate strings together repeatedly. Each chunk is then turned into a blob and
    //       our CSV file is a blob of those blobs. Indeed, our CSV file may be much bigger than the maximum length of a
    //       string (e.g. about 800 MB for three traces with 10 million points, while the maximum length of a string is
    //       about 512 MB in Chrome), and a blob may be kept outside of the JavaScript heap.

    const CSV_TYPE = 'text/csv;charset=utf-8;';

    const csvChunks: Blob[] = [];
    let csvLines: string[] = [];

    const addCsvChunk = (): void => {
      csvChunks.push(new Blob([`${csvLines.join('\r\n')}\r\n`], { type: CSV_TYPE }));

      csvLines = [];
    };

    // Group our traces by X values, so that traces that share the same X values (e.g. the traces of a given run) also
    // share the same X column, while traces that don't (e.g. the traces of different runs, or a phase plot and a time
    // plot) get their own X column. Our columns are therefore X1, Y1a, Y1b, ..., X2, Y2a, ...
    // Note #1: we keep our X and Y values in the order in which they are plotted (rather than, say, sort them by X
    //          value), so that a phase plot (where X values may go up and down) or repeated X values are exported as
    //          they are.
    // Note #2: we export our traces in the order in which they are listed in our legend (e.g. the live run first),
    //          rather than in the order in which they are drawn (e.g. the live run last, so that it is drawn on top of
    //          the other runs). This includes the traces that are not displayed (i.e. that have neither a line nor
    //          markers), which are not in our legend, but whose data is still part of our plot.

    const groups: { trace: PlotTrace; traces: PlotTrace[] }[] = [];

    for (const index of legendOrder.value) {
      const trace = props.data.traces[index];

      if (!trace) {
        continue;
      }

      const group = groups.find((group) => sameValues(group.trace.x, trace.x));

      if (group) {
        group.traces.push(trace);
      } else {
        groups.push({ trace, traces: [trace] });
      }
    }

    // Headers.
    // Note #1: we only keep the text of a trace name (e.g. "<i>I<sub>K,r</sub></i>" becomes "IK,r").
    // Note #2: different X columns may be for the same X value (e.g. x for the y vs. x traces of two runs), in which
    //          case we add the run label of their traces, if they all have the same one, to their header (e.g. "x
    //          [Live]" and "x [#1]"), so that they can be told apart.

    const headerParts: string[] = [];

    for (const group of groups) {
      const runLabel = group.trace.runLabel;
      const ambiguousXValue = groups.some(
        (otherGroup) => otherGroup !== group && otherGroup.trace.xValue === group.trace.xValue
      );
      const xHeader =
        ambiguousXValue && runLabel && group.traces.every((trace) => trace.runLabel === runLabel)
          ? `${group.trace.xValue} [${runLabel}]`
          : group.trace.xValue;

      headerParts.push(csvField(xHeader));

      for (const trace of group.traces) {
        headerParts.push(csvField(plainText(trace.name) || trace.yValue));
      }
    }

    csvLines.push(headerParts.join(','));

    // Data rows, of which there are as many as the number of values of our longest X column, with empty cells for the X
    // columns (and their Y columns) that have fewer values.
    // Note: we let people know about our progress and keep the UI responsive every CSV_EXPORT_YIELD_INTERVAL
    //       milliseconds, rather than after a given number of rows. Indeed, a browser makes us wait at least 4 ms when
    //       we yield to it many times in a row, so yielding after every chunk of rows (i.e. 100 times) would make an
    //       export take at least about 0.4 s, even for a few rows.

    const nbOfRows = Math.max(...groups.map((group) => group.trace.x.length));
    const chunkSize = Math.max(1, Math.floor(0.01 * nbOfRows));
    const percentPerRow = 100 / nbOfRows;
    let lastYieldTime = performance.now();

    for (let row = 0; row < nbOfRows; ++row) {
      const rowParts: string[] = [];

      for (const group of groups) {
        rowParts.push(csvValue(group.trace.x[row]));

        for (const trace of group.traces) {
          rowParts.push(csvValue(trace.y[row]));
        }
      }

      csvLines.push(rowParts.join(','));

      if ((row + 1) % chunkSize === 0 || row + 1 === nbOfRows) {
        addCsvChunk();

        if (performance.now() - lastYieldTime >= CSV_EXPORT_YIELD_INTERVAL) {
          emit('csvExport', { type: 'progress', percent: Math.floor(percentPerRow * (row + 1)) });

          await common.sleep(common.NO_DELAY);

          lastYieldTime = performance.now();

          // Stop exporting if we got unmounted in the meantime (e.g. if our plot got closed).

          if (isUnmounted) {
            successfulExport = false;

            return;
          }
        }
      }
    }

    // Make sure that we report 100% before finishing.

    emit('csvExport', { type: 'progress', percent: 100 });

    // Create and download the CSV file, making sure that we have added our last lines (e.g. our headers if we have no
    // rows).

    if (csvLines.length) {
      addCsvChunk();
    }

    common.downloadFile('data.csv', new Blob(csvChunks, { type: CSV_TYPE }), CSV_TYPE);
  } catch (error: unknown) {
    successfulExport = false;

    console.warn('@opencor/plot: failed to export to CSV:', common.formatError(error));
  } finally {
    // Let people know that we have finished exporting to CSV, successfully or not.
    // Note: it is up to them to decide how to handle this (e.g. if they show some progress, then they may want to delay
    //       hiding it so that people can see that we reached 100%).

    emit('csvExport', { type: 'finished', success: successfulExport });
  }
};

// Plotting.
// Note: we use uPlot's mode 2, i.e. each trace has its own X and Y values, which means that we can plot both time
//       series and phase plots.

type AxisKey = 'x' | 'y';

const seriesData = (u: uPlot, seriesIndex: number): [Float64Array, Float64Array] | undefined => {
  // Return the X and Y values of the given series.

  return (u.data as unknown as [null, ...[Float64Array, Float64Array][]])[seriesIndex] ?? undefined;
};

// The style of the line and of the markers of our traces (see PlotLineStyle and PlotMarkerStyle), and the colour of our
// traces, i.e. that of their line or, if they have none, that of their markers (e.g. for their hover and live points).
// Note: a trace that has neither a line nor markers is not displayed at all, i.e. it is not drawn and it is not in our
//       legend, so it can't be hovered and doesn't affect the range of our axes (but it is in our CSV export, which is
//       about our data).

const NO_LINE_STYLE: lineStyleUtils.ResolvedLineStyle = { type: 'none', color: 'transparent', thickness: 0 };

const traceLineStyles = vue.computed<lineStyleUtils.ResolvedLineStyle[]>(() =>
  props.data.traces.map((trace: PlotTrace, index: number) => lineStyleUtils.resolvedLineStyle(trace.line, index))
);

const traceMarkerStyles = vue.computed<markerStyleUtils.ResolvedMarkerStyle[]>(() =>
  props.data.traces.map((trace: PlotTrace, index: number) =>
    markerStyleUtils.resolvedMarkerStyle(trace.marker, traceLineStyles.value[index]?.color ?? 'transparent')
  )
);

const seriesLineStyle = (seriesIndex: number): lineStyleUtils.ResolvedLineStyle => {
  // Return the style of the line of the given series, i.e. that of its trace.

  return traceLineStyles.value[seriesIndex - 1] ?? NO_LINE_STYLE;
};

const seriesLineWidth = (seriesIndex: number): number => {
  // Return the width of the line of the given series (in CSS pixels), i.e. 0 if it has no line.

  const lineStyle = seriesLineStyle(seriesIndex);

  return lineStyle.type === 'none' ? 0 : lineStyle.thickness;
};

const seriesColor = (seriesIndex: number): string => {
  // Return the colour of the line of the given series, i.e. that of the line of its trace.

  return seriesLineStyle(seriesIndex).color;
};

const traceMarkers = (index: number): markerStyleUtils.ResolvedMarkerStyle | undefined => {
  // Return the style of the markers of the given trace, if it has markers, i.e. if its marker style is not of type none
  // and, if it has no marker style, if it has fewer than 20 points (like Plotly).

  const style = traceMarkerStyles.value[index];

  if (!style || style.type === 'none') {
    return undefined;
  }

  if (style.isDefault) {
    const trace = props.data.traces[index];
    const nbOfPoints = trace ? Math.min(trace.x.length, trace.y.length) : 0;

    return nbOfPoints > 0 && nbOfPoints < MIN_NB_OF_POINTS_WITHOUT_MARKERS ? style : undefined;
  }

  return style;
};

const seriesMarkers = (seriesIndex: number): markerStyleUtils.ResolvedMarkerStyle | undefined => {
  // Return the style of the markers of the given series, i.e. those of its trace, if it has markers.

  return traceMarkers(seriesIndex - 1);
};

const isTraceDisplayed = (index: number): boolean => {
  // Return whether the given trace is displayed, i.e. whether it has a line or markers.

  return (traceLineStyles.value[index]?.type ?? 'none') !== 'none' || traceMarkers(index) !== undefined;
};

const displayedTraces = (): boolean[] => {
  // Return whether each of our traces is displayed (see isTraceDisplayed()), i.e. whether it has an item in our legend.

  return props.data.traces.map((_trace: PlotTrace, index: number) => isTraceDisplayed(index));
};

const isTraceShown = (index: number, visibilities: boolean[] = traceVisibilities.value): boolean => {
  // Return whether the given trace is shown, i.e. whether it is visible (see traceVisibilities) and displayed.

  return (visibilities[index] ?? true) && isTraceDisplayed(index);
};

const traceColor = (index: number): string => {
  // Return the colour of the given trace, i.e. that of its line, if it can be seen, or that of its markers, if it has
  // some (see traceColor() in markerStyleUtils.ts).

  return markerStyleUtils.traceColor(traceLineStyles.value[index], traceMarkers(index));
};

const anyMarkers = (u: uPlot): boolean => {
  // Return whether any of our visible traces has markers.

  for (let i = 1; i < u.series.length; ++i) {
    if (u.series[i]?.show && seriesMarkers(i)) {
      return true;
    }
  }

  return false;
};

const finiteDataRange = (u: uPlot, axisKey: AxisKey, seriesIndex?: number): Range | undefined => {
  // Determine the range of the (finite) values of our visible traces (or of the given trace) for the given axis, using
  // the statistics of their values (see plotValues()).

  const firstIndex = seriesIndex ?? 1;
  const lastIndex = seriesIndex ?? u.series.length - 1;
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;

  for (let i = firstIndex; i <= lastIndex; ++i) {
    const statistics = plottedValues[i - 1]?.[axisKey].statistics;

    if (!statistics || !u.series[i]?.show) {
      continue;
    }

    min = Math.min(min, statistics.min);
    max = Math.max(max, statistics.max);
  }

  return min <= max ? [min, max] : undefined;
};

const autoRange = (
  u: uPlot,
  axisKey: AxisKey,
  min: number,
  max: number,
  givenRange: PartialRange,
  forScale: boolean
): Range => {
  // Autorange the given axis like Plotly, i.e. our X axis is tight while our Y axis is padded by 5% of its length on
  // both ends, and the points of a trace with markers also get some padding for their markers (see markerPadding()).
  // This means that we have a minimum and a maximum extremum for our traces and for each trace with markers, each
  // extremum with its own padding. The range that we want is the one that fits all of those extrema, i.e. the one that
  // needs the most value per pixel (see paddedRange()).
  // Note #1: unlike Plotly, we don't pad our X axis by 5% of its length for a trace with markers, since our X axis is
  //          typically time, so turning markers on would otherwise make our traces shrink horizontally.
  // Note #2: the minimum and maximum extrema of a trace with markers are also within the range of our traces, but they
  //          get padded more, so we consider them separately.
  // Note #3: an end of the axis that is given (see ownNaturalRange()) is the only extremum at that end, without any
  //          padding, so that the other end gets padded for the range that actually gets shown.

  const [givenMin, givenMax] = givenRange;

  // Make sure that our range is not zero-width since uPlot can't handle it.

  if (min === max && givenMin === undefined && givenMax === undefined) {
    return [min - 1, max + 1];
  }

  // Determine the extrema of our traces and of our traces with markers, each with its own padding (in CSS pixels).

  const length = (axisKey === 'x' ? u.bbox.width : u.bbox.height) / uPlot.pxRatio;
  const padding = axisKey === 'y' ? AUTORANGE_PADDING * length : 0;
  const minExtrema: Extremum[] = [givenMin === undefined ? { value: min, padding } : { value: givenMin, padding: 0 }];
  const maxExtrema: Extremum[] = [givenMax === undefined ? { value: max, padding } : { value: givenMax, padding: 0 }];

  for (let i = 1; i < u.series.length; ++i) {
    const markers = u.series[i]?.show ? seriesMarkers(i) : undefined;

    if (markers) {
      const traceRange = finiteDataRange(u, axisKey, i);
      const tracePadding = padding + markerStyleUtils.markerPadding(markers);

      if (traceRange) {
        if (givenMin === undefined) {
          minExtrema.push({ value: traceRange[0], padding: tracePadding });
        }

        if (givenMax === undefined) {
          maxExtrema.push({ value: traceRange[1], padding: tracePadding });
        }
      }
    }
  }

  // Determine the range that fits all of our extrema, falling back to a tight range if there is not enough room for our
  // padding (e.g. if our axis is really short).
  // Note #1: with a given end, our tight range may not be valid (e.g. if all our data is below a given minimum), in
  //          which case it gets fixed by our caller (see partialRange()).
  // Note #2: if our range is for the scale of our axis (see scaleRange()), then we keep track of whether we fell back
  //          to a tight range since our axis had no length (e.g. if our plotting area had a negative size before our
  //          setSize hook enlarged it, see createPlot()), so that we autorange our axis again once our plot gets
  //          resized (see setPlotSize()). Otherwise, our axis would keep its tight range until our data changes, since
  //          uPlot doesn't autorange our axes when our plot gets resized. We don't keep track of it for a range that is
  //          not for the scale of our axis (e.g. the target of a zoom animation, see animateScales()), since the
  //          current range of our axis doesn't come from it.

  const res = paddedRange(minExtrema, maxExtrema, length);

  if (forScale) {
    lengthlessAutoRanges[axisKey] = !res && length <= 0;
  }

  return res ?? [givenMin ?? min, givenMax ?? max];
};

// Whether the current range of an axis comes from an autorange that fell back to a tight range since the axis had no
// length (see autoRange() and scaleRange()).

const lengthlessAutoRanges: Record<AxisKey, boolean> = { x: false, y: false };

const lastAutoRanges: Partial<Record<AxisKey, Range>> = {};
let zoomRanges: Partial<Record<AxisKey, Range>> = {};
let zoomTitles: string | undefined;
// Note: we keep track of the user's zoom ranges, so that they are kept when our data gets updated (e.g. while a
//       simulation is running). They get reset when the user resets the zoom (using our context menu or by
//       double-clicking on our plotting area, on a corner, or on the middle of an axis, in which case only the zoom
//       along that axis gets reset) or when our axis titles change (i.e. when we are plotting something else, see
//       updatePlot()), unless that axis is synchronised with other plots (see axisSyncers).

const defaultRange = (axisKey: AxisKey): Range => {
  // Return Plotly's default range for the given axis.

  return axisKey === 'x' ? [...DEFAULT_X_RANGE] : [...DEFAULT_Y_RANGE];
};

const givenRange = (axisKey: AxisKey): PartialRange => {
  // Return the range that was given for the given axis, if any, in the values that we plot (see plotValue()), with an
  // end that is not given or that can't be plotted (i.e. that is not finite or, for a logarithmic axis, not positive)
  // being undefined.

  const range = dataAxis(axisKey)?.range;
  const end = (value: number | null | undefined): number | undefined => {
    const res = value == null ? Number.NaN : plotValue(axisKey, value);

    return Number.isFinite(res) ? res : undefined;
  };

  return [end(range?.[0]), end(range?.[1])];
};

const ownNaturalRange = (u: uPlot, axisKey: AxisKey, forScale: boolean): Range | undefined => {
  // Return our own natural range for the given axis, i.e. the given range for the axis, if any, with any end that is
  // not given being autoranged to our data, or undefined if there is no given end and nothing to autorange to (e.g. if
  // we have no data). The range may be for the scale of the axis (see scaleRange() and Note #2 of autoRange()).

  // If both ends of the range of the axis were given (and can be plotted), then we use them.
  // Note: partialRange() makes sure that the given range is in increasing order (e.g. if our ending point is before our
  //       starting point) and has a non-zero width (e.g. if our starting and ending points are the same) since uPlot
  //       can handle neither.

  const range = givenRange(axisKey);

  if (range[0] !== undefined && range[1] !== undefined) {
    return partialRange(range, undefined);
  }

  // At least one end of the range of the axis was not given, so we autorange it to our data.
  // Note: we determine the range of our data ourselves, from the statistics of our values (see plotValues()), rather
  //       than let uPlot determine it (see the auto property of our series in createPlot()). Indeed, uPlot would go
  //       through all of our values whenever our data gets updated, and its range may not be finite (e.g. if a trace
  //       starts with a NaN value, uPlot never moves away from it, or if it has an infinite value).

  const finiteRange = finiteDataRange(u, axisKey);

  if (!finiteRange) {
    // No (finite) data, so if some of our traces are hidden (e.g. the user hid all of them using our legend), then we
    // keep our last autorange (so that the user sees the same view when showing some traces again). Otherwise, we have
    // nothing to autorange to, so we only use the end that was given, if any (see partialRange()).
    // Note: we only consider the traces that were hidden using our legend, i.e. not the series of a plot with no traces
    //       nor a trace that is not displayed (see isTraceDisplayed()), since their series are also never shown (see
    //       createPlot()).

    const lastAutoRange = lastAutoRanges[axisKey];

    if (
      lastAutoRange &&
      props.data.traces.some(
        (_trace: PlotTrace, index: number) => isTraceDisplayed(index) && !(traceVisibilities.value[index] ?? true)
      )
    ) {
      return partialRange(range, lastAutoRange);
    }

    return partialRange(range, undefined);
  }

  const [min, max] = finiteRange;

  // Autorange our axis and keep track of it.
  // Note: we keep track of it here rather than rely on uPlot's scales since our plot may get recreated (e.g. when the
  //       theme changes) while all our traces are hidden.

  const dataRange = autoRange(u, axisKey, min, max, range, forScale);
  const res = partialRange(range, dataRange) ?? dataRange;

  lastAutoRanges[axisKey] = res;

  return [...res];
};

const naturalRange = (u: uPlot, axisKey: AxisKey, forScale = false): Range => {
  // Return the natural range of the given axis, i.e. our own natural range or, if the axis is synchronised with other
  // plots, the union of their natural ranges and ours (see axisSyncers), so that we all autorange the axis to the same
  // range. If there is nothing to autorange to (e.g. if there is no data), then we use Plotly's default range. The
  // range may be for the scale of the axis (see scaleRange() and Note #2 of autoRange()).
  // Note: a plot that has nothing to autorange to doesn't use (nor give to other plots) Plotly's default range, so that
  //       it doesn't widen the range of the plots that have something to autorange to.

  const ownRange = ownNaturalRange(u, axisKey, forScale);
  const range = axisSyncers[axisKey].naturalRange(ownRange);

  if (range) {
    return range;
  }

  return defaultRange(axisKey);
};

const scaleRange = (axisKey: AxisKey): uPlot.Range.Function => {
  return (u: uPlot): Range => {
    // Forget whether our last autorange of the axis fell back to a tight range for lack of length, since we are about
    // to give the axis a new range, which may not come from an autorange (e.g. if the axis is zoomed into or if both
    // ends of its range are given), in which case there is no autorange to redo (see lengthlessAutoRanges).

    lengthlessAutoRanges[axisKey] = false;

    // If the axis is being animated, then we use its animated range (e.g. if our data gets updated while we are
    // animating a zoom, see animateScales()).

    const animatedRange = animatedRanges[axisKey];

    if (animatedRange) {
      return [...animatedRange];
    }

    // If the user zoomed into a range for the axis, then we use it.

    const zoomRange = zoomRanges[axisKey];

    if (zoomRange) {
      return [...zoomRange];
    }

    // Use the natural range of the axis, keeping track of whether it comes from an autorange that fell back to a tight
    // range for lack of length (see Note #2 of autoRange()).

    return naturalRange(u, axisKey, true);
  };
};

// Zoom functionality.

const currentRange = (axisKey: AxisKey): Range | undefined => {
  // Return the current range of the given axis, if any.

  const min = plot?.scales[axisKey]?.min;
  const max = plot?.scales[axisKey]?.max;

  return min == null || max == null ? undefined : [min, max];
};

const setScales = (ranges: Partial<Record<AxisKey, Range | null>>): void => {
  // Set the scales of our plot to the given ranges with a null range meaning that the corresponding axis gets
  // autoranged (see scaleRange()).
  // Note #1: uPlot calls our range function when the min/max of a scale is null, hence the cast.
  // Note #2: in mode 2, uPlot invalidates the paths of our traces when our Y scale changes and whenever our X scale is
  //          set, so our traces always get redrawn.

  const currentPlot = plot;

  if (!currentPlot) {
    return;
  }

  currentPlot.batch(() => {
    for (const axisKey of ['x', 'y'] as AxisKey[]) {
      const range = ranges[axisKey];

      if (range !== undefined) {
        currentPlot.setScale(axisKey, {
          min: range?.[0],
          max: range?.[1]
        } as { min: number; max: number });
      }
    }
  });
};

// Zoom animations, i.e. our ranges smoothly go from their current values to their new values (or their natural values
// if they get reset) rather than jump to them.
// Note #1: while animating, our range function uses our animated ranges (see scaleRange()), so that an update of our
//          data (e.g. while a simulation is running) doesn't interfere with our animation.
// Note #2: an update of our data may, however, change the natural range of an axis that gets reset, so we update its
//          target whenever our data changes (see stepRangeAnimation()), so that it ends up at its natural range rather
//          than jump to it once we are done animating.
// Note #3: we don't animate if the user prefers reduced motion.

interface RangeAnimation {
  from: Partial<Record<AxisKey, Range>>;
  to: Partial<Record<AxisKey, Range>>;
  final: Partial<Record<AxisKey, Range | null>>;
  data: uPlot.AlignedData;
  start: number;
  duration: number;
}

let rangeAnimation: RangeAnimation | undefined;
let rangeAnimationRafId: number | undefined;
let animatedRanges: Partial<Record<AxisKey, Range>> = {};

const targetRange = (axisKey: AxisKey): Range | undefined => {
  // Return the range that the given axis has or will have once we are done animating it.

  return rangeAnimation?.to[axisKey] ?? currentRange(axisKey);
};

const frameTime = (): number => {
  // Return the time of the current frame, i.e. the time that gets passed to the frame callbacks of the current frame
  // (e.g. stepRangeAnimation(), see common.requestFrame()), or the current time if it is not available.
  // Note: an animation must start at the time of the current frame rather than at the current time. Indeed, if a frame
  //       takes long (e.g. because redrawing our plot is slow) and an animation gets (re)started late in it (e.g. when
  //       using the mouse wheel, see applyWheelZoom()), then the next frame may start at about the same time as our
  //       animation, in which case its first step would not make any progress. So, if our animation was to keep being
  //       restarted (e.g. when using a trackpad, which sends wheel events every frame), then it would never make any
  //       progress.

  const time = document.timeline?.currentTime;

  return typeof time === 'number' ? time : performance.now();
};

const animateScales = (final: Partial<Record<AxisKey, Range | null>>, duration: number): void => {
  // Animate the scales of our plot from their current ranges to the given ones (with a null range meaning that the
  // corresponding axis gets autoranged, see setScales()) over the given duration, carrying on with the axes that we may
  // already be animating.

  // Make sure that we have a plot to animate.

  const u = plot;

  if (!u) {
    return;
  }

  // Merge our final ranges with the final ranges of our current animation, if any, so that we don't lose any axes that
  // we are already animating.

  const mergedFinal = { ...rangeAnimation?.final, ...final };

  if (duration <= 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    stopRangeAnimation();
    setScales(mergedFinal);

    return;
  }

  // Determine the ranges that we are animating from and to, using our current ranges as the starting point for our
  // animation (which, if we are already animating, are our current animated ranges, so that we carry on smoothly), and
  // our final ranges as the ending point for our animation (with a null range meaning that the corresponding axis gets
  // autoranged, see setScales()).

  const from: Partial<Record<AxisKey, Range>> = {};
  const to: Partial<Record<AxisKey, Range>> = {};

  for (const axisKey of Object.keys(mergedFinal) as AxisKey[]) {
    const range = currentRange(axisKey);

    if (range) {
      from[axisKey] = range;
      to[axisKey] = mergedFinal[axisKey] ?? naturalRange(u, axisKey);
    }
  }

  // Start our animation or, if we are already animating, carry on with it using our new ranges.

  rangeAnimation = {
    from,
    to,
    final: mergedFinal,
    data: u.data,
    start: frameTime(),
    duration
  };

  rangeAnimationRafId ??= common.requestFrame(stepRangeAnimation);
};

const stepRangeAnimation = (now: number): void => {
  // Move our ranges one step closer to their target, using an ease-out (cubic) curve, or finish our animation if we are
  // done.

  rangeAnimationRafId = undefined;

  // Make sure that we are animating.

  const animation = rangeAnimation;

  if (!animation) {
    return;
  }

  // Determine how far we are through our animation, clamping to 0% if we are before its start, and finish our animation
  // if we have reached its end.

  const progress = Math.max(0, (now - animation.start) / animation.duration);

  if (progress >= 1) {
    finishRangeAnimation();

    return;
  }

  // Update the target of our axes that get reset if our data has changed since we last determined it (e.g. while a
  // simulation is running).
  // Note: uPlot replaces its data whenever it is given new data (see updatePlot()), so we can just compare references.

  const u = plot;

  if (u && u.data !== animation.data) {
    animation.data = u.data;

    for (const axisKey of Object.keys(animation.to) as AxisKey[]) {
      if (animation.final[axisKey] === null) {
        animation.to[axisKey] = naturalRange(u, axisKey);
      }
    }
  }

  // Move our ranges one step closer to their target.

  const easedProgress = 1 - (1 - progress) ** 3;

  animatedRanges = {};

  for (const axisKey of Object.keys(animation.to) as AxisKey[]) {
    const from = animation.from[axisKey];
    const to = animation.to[axisKey];

    if (from && to) {
      animatedRanges[axisKey] = [
        from[0] + easedProgress * (to[0] - from[0]),
        from[1] + easedProgress * (to[1] - from[1])
      ];
    }
  }

  // Update our scales to our new ranges.

  setScales(animatedRanges);

  rangeAnimationRafId = common.requestFrame(stepRangeAnimation);
};

const stopRangeAnimation = (): void => {
  // Stop our animation, if any, leaving our ranges as they currently are.

  if (rangeAnimationRafId !== undefined) {
    common.cancelFrame(rangeAnimationRafId);

    rangeAnimationRafId = undefined;
  }

  rangeAnimation = undefined;
  animatedRanges = {};
};

const finishRangeAnimation = (): void => {
  // Finish our animation, if any, i.e. set our ranges to their final values.

  const animation = rangeAnimation;

  stopRangeAnimation();

  if (animation) {
    setScales(animation.final);
  }
};

const zoomTo = (ranges: Partial<Record<AxisKey, Range>>, duration: number = 0): void => {
  // Zoom into the given ranges, animating our zoom over the given duration, but only if they are all valid (see
  // isValidRange()), and have the plots with which our axes are synchronised, if any, do the same with them.

  for (const range of Object.values(ranges)) {
    if (!isValidRange(range)) {
      return;
    }
  }

  zoomRanges = { ...zoomRanges, ...ranges };

  if (duration > 0) {
    animateScales(ranges, duration);
  } else {
    finishRangeAnimation();
    setScales(ranges);
  }

  for (const [axisKey, range] of Object.entries(ranges) as [AxisKey, Range][]) {
    axisSyncers[axisKey].setZoom(range, duration);
  }
};

const scaledRanges = (
  factors: Partial<Record<AxisKey, number>>,
  centreFractions: Partial<Record<AxisKey, number>>
): Partial<Record<AxisKey, Range>> => {
  // Return the range of the given axes scaled by their given factor around the given fractions of their range (or their
  // middle for an axis without a fraction), see zoomBy().

  const res: Partial<Record<AxisKey, Range>> = {};

  for (const [axisKey, factor] of Object.entries(factors) as [AxisKey, number][]) {
    const range = currentRange(axisKey);
    const target = targetRange(axisKey);

    if (range && target) {
      const centre = range[0] + (range[1] - range[0]) * (centreFractions[axisKey] ?? 0.5);

      res[axisKey] = scaledRange(target, centre, factor);
    }
  }

  return res;
};

const zoomBy = (
  factor: number,
  axisKeys: AxisKey[],
  centreFractions: Partial<Record<AxisKey, number>>,
  duration: number
): void => {
  // Scale the range of the given axes by the given factor around the given fractions of their range (or their middle
  // for an axis without a fraction), animating our zoom over the given duration.
  // Note: we scale the range that an axis will have once we are done animating it (rather than its current range), so
  //       that zooming several times in a row (e.g. using the mouse wheel) is not affected by our animation. However,
  //       we zoom around what is currently under the mouse pointer.

  zoomTo(
    scaledRanges(
      Object.fromEntries(axisKeys.map((axisKey: AxisKey) => [axisKey, factor])) as Partial<Record<AxisKey, number>>,
      centreFractions
    ),
    duration
  );
};

let contextMenuCentreFractions: Partial<Record<AxisKey, number>> = {};

const zoomIn = (): void => {
  // Zoom in around where our context menu was requested (see onContextMenu()).

  zoomBy(ZOOM_FACTOR, ['x', 'y'], contextMenuCentreFractions, ZOOM_ANIMATION_DURATION);
};

const zoomOut = (): void => {
  // Zoom out around where our context menu was requested (see onContextMenu()).

  zoomBy(1 / ZOOM_FACTOR, ['x', 'y'], contextMenuCentreFractions, ZOOM_ANIMATION_DURATION);
};

const resetZoom = (axisKeys: AxisKey[] = ['x', 'y'], duration: number = ZOOM_ANIMATION_DURATION): void => {
  // Like Plotly, reset the zoom of the given axes, i.e. go back to the given ranges, if any, or autorange the axes,
  // animating our reset over the given duration, and have the plots with which our axes are synchronised, if any, do
  // the same with them.

  dropPendingWheelZoom(axisKeys);

  const ranges: Partial<Record<AxisKey, null>> = {};

  for (const axisKey of axisKeys) {
    delete zoomRanges[axisKey];

    ranges[axisKey] = null;
  }

  animateScales(ranges, duration);

  for (const axisKey of axisKeys) {
    axisSyncers[axisKey].setZoom(undefined, duration);
  }
};

// Our current ranges, which we emit (see the rangesUpdated event) whenever they change. We check whether they have
// changed whenever our plot gets drawn, which it does whenever our scales get set (see Note #2 of setScales()) or our
// data gets updated (in which case our axes may get autoranged).
// Note #1: we emit our ranges at most once per frame. The first time they change in a frame, we emit them in a
//          microtask (so that they are emitted in the frame in which they changed, rather than one frame late), while
//          any further change in that frame gets emitted in the next frame.
// Note #2: we only emit our ranges if they (or whether our axes are zoomed) have changed since we last emitted them.

let rangesUpdatePending = false;
let rangesFrameId: number | undefined;
let lastRanges: PlotRanges | undefined;
let lastRangesFrameTime: number | undefined;

const currentRanges = (): PlotRanges | undefined => {
  // Return our current ranges, in actual units, if we have a plot.

  const xRange = currentRange('x');
  const yRange = currentRange('y');

  if (!xRange || !yRange) {
    return undefined;
  }

  return {
    x: [actualValue('x', xRange[0]), actualValue('x', xRange[1])],
    y: [actualValue('y', yRange[0]), actualValue('y', yRange[1])],
    zoomed: { x: zoomRanges.x !== undefined, y: zoomRanges.y !== undefined }
  };
};

const sameRanges = (firstRanges: PlotRanges, secondRanges: PlotRanges | undefined): boolean => {
  return (
    secondRanges !== undefined &&
    firstRanges.x[0] === secondRanges.x[0] &&
    firstRanges.x[1] === secondRanges.x[1] &&
    firstRanges.y[0] === secondRanges.y[0] &&
    firstRanges.y[1] === secondRanges.y[1] &&
    firstRanges.zoomed.x === secondRanges.zoomed.x &&
    firstRanges.zoomed.y === secondRanges.zoomed.y
  );
};

const emitRanges = (): void => {
  // Emit our current ranges, if they have changed since we last emitted them.

  rangesUpdatePending = false;
  rangesFrameId = undefined;

  if (isUnmounted) {
    return;
  }

  const ranges = currentRanges();

  if (!ranges || sameRanges(ranges, lastRanges)) {
    return;
  }

  lastRanges = ranges;
  lastRangesFrameTime = frameTime();

  emit('rangesUpdated', ranges);
};

const updateRangesAsync = (): void => {
  // Emit our current ranges in a microtask or, if we have already emitted them in the current frame, in the next frame,
  // coalescing multiple requests into a single one.

  if (rangesUpdatePending) {
    return;
  }

  rangesUpdatePending = true;

  queueMicrotask(() => {
    if (frameTime() === lastRangesFrameTime) {
      rangesFrameId = common.requestFrame(emitRanges);
    } else {
      emitRanges();
    }
  });
};

// Logarithmic axis toggling (see menuItems).

const toggleLogAxis = (axisKey: AxisKey): void => {
  // Toggle whether the given axis is logarithmic, keeping its zoom range, if any and if possible (i.e. unless it has a
  // non-positive end and the axis becomes logarithmic, in which case the axis gets autoranged), and have the plots with
  // which the axis is synchronised, if any, do the same with it.
  // Note: the ranges of a logarithmic axis are the decimal logarithm of its actual ranges (see plotValue()), hence we
  //       convert its zoom range.

  finishRangeAnimation();

  const log = !logAxes.value[axisKey];
  const zoomRange = zoomRanges[axisKey];
  const actualZoomRange: Range | undefined = zoomRange && [
    actualValue(axisKey, zoomRange[0]),
    actualValue(axisKey, zoomRange[1])
  ];
  let newZoomRange: Range | undefined;

  if (actualZoomRange) {
    const toPlotValue = (value: number): number => (log ? Math.log10(value) : value);

    newZoomRange = [toPlotValue(actualZoomRange[0]), toPlotValue(actualZoomRange[1])];

    if (!Number.isFinite(newZoomRange[0]) || !Number.isFinite(newZoomRange[1]) || newZoomRange[0] >= newZoomRange[1]) {
      newZoomRange = undefined;
    }
  }

  axisSyncers[axisKey].setLog({ zoomRange: newZoomRange, log });

  setLogAxis(axisKey, log, newZoomRange);
};

const setLogAxis = (axisKey: AxisKey, log: boolean, zoomRange: Range | undefined): void => {
  // Make the given axis logarithmic (or not) with the given zoom range, if any (which is in the new scale of the axis),
  // and replot our data (see plotData()).
  // Note #1: we forget the last autorange of the axis since it is in the old scale of the axis.
  // Note #2: we drop the axis from our pending wheel zoom, if any, since it comes from wheel events that happened
  //          before the axis changed scale, so it would otherwise get applied after it (e.g. if the user makes the axis
  //          logarithmic right after using the mouse wheel, see dropPendingWheelZoom()).

  finishRangeAnimation();
  dropPendingWheelZoom([axisKey]);

  logAxes.value = { ...logAxes.value, [axisKey]: log };

  if (zoomRange) {
    zoomRanges[axisKey] = zoomRange;
  } else {
    delete zoomRanges[axisKey];
  }

  delete lastAutoRanges[axisKey];

  updatePlot();
};

// Axis synchronisation, i.e. the plots in the synchronisation group of an axis, if any, share the range and the scale
// of that axis (see AxisSyncer), so whenever one of them zooms, pans, resets the zoom of that axis, or toggles whether
// it is logarithmic, the others do the same, and while that axis is not zoomed, they all autorange it to the union of
// their natural ranges (see naturalRange()). The plots in our X axis synchronisation group also share where they are
// hovered (see Note #2 of the hover functionality section).
// Note #1: a change that comes from another plot doesn't get shared again (i.e. we don't use zoomTo(), resetZoom(), nor
//          toggleLogAxis() to apply it), so that it doesn't echo back and forth.
// Note #2: the natural range of a group may change because of another plot (e.g. its data got updated), in which case
//          we autorange our axis again (or update the target of its animation), if needed. We do so in a microtask
//          since we may be told about it while the other plot is being drawn, but still before the browser gets to
//          paint us, so that we don't lag behind it.

const naturalRangeUpdatesPending: Record<AxisKey, boolean> = { x: false, y: false };

const applyGroupZoom = (axisKey: AxisKey, zoomRange: Range | undefined, duration: number): void => {
  // Zoom the given axis into the given range (or reset its zoom, if undefined), animating it over the given duration.

  if (zoomRange) {
    zoomRanges = { ...zoomRanges, [axisKey]: zoomRange };
  } else {
    delete zoomRanges[axisKey];
  }

  animateScales({ [axisKey]: zoomRange ?? null }, duration);
};

const updateNaturalRangeAsync = (axisKey: AxisKey): void => {
  // Autorange the given axis again (or update the target of its animation), if it is not zoomed and if the natural
  // range of its group has changed, coalescing multiple requests into a single microtask.

  if (naturalRangeUpdatesPending[axisKey]) {
    return;
  }

  naturalRangeUpdatesPending[axisKey] = true;

  queueMicrotask(() => {
    naturalRangeUpdatesPending[axisKey] = false;

    const u = plot;

    if (!u || isUnmounted) {
      return;
    }

    // If we are animating our axis to its natural range, then update the target of our animation.

    if (rangeAnimation?.final[axisKey] === null) {
      rangeAnimation.to[axisKey] = naturalRange(u, axisKey);

      return;
    }

    // Autorange our axis again if it is not zoomed (nor animated) and if its natural range has changed.

    if (zoomRanges[axisKey] || animatedRanges[axisKey]) {
      return;
    }

    const range = currentRange(axisKey);
    const newRange = naturalRange(u, axisKey);

    if (!range || range[0] !== newRange[0] || range[1] !== newRange[1]) {
      setScales({ [axisKey]: null });
    }
  });
};

const onGroupHover = (hover: SyncHover | undefined): void => {
  // Another plot of our X axis synchronisation group is hovered at the given place (or is not hovered anymore), so show
  // our hover guide and tooltip there too (or hide them, see updateHover()).
  // Note: we update our hover straight away rather than in the next frame (see queueHoverUpdate()), so that our hover
  //       tooltip doesn't lag behind that of the hovered plot.

  groupHover = hover;

  if (!isUnmounted) {
    updateHover();
  }
};

const axisSyncer = (axisKey: AxisKey): AxisSyncer => {
  // Return a syncer for the given axis, which applies the changes that come from the other plots in its group.

  return new AxisSyncer(axisKey, {
    onZoom: (zoomRange: Range | undefined, duration: number) => {
      if (!isUnmounted) {
        // Note: another plot is resetting the zoom of our axis, if no zoom range is given, so we drop our axis from our
        //       pending wheel zoom, if any (see dropPendingWheelZoom()). We don't do this in applyGroupZoom() since it
        //       is also used to adopt the state of a group that we join (see joinAxisSyncGroup()), in which case the
        //       user hasn't reset anything.

        if (!zoomRange) {
          dropPendingWheelZoom([axisKey]);
        }

        applyGroupZoom(axisKey, zoomRange, duration);
      }
    },
    onLog: (state: SyncAxisState) => {
      if (!isUnmounted) {
        setLogAxis(axisKey, state.log, state.zoomRange);
      }
    },
    onNaturalRangeChanged: () => {
      if (!isUnmounted) {
        updateNaturalRangeAsync(axisKey);
      }
    },
    onHover: axisKey === 'x' ? onGroupHover : undefined,
    onHoverTooltip:
      axisKey === 'x'
        ? (shown: boolean) => {
            if (!isUnmounted) {
              hoverTooltipSynced.value = shown;
            }
          }
        : undefined,
    onLegendPosition:
      axisKey === 'x'
        ? (position: PlotLegendPosition) => {
            // Our legend position only comes from our group if it changes, so that our legend stays where we put it if
            // another plot of our group picks the same position (e.g. using its context menu), see Note #3 of
            // currentLegendPosition.

            if (!isUnmounted && position !== currentLegendPosition.value) {
              legendPositionSetting.value = position;
              legendPositionFromGroup = true;
            }
          }
        : undefined
  });
};

const axisSyncers: Record<AxisKey, AxisSyncer> = {
  x: axisSyncer('x'),
  y: axisSyncer('y')
};

const joinAxisSyncGroup = (axisKey: AxisKey, group: PlotGroup | undefined): void => {
  // Leave the current synchronisation group of the given axis, if any, and join the given one, if any, adopting the
  // state of its axis if it already has some plots (or giving it ours otherwise).
  // Note: whether we share our legend position with our new X axis synchronisation group is set beforehand, since our
  //       syncLegendPosition prop may have changed at the same time as our xAxisSync prop (see shareLegendPosition()).

  if (axisKey === 'x') {
    setLegendPositionShared(props.syncLegendPosition);
  }

  const groupState = axisSyncers[axisKey].setGroup(group, {
    zoomRange: zoomRanges[axisKey],
    log: logAxes.value[axisKey]
  });

  if (groupState) {
    if (groupState.log !== logAxes.value[axisKey]) {
      setLogAxis(axisKey, groupState.log, groupState.zoomRange);
    } else {
      applyGroupZoom(axisKey, groupState.zoomRange, 0);
    }
  }

  // Adopt whether the plots of our new X axis synchronisation group show their hover tooltip when another plot of our
  // group is hovered, so that we behave like the other plots of our group (even if our parent set our syncHoverTooltip
  // prop when we got created, see Note #7 of hoverTooltipSynced), unless that prop changed at the same time as our
  // xAxisSync prop, in which case we give our group ours, if it doesn't already have it (see Note #4 of
  // hoverTooltipSynced). If we are the first plot of our new group or if we are not in a group anymore, then keep our
  // setting, i.e. that of our previous group, if any (see Note #5 of hoverTooltipSynced).

  if (axisKey === 'x') {
    xAxisSyncGroup = group;

    if (hoverTooltipPropPending) {
      hoverTooltipPropPending = false;

      if (axisSyncers.x.groupHoverTooltip(hoverTooltipSynced.value) !== hoverTooltipSynced.value) {
        axisSyncers.x.setHoverTooltip(hoverTooltipSynced.value);
      }
    } else {
      hoverTooltipSynced.value = axisSyncers.x.groupHoverTooltip(hoverTooltipSynced.value);
    }
  }

  // Similarly, adopt where the plots of our new X axis synchronisation group have their legend, if we share it with
  // them (see shareLegendPosition()).

  if (axisKey === 'x') {
    shareLegendPosition();
  }

  // Tell the other plots of our new X axis synchronisation group where we are hovered, if anywhere, or show where
  // another plot of our new group is hovered, if anywhere, or forget where another plot of our previous group was
  // hovered, if anywhere.
  // Note #1: we must tell the other plots of our new group where we are hovered since our hover hasn't changed, i.e. we
  //          wouldn't otherwise tell them (see the watcher of our hover below).
  // Note #2: we do this once we have adopted the state of our new group, so that our hover guide and tooltip are shown
  //          using its range and scale.

  if (axisKey === 'x') {
    if (hover.value?.local) {
      axisSyncers.x.setHover({ x: hover.value.xValue, yFraction: hover.value.yFraction });
    }

    const newGroupHover = axisSyncers.x.groupHover();

    if (newGroupHover || groupHover) {
      groupHover = newGroupHover;

      updateHover();
    }
  }

  // Our natural range may have changed (e.g. it is now the union of the natural ranges of the plots in our new group,
  // or our own natural range if we are not in a group anymore).

  updateNaturalRangeAsync(axisKey);
};

// Pointer interaction (i.e. using a mouse, a pen, or a finger), like with Plotly:
//  - our plotting area ('nsew'): drag to zoom (along both axes or, for a mostly horizontal or vertical drag, along one
//    of them), Shift+drag to pan along both axes ('pan'), use the mouse wheel to zoom around the mouse pointer, and
//    double-click (or double-tap) to reset the zoom;
//  - the middle (80%) of our axes ('ew' and 'ns'): drag to pan along that axis;
//  - the ends (10%) of our axes ('w', 'e', 'n', and 's') and the bottom corners of our plotting area ('sw' and 'se'):
//    drag to move the corresponding end(s) of our axes, and click (or tap) one end of an axis to edit its value (see
//    openRangeEditor()); and
//  - our axes: use the mouse wheel to zoom along that axis, while double-clicking (or double-tapping) the middle of an
//    axis (or a corner) resets the zoom along the corresponding axes.
// Unlike with Plotly, a drag that is done using a finger can also become a pinch, i.e. a second finger can be used to
// zoom (by moving both fingers closer to or further from each other) and pan (by moving both fingers), along both axes
// or, if the drag started on an axis, along that axis only (see startPinch()). With a finger (or a pen), our plotting
// area behaves differently, so that a plot that fills most of the screen (or several stacked plots) doesn't stop the
// page from being scrolled:
//  - a swipe scrolls the page (see Note #4 below);
//  - a long press, i.e. holding still for a moment (see LongPress), followed by a drag zooms as with a mouse, while a
//    long press that is released without dragging shows our context menu (as it does on our axes and legend items, see
//    the long presses section below);
//  - a tap followed straight away by a drag moves our hover tooltip (see the scrubbing section below); and
//  - taps, double-taps, and pinches behave as described above.
// Note #1: unlike Plotly, we don't have top corners (i.e. 'nw' and 'ne') since they would be above our plotting area,
//          i.e. outside of our container since we don't have a top margin (and having one, just for them, would waste
//          some valuable vertical space, especially when we have several plots stacked on top of each other). So, they
//          wouldn't be reachable (as is the case with Plotly when it doesn't have a top margin either).
// Note #2: a drag (or a pinch) can be cancelled by pressing the Escape key or another mouse button (e.g. the right
//          one), by the browser taking over its pointer, or by our window losing the focus, in which case our ranges
//          are restored (if they were changed while dragging or pinching). A zoom can also be cancelled by dragging
//          back to where it started (like with Plotly), and so can a pan or a drag of an axis (or a corner), as well as
//          a pinch (by moving both fingers back to where nothing in our plotting area has moved by MIN_DRAG or more,
//          which only undoes our pinch, not the drag that it came from), which is how a finger can cancel them (see
//          isNearStart() and isPinchNearStart()).
// Note #3: we handle our drags using pointer events (so that they also work with a pen or a finger), but we don't
//          prevent the browser from emulating mouse events (i.e. "compatibility" mouse events), so that a tap still
//          gets uPlot to move its cursor (and therefore shows our hover tooltip, see updateHover()), and a double-tap
//          still gets turned into a double-click. However, we prevent the default behaviour of a press of the main
//          mouse button (see onPressMouseDown()), so that it doesn't move the keyboard focus or start selecting some
//          text, and we use it to know how many times our mouse button was clicked (see onDragMouseDown()) since a
//          pointer event doesn't tell us.
// Note #4: a finger (or a pen) doesn't get to scroll or zoom the page when it is used on our axes since they don't let
//          the browser handle touch gestures (see touch-action below). Our plotting area lets the browser scroll (but
//          not zoom) the page, in which case the browser takes over our pointer (see onDragPointerCancel()), but we
//          stop it from doing so if a second finger is used (to pinch) or once our pointer has been held long enough
//          (to zoom, see onPlotTouchMove()). If the page can't be scrolled, then the browser may not take over our
//          pointer, so we ignore its moves until it has been held long enough (see onDragMove()). However, a pen that
//          the browser doesn't turn into touch events can't scroll the page (see penPointer), so it zooms straight
//          away, as a mouse does (e.g. a graphics tablet).
// Note #5: with a coarse pointer, our axis (and corner) draggers can be touched up to TOUCH_TARGET_SIZE pixels away
//          from our plotting area (see their touch inset), without changing our layout, and the ends of our axes are at
//          least TOUCH_TARGET_SIZE pixels long (as long as there is room for them, see axisEndSize()).

type DragType = 'pan' | 'nsew' | 'ew' | 'w' | 'e' | 'ns' | 'n' | 's' | 'sw' | 'se';

interface Dragger {
  type: DragType;
  left: number;
  top: number;
  width: number;
  height: number;
  touchInset: string;
}

const draggers = vue.computed<Dragger[]>(() => {
  // Our axis (and corner) draggers, which are positioned around our plotting area.

  const rect = plotRect.value;

  if (!rect) {
    return [];
  }

  const { left, top, width, height } = rect;
  const right = left + width;
  const bottom = top + height;
  const xDraggerTop = bottom + AXIS_DRAGGER_OFFSET;
  const yDraggerLeft = left - AXIS_DRAGGER_OFFSET - DRAGGER_SIZE;
  const minEndSize = hasCoarsePointer.value ? TOUCH_TARGET_SIZE : 0;
  const xEndSize = axisEndSize(width, minEndSize);
  const yEndSize = axisEndSize(height, minEndSize);

  // Let our draggers be touched further away from our plotting area (see Note #5 above).

  const extension = `-${hasCoarsePointer.value ? TOUCH_TARGET_SIZE - DRAGGER_SIZE : 0}px`;
  const xTouchInset = `0 0 ${extension} 0`;
  const yTouchInset = `0 0 0 ${extension}`;

  return [
    {
      type: 'ew',
      left: left + xEndSize,
      top: xDraggerTop,
      width: width - 2 * xEndSize,
      height: DRAGGER_SIZE,
      touchInset: xTouchInset
    },
    { type: 'w', left, top: xDraggerTop, width: xEndSize, height: DRAGGER_SIZE, touchInset: xTouchInset },
    {
      type: 'e',
      left: right - xEndSize,
      top: xDraggerTop,
      width: xEndSize,
      height: DRAGGER_SIZE,
      touchInset: xTouchInset
    },
    {
      type: 'ns',
      left: yDraggerLeft,
      top: top + yEndSize,
      width: DRAGGER_SIZE,
      height: height - 2 * yEndSize,
      touchInset: yTouchInset
    },
    {
      type: 's',
      left: yDraggerLeft,
      top: bottom - yEndSize,
      width: DRAGGER_SIZE,
      height: yEndSize,
      touchInset: yTouchInset
    },
    { type: 'n', left: yDraggerLeft, top, width: DRAGGER_SIZE, height: yEndSize, touchInset: yTouchInset },
    {
      type: 'sw',
      left: left - DRAGGER_SIZE,
      top: bottom,
      width: DRAGGER_SIZE,
      height: DRAGGER_SIZE,
      touchInset: `0 0 ${extension} ${extension}`
    },
    {
      type: 'se',
      left: right,
      top: bottom,
      width: DRAGGER_SIZE,
      height: DRAGGER_SIZE,
      touchInset: `0 ${extension} ${extension} 0`
    }
  ];
});

const draggedAxes = (type: DragType): AxisKey[] => {
  // Return the axes that are affected by the given type of drag.

  const res: AxisKey[] = [];

  if (type === 'pan' || type === 'nsew' || /[ew]/.test(type)) {
    res.push('x');
  }

  if (type === 'pan' || type === 'nsew' || /[ns]/.test(type)) {
    res.push('y');
  }

  return res;
};

type ZoomMode = '' | 'x' | 'y' | 'xy';

interface ZoomBox {
  x: number;
  y: number;
  width: number;
  height: number;
  strokeWidth: number;
}

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface PinchPointer {
  startX: number;
  startY: number;
  x: number;
  y: number;
}

interface Pinch {
  pointers: Map<number, PinchPointer>;
  axisKeys: AxisKey[];
  xRange: Range;
  yRange: Range;
  zoomRanges: Partial<Record<AxisKey, Range>>;
}

interface PinchGeometry {
  factor: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
}

interface Drag {
  type: DragType;
  pointerId: number;
  pointerType: string;
  clickCount: number | undefined;
  pressTime: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  xRange: Range;
  yRange: Range;
  zoomMode: ZoomMode;
  zoomRanges: Partial<Record<AxisKey, Range>>;
  box: Box;
  pinch: Pinch | undefined;
  longPress: LongPress | undefined;
  canScrub: boolean;
  scrubbing: boolean;
}

interface WheelZoom {
  factors: Partial<Record<AxisKey, number>>; // The zoom factor of each axis that we are to zoom.
  axisKeys: AxisKey[]; // The axes of our last wheel event, so that we know whether to coalesce the next one with it.
  centreFractions: Record<AxisKey, number>;
}

const zoomBox = vue.shallowRef<ZoomBox | null>(null);
const dragCursor = vue.shallowRef<string | null>(null);

// Note: while dragging, we cover the whole window with an element that uses the cursor of our drag (see our template),
//       like Plotly does. This means that our cursor doesn't change while dragging (e.g. when moving over one of our
//       axis draggers or over another part of the window), which would otherwise give the impression that another
//       action could be started. We also prevent the page from scrolling if the mouse wheel is used over that element.

let drag: Drag | undefined;
let dragRafId: number | undefined;
let pendingWheelZoom: WheelZoom | undefined;
let wheelRafId: number | undefined;

const plotPosition = (
  event: MouseEvent,
  rect: PlotRect
): {
  x: number;
  y: number;
} => {
  // Return the position of the given mouse (or pointer) event relative to our plotting area.

  const mainDivRect = mainDivRef.value?.getBoundingClientRect();

  return {
    x: event.clientX - (mainDivRect?.left ?? 0) - rect.left,
    y: event.clientY - (mainDivRect?.top ?? 0) - rect.top
  };
};

const dZoom = (fraction: number): number => {
  // Like Plotly, return the (non-linear) scaling of a range when moving one of its ends by the given fraction of its
  // length.

  return 1 - (fraction >= 0 ? Math.min(fraction, 0.9) : 1 / (1 / Math.max(fraction, -0.3) + 3.222));
};

const applyDrag = (currentDrag: Drag): void => {
  // Make sure that our plot has been laid out and that we are not dragging our plotting area (see onDragMove()).

  const rect = plotRect.value;

  if (!rect || currentDrag.type === 'nsew') {
    return;
  }

  // Determine the new ranges of our axes based on how far we have dragged.

  const { type, dx, dy, xRange, yRange } = currentDrag;
  const ranges: Partial<Record<AxisKey, Range>> = {};

  const moveEnd = (range: Range, end: 0 | 1, distance: number, length: number): Range => {
    const otherEnd = end === 0 ? 1 : 0;
    const res: Range = [range[0], range[1]];

    res[end] = range[otherEnd] + (range[end] - range[otherEnd]) / dZoom(distance / length);

    return res;
  };

  // Move our axes or move one/both ends of our axes, depending on what we are dragging.

  if (type === 'pan' || type === 'ew') {
    const delta = (dx * (xRange[1] - xRange[0])) / rect.width;

    ranges.x = [xRange[0] - delta, xRange[1] - delta];
  }

  if (type === 'pan' || type === 'ns') {
    const delta = (dy * (yRange[1] - yRange[0])) / rect.height;

    ranges.y = [yRange[0] + delta, yRange[1] + delta];
  }

  if (type !== 'pan' && type !== 'ew' && type !== 'ns') {
    if (type.includes('w')) {
      ranges.x = moveEnd(xRange, 0, dx, rect.width);
    } else if (type.includes('e')) {
      ranges.x = moveEnd(xRange, 1, -dx, rect.width);
    }

    if (type.includes('n')) {
      ranges.y = moveEnd(yRange, 1, dy, rect.height);
    } else if (type.includes('s')) {
      ranges.y = moveEnd(yRange, 0, -dy, rect.height);
    }
  }

  // Zoom into the new ranges.

  zoomTo(ranges);
};

const onDragStart = (event: PointerEvent, type: DragType): void => {
  // Only start dragging with the main button of a pointer (e.g. not with the right mouse button) and with a primary
  // pointer (e.g. not with a second finger, which can only be used to pinch while dragging, see onDragPointerDown()).

  if (event.button !== 0 || !event.isPrimary) {
    return;
  }

  // Apply our pending wheel zoom, if any, so that it doesn't get applied while dragging (in which case our drag would
  // be based on ranges that are not the ones that are shown anymore).

  if (wheelRafId !== undefined) {
    common.cancelFrame(wheelRafId);

    wheelRafId = undefined;

    applyWheelZoom();
  }

  // Finish our zoom animation, if any, so that our drag is based on our final ranges.

  finishRangeAnimation();

  // Start dragging, but only if our plot has been laid out.

  const rect = plotRect.value;
  const xRange = currentRange('x');
  const yRange = currentRange('y');

  if (!rect || !xRange || !yRange) {
    return;
  }

  // Make sure that we are not already dragging.
  // Note: this shouldn't be the case since we ignore any press of another pointer while dragging (see
  //       onDragPointerDown()), but better be safe than sorry.

  stopDrag();

  // Keep track of what we are dragging, the pointer with which we are dragging, our starting (and current) position,
  // our current ranges, a copy of our zoom ranges (so that cancelDrag() can restore them), our zoom box, and whether
  // our finger (or pen) gets held long enough (see the long presses section below).
  // Note: we only know how many times a mouse (or a pen) has been clicked once its mouse press has been emulated (see
  //       onDragMouseDown()), while a press using a finger is considered as a single click (since its mouse press is
  //       only emulated once it has been released, if at all, i.e. after our drag is over).

  const position = plotPosition(event, rect);
  const { clientX, clientY } = event;

  drag = {
    type,
    pointerId: event.pointerId,
    pointerType: event.pointerType,
    clickCount: event.pointerType === 'touch' ? 1 : undefined,
    pressTime: event.timeStamp,
    startX: position.x,
    startY: position.y,
    x: position.x,
    y: position.y,
    dx: 0,
    dy: 0,
    xRange,
    yRange,
    zoomMode: '',
    zoomRanges: {
      ...zoomRanges
    },
    box: {
      left: 0,
      right: 0,
      top: 0,
      bottom: 0
    },
    pinch: undefined,
    longPress: isDirectPointer(event.pointerType)
      ? new LongPress(clientX, clientY, MIN_DRAG, () => {
          // Our finger (or pen) has been held long enough, so it zooms rather than scrubs our hover tooltip (see
          // Note #2 of the scrubbing section below).

          if (drag) {
            drag.canScrub = false;
          }

          onLongPress(event.pointerId, clientX, clientY);
        })
      : undefined,
    canScrub:
      type === 'nsew' &&
      isDirectPointer(event.pointerType) &&
      lastTap?.type === 'nsew' &&
      isDoubleTap(lastTap, {
        pressTime: event.timeStamp,
        releaseTime: event.timeStamp,
        x: position.x,
        y: position.y
      }),
    scrubbing: false
  };

  // Listen for pointer, mouse, keyboard, and touch events on the window, as well as for it losing focus, so that we can
  // continue to drag even if our pointer leaves our plotting area, start pinching, cancel our drag if needed, and stop
  // the browser from scrolling the page while pinching (see onPlotTouchMove()).

  window.addEventListener('pointerdown', onDragPointerDown, true);
  window.addEventListener('pointermove', onDragMove);
  window.addEventListener('pointerup', onDragEnd);
  window.addEventListener('pointercancel', onDragPointerCancel);
  window.addEventListener('mousedown', onDragMouseDown, true);
  window.addEventListener('keydown', onDragKeyDown, true);
  window.addEventListener('blur', cancelDrag);
  window.addEventListener('touchmove', onPlotTouchMove, { capture: true, passive: false });
};

const onDragMove = (event: PointerEvent): void => {
  // Make sure that we are dragging and that our plot has been laid out.

  const currentDrag = drag;
  const rect = plotRect.value;

  if (!currentDrag || !rect) {
    return;
  }

  // Let our pinch, if any, handle the move of one of its pointers.

  if (currentDrag.pinch) {
    movePinch(currentDrag.pinch, event, rect);

    return;
  }

  // Make sure that it is the pointer with which we are dragging that has moved.

  if (event.pointerId !== currentDrag.pointerId) {
    return;
  }

  // Determine (and keep track of) the position of our pointer relative to our plotting area.

  const position = plotPosition(event, rect);

  currentDrag.x = position.x;
  currentDrag.y = position.y;

  // Scrub our hover tooltip if our finger (or pen) can do so and has moved far enough (see the scrubbing section
  // below).

  if (currentDrag.canScrub) {
    if (
      !currentDrag.scrubbing &&
      Math.max(Math.abs(position.x - currentDrag.startX), Math.abs(position.y - currentDrag.startY)) >= MIN_DRAG
    ) {
      currentDrag.scrubbing = true;

      currentDrag.longPress?.cancel();

      longPressIndicator.value = null;
    }

    if (currentDrag.scrubbing) {
      scrub(position, rect);
    }

    return;
  }

  // A finger (or a pen) that moves too far before it has been held long enough can't become a long press anymore, and
  // until it has been held long enough, it doesn't zoom into our plotting area since it is there to scroll the page. A
  // pen that the browser doesn't turn into touch events can't scroll the page, though, so it zooms straight away, as a
  // mouse does (see Note #4 above).

  const longPress = currentDrag.longPress;

  if (longPress) {
    longPress.move(event.clientX, event.clientY);

    if (currentDrag.type === 'nsew' && !longPress.fired && (currentDrag.pointerType !== 'pen' || penTouchEvents)) {
      return;
    }
  }

  // Use the cursor of our drag while dragging (see dragCursor), but only once our mouse has moved far enough from where
  // our drag started.
  // Note: a click (or a double-click) often comes with a bit of mouse movement, in which case our mouse button would be
  //       released over the element that we use to cover the whole window. The click would then be dispatched to the
  //       nearest common ancestor of where our mouse button was pressed and released, i.e. not to us, so we wouldn't
  //       get it (e.g. we wouldn't reset our zoom when our plotting area gets double-clicked).

  if (
    !dragCursor.value &&
    Math.max(Math.abs(position.x - currentDrag.startX), Math.abs(position.y - currentDrag.startY)) >= MIN_DRAG
  ) {
    dragCursor.value =
      currentDrag.type === 'pan' ? 'move' : currentDrag.type === 'nsew' ? 'crosshair' : `${currentDrag.type}-resize`;
    longPressIndicator.value = null;
  }

  // If we are panning our plotting area or dragging an axis (or a corner), then pan/move our axes, coalescing our
  // pans/moves into one per frame, but only once our mouse has moved far enough from where our drag started (like
  // Plotly, which otherwise considers that we are clicking, see onDragEnd()).

  if (currentDrag.type !== 'nsew') {
    // Make sure that we have moved far enough from where our drag started.

    if (!dragCursor.value) {
      return;
    }

    // Keep track of how far we have dragged.

    currentDrag.dx = position.x - currentDrag.startX;
    currentDrag.dy = position.y - currentDrag.startY;

    if (dragRafId === undefined) {
      dragRafId = common.requestFrame(() => {
        dragRafId = undefined;

        if (drag) {
          applyDrag(drag);
        }
      });
    }

    return;
  }

  // We are dragging our plotting area, so determine the zoom mode based on how far we have dragged along each axis.

  const x0 = currentDrag.startX;
  const y0 = currentDrag.startY;
  const x1 = Math.max(0, Math.min(rect.width, position.x));
  const y1 = Math.max(0, Math.min(rect.height, position.y));
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const box = { left: Math.min(x0, x1), right: Math.max(x0, x1), top: Math.min(y0, y1), bottom: Math.max(y0, y1) };

  if (dy < Math.min(Math.max(0.6 * dx, MIN_DRAG), MIN_ZOOM)) {
    if (dx < MIN_DRAG) {
      currentDrag.zoomMode = '';
      box.right = box.left;
      box.top = box.bottom;
    } else {
      currentDrag.zoomMode = 'x';
      box.top = 0;
      box.bottom = rect.height;
    }
  } else if (dx < Math.min(0.6 * dy, MIN_ZOOM)) {
    currentDrag.zoomMode = 'y';
    box.left = 0;
    box.right = rect.width;
  } else {
    currentDrag.zoomMode = 'xy';
  }

  currentDrag.box = box;

  // Update our zoom box, which is shown on top of our plot (unless we haven't dragged far enough to zoom yet).
  // Note: like our grid and zero lines (see linesPath()), our zoom box is snapped to whole device pixels and its border
  //       is a whole number of device pixels wide (see lineWidth()), so that it is crisp whatever our pixel ratio (e.g.
  //       125%). Its border is also drawn inside our zoom box, which itself is kept within our plotting area.

  if (currentDrag.zoomMode) {
    const pxRatio = uPlot.pxRatio;
    const strokeWidth = lineWidth(pxRatio);
    const left = Math.round(box.left * pxRatio);
    const top = Math.round(box.top * pxRatio);
    const right = Math.min(Math.round(box.right * pxRatio), Math.round(rect.width * pxRatio));
    const bottom = Math.min(Math.round(box.bottom * pxRatio), Math.round(rect.height * pxRatio));

    zoomBox.value = {
      x: (left + 0.5 * strokeWidth) / pxRatio,
      y: (top + 0.5 * strokeWidth) / pxRatio,
      width: Math.max(0, right - left - strokeWidth) / pxRatio,
      height: Math.max(0, bottom - top - strokeWidth) / pxRatio,
      strokeWidth: strokeWidth / pxRatio
    };
  } else {
    zoomBox.value = null;
  }
};

const onDragEnd = (event: PointerEvent): void => {
  // Make sure that we are dragging.
  // Note: this should always be the case since we only listen to pointerup events while dragging (see onDragStart() and
  //       stopDrag()).

  const currentDrag = drag;

  if (!currentDrag) {
    return;
  }

  // Finish our pinch, if any, once one of its pointers has been released, making sure that our axes reflect where we
  // stopped pinching.
  // Note #1: we don't go back to dragging with the pointer that is still pressed, if any, since its drag would have to
  //          start from wherever it is now (rather than from where our original drag started), which could be
  //          confusing.
  // Note #2: we must finish our pinch even if our plot isn't laid out anymore (e.g. it was hidden while pinching),
  //          since our drag and its window listeners would otherwise stay alive. In that case, we can't tell where the
  //          released pointer is, so we keep our axes as they were last pinched.

  const pinch = currentDrag.pinch;

  if (pinch) {
    const pointer = pinch.pointers.get(event.pointerId);

    if (pointer) {
      const rect = plotRect.value;

      if (rect) {
        const position = plotPosition(event, rect);

        pointer.x = position.x;
        pointer.y = position.y;
      }

      if (rect && isPinchNearStart(pinch, rect)) {
        stopDrag();
        restoreRanges(pinch.zoomRanges);
      } else {
        applyPinch(pinch);
        stopDrag();
      }
    }

    return;
  }

  // Finish our drag, but only if it is the main button of the pointer with which we are dragging that has been
  // released.

  if (event.pointerId !== currentDrag.pointerId || event.button !== 0) {
    return;
  }

  // Stop dragging.
  // Note: we must keep track of whether we actually dragged (see onDragMove()) before stopping our drag since stopping
  //       it resets it.

  const dragged = !!dragCursor.value;
  const tapped = !!currentDrag.longPress?.pending;

  stopDrag();

  // Keep showing our hover tooltip where we stopped scrubbing, if we were (see the scrubbing section below).
  // Note: we update our hover tooltip straight away rather than in the next frame (see queueHoverUpdate()) since
  //       stopping our drag has just hidden it, so it would otherwise flicker.

  if (currentDrag.scrubbing) {
    lastTap = undefined;

    updateHover();

    return;
  }

  // Show our context menu if our finger (or pen) was held long enough without dragging (see the long presses section
  // below).

  if (currentDrag.longPress?.fired && !dragged) {
    requestContextMenu(event);

    return;
  }

  // Handle a double-tap ourselves, i.e. a tap that is close enough (in time and space) to a previous tap on the same
  // part of our plot (see the double-taps section below).

  if (tapped) {
    const tap: Tap = {
      pressTime: currentDrag.pressTime,
      releaseTime: event.timeStamp,
      x: currentDrag.startX,
      y: currentDrag.startY
    };
    const doubleTapped =
      handlesDoubleTaps(currentDrag.pointerType) && lastTap?.type === currentDrag.type && isDoubleTap(lastTap, tap);

    lastTap = doubleTapped ? undefined : { ...tap, type: currentDrag.type };

    if (doubleTapped) {
      onDoubleClick(currentDrag.type);

      return;
    }
  } else {
    lastTap = undefined;
  }

  // If we were dragging an axis (or a corner), then make sure that our axes reflect where we stopped dragging (or
  // restore them if we stopped dragging where we started, see Note #2 above) or, like Plotly, open our range editor if
  // we clicked one end of an axis (but not if it is the second click of a double-click, see onDoubleClick()).

  if (currentDrag.type !== 'nsew') {
    if (dragged) {
      const rect = plotRect.value;
      const position = rect ? plotPosition(event, rect) : { x: currentDrag.x, y: currentDrag.y };

      if (isNearStart(position.x, position.y, currentDrag.startX, currentDrag.startY)) {
        restoreRanges(currentDrag.zoomRanges);
      } else {
        applyDrag(currentDrag);
      }
    } else if (isAxisEnd(currentDrag.type) && (currentDrag.clickCount ?? 1) <= 1) {
      openRangeEditor(currentDrag.type);
    }

    return;
  }

  // We were dragging our plotting area, so make sure that we have a zoom box and that our plot has been laid out.

  const rect = plotRect.value;

  if (!currentDrag.zoomMode || !rect) {
    return;
  }

  // Determine the new ranges of our axes based on our zoom box.
  // Note: our zoom box is relative to what is currently shown, which may not be what was shown when we started dragging
  //       (e.g. if our data got updated while a simulation is running, in which case our axes may have been autoranged
  //       again), so we use our current ranges rather than the ones from when we started dragging.

  const { zoomMode, box } = currentDrag;
  const xRange = currentRange('x') ?? currentDrag.xRange;
  const yRange = currentRange('y') ?? currentDrag.yRange;
  const ranges: Partial<Record<AxisKey, Range>> = {};

  if (zoomMode === 'x' || zoomMode === 'xy') {
    ranges.x = [
      xRange[0] + ((xRange[1] - xRange[0]) * box.left) / rect.width,
      xRange[0] + ((xRange[1] - xRange[0]) * box.right) / rect.width
    ];
  }

  if (zoomMode === 'y' || zoomMode === 'xy') {
    ranges.y = [
      yRange[1] - ((yRange[1] - yRange[0]) * box.bottom) / rect.height,
      yRange[1] - ((yRange[1] - yRange[0]) * box.top) / rect.height
    ];
  }

  // Zoom into the given ranges (animating our zoom), but only if they are all valid (e.g. not if we zoomed in so much
  // that the two ends of a range are the same number).

  zoomTo(ranges, ZOOM_ANIMATION_DURATION);
};

const onDragKeyDown = (event: KeyboardEvent): void => {
  // Cancel our drag if the user presses the Escape key.
  // Note: we stop the propagation of the event, so that it doesn't also get handled by something else (e.g. a dialog
  //       that would get closed).

  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();

    cancelDrag();
  }
};

const onDragPointerDown = (event: PointerEvent): void => {
  // Make sure that it is another pointer than the one with which we are dragging that has been pressed.
  // Note: this should always be the case since we start listening to pointer presses once our pointer has been pressed
  //       (see onDragStart()), and a pointer can only be pressed again once it has been released (in which case our
  //       drag is over), but better be safe than sorry.

  const currentDrag = drag;

  if (!currentDrag || event.pointerId === currentDrag.pointerId) {
    return;
  }

  // Ignore the press of another pointer (so that it can't start another drag, e.g. of one of our axes while zooming
  // into our plotting area, or trigger anything else), unless we are dragging using a finger and it is a second finger,
  // in which case our drag becomes a pinch (see startPinch()).
  // Note: we listen to pointer presses in the capture phase (see onDragStart()), so we get them before anything else.
  //       We also prevent their default behaviour, so that their mouse presses don't get emulated (see Note #3 above).

  event.preventDefault();
  event.stopPropagation();

  if (event.pointerType === 'touch' && currentDrag.pointerType === 'touch' && !currentDrag.pinch) {
    startPinch(currentDrag, event);
  }
};

const onDragPointerCancel = (event: PointerEvent): void => {
  // Cancel our drag (or pinch) if the browser has taken over (one of) its pointer(s) (see Note #2 above).

  const currentDrag = drag;

  if (currentDrag && (event.pointerId === currentDrag.pointerId || currentDrag.pinch?.pointers.has(event.pointerId))) {
    cancelDrag();
  }
};

const onDragMouseDown = (event: MouseEvent): void => {
  // Keep track of how many times our mouse button has been clicked when its press (with which our drag started) gets
  // emulated (see Note #3 above), and prevent it from moving the keyboard focus or selecting some text (see
  // onPressMouseDown()). Ignore any other press of the main mouse button while dragging (e.g. using another pointing
  // device), so that it can't start another drag (e.g. of one of our axes while zooming into our plotting area).
  // Otherwise, cancel our drag if the user presses another mouse button (e.g. the right one), in which case we also
  // prevent the context menu that would normally be shown as a result of that mouse button being pressed (see
  // preventContextMenu()).
  // Note #1: we listen to mouse presses in the capture phase (see onDragStart()), so we get them before anything else.
  // Note #2: a context menu is shown either when the right mouse button is pressed (e.g. on macOS) or released (e.g. on
  //          Windows), so we prevent the next context menu from being shown, whenever that is. We also stop preventing
  //          it when another mouse button gets pressed (e.g. if the context menu event didn't get fired for some
  //          reason).
  // Note #3: pressing another mouse button while our main mouse button is pressed doesn't result in a pointer press
  //          (but in a pointer move), so we rely on its mouse press to cancel our drag.

  if (event.button === 0) {
    event.preventDefault();

    if (drag && drag.clickCount === undefined) {
      drag.clickCount = event.detail;
    } else {
      event.stopPropagation();
    }

    return;
  }

  event.preventDefault();
  event.stopPropagation();

  cancelDrag();

  window.addEventListener('contextmenu', preventContextMenu, true);
  window.addEventListener(
    'mousedown',
    () => {
      window.removeEventListener('contextmenu', preventContextMenu, true);
    },
    { capture: true, once: true }
  );
};

const onPressMouseDown = (event: MouseEvent): void => {
  // Prevent a press of the main mouse button on our plotting area or one of our axes (be it a real one or one that is
  // emulated, e.g. after a tap, see Note #3 above) from moving the keyboard focus (e.g. away from an input field that
  // is being edited) or from selecting some text.

  if (event.button === 0) {
    event.preventDefault();
  }
};

// Pinching, i.e. zooming (and panning) using two fingers, around the point between them (see the beginning of the
// pointer interaction section above).
// Note: we scale our ranges by how much closer to (or further from) each other our fingers have moved, and we pan them,
//       so that what was originally between our fingers remains between them.

const startPinch = (currentDrag: Drag, event: PointerEvent): void => {
  // Make sure that our plot has been laid out.

  const rect = plotRect.value;
  const xRange = currentRange('x');
  const yRange = currentRange('y');

  if (!rect || !xRange || !yRange) {
    return;
  }

  // Stop dragging and start pinching using the finger with which we were dragging (from where it currently is) and the
  // second finger, using our current ranges (which we may have changed while dragging, e.g. an axis).
  // Note: moving our fingers back to where our pinch started only undoes our pinch, so we keep track of the ranges that
  //       we have now (see onDragEnd()), while cancelling our pinch (e.g. using the Escape key) also undoes our drag,
  //       i.e. restores the ranges that we had when our drag started (see cancelDrag()).

  if (dragRafId !== undefined) {
    common.cancelFrame(dragRafId);

    dragRafId = undefined;
  }

  const position = plotPosition(event, rect);

  currentDrag.longPress?.cancel();

  currentDrag.canScrub = false;
  currentDrag.scrubbing = false;
  currentDrag.zoomMode = '';
  currentDrag.pinch = {
    pointers: new Map([
      [currentDrag.pointerId, { startX: currentDrag.x, startY: currentDrag.y, x: currentDrag.x, y: currentDrag.y }],
      [event.pointerId, { startX: position.x, startY: position.y, x: position.x, y: position.y }]
    ]),
    axisKeys: draggedAxes(currentDrag.type),
    xRange,
    yRange,
    zoomRanges: { ...zoomRanges }
  };

  zoomBox.value = null;
  dragCursor.value = null;
  longPressIndicator.value = null;
};

const movePinch = (pinch: Pinch, event: PointerEvent, rect: PlotRect): void => {
  // Make sure that it is one of our fingers that has moved.

  const pointer = pinch.pointers.get(event.pointerId);

  if (!pointer) {
    return;
  }

  // Keep track of where our finger is and pinch accordingly, coalescing our pinches into one per frame.

  const position = plotPosition(event, rect);

  pointer.x = position.x;
  pointer.y = position.y;

  if (dragRafId === undefined) {
    dragRafId = common.requestFrame(() => {
      dragRafId = undefined;

      if (drag?.pinch) {
        applyPinch(drag.pinch);
      }
    });
  }
};

const pinchGeometry = (pinch: Pinch): PinchGeometry | undefined => {
  // Make sure that we have two fingers that are far enough from each other for us to know how much closer to (or
  // further from) each other they have moved.

  const [pointer1, pointer2] = Array.from(pinch.pointers.values());

  if (!pointer1 || !pointer2) {
    return undefined;
  }

  const startDistance = Math.hypot(pointer2.startX - pointer1.startX, pointer2.startY - pointer1.startY);
  const distance = Math.hypot(pointer2.x - pointer1.x, pointer2.y - pointer1.y);

  if (startDistance < MIN_DRAG || distance < MIN_DRAG) {
    return undefined;
  }

  // Return by how much our ranges are to be scaled and where the point between our fingers started and now is.

  return {
    factor: startDistance / distance,
    startX: 0.5 * (pointer1.startX + pointer2.startX),
    startY: 0.5 * (pointer1.startY + pointer2.startY),
    x: 0.5 * (pointer1.x + pointer2.x),
    y: 0.5 * (pointer1.y + pointer2.y)
  };
};

const isPinchNearStart = (pinch: Pinch, rect: PlotRect): boolean => {
  // Return whether the given pinch is close enough to where it started for it to be cancelled (see Note #2 of the
  // pointer interaction section), i.e. whether nothing in our plotting area has moved by MIN_DRAG or more along the
  // axes that we are pinching.
  // Note: we can't check how far each finger has moved from where it started since a pinch scales our ranges by how
  //       much closer to (or further from) each other our fingers have moved. So, a few pixels per finger can be a big
  //       zoom when our fingers started close to each other.

  const geometry = pinchGeometry(pinch);

  if (!geometry) {
    return false;
  }

  return (
    (!pinch.axisKeys.includes('x') ||
      pinchShift(rect.width, geometry.startX, geometry.x, geometry.factor) < MIN_DRAG) &&
    (!pinch.axisKeys.includes('y') || pinchShift(rect.height, geometry.startY, geometry.y, geometry.factor) < MIN_DRAG)
  );
};

const applyPinch = (pinch: Pinch): void => {
  // Make sure that our plot has been laid out and that we know how to pinch.

  const rect = plotRect.value;
  const geometry = pinchGeometry(pinch);

  if (!rect || !geometry) {
    return;
  }

  // Determine the new ranges of our axes and zoom into them.

  const { factor, startX, startY, x, y } = geometry;
  const ranges: Partial<Record<AxisKey, Range>> = {};

  if (pinch.axisKeys.includes('x')) {
    ranges.x = pinchedRange(pinch.xRange, startX / rect.width, x / rect.width, factor);
  }

  if (pinch.axisKeys.includes('y')) {
    ranges.y = pinchedRange(
      pinch.yRange,
      (rect.height - startY) / rect.height,
      (rect.height - y) / rect.height,
      factor
    );
  }

  zoomTo(ranges);
};

// Double-taps, which we detect ourselves (see onDragEnd()) rather than rely on the browser turning them into double-
// clicks, since not all browsers do (e.g. Chrome's device toolbar in DevTools doesn't). So, we ignore the double-
// clicks that follow the press of a finger (or a pen), so that a double-tap doesn't also count as a double-click.
// Note #1: a double-tap must be done on the same part of our plot (e.g. the middle of the X axis), and a press that
//          moves or is held long enough (i.e. a swipe or a long press) can't be part of a double-tap.
// Note #2: a pen that the browser doesn't turn into touch events (e.g. Chrome on Windows) gets double-clicked by the
//          browser as a mouse does, i.e. using the double-click speed of the system, which may be slower than
//          DOUBLE_TAP_DELAY. So, we leave its double-clicks to the browser rather than detect its double-taps ourselves
//          (see handlesDoubleTaps()).

let lastTap: (Tap & { type: DragType }) | undefined;
let lastPointerType = '';

const handlesDoubleTaps = (pointerType: string): boolean => {
  // Return whether we detect the double-taps of the given type of pointer ourselves (see Note #2 above).

  return pointerType === 'touch' || (pointerType === 'pen' && penTouchEvents);
};

const onDoubleClickEvent = (type: DragType): void => {
  if (!handlesDoubleTaps(lastPointerType)) {
    onDoubleClick(type);
  }
};

const onDoubleClick = (type: DragType): void => {
  // Reset the zoom along the axes that correspond to what was double-clicked unless we are dragging (in which case only
  // our drag should have an effect).
  // Note: like Plotly, double-clicking one end of an axis does nothing.

  if (drag || isAxisEnd(type)) {
    return;
  }

  resetZoom(draggedAxes(type));
};

// Range editor, like Plotly's (see its dragbox.js and svgTextUtils.makeEditable()), i.e. a box that opens when one end
// of an axis is clicked and in which the value of that end can be edited, with Enter (or clicking elsewhere) applying
// the new value and Escape cancelling it.

type AxisEnd = 'w' | 'e' | 'n' | 's';

interface RangeEditor {
  axisKey: AxisKey;
  end: 0 | 1;
  text: string;
  left: number;
  top: number;
  transform: string | undefined;
}

const rangeEditor = vue.shallowRef<RangeEditor | null>(null);

const rangeEditorLabel = vue.computed<string | undefined>(() => {
  // Our range editor, as described to assistive technologies, i.e. the end of the range of an axis that it edits.

  const editor = rangeEditor.value;

  return editor ? `${editor.end ? 'Maximum' : 'Minimum'} of the ${editor.axisKey.toUpperCase()} axis` : undefined;
});

const isAxisEnd = (type: DragType): type is AxisEnd => {
  // Return whether the given drag type is one end of an axis.

  return type === 'w' || type === 'e' || type === 'n' || type === 's';
};

const rangeEndText = (range: Range, end: 0 | 1, logarithmic: boolean): string => {
  // Like Plotly (see its getEndText()), return the given (actual) end of the given (actual) range with four more
  // significant digits than needed to tell it apart from the other end of the range or, for a logarithmic axis, with
  // four significant digits (plus one for each power of ten by which the range is smaller than a power of ten) since
  // the ends of its range may be powers of ten apart (e.g. 0.001 and 100, in which case 0.001 would otherwise be shown
  // with only one significant digit).
  // Note: like Plotly (and d3-format, which it uses), we use toPrecision() with a precision between 1 and 21, and we
  //       return the value as is if we can't determine a precision (e.g. if it is zero).

  const value = range[end];
  const precision = logarithmic
    ? 4 + Math.max(0, -Math.floor(Math.log10(Math.abs(Math.log10(range[1] / range[0])))))
    : Math.floor(Math.log10(Math.abs(value))) - Math.floor(Math.log10(Math.abs(value - range[end === 0 ? 1 : 0]))) + 4;

  return Number.isFinite(precision) ? value.toPrecision(Math.min(Math.max(precision, 1), 21)) : String(value);
};

const rangeEndValue = (text: string): number | undefined => {
  // Like Plotly (see its cleanNumber()), return the value of the given text, ignoring some characters (e.g. leading and
  // trailing spaces, and thousands separators), if it is a valid number.

  const cleanText = text.replace(/^['"%,$#\s]+|[, ]|['"%,$#\s]+$/g, '');
  const value = Number(cleanText);

  return cleanText && Number.isFinite(value) ? value : undefined;
};

const openRangeEditor = (type: AxisEnd): void => {
  // Make sure that we have a dragger for the given axis end and a range for its axis.

  const dragger = draggers.value.find((someDragger: Dragger) => someDragger.type === type);
  const axisKey: AxisKey = type === 'w' || type === 'e' ? 'x' : 'y';
  const range = currentRange(axisKey);

  if (!dragger || !range) {
    return;
  }

  // Open our range editor, which, like Plotly's, is aligned with the right (left) edge of our X axis end dragger and
  // vertically centred on it, or with the top (bottom) edge of our Y axis end dragger and aligned with its left edge.

  const end = type === 'w' || type === 's' ? 0 : 1;

  rangeEditor.value = {
    axisKey,
    end,
    text: rangeEndText([actualValue(axisKey, range[0]), actualValue(axisKey, range[1])], end, logAxes.value[axisKey]),
    left: type === 'e' ? dragger.left + dragger.width : dragger.left,
    top:
      axisKey === 'x' ? dragger.top + 0.5 * dragger.height : type === 's' ? dragger.top + dragger.height : dragger.top,
    transform:
      type === 'e'
        ? 'translate(-100%, -50%)'
        : type === 'w'
          ? 'translateY(-50%)'
          : type === 's'
            ? 'translateY(-100%)'
            : undefined
  };

  // Select the text of our range editor once it has been rendered, and close it (applying its value) if a pointer is
  // pressed anywhere else.
  // Note #1: we listen to pointer presses (in the capture phase) rather than rely on our range editor losing focus
  //          since some of our pointer presses don't move the focus (see onPressMouseDown()).
  // Note #2: we listen to pointer presses rather than mouse presses since our range editor may have been opened using a
  //          tap, in which case a mouse press gets emulated once our range editor has been opened (see Note #3 of the
  //          pointer interaction section above), which would otherwise close it straight away.
  // Note #3: vue.nextTick() resolves in a microtask, i.e. while the user interaction that opened our range editor (if
  //          any) is still being handled, which iOS requires to show its virtual keyboard (see Note #2 of the context
  //          menu section above).

  void vue.nextTick().then(() => {
    const element = rangeEditorRef.value;

    if (element) {
      window.getSelection()?.selectAllChildren(element);

      element.focus();
    }
  });

  window.addEventListener('pointerdown', onRangeEditorPointerDown, true);
};

const closeRangeEditor = (apply: boolean): void => {
  // Close our range editor, if it is open, applying its value if requested, valid, and changed.
  // Note #1: unlike Plotly, we ignore a value that hasn't been changed since its text is rounded (see rangeEndText()),
  //          so applying it would slightly change our range (e.g. when clicking elsewhere without having typed anything
  //          or when double-clicking one end of an axis).
  // Note #2: unlike Plotly, which would reverse our axis, we ignore a new value that would result in a reversed (or
  //          empty) range (e.g. if the new value of the right end of our X axis is to the left of its left end, see
  //          zoomTo()).

  // Make sure that our range editor is open.

  const editor = rangeEditor.value;

  if (!editor) {
    return;
  }

  // Determine the text and value of our range editor, if it is valid.
  // Note: the value is an actual value, so we convert it to the value that we plot (see plotValue()), which may not be
  //       valid (e.g. a non-positive value for a logarithmic axis).

  // Note: if our range editor has the keyboard focus (e.g. it was closed using Enter or Escape, rather than by giving
  //       the keyboard focus to something else), then we give it to our plot (since our range editor is about to be
  //       removed and the keyboard focus would otherwise be lost), e.g. so that our range editor can be opened and
  //       closed using the keyboard (see menuItems).

  const text = rangeEditorRef.value?.textContent ?? '';
  const hadFocus = !!rangeEditorRef.value?.contains(document.activeElement);
  const actualRangeEndValue = rangeEndValue(text);
  const value = actualRangeEndValue === undefined ? undefined : plotValue(editor.axisKey, actualRangeEndValue);

  rangeEditor.value = null;

  window.removeEventListener('pointerdown', onRangeEditorPointerDown, true);

  if (hadFocus) {
    plotDivRef.value?.focus();
  }

  const range = currentRange(editor.axisKey);

  if (!apply || text === editor.text || value === undefined || !Number.isFinite(value) || !range) {
    return;
  }

  // Zoom into the new range, which is the same as the current one except for the end that was edited.

  const newRange: Range = [range[0], range[1]];

  newRange[editor.end] = value;

  zoomTo({ [editor.axisKey]: newRange }, ZOOM_ANIMATION_DURATION);
};

const onRangeEditorKeyDown = (event: KeyboardEvent): void => {
  // Apply the value of our range editor when Enter is pressed and cancel it when Escape is pressed.
  // Note: we stop the propagation of those keys so that they don't trigger anything else (e.g. closing a dialog).

  if (event.key === 'Enter' || event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();

    closeRangeEditor(event.key === 'Enter');
  }
};

const onRangeEditorPointerDown = (event: PointerEvent): void => {
  // Close our range editor (applying its value) if a pointer is pressed outside of it.

  if (!rangeEditorRef.value?.contains(event.target as Node)) {
    closeRangeEditor(true);
  }
};

const dropPendingWheelZoom = (axisKeys: AxisKey[]): void => {
  // Drop the given axes from our pending wheel zoom, if any, since we are resetting their zoom (be it ourselves or
  // because a plot with which they are synchronised is resetting it, see resetZoom() and axisSyncer()) or changing
  // their scale (see setLogAxis()), and our pending wheel zoom comes from wheel events that happened before that, so it
  // would otherwise get applied after it (e.g. if the user presses 0 right after using the mouse wheel). We only drop
  // the given axes, so that our pending wheel zoom still gets applied to the other axes, if any.

  if (!pendingWheelZoom) {
    return;
  }

  // Note: we keep the axes of our last wheel event, so that our next wheel event still gets coalesced with our pending
  //       wheel zoom (see onWheel()), in which case the given axes start again from a factor of one.

  const factors = { ...pendingWheelZoom.factors };

  for (const axisKey of axisKeys) {
    delete factors[axisKey];
  }

  if (Object.keys(factors).length) {
    pendingWheelZoom = { ...pendingWheelZoom, factors };

    return;
  }

  pendingWheelZoom = undefined;

  if (wheelRafId !== undefined) {
    common.cancelFrame(wheelRafId);

    wheelRafId = undefined;
  }
};

const applyWheelZoom = (): void => {
  // Apply our pending wheel zoom, if any.

  if (!pendingWheelZoom) {
    return;
  }

  const { factors, centreFractions } = pendingWheelZoom;

  pendingWheelZoom = undefined;

  zoomTo(scaledRanges(factors, centreFractions), WHEEL_ZOOM_ANIMATION_DURATION);
};

const onWheel = (event: WheelEvent, type: DragType): void => {
  // Like Plotly, don't zoom when the mouse wheel is used over a corner, in which case we let the browser scroll the
  // page. Neither do we zoom when the mouse wheel (or a trackpad) is used mostly horizontally (e.g. a horizontal swipe
  // on a trackpad, or Shift+wheel on Windows), since we only zoom using the vertical delta (i.e. a horizontal wheel
  // event would otherwise zoom by a factor of one, and therefore stop our axes from autoranging), in which case we let
  // the browser scroll the page horizontally.

  if (type === 'sw' || type === 'se' || Math.abs(event.deltaX) > Math.abs(event.deltaY) || event.deltaY === 0) {
    return;
  }

  // Prevent the default behaviour of the mouse wheel, which is to scroll the page.

  event.preventDefault();

  // Make sure that we have a plot, that it has been laid out, and that we are not dragging (in which case only our drag
  // should have an effect).

  const rect = plotRect.value;

  if (!plot || !rect || drag) {
    return;
  }

  // Determine the position of the mouse pointer relative to our plotting area and the zoom factor based on the wheel
  // delta.
  // Note: if the wheel events that we coalesce are for different axes (e.g. if the mouse pointer moved from our
  //       plotting area to one of our axes), then we only consider the axes of the last one.

  const position = plotPosition(event, rect);
  const wheelDelta = event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? event.deltaY : 40 * event.deltaY;
  const factor = Math.exp(Math.min(Math.max(wheelDelta, -20), 20) / 200);
  const axisKeys = draggedAxes(type);

  const previousFactors =
    pendingWheelZoom && pendingWheelZoom.axisKeys.join() === axisKeys.join() ? pendingWheelZoom.factors : {};

  pendingWheelZoom = {
    factors: Object.fromEntries(
      axisKeys.map((axisKey: AxisKey) => [axisKey, (previousFactors[axisKey] ?? 1) * factor])
    ) as Partial<Record<AxisKey, number>>,
    axisKeys,
    centreFractions: {
      x: position.x / rect.width,
      y: (rect.height - position.y) / rect.height
    }
  };

  // If we already have a pending wheel zoom, then we don't need to schedule another one.

  if (wheelRafId !== undefined) {
    return;
  }

  // Schedule a wheel zoom to be applied on the next animation frame.

  wheelRafId = common.requestFrame(() => {
    wheelRafId = undefined;

    applyWheelZoom();
  });
};

const stopDrag = (): void => {
  // Stop dragging (or pinching), if we are.

  window.removeEventListener('pointerdown', onDragPointerDown, true);
  window.removeEventListener('pointermove', onDragMove);
  window.removeEventListener('pointerup', onDragEnd);
  window.removeEventListener('pointercancel', onDragPointerCancel);
  window.removeEventListener('mousedown', onDragMouseDown, true);
  window.removeEventListener('keydown', onDragKeyDown, true);
  window.removeEventListener('blur', cancelDrag);
  window.removeEventListener('touchmove', onPlotTouchMove, true);

  if (dragRafId !== undefined) {
    common.cancelFrame(dragRafId);

    dragRafId = undefined;
  }

  drag?.longPress?.cancel();

  drag = undefined;
  hover.value = null;
  dragCursor.value = null;
  zoomBox.value = null;
  longPressIndicator.value = null;
};

const cancelDrag = (): void => {
  // Cancel our drag (or pinch), if any, restoring our ranges if we were dragging an axis (or a corner) or pinching
  // since our ranges get updated while dragging an axis (or a corner) or pinching, unlike while dragging our plotting
  // area.

  const currentDrag = drag;

  stopDrag();

  if (currentDrag && (currentDrag.type !== 'nsew' || currentDrag.pinch)) {
    restoreRanges(currentDrag.zoomRanges);
  }
};

const restoreRanges = (ranges: Partial<Record<AxisKey, Range>>): void => {
  // Restore the given ranges, i.e. those that we had when a drag (or a pinch, see startPinch()) started, and have the
  // plots with which our axes are synchronised, if any, do the same with those that have changed.

  const changedAxisKeys = (['x', 'y'] as AxisKey[]).filter(
    (axisKey: AxisKey) => !sameRange(zoomRanges[axisKey], ranges[axisKey])
  );

  zoomRanges = { ...ranges };

  setScales({ x: zoomRanges.x ?? null, y: zoomRanges.y ?? null });

  for (const axisKey of changedAxisKeys) {
    axisSyncers[axisKey].setZoom(zoomRanges[axisKey], 0);
  }
};

const isNearStart = (x: number, y: number, startX: number, startY: number): boolean => {
  // Return whether the given position is close enough to where it started for a drag that stops there to be cancelled
  // (see Note #2 of the pointer interaction section) or for a long press of a legend item not to be cancelled (see
  // onLegendPressMove()), i.e. as close as a click must be (see MIN_DRAG).

  return Math.max(Math.abs(x - startX), Math.abs(y - startY)) < MIN_DRAG;
};

const preventContextMenu = (event: MouseEvent): void => {
  // Prevent a context menu from being shown (see onDragMouseDown()).

  event.preventDefault();
  event.stopPropagation();

  window.removeEventListener('contextmenu', preventContextMenu, true);
};

const onPlotTouchMove = (event: TouchEvent): void => {
  // Stop the browser from scrolling the page if a second finger is used on our plotting area (to pinch), if our finger
  // has been held long enough (to zoom, see Note #4 of the pointer interaction section), or if it can scrub our hover
  // tooltip (see the scrubbing section below).
  // Note #1: a touch move can't be cancelled once the browser has started scrolling the page, in which case our drag
  //          has already been cancelled (see onDragPointerCancel()).
  // Note #2: a touch move goes to where its finger started, so we also listen to touch moves on the window while
  //          dragging (see onDragStart()). Otherwise, the browser could scroll the page (and therefore cancel our
  //          pinch) using a second finger that started elsewhere (e.g. on our legend or below our plot).

  if (event.cancelable && (event.touches.length > 1 || drag?.longPress?.fired || drag?.canScrub)) {
    event.preventDefault();
  }
};

// Scrubbing, i.e. moving our hover tooltip using a finger (or a pen), since it can't hover our plotting area. A tap
// followed straight away (see isDoubleTap()) by a drag on our plotting area scrubs our hover tooltip (rather than
// scrolls the page or zooms), which then remains shown where our drag stopped, as it does after a tap.
// Note #1: our hover tooltip follows uPlot's cursor (see updateHover()), so we move it to where our finger is (within
//          our plotting area, so that our hover tooltip doesn't disappear if our finger goes beyond it).
// Note #2: a finger (or a pen) that is held long enough before it moves doesn't scrub our hover tooltip, so that it can
//          still zoom (or show our context menu) as after any long press (see the long presses section below).

const scrub = (position: { x: number; y: number }, rect: PlotRect): void => {
  plot?.setCursor({
    left: Math.min(Math.max(position.x, 0), rect.width),
    top: Math.min(Math.max(position.y, 0), rect.height)
  });
};

// Long presses, i.e. holding a finger (or a pen) still for a moment (see LongPress), which, once released, show our
// context menu on our plotting area, axes, and legend items, as a right-click does with a mouse.
// Note #1: we detect long presses ourselves since iOS doesn't request a context menu on a long press, and Android does
//          it before the finger is released, which wouldn't let a long press on our plotting area be followed by a drag
//          (see the pointer interaction section above). So, we ignore the context menus that the browser requests while
//          we are tracking a long press (see onContextMenu()), as well as the one that it may request once our long
//          press has been released (e.g. with a pen on Windows, see onLongPress()).
// Note #2: we show where our long press is once our finger (or pen) has been held long enough, since nothing else tells
//          that it can now be released (to show our context menu) or dragged (to zoom).
// Note #3: once released, a long press must not also be considered as a tap (e.g. toggling the visibility of a trace or
//          showing our hover tooltip), so we prevent our touch end from emulating mouse events (including a click), and
//          we swallow the click that may follow the release of a pen. We do the same for the second tap of a double-tap
//          on a legend item (see onLegendPressEnd()).
// Note #4: the browser sends the events that follow the release of a pointer (e.g. a click) straight after it, so we
//          only swallow a click and ignore a context menu up to RELEASE_EVENTS_DELAY milliseconds after the release of
//          our long press (see followsRelease()). Otherwise, if the browser doesn't send them (e.g. a touch end that we
//          prevent isn't followed by a click, and iOS never requests a context menu), the next ones would get swallowed
//          or ignored (e.g. a context menu requested using the keyboard or an assistive technology). Similarly, a
//          context menu requested using a mouse while our long press is held mustn't get ignored.

const RELEASE_EVENTS_DELAY = 300; // Maximum time (in milliseconds) between the release of a pointer and its events.

const longPressIndicator = vue.shallowRef<{ left: number; top: number } | null>(null);
let swallowClick = false;
let ignoreNextContextMenu = false;
let heldLongPressPointerId: number | undefined;
let releaseTime = Number.NEGATIVE_INFINITY;

const onLongPress = (pointerId: number, clientX: number, clientY: number): void => {
  // Our finger (or pen) has been held long enough, so show where it is (relative to our panel).

  const mainDivRect = mainDivRef.value?.getBoundingClientRect();

  longPressIndicator.value = {
    left: clientX - (mainDivRect?.left ?? 0),
    top: clientY - (mainDivRect?.top ?? 0)
  };

  // Swallow the click and ignore the context menu that may follow the release of our finger (or pen), whether or not it
  // then shows our context menu (e.g. not if it has been dragged or backed out of), since the browser may still emulate
  // a right-click once a pointer that was held has been released (e.g. with a pen on Windows). So, keep track of when
  // our finger (or pen) gets released (see Note #4 above).
  // Note: we can't use swallowClick to ignore that context menu since it gets reset by the click that may follow the
  //       release of a pen (see onPanelClick()).

  swallowClick = true;
  ignoreNextContextMenu = true;
  heldLongPressPointerId = pointerId;

  window.addEventListener('pointerup', onLongPressRelease, true);
  window.addEventListener('pointercancel', onLongPressRelease, true);
  window.addEventListener('pointerout', onLongPressRelease, true);
};

const onLongPressRelease = (event: PointerEvent): void => {
  // Our finger (or pen) has been released or, if it has left the window, it may be released without us knowing, so
  // consider that it has been released then.

  if (event.pointerId !== heldLongPressPointerId || (event.type === 'pointerout' && event.relatedTarget)) {
    return;
  }

  stopTrackingLongPressRelease();

  releaseTime = event.timeStamp;
};

const stopTrackingLongPressRelease = (): void => {
  window.removeEventListener('pointerup', onLongPressRelease, true);
  window.removeEventListener('pointercancel', onLongPressRelease, true);
  window.removeEventListener('pointerout', onLongPressRelease, true);

  heldLongPressPointerId = undefined;
};

const followsRelease = (event: Event): boolean => {
  // Return whether the given event may follow the release of our long press, or of the second tap of a double-tap on a
  // legend item (see Note #4 above).

  return event.timeStamp - releaseTime <= RELEASE_EVENTS_DELAY;
};

// Whether a pen is used on our plotting area and the browser doesn't turn it into touch events (e.g. Chrome on
// Windows), in which case we couldn't stop the browser from scrolling the page once our pen has been held long enough
// (to zoom) or can scrub our hover tooltip (see onPlotTouchMove()). So, our plotting area then doesn't let the browser
// handle the gestures of our pen (see touch-action below), unless we know that the browser turns pens into touch events
// (e.g. Safari on iPadOS), in which case our pen can also be used to scroll the page.
// Note: the browser decides how to handle a gesture when it starts, so we use the type of the pointer that hovers our
//       panel, which is what a pen usually does before it touches our plotting area. If it doesn't, then only its
//       subsequent gestures are handled by us. Similarly, a finger can't hover our panel, so we stop considering that a
//       pen is used once it has left our panel (or has been lifted out of its hover range), since the next gesture may
//       otherwise be that of a finger, which wouldn't then be able to scroll the page (see onPanelPointerLeave()).

const penPointer = vue.shallowRef(false);
let penTouchEvents = false;

// Whether a pen hovers our panel, i.e. moves over it without touching it, in which case it behaves like a mouse rather
// than like a finger (e.g. our hover follows it, see updateHoverLayout()), until it touches our panel or leaves it (or
// gets lifted out of its hover range).
// Note #1: a hover shown using a pen that touched us (e.g. to scrub our hover tooltip) is meant to remain where it was
//          in our plotting area (see Note #4 of hoverLayoutWindow), even once our pen has been lifted, until uPlot's
//          cursor follows our pen, i.e. until our pen hovers our plotting area. So, our pen is only considered to hover
//          our panel from then on, and not as soon as it moves over our panel without touching it (e.g. over one of our
//          axes, where it may have been lifted after having scrubbed our hover tooltip beyond our plotting area).
// Note #2: a pen touches us with its tip or its eraser (see PEN_CONTACT_BUTTONS), whereas a pen that hovers us may have
//          its barrel button held, in which case its buttons aren't 0 (e.g. 2 rather than 0), so we only check whether
//          its tip or its eraser is in contact to decide whether it hovers us (see onPanelPointerMove()).

const PEN_CONTACT_BUTTONS = 1 | 32; // Buttons of a pen whose tip (1) or eraser (32) is in contact (see Note #2 above).

let penHovering = false;

// Where, in client coordinates, the mouse pointer (or the pen) last was, as told by its pointer events rather than as
// derived from uPlot's cursor (see Note #8 of hoverLayoutWindow). A finger can't hover us, so we ignore its events.

let pointerClient: { x: number; y: number } | undefined;

const trackPointerClient = (event: PointerEvent): void => {
  if (event.pointerType !== 'touch') {
    pointerClient = { x: event.clientX, y: event.clientY };
  }
};

const trackPointerType = (pointerType: string, hovering = false): void => {
  lastPointerType = pointerType;
  penPointer.value = pointerType === 'pen' && !penTouchEvents;
  penHovering = pointerType === 'pen' && hovering;
};

const onPanelPointerDown = (event: PointerEvent): void => {
  // A new press can't be the end of a previous long press. Also keep track of the type of its pointer (see the
  // double-taps section above).

  swallowClick = false;
  ignoreNextContextMenu = false;

  trackPointerType(event.pointerType);
  trackPointerClient(event);
};

const onPanelPointerMove = (event: PointerEvent): void => {
  // Keep track of the type of the pointer that is moving over our panel since it may not be the one that was last
  // pressed, e.g. a mouse that hovers our plot after it was tapped, in which case our hover tooltip should be shown to
  // the right of the mouse pointer rather than above it (see updateHover()), or a pen that is about to touch our
  // plotting area (see penPointer) or that hovers our panel (see penHovering).
  // Note: this doesn't affect our double-taps (see the double-taps section above) since the mouse events that the
  //       browser emulates after a tap aren't pointer events.

  trackPointerType(
    event.pointerType,
    (event.buttons & PEN_CONTACT_BUTTONS) === 0 && (penHovering || !!plot?.over.contains(event.target as Node))
  );
  trackPointerClient(event);
};

const onPanelPointerLeave = (event: PointerEvent): void => {
  // A pen that has left our panel (or has been lifted out of its hover range) isn't about to touch our plotting area
  // anymore, so let the browser handle the gestures of a finger again (see penPointer), and it doesn't hover our panel
  // anymore (see penHovering).

  if (event.pointerType === 'pen') {
    penPointer.value = false;
    penHovering = false;
  }
};

const onPanelTouchStart = (): void => {
  // A touch start that follows the press of a pen (see onPanelPointerDown()) means that the browser turns pens into
  // touch events, so we can stop it from scrolling the page when needed (see onPlotTouchMove()).

  if (lastPointerType === 'pen') {
    penTouchEvents = true;
    penPointer.value = false;
  }
};

const onPanelTouchEnd = (event: TouchEvent): void => {
  if (swallowClick && event.cancelable && followsRelease(event)) {
    event.preventDefault();
  }
};

const onPanelClick = (event: MouseEvent): void => {
  // Note: a click that is generated using the keyboard has no detail, so it can't follow a long press.

  if (swallowClick && event.detail > 0 && followsRelease(event)) {
    event.preventDefault();
    event.stopPropagation();
  }

  swallowClick = false;
};

// Keyboard interaction, i.e. once our plot has the keyboard focus (see our template):
//  - + (or =) and − (or _): zoom in and out, around the middle of our plotting area;
//  - 0: reset the zoom;
//  - the arrow keys: pan along the corresponding axis; and
//  - Shift+F10 (or the context menu key): show our context menu (see showContextMenuUsingKeyboard()).
// Note: we leave a key alone if it is used with Ctrl, Cmd, or Alt (e.g. Ctrl+− to zoom out the whole page), and we
//       ignore our keys while dragging (in which case only our drag should have an effect, see onDragKeyDown()).

const KEYBOARD_PAN_FRACTION = 0.1; // Fraction of the length of an axis by which it gets panned using an arrow key.

const plotDescriptionId = `plot-description-${vue.useId()}`;
const legendDescriptionId = `legend-description-${vue.useId()}`;

const plainText = (html: string | undefined): string => {
  // Return the text of the given HTML, as shown on screen (e.g. "<i>I<sub>K,r</sub></i>" becomes "IK,r").
  // Note #1: we sanitise our HTML first, like when we show it, so that we don't return some text that is never shown
  //          (e.g. that of a script), be it to assistive technologies (see plotLabel), in a tooltip (see
  //          onLegendPointerEnter()), or in a CSV file (see exportToCsv()).
  // Note #2: we parse our HTML in a separate document, so that nothing in it gets loaded or run (e.g. an image).

  const sanitisedHtml = common.sanitiseHtml(html);

  return sanitisedHtml
    ? (new DOMParser().parseFromString(sanitisedHtml, 'text/html').body.textContent ?? '').trim()
    : '';
};

const axesLabel = (): string => {
  // Return our plot, as described by the titles of our axes, or an empty string if we don't have any.

  const xAxisTitle = plainText(props.data.xAxis?.title);
  const yAxisTitle = plainText(props.data.yAxis?.title);

  if (xAxisTitle && yAxisTitle) {
    return `Plot of ${yAxisTitle} against ${xAxisTitle}`;
  }

  if (yAxisTitle) {
    return `Plot of ${yAxisTitle}`;
  }

  return xAxisTitle ? `Plot against ${xAxisTitle}` : '';
};

const plotLabel = vue.computed<string>(() => {
  // Our plot, as described to assistive technologies, i.e. based on our plot title and the titles of our axes, if any.

  const title = plainText(props.data.title);
  const axes = axesLabel();

  if (title) {
    return axes ? `${title} (${axes})` : title;
  }

  return axes || 'Plot';
});

const panBy = (axisKey: AxisKey, direction: 1 | -1): void => {
  // Pan the given axis in the given direction by a fraction of its length, from the range that it will have once we are
  // done animating it (so that panning several times in a row, e.g. by keeping an arrow key pressed, is not affected by
  // our animation, see zoomBy()).

  const range = targetRange(axisKey);

  if (!range) {
    return;
  }

  const delta = direction * KEYBOARD_PAN_FRACTION * (range[1] - range[0]);

  zoomTo({ [axisKey]: [range[0] + delta, range[1] + delta] }, WHEEL_ZOOM_ANIMATION_DURATION);
};

const onPlotKeyDown = (event: KeyboardEvent): void => {
  // Make sure that we are not dragging and that our plot has been laid out.

  if (drag || !plotRect.value) {
    return;
  }

  // Show our context menu.

  if (
    (event.key === 'F10' && event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) ||
    event.key === 'ContextMenu'
  ) {
    event.preventDefault();

    showContextMenuUsingKeyboard();

    return;
  }

  // Zoom, reset the zoom, or pan.

  if (event.ctrlKey || event.metaKey || event.altKey) {
    return;
  }

  switch (event.key) {
    case '+':
    case '=':
      zoomBy(ZOOM_FACTOR, ['x', 'y'], {}, ZOOM_ANIMATION_DURATION);

      break;
    case '-':
    case '_':
      zoomBy(1 / ZOOM_FACTOR, ['x', 'y'], {}, ZOOM_ANIMATION_DURATION);

      break;
    case '0':
      resetZoom();

      break;
    case 'ArrowLeft':
      panBy('x', -1);

      break;
    case 'ArrowRight':
      panBy('x', 1);

      break;
    case 'ArrowDown':
      panBy('y', -1);

      break;
    case 'ArrowUp':
      panBy('y', 1);

      break;
    default:
      return;
  }

  event.preventDefault();
};

// Number formatting like in Plotly (with its default 'B' exponent format, i.e. SI prefixes except for 10^9 which is B).

const MINUS_SIGN = '−';
const SI_PREFIXES = ['f', 'p', 'n', 'μ', 'm', '', 'k', 'M', 'G', 'T'];
const SUPERSCRIPT_DIGITS = '⁰¹²³⁴⁵⁶⁷⁸⁹';

const beyondSI = (exponent: number): boolean => {
  // Return whether the given exponent is beyond our SI prefixes.

  return exponent > 14 || exponent < -15;
};

const separateThousands = (text: string): string => {
  // Separate the thousands of the given (positive) number, if it has some decimals or more than four digits.

  const [integerPart = '', decimalPart] = text.split('.');
  let res = integerPart;

  if (decimalPart !== undefined || integerPart.length > 4) {
    while (/(\d+)(\d{3})/.test(res)) {
      res = res.replace(/(\d+)(\d{3})/, '$1,$2');
    }
  }

  return decimalPart === undefined ? res : `${res}.${decimalPart}`;
};

interface NumberFormat {
  tickRound: number; // Number of digits after the decimal point.
  exponent: number; // Common exponent (of an SI prefix), if any.
}

const MAX_NB_OF_SI_DECIMALS = 3; // Maximum number of decimals that a number with an SI prefix may need.

const numberFormat = (dtick: number, maxEnd: number): NumberFormat => {
  // Determine the format of our tick labels from our tick spacing and from the end of our axis that is the furthest
  // away from zero.
  // Note: unlike Plotly, we don't use an SI prefix if our number would then need more than a few decimals, which is the
  //       case when our tick spacing is small compared to our values (e.g. "1,000,000,000.2" rather than
  //       "1.0000000002B" when zoomed in on timestamps). We still use an exponent beyond our SI prefixes, though, since
  //       our numbers would otherwise be too long.

  const rangeExponent = Math.floor(Math.log10(maxEnd) + 0.01);
  const dtickExponent = Math.floor(Math.log10(dtick) + 0.01);
  let exponent = 0;

  if (Number.isFinite(rangeExponent) && Math.abs(rangeExponent) > 3) {
    if (beyondSI(rangeExponent)) {
      exponent = rangeExponent;
    } else {
      exponent = 3 * Math.round((rangeExponent - 1) / 3);

      if (exponent - dtickExponent > MAX_NB_OF_SI_DECIMALS) {
        exponent = 0;
      }
    }
  }

  return {
    tickRound: 2 - dtickExponent,
    exponent
  };
};

const formatNumber = (value: number, format: NumberFormat): string => {
  // The value is not finite, so we just return it as a string (e.g. 'NaN' or 'Infinity').

  if (!Number.isFinite(value)) {
    return String(value);
  }

  // A number that is (almost) zero is formatted as zero.

  let absValue = Math.abs(value);
  let tickRound = format.tickRound;

  if (absValue < 0.5 * 10 ** -tickRound) {
    return '0';
  }

  // Apply our exponent, if any.

  if (format.exponent) {
    absValue *= 10 ** -format.exponent;
    tickRound += format.exponent;
  }

  // Round our number and remove any trailing zeros.

  let res: string;

  if (tickRound === 0) {
    res = String(Math.round(absValue));
  } else if (tickRound < 0) {
    const magnitude = 10 ** -tickRound;

    res = String(Math.round(absValue / magnitude) * magnitude);
  } else {
    res = absValue.toFixed(Math.min(20, tickRound)).replace(/\.?0+$/, '');
  }

  // Determine whether our number is negative (we don't want to show a minus sign for zero).

  let isNegative = value < 0;

  if (res === '0') {
    isNegative = false;
  }

  // Separate our thousands and add our SI prefix or exponent, if any.

  res = separateThousands(res);

  if (format.exponent) {
    if (beyondSI(format.exponent)) {
      res += `×10${[...String(format.exponent)].map((character: string) => (character === '-' ? '⁻' : SUPERSCRIPT_DIGITS[Number(character)])).join('')}`;
    } else if (format.exponent === 9) {
      res += 'B';
    } else {
      res += SI_PREFIXES[format.exponent / 3 + 5] ?? '';
    }
  }

  // Add a minus sign if our number is negative.

  return isNegative ? MINUS_SIGN + res : res;
};

// Ticks, like Plotly, i.e. ticks that are multiples of a "nice" spacing, which depends on the length of our axis (see
// ticksUtils.ts). Unlike Plotly, though, we use fewer ticks if their labels would otherwise overlap (Plotly rotates its
// X tick labels instead and lets its Y tick labels overlap), and we don't have minor ticks (and therefore minor grid
// lines), so that our grid is lighter.

interface AxisTicks {
  label: (split: number) => string;
  labelled: boolean; // Whether our ticks are at labelled values (see PlotAxis.labels) rather than numeric ones.
}

const axisTicks: Partial<Record<AxisKey, AxisTicks>> = {};

const logTickLabel = (value: number): string => {
  // Return the label of the given tick of a logarithmic axis, i.e. of a (multiple of a) power of ten, with only the
  // digits that it needs and its own SI prefix or exponent (e.g. "20μ", "0.5", "1", "1000", "10k", or "1×10¹⁵").

  const exponent = Math.floor(Math.log10(value) + 1e-9);

  return formatNumber(value, {
    tickRound: -exponent,
    exponent: Math.abs(exponent) > 3 ? (beyondSI(exponent) ? exponent : 3 * Math.floor(exponent / 3)) : 0
  });
};

const axisSplits = (axisKey: AxisKey): uPlot.Axis.Splits => {
  // Return a function that computes the splits (i.e. the positions of our ticks) for the given axis.

  return (u: uPlot, _axisIndex: number, min: number, max: number): number[] => {
    // Like Plotly, we aim for one tick every 80 (X axis) or 40 (Y axis) pixels with at least four and at most nine tick
    // spacings.

    const length = (axisKey === 'x' ? u.bbox.width : u.bbox.height) / uPlot.pxRatio;
    const minSpacing = axisKey === 'x' ? TICK_MIN_X_SPACING : TICK_MIN_Y_SPACING;
    const nbOfTicks = Math.min(Math.max(length / minSpacing, 4), 9) + 1;
    const range = Math.abs(max - min);
    const isLogAxis = logAxes.value[axisKey];

    // Make sure that our tick labels don't overlap, i.e. that the smallest distance between two consecutive ticks can
    // fit our biggest tick label along our axis (i.e. its width for our X axis and its height for our Y axis).
    // Note: the ticks of a logarithmic axis are not evenly spaced, hence we check all of them.

    const splitsFit = (splits: number[], label: (split: number) => string): boolean => {
      let labelSize = TICK_FONT_SIZE;

      if (axisKey === 'x') {
        labelSize = 0;

        for (const split of splits) {
          labelSize = Math.max(labelSize, textWidth(label(split), tickFont()));
        }
      }

      for (let i = 1; i < splits.length; ++i) {
        if (
          (length * ((splits[i] as number) - (splits[i - 1] as number))) / range <
          labelSize + TICK_LABEL_MIN_SPACING
        ) {
          return false;
        }
      }

      return true;
    };

    const setSplits = (splits: number[], label: (split: number) => string, labelled = false): number[] => {
      // Keep track of how to label our splits (see axisValues()) and of whether they are at labelled values (see
      // rightMargin()), and return them.

      axisTicks[axisKey] = {
        label,
        labelled
      };

      return splits;
    };

    // An axis with labels has ticks at the values that have a label (see axisLabelsUtils.ts), i.e. every nth one of
    // those that are in view, as many as fit (but no more than our number of ticks, like an axis without labels), as
    // well as the last labelled value, if it is in view and fits, and labelled with their labels.
    // Note #1: if not even two of the labelled values that are in view fit, then our axis has a single tick, at the one
    //          nearest the middle of our axis (see pickLabelIndices()), even if its label is wider than our axis.
    // Note #2: if no labelled value is in view (e.g. when zoomed in between two of them), then our axis has the ticks
    //          that it would have without labels, so that it still has ticks and grid lines.

    const sortedLabels = plotLabels[axisKey];

    if (sortedLabels) {
      const [first, last] = axisLabelsUtils.labelIndicesBetween(sortedLabels, min, max, isLogAxis);
      const texts = new Map<number, string>();
      const splitsOf = (indices: number[]): number[] => {
        const splits: number[] = [];

        texts.clear();

        for (const index of indices) {
          const value = sortedLabels.values[index] as number;

          if (!isLogAxis || value > 0) {
            const split = isLogAxis ? Math.log10(value) : value;

            splits.push(split);
            texts.set(split, sortedLabels.text(index));
          }
        }

        return splits;
      };
      const label = (split: number): string => texts.get(split) ?? '';
      const splits = splitsOf(
        axisLabelsUtils.pickLabelIndices(
          first,
          last,
          Math.floor(nbOfTicks),
          (someIndices: number[]) => splitsFit(splitsOf(someIndices), label),
          axisLabelsUtils.nearestLabelIndex(sortedLabels, (min + max) / 2, first, last, isLogAxis),
          sortedLabels.length - 1
        )
      );

      if (splits.length) {
        return setSplits(splits, label, true);
      }
    }

    // A logarithmic axis that spans at least one power of ten has ticks at 1, 2, and 5 times each power of ten or, if
    // they don't fit, at every power of ten or at every 2, 5, 10, 20, etc. powers of ten. Otherwise (i.e. for a linear
    // axis or a logarithmic axis that spans less than a power of ten), we have "nice" linear ticks (between the actual
    // values of a logarithmic axis).
    // Note: we increase our tick spacing (to the next "nice" value) for as long as our tick labels would overlap. This
    //       always ends since we end up with at most one tick once our tick spacing is bigger than our range.

    if (isLogAxis && range >= 1 && Number.isFinite(range)) {
      const label = (split: number): string => logTickLabel(10 ** split);

      if (range <= nbOfTicks) {
        const splits: number[] = [];

        for (let exponent = Math.floor(min); exponent <= Math.ceil(max); ++exponent) {
          for (const mantissa of [1, 2, 5]) {
            const split = exponent + Math.log10(mantissa);

            if (split >= min - 1e-9 && split <= max + 1e-9) {
              splits.push(split);
            }
          }
        }

        if (splits.length <= nbOfTicks && splitsFit(splits, label)) {
          return setSplits(splits, label);
        }
      }

      let dtick = 1;

      for (;;) {
        const splits = ticksBetween(min, max, dtick);

        if (splits.length <= 1 || (splits.length <= nbOfTicks && splitsFit(splits, label))) {
          return setSplits(splits, label);
        }

        dtick = roundDTick(dtick);
      }
    }

    // Make sure that our tick spacing is valid, i.e. that our range is neither too small (e.g. a subnormal range, in
    // which case our tick spacing would be zero) nor too big (e.g. a range that overflows, in which case our tick
    // spacing would be infinite).

    const valueMin = isLogAxis ? 10 ** min : min;
    const valueMax = isLogAxis ? 10 ** max : max;
    const valueRange = Math.abs(valueMax - valueMin);
    const maxEnd = Math.max(Math.abs(valueMin), Math.abs(valueMax));
    let dtick = roundDTick(valueRange / nbOfTicks);

    if (!(dtick > 0 && Number.isFinite(dtick))) {
      return setSplits([], (split: number) => formatNumber(split, { tickRound: 0, exponent: 0 }));
    }

    for (;;) {
      const format = numberFormat(dtick, maxEnd);
      const label = (split: number): string => formatNumber(isLogAxis ? 10 ** split : split, format);
      const ticks = ticksBetween(valueMin, valueMax, dtick);
      const splits = isLogAxis ? ticks.filter((tick: number) => tick > 0).map(Math.log10) : ticks;

      if (splits.length <= 1 || splitsFit(splits, label)) {
        return setSplits(splits, label);
      }

      dtick = roundDTick(dtick);
    }
  };
};

const axisValues = (axisKey: AxisKey): uPlot.Axis.Values => {
  // Return a function that formats the tick labels for the given axis.

  return (u: uPlot, splits: number[]): string[] => {
    // Format our tick labels.
    // Note: our splits are computed (see axisSplits()) before our tick labels, so our labels are up to date.

    const label =
      axisTicks[axisKey]?.label ?? ((split: number): string => formatNumber(split, { tickRound: 0, exponent: 0 }));
    const plotTop = u.bbox.top / uPlot.pxRatio;
    const values = splits.map((split: number) => {
      // Like Plotly, hide a Y tick label that would (partly) be above our container.

      if (axisKey === 'y' && plotTop + u.valToPos(split, 'y') < TICK_LABEL_HALF_HEIGHT) {
        return '';
      }

      return label(split);
    });

    // Keep track of our tick labels, but give uPlot none to draw since we draw them ourselves (see drawTickLabels()).

    tickValues[axisKey] = values;

    return values.map(() => '');
  };
};

// Our tick labels, which we draw ourselves since uPlot positions them using their em box (e.g. it vertically centres a
// Y tick label's em box, rather than its digits, on its tick), which makes them look slightly off compared to Plotly's.

interface AxisInternals {
  _splits?: number[];
}

const tickValues: Record<AxisKey, string[]> = {
  x: [],
  y: []
};

interface TickLabel {
  text: string;
  x: number;
  y: number;
  align: 'left' | 'center' | 'right';
}

const tickLabels = (u: uPlot, area: PathArea): TickLabel[] => {
  // Return our tick labels and where to draw them (in pixels of the given area), i.e. like Plotly, with their
  // alphabetic baseline X_TICK_LABEL_BASELINE pixels below our plotting area for our X axis and, for our Y axis,
  // Y_TICK_LABEL_GAP pixels to the left of our plotting area and with their alphabetic baseline Y_TICK_LABEL_BASELINE
  // pixels below their tick.
  // Note #1: like uPlot, we position our tick labels at whole pixels.
  // Note #2: we don't make room for our first X tick label to the left of our plotting area (see yAxisSize()), nor for
  //          our last X tick label to the right of it if our X ticks are at labelled values (see rightMargin()), since
  //          that room would depend on their text and on where their tick is (i.e. it would change when panning and
  //          with the size of our plotting area, which in turn would change our X ticks). So, if our first X tick label
  //          would go past (or too close to) the left edge of our container, then we left align it at
  //          X_TICK_LABEL_LEFT_MARGIN pixels from that edge or, if it would then be too close to our second X tick
  //          label, we don't show it and check our new first X tick label in the same way. Similarly, if our X ticks
  //          are at labelled values and our last X tick label would go past (or too close to) the right edge of our
  //          container, then we right align it at X_TICK_LABEL_RIGHT_MARGIN pixels from that edge or, if it would then
  //          be too close to the X tick label before it, we don't show it and check our new last X tick label in the
  //          same way.
  // Note #3: if our X ticks are not at labelled values, then we leave our last X tick label as it is, since we make
  //          room for it (see rightMargin()). It may still go a pixel or so past X_TICK_LABEL_RIGHT_MARGIN pixels from
  //          the right edge of our container, due to the rounding of our right margin, plotting area, and X tick, but
  //          right aligning it would then only move it by that much, and could make it too close to the X tick label
  //          before it (if our X ticks only just fit), in which case we wouldn't show it.
  // Note #4: if we have only one X tick label (e.g. a label that is picked in the middle of our X axis), then we only
  //          right align it if it wouldn't then go past (or too close to) the left edge of our container. Otherwise, it
  //          is too wide to fit in our container, so we left align it at X_TICK_LABEL_LEFT_MARGIN pixels from the left
  //          edge of our container, so that as much of it as possible is shown, starting with its beginning.
  // Note #5: our X ticks are far enough apart for their labels not to overlap (see axisSplits()), and our plotting area
  //          is at least Y_AXIS_EXTRA_SIZE pixels from the left edge of our container and at least
  //          X_TICK_LABEL_RIGHT_MARGIN pixels from its right edge (see yAxisSize() and rightMargin()), so the X tick
  //          label that becomes our first (or last) one should already be far enough from that edge. We check it
  //          anyway, so that this doesn't rely on how our margins compare to TICK_LABEL_MIN_SPACING.

  const { left, top, width, height, xMin, xMax, yMin, yMax, pxRatio } = area;
  const bottom = top + height;
  const [xAxis, yAxis] = u.axes as unknown as AxisInternals[];
  const xLabelY = Math.round(bottom + X_TICK_LABEL_BASELINE * pxRatio);
  const yLabelX = Math.round(left) - Math.round(Y_TICK_LABEL_GAP * pxRatio);
  const res: TickLabel[] = [];

  xAxis?._splits?.forEach((split: number, index: number) => {
    const text = tickValues.x[index];

    if (text) {
      res.push({
        text,
        x: Math.round(left + ((split - xMin) * width) / (xMax - xMin)),
        y: xLabelY,
        align: 'center'
      });
    }
  });

  const minLeft = Math.round(X_TICK_LABEL_LEFT_MARGIN * pxRatio);
  const maxRight = Math.round(u.width * pxRatio) - Math.round(X_TICK_LABEL_RIGHT_MARGIN * pxRatio);
  const minSpacing = TICK_LABEL_MIN_SPACING * pxRatio;
  const xLabelExtent = (xLabel: TickLabel): [start: number, end: number] => {
    const xLabelWidth = textWidth(xLabel.text, tickFont(pxRatio)) * pxRatio;
    const start =
      xLabel.align === 'left'
        ? xLabel.x
        : xLabel.align === 'right'
          ? xLabel.x - xLabelWidth
          : xLabel.x - 0.5 * xLabelWidth;

    return [start, start + xLabelWidth];
  };

  for (let firstXLabel = res[0]; firstXLabel; firstXLabel = res[0]) {
    const [firstXLabelStart, firstXLabelEnd] = xLabelExtent(firstXLabel);

    if (firstXLabelStart >= minLeft) {
      break;
    }

    const secondXLabel = res[1];

    if (!secondXLabel || minLeft + firstXLabelEnd - firstXLabelStart + minSpacing <= xLabelExtent(secondXLabel)[0]) {
      firstXLabel.x = minLeft;
      firstXLabel.align = 'left';

      break;
    }

    res.shift();
  }

  for (
    let lastXLabel = axisTicks.x?.labelled ? res[res.length - 1] : undefined;
    lastXLabel;
    lastXLabel = res[res.length - 1]
  ) {
    const [lastXLabelStart, lastXLabelEnd] = xLabelExtent(lastXLabel);

    if (lastXLabelEnd <= maxRight) {
      break;
    }

    const previousXLabel = res[res.length - 2];
    const newLastXLabelStart = maxRight - (lastXLabelEnd - lastXLabelStart);

    if (
      previousXLabel
        ? xLabelExtent(previousXLabel)[1] + minSpacing <= newLastXLabelStart
        : newLastXLabelStart >= minLeft
    ) {
      lastXLabel.x = maxRight;
      lastXLabel.align = 'right';

      break;
    }

    if (!previousXLabel) {
      lastXLabel.x = minLeft;
      lastXLabel.align = 'left';

      break;
    }

    res.pop();
  }

  yAxis?._splits?.forEach((split: number, index: number) => {
    const text = tickValues.y[index];

    if (text) {
      res.push({
        text,
        x: yLabelX,
        y: Math.round(bottom - ((split - yMin) * height) / (yMax - yMin) + Y_TICK_LABEL_BASELINE * pxRatio),
        align: 'right'
      });
    }
  });

  return res;
};

const drawTickLabels = (u: uPlot): void => {
  // Make sure that we have a plotting area and that our axes have ranges, so that we can draw our tick labels.

  const area = pathArea(u);

  if (!area) {
    return;
  }

  // Draw our tick labels, using the same font as uPlot would (i.e. with a font size in whole canvas pixels, see
  // tickFontSize()).
  // Note: uPlot caches the state of its context, so we must restore it once we are done.

  const context = u.ctx;

  context.save();

  context.font = `${Math.round(TICK_FONT_SIZE * area.pxRatio)}px ${fontFamily}`;
  context.fillStyle = canvasColors.tickLabel;
  context.textBaseline = 'alphabetic';

  for (const tickLabel of tickLabels(u, area)) {
    context.textAlign = tickLabel.align;

    context.fillText(tickLabel.text, tickLabel.x, tickLabel.y);
  }

  context.restore();
};

// Text measuring, which we use to make sure that our X tick labels don't overlap, to size our Y axis and right margin,
// and to position the text in our exports.

let fontFamily = 'sans-serif';

const tickFontSize = (pxRatio: number = uPlot.pxRatio): number => {
  // Return the size (in CSS pixels) of the font of our tick labels, i.e. TICK_FONT_SIZE pixels rounded to whole pixels
  // of the given pixel ratio, since this is the font size that we draw our tick labels with (see drawTickLabels()),
  // like uPlot would.
  // Note: at a non-integer pixel ratio, this is not quite TICK_FONT_SIZE pixels (e.g. at a pixel ratio of 1.25, it is
  //       11.2 pixels, i.e. 14 canvas pixels, rather than 11 pixels), so measuring our tick labels at TICK_FONT_SIZE
  //       pixels would make them narrower than they are drawn (e.g. by about 1.8%), and an X tick label that we clamp
  //       to an edge of our container could then still go past it or touch its neighbour (see tickLabels()).

  return Math.round(TICK_FONT_SIZE * pxRatio) / pxRatio;
};

const tickFont = (pxRatio: number = uPlot.pxRatio): string => {
  // Return the font of our tick labels, i.e. OpenCOR's font (see createPlot()) at tickFontSize() pixels.

  return `${tickFontSize(pxRatio)}px ${fontFamily}`;
};

let measureContext: CanvasRenderingContext2D | null | undefined;

const textWidth = (text: string, font: string): number => {
  // Return the width (in CSS pixels) of the given text using the given font.

  measureContext ??= document.createElement('canvas').getContext('2d');

  if (!measureContext) {
    return 0;
  }

  measureContext.font = font;

  return measureContext.measureText(text).width;
};

const fontAscent = (font: string): number => {
  // Return the ascent (in CSS pixels) of the given font, i.e. the distance between the top of its content area and its
  // alphabetic baseline.
  // Note: the ascent of a font doesn't depend on the text that we measure.

  measureContext ??= document.createElement('canvas').getContext('2d');

  if (!measureContext) {
    return 0;
  }

  measureContext.font = font;

  return measureContext.measureText('0').fontBoundingBoxAscent;
};

// Our plot title, which takes some space on one side of our plot (see plotTitleSize()), i.e. above our plotting area,
// below our X axis, to the left of our Y axis, or to the right of our plotting area, but always between our plotting
// area and our legend, if it is on the same side.

const PLOT_TITLE_POSITIONS: PlotTitlePosition[] = ['top', 'left', 'right', 'bottom'];

const plotTitlePosition = vue.computed<PlotTitlePosition | undefined>(() => {
  // Return where our plot title is, if we have one, i.e. at the top of our plot unless we are told otherwise (and
  // validly so).
  // Note: a title that has no text once sanitised (e.g. some whitespace or only markup that gets stripped) would show
  //       nothing, so we don't want it to take any space.

  if (!plainText(props.data.title)) {
    return undefined;
  }

  const position = props.data.titlePosition;

  return position && PLOT_TITLE_POSITIONS.includes(position) ? position : 'top';
});

const plotTitleSize = (position: PlotTitlePosition): number => {
  // Return the size of our plot title, if it is at the given position.

  return plotTitlePosition.value === position ? PLOT_TITLE_SIZE : 0;
};

const plotTitleDirection = (): TextDirection => {
  // Return the direction in which our plot title reads, i.e. from bottom to top when it is on the left of our plot
  // (like our Y axis title) and from top to bottom when it is on the right of our plot.

  return plotTitlePosition.value === 'left'
    ? 'bottomToTop'
    : plotTitlePosition.value === 'right'
      ? 'topToBottom'
      : 'leftToRight';
};

const plotTitleStyle = (rect: PlotRect, position: PlotTitlePosition): vue.StyleValue => {
  // Return the style of our plot title, which is centred on our plotting area. Above our plotting area, below our X
  // axis, or to the left of our Y axis title, it is at the outer edge of the space that it takes, i.e. away from our
  // plotting area, so that it doesn't get too close to our tick labels. To the right of our plotting area, it is in the
  // middle of the space that it takes. Either way, our legend, if it is on the same side, is further out (see
  // legendStyle). To the left of our Y axis title, the space that it takes is next to that of our Y axis title (see
  // leftPadding()), so that our plot titles line up with those of the other plots in our X axis alignment group.
  // Note: our plot title can't be longer than our plotting area, so that it doesn't run over our Y axis, our legend, or
  //       a neighbouring plot. If it is too long, then it gets truncated with an ellipsis (see the axis-title class).
  //       The same goes for our axis titles (see our template).

  const FONT_SIZE = `${PLOT_TITLE_FONT_SIZE}px`;

  if (position === 'top' || position === 'bottom') {
    const top =
      position === 'top'
        ? rect.top - PLOT_TITLE_SIZE + PLOT_TITLE_GAP
        : rect.top + rect.height + plotXAxisSpace.value + PLOT_TITLE_SIZE - PLOT_TITLE_GAP - PLOT_TITLE_FONT_SIZE;

    return {
      left: `${rect.left + 0.5 * rect.width}px`,
      top: `${top}px`,
      maxWidth: `${rect.width}px`,
      fontSize: FONT_SIZE,
      transform: 'translateX(-50%)'
    };
  }

  if (position === 'right') {
    return {
      left: `${rect.left + rect.width + 0.5 * (PLOT_TITLE_SIZE - PLOT_TITLE_FONT_SIZE)}px`,
      top: `${rect.top + 0.5 * rect.height}px`,
      maxHeight: `${rect.height}px`,
      fontSize: FONT_SIZE,
      writingMode: 'vertical-rl',
      transform: 'translateY(-50%)'
    };
  }

  return {
    left: `${plotLeftPadding.value - PLOT_TITLE_SIZE + PLOT_TITLE_GAP}px`,
    top: `${rect.top + 0.5 * rect.height}px`,
    maxHeight: `${rect.height}px`,
    fontSize: FONT_SIZE,
    writingMode: 'vertical-rl',
    transform: 'translateY(-50%) rotate(180deg)'
  };
};

// Our Y axis size.

let naturalYAxisSize = 0;
let widestYTickLabelWidth = 0; // Width of our widest Y tick label so far, if our Y axis has labels (see yAxisSize()).

const yAxisTitleSize = (): number => {
  // Return the size of our Y axis title, if any.

  return props.data.yAxis?.title ? Y_AXIS_TITLE_SIZE : 0;
};

const yAxisSize = (): number => {
  // Size our Y axis (without its title) based on the width of its widest tick label or, if we have some shared margins
  // along our X axis (see marginsAligners), based on our shared left margin (but never less than what we need).
  // Note #1: uPlot computes our tick labels (see axisValues()) before the size of our axis, so our Y tick labels are up
  //          to date.
  // Note #2: we don't make room for our first X tick label, which we keep inside our container instead (see
  //          tickLabels()).
  // Note #3: if our Y axis has labels, then we size it based on the widest Y tick label that it has had so far rather
  //          than only on the widest one in view, since its labels could be of any width, so that our plotting area
  //          would otherwise keep changing width (and its X ticks with it) when panning or zooming along our Y axis. We
  //          can't measure all our labels up front, since a label is only read when it may be shown (see
  //          PlotAxis.labels). So, our Y axis may grow when a wider label gets shown, but it doesn't shrink back until
  //          we plot something else (i.e. until our axis titles change, see updatePlot()) or our Y axis no longer has
  //          labels. This also means that our Y axis size can only grow while uPlot converges the size of our axes, so
  //          that it can't keep changing.

  let maxWidth = 0;

  for (const value of tickValues.y) {
    maxWidth = Math.max(maxWidth, textWidth(value, tickFont()));
  }

  widestYTickLabelWidth = plotLabels.y ? Math.max(widestYTickLabelWidth, maxWidth) : 0;
  maxWidth = Math.max(maxWidth, widestYTickLabelWidth);

  naturalYAxisSize = Math.ceil(maxWidth + Y_AXIS_EXTRA_SIZE);

  const sharedMargins = marginsAligners.x.sharedMargins();

  return sharedMargins
    ? Math.max(naturalYAxisSize, sharedMargins.start - yAxisTitleSize() - leftPadding())
    : naturalYAxisSize;
};

const naturalLeftPadding = (): number => {
  // Return the space that we need to the left of our Y axis title, i.e. for our plot title and our legend, if they are
  // on the left.

  return plotTitleSize('left') + legendSize('left');
};

const leftPadding = (): number => {
  // Return the space that we need to the left of our Y axis title, i.e. for our plot title and our legend, if they are
  // on the left, or for the plot title and legend of the other plots in our X axis alignment group, if any of them has
  // some on the left, so that our Y axis titles line up (see MarginsAligner).

  return Math.max(naturalLeftPadding(), marginsAligners.x.sharedMargins()?.outerStart ?? 0);
};

// Room needed by our legend, if any, on the side of our plot where it is.

const legendSize = (position: PlotLegendPosition): number => {
  // Return the room needed by our legend, if it is at the given position, with a margin on both sides of it (see
  // legendStyle).

  return legendExtent && legendExtentPosition === position
    ? Math.ceil(LEGEND_INNER_MARGIN + legendExtent + LEGEND_OUTER_MARGIN)
    : 0;
};

// Right margin, which we use to make sure that our plot title (if it is on the right), legend (if it is on the right),
// and last X tick label (unless our X ticks are at labelled values) are not cut off.

const naturalRightMargin = (): number => {
  // Return the right margin needed by our plot title, if it is on the right (and therefore between our plotting area
  // and our legend, if it is also on the right), and by our legend, if it is on the right.
  // Note: this is our natural right margin, i.e. the right margin that we share with the other plots in our X axis
  //       alignment group, if any (see updateMarginsAsync()).

  return plotTitleSize('right') + legendSize('right');
};

const rightTitleSpace = (): number => {
  // Return the space that we need to the right of our plotting area for our plot title, if it is on the right, or for
  // the plot title of the other plots in our X axis alignment group, if any of them has one on the right, so that our
  // legends line up if they are on the right (see MarginsAligner).

  return Math.max(plotTitleSize('right'), marginsAligners.x.sharedMargins()?.innerEnd ?? 0);
};

const rightMargin = (): number => {
  // Our right margin must leave room for our legend, if it is on the right (or, if we have some shared margins along
  // our X axis, for our shared right margin) and, unless our X ticks are at labelled values, for half our last X tick
  // label (since it is centred on its tick), with X_TICK_LABEL_RIGHT_MARGIN pixels on its right side. If we don't show
  // any X tick label (e.g. if our X axis range is too small to have ticks or if all our X ticks have an empty label),
  // then we don't need those X_TICK_LABEL_RIGHT_MARGIN pixels either. Our plot title, if it is on the right (or the
  // space that we leave for that of the other plots in our X axis alignment group, see rightTitleSpace()), is between
  // our plotting area and our legend, so it is part of the room that our legend needs, but it doesn't affect our last X
  // tick label, which is below it.
  // Note #1: our legend, if it is on the right, is to the right of our plotting area and no taller than it while our
  //          last X tick label is below our plotting area, so they can't overlap and our right margin only needs to fit
  //          the wider of the two. In practice, our last X tick label only matters when we don't have a legend on the
  //          right (e.g. in the standard view, if we have no traces, or if our legend is elsewhere), since our legend
  //          is otherwise always wider than half our last X tick label. Also, unlike our legend, our last X tick label
  //          is not part of our shared right margin (see updateMarginsAsync()).
  // Note #2: we don't make room for our last X tick label if our X ticks are at labelled values (see axisSplits()),
  //          since its text could be of any width, so that our plotting area could keep changing size when panning (and
  //          its X ticks with it). So, we only leave X_TICK_LABEL_RIGHT_MARGIN pixels and keep that label inside our
  //          container (see tickLabels()). The width of a numeric X tick label, on the other hand, barely changes when
  //          panning, so we make room for it even if our X axis has labels, i.e. when none of them is in view (e.g.
  //          when zoomed in between two of them), in which case our X ticks are numeric.
  // Note #3: uPlot computes our tick labels (see axisValues()) before our padding, so our last X tick label is up to
  //          date.

  const lastXValue = axisTicks.x?.labelled ? undefined : tickValues.x[tickValues.x.length - 1];
  const sharedMargins = marginsAligners.x.sharedMargins();
  const titleAndLegendSize = rightTitleSpace() + legendSize('right');
  const legendMargin = sharedMargins ? Math.max(titleAndLegendSize, sharedMargins.end) : titleAndLegendSize;
  const hasXTickLabels = tickValues.x.some((value: string) => value !== '');
  const lastXTickLabelSize = lastXValue ? 0.5 * textWidth(lastXValue, tickFont()) : 0;

  return Math.ceil(Math.max(legendMargin, hasXTickLabels ? lastXTickLabelSize + X_TICK_LABEL_RIGHT_MARGIN : 0));
};

// Top and bottom margins, i.e. the space above our plotting area (taken by our plot title and our legend, if they are
// at the top) and below it (taken by our X axis, and by our plot title and our legend, if they are at the bottom),
// which we share with the other plots in our Y axis alignment group, if any (see marginsAligners), so that our plotting
// areas line up when side by side.

const xAxisSize = (): number => {
  // Return the size of our X axis, including its title, if any (see the X axis in createPlot()).

  return props.data.xAxis?.title ? X_AXIS_SIZE_WITH_TITLE + X_AXIS_TITLE_SIZE : X_AXIS_SIZE_WITHOUT_TITLE;
};

const xAxisSpace = (): number => {
  // Return the space that we need between our plotting area and our plot title, if it is at the bottom, i.e. for our X
  // axis, or for the X axis of the other plots in our Y axis alignment group, if any of them has a taller one, so that
  // our plot titles line up (see MarginsAligner).

  return Math.max(xAxisSize(), marginsAligners.y.sharedMargins()?.innerEnd ?? 0);
};

const naturalTopMargin = (): number => {
  // Return the size of our plot title and of our legend, if they are at the top.

  return plotTitleSize('top') + legendSize('top');
};

const naturalBottomMargin = (): number => {
  // Return the size of our X axis, and of our plot title and of our legend, if they are at the bottom.

  return xAxisSize() + plotTitleSize('bottom') + legendSize('bottom');
};

const topPadding = (): number => {
  // Return the space that we need above our plotting area, i.e. for our plot title and our legend, if they are at the
  // top, and for our plotting area to line up with that of the other plots in our Y axis alignment group, if any.

  return Math.max(naturalTopMargin(), marginsAligners.y.sharedMargins()?.start ?? 0);
};

const bottomPadding = (): number => {
  // Return the space that we need below our X axis, i.e. for our plot title and our legend, if they are at the bottom,
  // and for our plotting area to line up with that of the other plots in our Y axis alignment group, if any.
  // Note: our plot title is below the space that we leave for our X axis (see xAxisSpace()), which may be taller than
  //       our X axis, so that our plot title lines up with that of the other plots in our group.

  return (
    Math.max(
      xAxisSpace() + plotTitleSize('bottom') + legendSize('bottom'),
      marginsAligners.y.sharedMargins()?.end ?? 0
    ) - xAxisSize()
  );
};

// Update our margins asynchronously, i.e. after our plot has been laid out and we know how much space it needs for its
// axes and legend. This allows us to share our margins with the other plots in our alignment groups, if any, so that
// our plotting areas line up.
// Note #1: we give our natural margins (i.e. the margins that we need) to our margins aligners whenever they change,
//          and get some shared margins (i.e. the biggest natural margins of all the plots in our groups) from them,
//          which we then use (see marginsAligners, yAxisSize(), rightMargin(), topPadding(), and bottomPadding()).
// Note #2: our natural margins must not depend on our shared margins, or the plots in our group could keep adjusting to
//          each other's margins. Our natural left margin depends on our Y tick labels, i.e. on the height of our
//          plotting area, which doesn't depend on our shared margins. However, our last X tick label depends on our X
//          ticks, i.e. on the width of our plotting area, which does depend on our shared margins. So, our natural
//          right margin only accounts for our legend and plot title (see naturalRightMargin()) and each plot makes room
//          for its own last X tick label, unless its X ticks are at labelled values (see rightMargin()). The (unlikely)
//          cost is that a plot which last X tick label needs more room than our shared right margin has a narrower
//          plotting area than the other plots in our group.

const naturalMargins = (axisKey: AxisKey): Margins => {
  // Return our natural margins along the given axis, i.e. the margins that we need (see marginsAligners).
  // Note: our natural right margin only accounts for our legend and plot title (see naturalRightMargin()).

  return axisKey === 'x'
    ? {
        start: naturalYAxisSize + yAxisTitleSize() + naturalLeftPadding(),
        end: naturalRightMargin(),
        outerStart: naturalLeftPadding(),
        innerEnd: plotTitleSize('right')
      }
    : {
        start: naturalTopMargin(),
        end: naturalBottomMargin(),
        innerEnd: xAxisSize()
      };
};

const currentMargins = (axisKey: AxisKey): Margins => {
  // Return the margins that we currently use along the given axis, i.e. our shared margins, if any, but never less than
  // our natural margins (see yAxisSize(), leftPadding(), rightTitleSpace(), rightMargin(), xAxisSpace(), topPadding(),
  // and bottomPadding(), which is what they come down to, the room that we make for our last X tick label aside), so
  // that we can tell whether our plot needs to be laid out again when our shared margins change (see
  // onSharedMarginsChanged()).

  return usedMargins(naturalMargins(axisKey), marginsAligners[axisKey].sharedMargins());
};

const updateMarginsAsync = (): void => {
  // Coalesce multiple margin update requests into a single microtask.
  // Note: we use a microtask rather than an animation frame, so that the plots in our group (including ourselves) get
  //       relaid out using our new shared margins before the browser gets to paint us (e.g. while being resized).
  //       Otherwise, they would be misaligned for one frame, i.e. they would flicker.

  if (marginsUpdatePending) {
    return;
  }

  marginsUpdatePending = true;

  queueMicrotask(() => {
    marginsUpdatePending = false;

    // Make sure that we have a plot and that it can be shown.

    if (!plot || isUnmounted || isPlotOutdated) {
      return;
    }

    // Give our natural margins to our margins aligners, which only do something if they have changed.

    marginsAligners.x.setNaturalMargins(naturalMargins('x'));
    marginsAligners.y.setNaturalMargins(naturalMargins('y'));
  });
};

// Paths, which we build both for uPlot (in canvas pixels) and for our exports (in scaled pixels, see svgDocument()).

interface Path {
  moveTo: (x: number, y: number) => void;
  lineTo: (x: number, y: number) => void;
}

interface PathArea extends PlotRect {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  pxRatio: number;
}

const pathArea = (u: uPlot): PathArea | undefined => {
  // Make sure that we have a plotting area and that our axes have ranges, so that we can build paths in it.

  const xMin = u.scales.x?.min;
  const xMax = u.scales.x?.max;
  const yMin = u.scales.y?.min;
  const yMax = u.scales.y?.max;

  if (xMin == null || xMax == null || yMin == null || yMax == null) {
    return undefined;
  }

  // Return our plotting area in canvas pixels, so that we can build paths in it.

  return {
    ...u.bbox,
    xMin,
    xMax,
    yMin,
    yMax,
    pxRatio: uPlot.pxRatio
  };
};

// Grid lines.

const lineWidth = (pxRatio: number): number => {
  // Return the width (in pixels of the given pixel ratio, e.g. canvas pixels) of a one (CSS) pixel wide line.
  // Note: we make sure that it is at least one pixel wide (e.g. if our page is zoomed out a lot) since a canvas ignores
  //       a line width of zero, i.e. it would use whatever line width was used last.

  return Math.max(1, Math.round(pxRatio));
};

const linesPath = (
  path: Path,
  xValues: number[],
  yValues: number[],
  area: PathArea,
  withinPlottingArea: boolean = true
): void => {
  // Add crisp, one (CSS) pixel wide lines across our plotting area to the given path, i.e. vertical lines at the given
  // X values and horizontal lines at the given Y values, if they are within our plotting area (or regardless, if
  // requested).

  const { left, top, width, height, xMin, xMax, yMin, yMax } = area;
  const right = left + width;
  const bottom = top + height;
  const offset = 0.5 * (lineWidth(area.pxRatio) % 2);

  for (const xValue of xValues) {
    const xPos = Math.round(left + ((xValue - xMin) * width) / (xMax - xMin)) + offset;

    if (!withinPlottingArea || (xPos >= left && xPos <= right)) {
      path.moveTo(xPos, top);
      path.lineTo(xPos, bottom);
    }
  }

  for (const yValue of yValues) {
    const yPos = Math.round(bottom - ((yValue - yMin) * height) / (yMax - yMin)) + offset;

    if (!withinPlottingArea || (yPos >= top && yPos <= bottom)) {
      path.moveTo(left, yPos);
      path.lineTo(right, yPos);
    }
  }
};

const drawLines = (u: uPlot, color: string, xValues: number[], yValues: number[]): void => {
  // Make sure that we have a plotting area and that our axes have ranges, so that we can draw our lines.

  const area = pathArea(u);

  if (!area) {
    return;
  }

  // Draw our lines in canvas pixels, so that they are crisp and one (CSS) pixel wide.
  // Note: uPlot caches the state of its context, so we must restore it once we are done.

  const context = u.ctx;

  context.save();

  context.strokeStyle = color;
  context.lineWidth = lineWidth(area.pxRatio);

  context.beginPath();

  linesPath(context, xValues, yValues, area);

  context.stroke();
  context.restore();
};

const zeroLines = (axisKey: AxisKey): number[] => {
  // Return the zero line of the given axis, if it has one, i.e. if the axis is not logarithmic (since zero cannot be
  // plotted on a logarithmic axis, see plotValue()).

  return logAxes.value[axisKey] ? [] : [0];
};

const drawZeroLines = (u: uPlot): void => {
  // Like Plotly, draw our zero lines.
  // Note: this gets called after uPlot draws our grid lines and before it draws our traces.

  drawLines(u, canvasColors.zeroLine, zeroLines('x'), zeroLines('y'));
};

// Traces and markers.

const linearPath = (
  path: SimplifiedPath, // Always a SimplifiedPath, even if we don't simplify (see Note #4 of simplifiedPathUtils.ts).
  xValues: Float64Array,
  yValues: Float64Array,
  index0: number,
  index1: number,
  area: PathArea,
  lineWidth: number // In the coordinates of our path (i.e. canvas pixels for uPlot and scaled pixels for our exports).
): void => {
  // uPlot doesn't support unsorted X values (e.g. phase plots) and draws each (canvas) pixel column of a dense trace as
  // a vertical line, which makes the steep parts of a trace look jagged. So, we use our own linear path builder
  // instead, both for uPlot and for our exports.
  // Note #1: for each set of consecutive points that are in the same pixel column (of our path), we only draw its
  //          first, minimum, maximum, and last points, in their original order and at their exact position (skipping
  //          any of them that is at the same position as the point drawn before it). This means that a smooth trace is
  //          drawn as is while the number of segments that we draw (and therefore the time it takes to draw them) is
  //          limited to four per set of consecutive points in a pixel column (e.g. with noisy data).
  // Note #2: we only ever look at consecutive points, so this works whether or not our X values are sorted.
  // Note #3: we break our path at non-finite values, so that a gap in the data is drawn as a gap in the trace.
  // Note #4: we skip any segment that is entirely outside our plotting area (e.g. when we are zoomed in), i.e. which
  //          two points are beyond the same edge of our plotting area (by more than the given line width since our
  //          traces are drawn with round joins and clipped to our plotting area, give or take half their line width, by
  //          uPlot and in our exports). This means that we only draw the part of our trace that can be seen. It also
  //          means that the dash pattern of a dashed line starts again where our trace comes back into our plotting
  //          area (as it does after a gap, see Note #3 above).
  // Note #5: this gets called for every trace whenever our plot gets drawn, and it goes through (almost) every point
  //          that we draw. So, our state is only kept in local variables and we don't use any inner function (e.g. to
  //          draw a column), which would otherwise have our state kept where that inner function can get to it rather
  //          than in registers (e.g. building the path of a noisy trace is then about 1.3 times slower with the
  //          JavaScript engine of Chrome and about 1.15 times slower with that of Safari, and more than that if most of
  //          its points are in the same columns). This is also why a column gets drawn in one place only, i.e. we go
  //          through one more "point" than we have, a non-finite one, so that our last column gets drawn like any other
  //          column.

  const { left, top, width, height, xMin, xMax, yMin, yMax } = area;
  const xFactor = width / (xMax - xMin);
  const yFactor = height / (yMax - yMin);
  const bottom = top + height;
  const right = left + width;
  const margin = lineWidth;

  // The edges beyond which a point is outside our plotting area (see Note #4 above).

  const outLeft = left - margin;
  const outRight = right + margin;
  const outTop = top - margin;
  const outBottom = bottom + margin;
  const end = Math.min(index1, xValues.length - 1, yValues.length - 1);
  let penDown = false;
  let hasPendingPoint = false;
  let pendingXPos = 0;
  let pendingYPos = 0;
  let previousOutCode = 0;
  let column = Number.NaN;
  let firstIndex = -1; // Index of the first point of our current column, or -1 if we don't have a column to draw.
  let firstXPos = 0;
  let firstYPos = 0;
  let minIndex = -1;
  let minXPos = 0;
  let minYPos = 0;
  let maxIndex = -1;
  let maxXPos = 0;
  let maxYPos = 0;
  let lastIndex = -1;
  let lastXPos = 0;
  let lastYPos = 0;

  // Process each point in our trace, followed by a non-finite one (see Note #5 above).

  for (let i = index0; i <= end + 1; ++i) {
    // Convert our point to the coordinates of our path (i.e. canvas pixels for uPlot and scaled pixels for our
    // exports).
    // Note: our point may not be finite, in which case neither are its coordinates, but then we don't use them.

    const x = i <= end ? (xValues[i] as number) : Number.NaN;
    const y = i <= end ? (yValues[i] as number) : Number.NaN;
    const xPos = left + (x - xMin) * xFactor;
    const yPos = bottom - (y - yMin) * yFactor;

    // Determine the edges of our plotting area (left, right, top, bottom) that our point is beyond, as a bit mask.
    // Note: we don't use a helper function here since this gets done for every point of our trace, and Chrome doesn't
    //       inline such a function (e.g. zooming 100 noisy traces of 1,000 points is then about 10% slower).

    const pointOutCode =
      (xPos < outLeft ? 1 : xPos > outRight ? 2 : 0) | (yPos < outTop ? 4 : yPos > outBottom ? 8 : 0);

    // Determine whether our point has finite X and Y values.
    // Note: we use x - x === 0 to check whether x is finite (see levelOfDetailUtils.ts).

    const finite = x - x === 0 && y - y === 0;

    // Check whether our pen is up and our point is beyond the same edge of our plotting area as our previous point, in
    // which case all we need to do is to keep track of our point since it may be the start of a visible segment.
    // Note: this is what we do further below, but most of the points of a trace are like this when we are zoomed in on
    //       a trace that has unsorted X values, so we want to be done with them as quickly as possible.

    if (finite && !penDown && (previousOutCode & pointOutCode) !== 0) {
      hasPendingPoint = true;
      pendingXPos = xPos;
      pendingYPos = yPos;
      previousOutCode = pointOutCode;

      continue;
    }

    // Determine whether we have a previous point and the segment between it and our point may be visible.

    const xPixel = Math.round(xPos);
    const connected = finite && (penDown || hasPendingPoint) && (previousOutCode & pointOutCode) === 0;

    if (connected && xPixel === column) {
      // Our point is in the same pixel column as the previous point (and our pen is therefore down since we don't have
      // a column otherwise), so update our minimum and maximum points if needed, and have our point be the last point
      // of our column.

      if (yPos < minYPos) {
        minIndex = i;
        minXPos = xPos;
        minYPos = yPos;
      } else if (yPos > maxYPos) {
        maxIndex = i;
        maxXPos = xPos;
        maxYPos = yPos;
      }

      lastIndex = i;
      lastXPos = xPos;
      lastYPos = yPos;
      previousOutCode = pointOutCode;

      continue;
    }

    // Our point is not part of our current column, so draw our current column, if any.

    if (firstIndex !== -1) {
      // Draw the minimum and maximum points of our column (in their original order) unless they are its first point
      // (which has already been drawn) or its last point (which we draw last), and skipping any point that is at the
      // same position as the point drawn before it (since it would result in a zero-length segment).

      const minIsFirst = minIndex < maxIndex;
      const firstExtremumIndex = minIsFirst ? minIndex : maxIndex;
      const secondExtremumIndex = minIsFirst ? maxIndex : minIndex;
      let drawnXPos = firstXPos;
      let drawnYPos = firstYPos;

      if (firstExtremumIndex !== firstIndex && firstExtremumIndex !== lastIndex) {
        const extremumXPos = minIsFirst ? minXPos : maxXPos;
        const extremumYPos = minIsFirst ? minYPos : maxYPos;

        if (extremumXPos !== drawnXPos || extremumYPos !== drawnYPos) {
          path.lineTo(extremumXPos, extremumYPos);

          drawnXPos = extremumXPos;
          drawnYPos = extremumYPos;
        }
      }

      if (secondExtremumIndex !== firstIndex && secondExtremumIndex !== lastIndex) {
        const extremumXPos = minIsFirst ? maxXPos : minXPos;
        const extremumYPos = minIsFirst ? maxYPos : minYPos;

        if (extremumXPos !== drawnXPos || extremumYPos !== drawnYPos) {
          path.lineTo(extremumXPos, extremumYPos);

          drawnXPos = extremumXPos;
          drawnYPos = extremumYPos;
        }
      }

      // Draw the last point of our column.

      if (lastIndex !== firstIndex && (lastXPos !== drawnXPos || lastYPos !== drawnYPos)) {
        path.lineTo(lastXPos, lastYPos);
      }

      firstIndex = -1;
    }

    if (!connected) {
      // Either our point is not finite or the segment between our previous point, if any, and our point cannot be seen.
      // So, break our path and, if our point is finite, keep track of it since it may be the start of a visible
      // segment.

      penDown = false;
      column = Number.NaN;
      hasPendingPoint = finite;
      pendingXPos = xPos;
      pendingYPos = yPos;
      previousOutCode = pointOutCode;

      continue;
    }

    // Start a new path from our pending point, if needed.

    if (!penDown) {
      path.moveTo(pendingXPos, pendingYPos);

      penDown = true;
      hasPendingPoint = false;
    }

    // Draw our point and start a new column with it.

    path.lineTo(xPos, yPos);

    column = xPixel;
    firstIndex = minIndex = maxIndex = lastIndex = i;
    firstXPos = minXPos = maxXPos = lastXPos = xPos;
    firstYPos = minYPos = maxYPos = lastYPos = yPos;
    previousOutCode = pointOutCode;
  }
};

// Level of detail.
// Note #1: linearPath() only draws the first, minimum, maximum, and last points of each pixel column, but it still has
//          to go through all the points of our trace to find them, i.e. it costs O(number of points). So, if the X
//          values of our trace are sorted and it has many more visible points than there are pixel columns, then we
//          first select those points using our level of detail (see levelOfDetailUtils.ts), which costs O(number of
//          pixel columns), and only give them to linearPath().
// Note #2: our columns are our pixel columns (i.e. those of linearPath()), so our selected points include all the
//          points that linearPath() would draw, i.e. our trace looks the same. The only exception is a pixel column in
//          which our trace goes beyond the top or bottom edge of our plotting area, since linearPath() then breaks our
//          path at points that we may not have selected, which may shift what gets drawn in that pixel column by a
//          fraction of a pixel.
// Note #3: we keep our level of detail up to date incrementally (see traceValues.ts).
// Note #4: the level of detail of a trace is shared with our hover (see hoveredIndex()), so that it doesn't need its
//          own (and therefore more memory). It keeps track of the values that it was last updated with (see Note #8 of
//          levelOfDetailUtils.ts), so each of its users only needs to update it with the values that it uses (see
//          updatedTraceLod()).
// Note #5: if the X values of our trace are not sorted (e.g. a phase plot), then linearPath() has to go through all of
//          its points. So, we first select the points that keep our trace within PATH_LOD_TOLERANCE canvas pixels of
//          what it would otherwise look like (along each axis) using our path level of detail (see
//          pathLevelOfDetailUtils.ts), and only give them to linearPath(). For a smooth trace, this means a few
//          thousand rather than millions of points, but not for a noisy trace (which our path level of detail can't
//          reduce, in which case we give all of its points to linearPath()).
// Note #6: linearPath() draws up to four points per pixel column, so a smooth trace which X values are sorted would get
//          drawn using thousands of segments, while a few hundred of them would make it look the same. So, unless its
//          points come from our path level of detail (which already simplifies it, see Note #5 and Note #7), we
//          simplify the path of our trace within SIMPLIFIED_PATH_TOLERANCE canvas pixels of what it would otherwise
//          look like (see simplifiedPathUtils.ts), since stroking a path costs about the same for each of its segments.
// Note #7: selecting the points of a trace which X values are sorted using our level of detail (see Note #1) costs
//          O(number of pixel columns), which is much more than what our path level of detail costs for a smooth trace
//          (e.g. about 0.2 ms rather than 0.01 ms per trace in Chrome). So, if our trace was smooth the last time that
//          we simplified its path (i.e. if its simplified path had at most SMOOTH_TRACE_RATIO times the number of
//          points that it would otherwise have had, see Note #6 and simplifiedPathUtils.ts), then we only go through
//          the points of our path level of detail that cover our visible points, if it has a level for our tolerance.
//          We don't do this for a trace that is not smooth (e.g. noisy data), since our path level of detail would cost
//          O(number of points) to find out that it can't reduce it (and again whenever its levels get rebuilt, e.g.
//          while a simulation is running). Neither do we do this for a trace whose points have changed since we last
//          built its path (other than its last point, see traceValues.ts), i.e. that has new points (e.g. while a
//          simulation is running) or new values (e.g. when plotting new data with the same number of points), since our
//          path level of detail would then have to process them (and be rebuilt for new values, or whenever the range
//          of its values gets bigger), while our (column) level of detail only selects the points of the columns that
//          they are in (see Note #6 of levelOfDetailUtils.ts).
// Note #8: simplifying the path of a trace that is not smooth (e.g. noisy data) hardly reduces its number of segments
//          while it costs some time (e.g. about 0.2 ms per noisy trace in Chrome), so we only simplify it every so
//          often, so that we still find out whether it has become smooth (e.g. once zoomed in, see TraceSmoothness in
//          simplifiedPathUtils.ts).
// Note #9: the level of our path level of detail that we need (see Note #7) costs O(number of points) to build the
//          first time (see Note #5 and Note #9 of pathLevelOfDetailUtils.ts), e.g. about 0.1 s for a trace of
//          10,000,000 points, i.e. about 1 s for ten such traces, which would freeze our plot (e.g. the first time that
//          we pan it, or when zooming in needs a finer level). So, we build it in the background, bit by bit (see
//          buildPathLevels()), and keep using our (column) level of detail until it is built. We stop building it if
//          the points of our trace change in the meantime (e.g. while a simulation is running), since we would only use
//          it once our trace gets drawn again with the same points.

const PATH_LOD_TOLERANCE = 0.25; // In canvas pixels, i.e. our traces are off by at most about 0.35 canvas pixels.
const SIMPLIFIED_PATH_TOLERANCE = 0.25; // In canvas pixels.
const SMOOTH_TRACE_RATIO = 0.25; // See Note #7 above.
const PATH_LEVEL_BUILD_POINTS = 65536; // Number of points that we go through at a time to build a path level.
const PATH_LEVEL_BUILD_TIME = 4; // Time (in milliseconds) after which we let the browser do something else (Note #9).

interface LinearPathPoints {
  xValues: Float64Array; // X values of the points to give to linearPath().
  yValues: Float64Array; // Y values of the points to give to linearPath().
  index0: number; // Index of the first point (included) to give to linearPath().
  index1: number; // Index of the last point (included) to give to linearPath().
  simplify: boolean; // Whether to simplify the path that linearPath() builds for our points (see Note #6 above).
  usesPathLevel: boolean; // Whether our points are those of a path level built in the background (see Note #9 above).
}

// The choices that we made to get the points of a trace, which depend on what we knew of our trace at the time (e.g.
// whether it was smooth), so that we can get the very same points again (see TraceStroke).

type LinearPathChoices = Pick<LinearPathPoints, 'simplify' | 'usesPathLevel'>;

const traceLods: levelOfDetailUtils.LevelOfDetail[] = [];
const pathLods: pathLevelOfDetailUtils.PathLevelOfDetail[] = [];
const traceSmoothnesses: TraceSmoothness[] = []; // Smoothness of our traces (see Note #7 and Note #8 above).

interface TracePoints {
  xValues: Float64Array; // X values of our trace.
  yValues: Float64Array; // Y values of our trace.
  count: number; // Number of points of our trace.
}

const tracePoints: TracePoints[] = []; // Points of our traces the last time that we built their path.

const traceSmoothness = (traceIndex: number): TraceSmoothness => {
  // Return the smoothness of the given trace, creating it if needed.

  traceSmoothnesses[traceIndex] ??= new TraceSmoothness();

  return traceSmoothnesses[traceIndex];
};

const updatedTraceLod = (
  traceIndex: number,
  xValues: Float64Array,
  yValues: Float64Array,
  count: number
): levelOfDetailUtils.LevelOfDetail => {
  // Return the level of detail of the given trace (creating it if needed), once updated for the given points (see Note
  // #4 above).

  traceLods[traceIndex] ??= levelOfDetailUtils.create();

  const lod = traceLods[traceIndex];

  levelOfDetailUtils.update(lod, xValues, yValues, count);

  return lod;
};

const pathLod = (traceIndex: number): pathLevelOfDetailUtils.PathLevelOfDetail => {
  // Return the path level of detail of the given trace, creating it if needed.

  pathLods[traceIndex] ??= pathLevelOfDetailUtils.create();

  return pathLods[traceIndex];
};

const pathLevelTolerances = (area: PathArea): [x: number, y: number] => {
  // Return the tolerances (in X and Y values) of the level of our path level of detail that we need for the given
  // plotting area (see Note #5 above).

  return [
    (PATH_LOD_TOLERANCE * (area.xMax - area.xMin)) / area.width,
    (PATH_LOD_TOLERANCE * (area.yMax - area.yMin)) / area.height
  ];
};

const selectedPathLevel = (
  traceIndex: number,
  xValues: Float64Array,
  yValues: Float64Array,
  count: number,
  area: PathArea
): pathLevelOfDetailUtils.PathLevel | undefined => {
  // Return the level of our path level of detail that keeps the given trace within our tolerance of what it would
  // otherwise look like in the given plotting area, if any (see Note #5 above), building it if needed.

  const lod = pathLod(traceIndex);
  const [xTolerance, yTolerance] = pathLevelTolerances(area);

  pathLevelOfDetailUtils.update(lod, xValues, yValues, count);

  return pathLevelOfDetailUtils.selectLevel(lod, xValues, yValues, xTolerance, yTolerance);
};

// The path levels that we are building in the background, by trace (see Note #9 above).

interface PathLevelBuild {
  xValues: Float64Array; // X values of our trace.
  yValues: Float64Array; // Y values of our trace.
  count: number; // Number of points of our trace.
  xTolerance: number; // Tolerances of the level that we need (see pathLevelTolerances()).
  yTolerance: number;
}

const pathLevelBuilds = new Map<number, PathLevelBuild>();
let pathLevelBuildsTimeoutId: ReturnType<typeof setTimeout> | undefined;

const builtPathLevel = (
  traceIndex: number,
  xValues: Float64Array,
  yValues: Float64Array,
  count: number,
  area: PathArea
): pathLevelOfDetailUtils.PathLevel | undefined => {
  // Return the level of our path level of detail that keeps the given trace within our tolerance of what it would
  // otherwise look like in the given plotting area, if any and if it is built, and otherwise have it built in the
  // background (see Note #9 above).

  const lod = pathLod(traceIndex);
  const [xTolerance, yTolerance] = pathLevelTolerances(area);

  if (pathLevelOfDetailUtils.buildLevel(lod, xValues, yValues, count, xTolerance, yTolerance, 0)) {
    return pathLevelOfDetailUtils.selectLevel(lod, xValues, yValues, xTolerance, yTolerance);
  }

  pathLevelBuilds.set(traceIndex, { xValues, yValues, count, xTolerance, yTolerance });

  pathLevelBuildsTimeoutId ??= setTimeout(buildPathLevels, common.NO_DELAY);

  return undefined;
};

const buildPathLevels = (): void => {
  // Build, bit by bit, the path levels that our traces need (see Note #9 above) for up to PATH_LEVEL_BUILD_TIME
  // milliseconds, and then let the browser do something else (e.g. draw a frame) before carrying on, if needed.

  pathLevelBuildsTimeoutId = undefined;

  const deadline = performance.now() + PATH_LEVEL_BUILD_TIME;

  for (const [traceIndex, build] of pathLevelBuilds) {
    if (performance.now() >= deadline) {
      break;
    }

    // Stop building the path level of a trace which points have changed since we were asked to build it (or which
    // doesn't get drawn using our level of detail anymore), since we only need it if our trace gets drawn again with
    // the same points (in which case we will be asked to build it again, see linearPathPoints()).

    const points = tracePoints[traceIndex];

    if (
      !props.levelOfDetail ||
      points?.xValues !== build.xValues ||
      points.yValues !== build.yValues ||
      points.count !== build.count
    ) {
      pathLevelBuilds.delete(traceIndex);

      continue;
    }

    // Build our path level until it is built or until we have to let the browser do something else.

    const lod = pathLod(traceIndex);
    let isBuilt = false;

    do {
      isBuilt = pathLevelOfDetailUtils.buildLevel(
        lod,
        build.xValues,
        build.yValues,
        build.count,
        build.xTolerance,
        build.yTolerance,
        PATH_LEVEL_BUILD_POINTS
      );
    } while (!isBuilt && performance.now() < deadline);

    if (isBuilt) {
      pathLevelBuilds.delete(traceIndex);
    }
  }

  if (pathLevelBuilds.size > 0) {
    pathLevelBuildsTimeoutId = setTimeout(buildPathLevels, common.NO_DELAY);
  }
};

const stopBuildingPathLevels = (): void => {
  // Stop building our path levels in the background, if we are.

  if (pathLevelBuildsTimeoutId !== undefined) {
    clearTimeout(pathLevelBuildsTimeoutId);

    pathLevelBuildsTimeoutId = undefined;
  }

  pathLevelBuilds.clear();
};

let selectionXValues = new Float64Array(0);
let selectionYValues = new Float64Array(0);

const selectionPoints = (
  xValues: Float64Array,
  yValues: Float64Array,
  indices: Int32Array,
  start: number,
  end: number,
  simplify: boolean,
  usesPathLevel: boolean = false
): LinearPathPoints => {
  // Return the points of the given trace which indices are from the given start (included) to the given end (excluded)
  // of the given indices, so that they can be given to linearPath().

  const nbOfPoints = end - start;

  if (selectionXValues.length < nbOfPoints) {
    selectionXValues = new Float64Array(indices.length);
    selectionYValues = new Float64Array(indices.length);
  }

  for (let i = 0; i < nbOfPoints; ++i) {
    const index = indices[start + i] as number;

    selectionXValues[i] = xValues[index] as number;
    selectionYValues[i] = yValues[index] as number;
  }

  return {
    xValues: selectionXValues,
    yValues: selectionYValues,
    index0: 0,
    index1: nbOfPoints - 1,
    simplify,
    usesPathLevel
  };
};

const linearPathPoints = (
  seriesIndex: number,
  xValues: Float64Array,
  yValues: Float64Array,
  index0: number,
  index1: number,
  area: PathArea,
  choices?: LinearPathChoices // The choices that we made the last time, if we are to get the very same points again.
): LinearPathPoints => {
  // Return the points of the given trace that linearPath() needs to go through (see Note #1 above), i.e. all of them if
  // we are not to use our level of detail (see Note #3 of our props), in which case we don't simplify our path either
  // (so that our trace gets drawn as is, see Note #6 above).

  const res: LinearPathPoints = {
    xValues,
    yValues,
    index0,
    index1,
    simplify: props.levelOfDetail && (choices?.simplify ?? traceSmoothness(seriesIndex - 1).simplifiesNextPath()),
    usesPathLevel: false
  };
  const count = Math.min(xValues.length, yValues.length);
  const previousPoints = tracePoints[seriesIndex - 1];
  const isUnchanged =
    previousPoints !== undefined &&
    previousPoints.count === count &&
    isContinuationOf(xValues, previousPoints.xValues) &&
    isContinuationOf(yValues, previousPoints.yValues);
  const nbOfColumns = Math.ceil(area.width) + 1;
  const minNbOfPoints = levelOfDetailUtils.MIN_POINTS_PER_COLUMN * nbOfColumns;
  const xFactor = area.width / (area.xMax - area.xMin);

  tracePoints[seriesIndex - 1] = { xValues, yValues, count };

  if (!props.levelOfDetail || !(xFactor > 0) || !Number.isFinite(xFactor)) {
    return res;
  }

  // Update our level of detail, from the first point that may have changed.
  // Note: we do this however few points our trace has, since our level of detail is what tells us whether our X values
  //       are sorted, in which case we only go through our visible points (see below), i.e. panning and zooming a trace
  //       that we are zoomed into doesn't cost O(number of points) (e.g. 30 noisy traces of 10,000 points of which 1%
  //       are visible get panned about 4.5 times faster in Chrome and 2.5 times faster in Firefox).

  const lod = updatedTraceLod(seriesIndex - 1, xValues, yValues, count);

  // Only go through the points that keep our trace within our tolerance of what it would otherwise look like, if our X
  // values are not sorted (see Note #5 above) and if we have many points.

  if (lod.sortedLength < count) {
    if (count <= minNbOfPoints) {
      return res;
    }

    const level = selectedPathLevel(seriesIndex - 1, xValues, yValues, count, area);

    return level ? selectionPoints(xValues, yValues, level.indices, 0, level.count, false) : res;
  }

  // Only go through our visible points, if our X values are sorted.
  // Note: linearPath() draws the points that are within its margin (i.e. the line width of our trace) of our plotting
  //       area, since part of what they draw can be seen, so we must go through them too.

  const margin = seriesLineWidth(seriesIndex) * area.pxRatio;
  const xMargin = margin / xFactor;
  const [start, end] = levelOfDetailUtils.visibleRange(
    lod,
    xValues,
    yValues,
    count,
    area.xMin - xMargin,
    area.xMax + xMargin
  );

  res.index0 = start;
  res.index1 = end - 1;

  // Only select the points that we go through, if we have many visible points.

  if (end - start <= minNbOfPoints) {
    return res;
  }

  const nbOfMarginColumns = Math.ceil(margin) + 1;
  const nbOfSelectionColumns = nbOfColumns + 2 * nbOfMarginColumns;

  // Only go through the points of our path level of detail that cover our visible points (see coveringRange() in
  // pathLevelOfDetailUtils.ts), if our trace was smooth the last time that we simplified it, if its points haven't
  // changed since we last built its path, if our path level of detail has a level that keeps our trace within our
  // tolerance (and it is built, see Note #9 above), and if that means going through fewer points than our (column)
  // level of detail could select, i.e. four per column (see Note #7 above).

  const level = (choices ? choices.usesPathLevel : traceSmoothnesses[seriesIndex - 1]?.isSmooth() && isUnchanged)
    ? builtPathLevel(seriesIndex - 1, xValues, yValues, count, area)
    : undefined;

  if (level) {
    const [levelStart, levelEnd] = pathLevelOfDetailUtils.coveringRange(level, start, end);

    if (levelEnd - levelStart <= 4 * nbOfSelectionColumns) {
      return selectionPoints(xValues, yValues, level.indices, levelStart, levelEnd, false, true);
    }
  }

  // Otherwise, only go through the points that linearPath() would draw (see Note #1 above).
  // Note: linearPath() rounds the X position of a point to determine its pixel column, so our columns start half a
  //       pixel before the pixel column of the left edge of our plotting area, less the columns that cover the margin
  //       of linearPath() (and likewise after its right edge).

  const xMin = area.xMin + (Math.round(area.left) - 0.5 - area.left - nbOfMarginColumns) / xFactor;
  const xMax = xMin + nbOfSelectionColumns / xFactor;
  const selection = levelOfDetailUtils.selectPoints(
    lod,
    xValues,
    yValues,
    start,
    end,
    xMin,
    xMax,
    nbOfSelectionColumns
  );

  return selectionPoints(xValues, yValues, selection.indices, 0, selection.nbOfPoints, res.simplify);
};

// The number of points that we went through for each of our traces the last time that we built its path and its markers
// (see strokeTrace(), markerPaths(), and pointCounts()).

const drawnPoints: number[] = [];
const drawnMarkerPoints: number[] = [];

// Firefox's accelerated Canvas 2D (i.e. DrawTargetWebgl) needs some help to draw our traces and markers quickly.
// Note #1: Firefox only strokes a path on the GPU if it has no more than 4,000 points (see the
//          gfx.canvas.accelerated.gpu-path-complexity preference) and if the GPU data of its stroke fits in its buffer,
//          and otherwise rasterises it in software, which is very slow for a dense path (e.g. 135 ms rather than 6 ms
//          per frame for three noisy traces of 10,000 points). So, in Firefox, we split the path of a trace into paths
//          of at most FIREFOX_MAX_PATH_POINTS points (see chunkedPathUtils.ts), i.e. well below 4,000 points so that
//          the GPU data of their stroke also fits in its buffer.
// Note #2: Firefox stops accelerating a canvas if, for more than 30% of its frames, more than 66% of its draws needed
//          new GPU data (i.e. were "cache misses"), which is the case of every path that we stroke since our paths are
//          new every time that our plot gets drawn (e.g. while panning or zooming). So, with many traces (e.g. 100
//          noisy traces of 1,000 points), our canvas would stop being accelerated, i.e. would get drawn in software,
//          which is many times slower (e.g. 630 ms rather than 20 ms per frame). To prevent this, we fill a transparent
//          pixel for each path that we fill or stroke, which Firefox counts as a draw that needs no new GPU data, while
//          it draws nothing.
// Note #3: Firefox caches the GPU data of a path regardless of where it gets drawn, i.e. it only depends on its offset
//          from its bounds (quantised to 1/16 of a pixel, see HashPath() and PathCacheEntry::MatchesPath() in
//          DrawTargetWebgl.cpp). So, the markers of a trace, which all have the same path (see MarkerDrawer), only need
//          new GPU data for the first few of them, i.e. we only fill a transparent pixel for at most
//          FIREFOX_MAX_MARKER_CACHE_MISSES markers of a trace. Otherwise, a dense trace with markers (e.g. 100,000
//          markers) would need as many extra draws.

const FIREFOX_MAX_PATH_POINTS = 2000; // See Note #1 above.
const FIREFOX_MAX_MARKER_CACHE_MISSES = 256; // See Note #3 above, i.e. 16 x 16 offsets of 1/16 of a pixel.

const isFirefox = typeof navigator !== 'undefined' && navigator.userAgent.includes('Firefox/');

// Whether we dash our traces ourselves (see dashedPathUtils.ts) rather than have our browser do it, which we do unless
// our browser is Safari (or any browser that uses WebKit, e.g. any browser on iOS), since it dashes a dense trace
// faster than it strokes our dashes, unlike Chrome and Firefox (see Note #1 of dashedPathUtils.ts).

const isWebKit =
  typeof navigator !== 'undefined' &&
  navigator.userAgent.includes('AppleWebKit/') &&
  !/Chrom(e|ium)\//.test(navigator.userAgent);
const DASHES_TRACES = !isWebKit;

let nbOfDrawnPaths = 0; // Number of paths filled or stroked since our plot was last drawn (see Note #2 above).

const fillTransparentPixels = (u: uPlot): void => {
  // Fill a transparent pixel for each path that we have filled or stroked since our plot was last drawn, if we are in
  // Firefox (see Note #2 above).
  // Note: this gets called once our traces have been drawn (see the draw hook in createPlot()), and uPlot caches the
  //       state of its context, so we must restore it once we are done.

  if (!isFirefox || !nbOfDrawnPaths) {
    return;
  }

  const context = u.ctx;

  context.save();

  context.fillStyle = 'transparent';

  for (let i = 0; i < nbOfDrawnPaths; ++i) {
    context.fillRect(0, 0, 1, 1);
  }

  context.restore();

  nbOfDrawnPaths = 0;
};

interface TracePaths {
  // The paths of a trace, to be stroked one after the other, using the given dash pattern (in canvas pixels), if any
  // (i.e. if we don't dash our trace ourselves, see DASHES_TRACES), and their own dash offset (see Note #3 of
  // chunkedPathUtils.ts).

  paths: Path2D[];
  dash: number[];
  dashOffsets: number[];
}

const strokeTracePaths = (context: CanvasRenderingContext2D, tracePaths: TracePaths): void => {
  // Stroke the given paths of a trace on uPlot's context (see strokeTrace()), dashing them, if needed.
  // Note: uPlot caches the dash pattern of its context, so we restore it once we are done.

  const { paths, dash, dashOffsets } = tracePaths;
  const isDashed = dash.length > 0;
  const previousDash = isDashed ? context.getLineDash() : [];
  const previousDashOffset = context.lineDashOffset;

  if (isDashed) {
    context.setLineDash(dash);
  }

  for (let i = 0; i < paths.length; ++i) {
    if (isDashed) {
      context.lineDashOffset = dashOffsets[i] ?? 0;
    }

    context.stroke(paths[i] as Path2D);
  }

  if (isDashed) {
    context.setLineDash(previousDash);

    context.lineDashOffset = previousDashOffset;
  }
};

const strokeTrace = (
  u: uPlot,
  seriesIndex: number,
  index0: number,
  index1: number,
  choices?: LinearPathChoices, // The choices that we made to stroke our trace, if we have (see TraceStroke).
  tracePaths?: TracePaths // Where to keep the paths that we stroke, if they are to be kept (see TraceStroke).
): LinearPathChoices => {
  // Stroke our trace on uPlot's context (which has the style of our trace and which is clipped to our plotting area,
  // see TraceStroke), using our linear path builder (see linearPath()) and our level of detail (see
  // linearPathPoints()), keeping track of the number of points that we go through, and simplifying our path, if needed
  // (see Note #6 of our level of detail). Also, stroke our path in several goes, if needed (see chunkedPathUtils.ts
  // and, for Firefox, above), and dash it, if needed (see PlotLineStyle).
  // Note #1: we build our path as the current path of uPlot's context rather than as a Path2D object, which would need
  //          to be garbage collected for its memory to be released (see Note #4 of chunkedPathUtils.ts), unless our
  //          paths are to be kept, i.e. unless our trace is being stroked again (see TraceStroke).
  // Note #2: linearPath() draws each of the points that it goes through at most once, so our path may only have more
  //          than a given number of points if we go through more than that.
  // Note #3: uPlot knows nothing about the dash pattern of our trace (it could only dash all the paths of a trace with
  //          the same dash offset, see Note #3 of chunkedPathUtils.ts). So, we either dash our trace ourselves, i.e.
  //          our path only has the dashes of our trace and we stroke it as a solid line (see DASHES_TRACES), or we set
  //          the dash pattern (in canvas pixels) and the dash offset of its context ourselves, in which case we restore
  //          them once we are done since uPlot caches the dash pattern of its context.
  // Note #4: we return the choices that we made to get the points of our trace (see linearPathPoints()), so that our
  //          trace can be stroked the very same way again.

  const [xValues, yValues] = seriesData(u, seriesIndex) ?? [];
  const area = pathArea(u);
  const lineStyle = seriesLineStyle(seriesIndex);
  let nbOfDrawnPoints = 0;
  let res: LinearPathChoices = choices ?? { simplify: false, usesPathLevel: false };

  if (xValues && yValues && area && lineStyle.type !== 'none') {
    const context = u.ctx;
    const points = linearPathPoints(seriesIndex, xValues, yValues, index0, index1, area, choices);
    const lastIndex = Math.min(points.index1, points.xValues.length - 1, points.yValues.length - 1);
    const maxPathPoints = isFirefox ? FIREFOX_MAX_PATH_POINTS : MAX_PATH_POINTS;

    nbOfDrawnPoints = Math.max(0, lastIndex - points.index0 + 1);
    res = choices ?? { simplify: points.simplify, usesPathLevel: points.usesPathLevel };

    const dash = lineStyleUtils.dashPattern(lineStyle.type, lineStyle.thickness, area.pxRatio);
    const isDashed = dash.length > 0;
    const dashesTrace = isDashed && DASHES_TRACES; // Whether we dash our trace ourselves (see DASHES_TRACES).
    const isContextDashed = isDashed && !dashesTrace; // Whether our browser dashes our trace.
    const isDirectlyDashed = isContextDashed && !tracePaths;
    const previousDash = isDirectlyDashed ? context.getLineDash() : [];
    const previousDashOffset = context.lineDashOffset;

    if (isDirectlyDashed) {
      context.setLineDash(dash);

      context.lineDashOffset = 0;
    }

    // Build our path, either as paths that we keep, or stroking it as we go if it may have too many points to be
    // stroked in one go. If we dash our trace ourselves, then we only add to our path the dashes that can be seen, i.e.
    // those that are in our plotting area, give or take the width of our line (see Note #3 of dashedPathUtils.ts). Our
    // path then gets the points of our dashes, i.e. many more points than we go through, so our dashed path is the one
    // to tell us when it needs another path (see Note #4 of dashedPathUtils.ts), which it does at the very same places
    // whether we keep our paths or not, i.e. either way, our trace looks the very same (see Note #5 of
    // dashedPathUtils.ts).

    const keptPath =
      tracePaths && !dashesTrace ? createChunkedPath(() => new Path2D(), maxPathPoints, isContextDashed) : undefined;
    const keptDashPaths: Path2D[] = [];
    const strokedPath =
      !tracePaths && !dashesTrace && nbOfDrawnPoints > maxPathPoints
        ? createStrokedPath(context, maxPathPoints, isContextDashed)
        : undefined;
    let nbOfDashStrokes = 0;

    const nextDashPath = tracePaths
      ? (): Path2D => {
          const dashPath = new Path2D();

          keptDashPaths.push(dashPath);

          return dashPath;
        }
      : (): CanvasRenderingContext2D => {
          context.stroke();
          context.beginPath();

          ++nbOfDashStrokes;

          return context;
        };

    if (!tracePaths && !strokedPath) {
      context.beginPath();
    }

    const lineWidth = lineStyle.thickness * area.pxRatio;
    const dashMargin = lineWidth + 1;

    const simplifiedPath = new SimplifiedPath(
      dashesTrace
        ? new DashedPath(
            tracePaths ? nextDashPath() : context,
            dash,
            area.left - dashMargin,
            area.top - dashMargin,
            area.left + area.width + dashMargin,
            area.top + area.height + dashMargin,
            maxPathPoints,
            nextDashPath
          )
        : (keptPath ?? strokedPath ?? context),
      points.simplify ? SIMPLIFIED_PATH_TOLERANCE : 0,
      SMOOTH_TRACE_RATIO * nbOfDrawnPoints
    );

    linearPath(simplifiedPath, points.xValues, points.yValues, points.index0, points.index1, area, lineWidth);

    simplifiedPath.end();

    // Stroke our paths, if we keep them, or our path (or what is left of it), in which case we leave uPlot's context
    // without it (so that it doesn't hold on to its memory until uPlot draws something else).

    if (tracePaths) {
      tracePaths.paths = keptPath?.paths ?? keptDashPaths;
      tracePaths.dash = isContextDashed ? dash : [];
      tracePaths.dashOffsets = keptPath?.dashOffsets ?? [];

      strokeTracePaths(context, tracePaths);

      nbOfDrawnPaths += tracePaths.paths.length;
    } else if (strokedPath) {
      nbOfDrawnPaths += strokedPath.end();
    } else {
      context.stroke();
      context.beginPath();

      nbOfDrawnPaths += nbOfDashStrokes + 1;
    }

    if (isDirectlyDashed) {
      context.setLineDash(previousDash);

      context.lineDashOffset = previousDashOffset;
    }

    // Keep track of whether our trace is smooth (see Note #7 and Note #8 of our level of detail), unless we have
    // stroked the very same path before, in which case we already have.

    if (!choices) {
      traceSmoothness(seriesIndex - 1).update(simplifiedPath, SMOOTH_TRACE_RATIO);
    }
  }

  drawnPoints[seriesIndex - 1] = nbOfDrawnPoints;

  return res;
};

let emptyPath: Path2D | undefined;

class TraceStroke extends Map<string, Path2D> {
  // The stroke of a trace, which uPlot "strokes", but which we stroke ourselves (see strokeTrace()).
  // Note #1: uPlot strokes each path of a map using its key as its style (see doStroke() in uPlot), which it does once
  //          it has set the line width (and so on) of its context and has clipped it to our plotting area (give or take
  //          half our line width). So, a map lets us stroke our trace however we want, which we do after having uPlot
  //          "stroke" an empty path with the colour of our trace, so that the stroke style of its context (which it
  //          caches) is that of our trace.
  // Note #2: uPlot builds the paths of our traces before it draws any of them and only builds them again when it has
  //          to, i.e. not when our plot only needs to be redrawn (e.g. when a trace gets highlighted, see
  //          highlightTrace()), in which case it strokes us again. The first time that we get stroked (e.g. whenever
  //          our plot gets panned or zoomed), we build and stroke our path on uPlot's context, i.e. without creating
  //          any Path2D object (see Note #4 of chunkedPathUtils.ts). The second time, we build it as Path2D objects,
  //          which we keep, so that we only have to stroke them from then on (e.g. 0.1 ms rather than 7 ms for 30 noisy
  //          traces of 10,000 points in Chrome), i.e. hovering our legend items is as cheap as it can be.
  // Note #3: the points that we go through and whether we simplify our path depend on what we know of our trace, which
  //          changes from one path to the next (see TraceSmoothness in simplifiedPathUtils.ts and Note #9 of our level
  //          of detail), and a path that is built from other points is not quite the same (e.g. a dashed trace doesn't
  //          have its dashes at the very same place). So, we build our path the second time using the choices that we
  //          made the first time, i.e. our trace looks the same for as long as uPlot doesn't build its path again.

  private readonly u: uPlot;
  private readonly seriesIndex: number;
  private readonly index0: number;
  private readonly index1: number;
  private choices: LinearPathChoices | undefined; // Undefined until we get stroked.
  private paths: TracePaths | undefined; // Undefined until we get stroked again.

  constructor(u: uPlot, seriesIndex: number, index0: number, index1: number) {
    super();

    this.u = u;
    this.seriesIndex = seriesIndex;
    this.index0 = index0;
    this.index1 = index1;
  }

  override forEach(callback: (path: Path2D, style: string, map: Map<string, Path2D>) => void): void {
    emptyPath ??= new Path2D();

    callback(emptyPath, seriesColor(this.seriesIndex), this);

    if (this.paths) {
      strokeTracePaths(this.u.ctx, this.paths);

      return;
    }

    if (this.choices) {
      this.paths = { paths: [], dash: [], dashOffsets: [] };
    }

    this.choices = strokeTrace(this.u, this.seriesIndex, this.index0, this.index1, this.choices, this.paths);
  }
}

const linearPaths: uPlot.Series.PathBuilder = (u: uPlot, seriesIndex: number, index0: number, index1: number) => {
  // Have our trace stroked by us rather than by uPlot (see TraceStroke), unless it has no line (see PlotLineStyle), in
  // which case there is nothing to stroke, i.e. we don't go through any of its points.

  const hasLine = seriesLineStyle(seriesIndex).type !== 'none';

  if (!hasLine) {
    drawnPoints[seriesIndex - 1] = 0;
  }

  return {
    stroke: hasLine ? new TraceStroke(u, seriesIndex, index0, index1) : null,
    fill: null,
    clip: null,
    flags: 0
  };
};

// Our markers (see markerStyleUtils.ts).
// Note #1: we only go through the points of a trace that may have a marker in our plotting area (i.e. within reach of
//          it), i.e. only through its visible points if its X values are sorted (see Note #1 of our level of detail),
//          and we only draw at most one marker per (CSS) pixel (see Note #3 of markerStyleUtils.ts).
// Note #2: like Plotly, we draw our markers one by one, i.e. we fill and/or stroke a marker before the next one, so
//          that a marker covers the ones that were drawn before it and transparent markers build up where they overlap.
//          This is also much faster than filling many markers as one path (e.g. 0.2 s rather than 54 s for 100,000
//          circles in Chrome), which gets slower the more shapes a path has.
// Note #3: uPlot's markers path builder clips our markers to our plotting area extended by a marker's diameter on each
//          side, i.e. our markers could be drawn over our axes, hence we use our own, which clips them to our plotting
//          area (as does our SVG export).

const markerPoints = (
  seriesIndex: number | undefined, // So that we can use our level of detail, if given (see Note #1 above).
  xValues: Float64Array,
  yValues: Float64Array,
  area: PathArea,
  reach: number, // How far from its point a marker may get drawn, in the coordinates of our area.
  callback: (x: number, y: number) => void
): number => {
  // Call the given callback for each point of the given trace that gets a marker (see Note #1 above), with its position
  // in the coordinates of the given area, and return the number of points that we went through.

  const { left, top, width, height, xMin, xMax, yMin, yMax } = area;
  const xFactor = width / (xMax - xMin);
  const yFactor = height / (yMax - yMin);
  const bottom = top + height;
  const count = Math.min(xValues.length, yValues.length);
  let index0 = 0;
  let index1 = count - 1;

  // Only go through our visible points, if our X values are sorted, however few points our trace has (see
  // linearPathPoints()).

  if (seriesIndex !== undefined && props.levelOfDetail && xFactor > 0 && Number.isFinite(xFactor)) {
    const lod = updatedTraceLod(seriesIndex - 1, xValues, yValues, count);

    if (lod.sortedLength >= count) {
      const xMargin = reach / xFactor;
      const [start, end] = levelOfDetailUtils.visibleRange(
        lod,
        xValues,
        yValues,
        count,
        xMin - xMargin,
        xMax + xMargin
      );

      index0 = start;
      index1 = end - 1;
    }
  }

  // Go through our points, skipping those that are not finite, those that are out of reach of our area, and those that
  // are in a pixel that already has a marker.

  const grid = new markerStyleUtils.MarkerGrid(
    left - reach,
    top - reach,
    width + 2 * reach,
    height + 2 * reach,
    area.pxRatio
  );

  for (let i = index0; i <= index1; ++i) {
    const x = xValues[i] as number;
    const y = yValues[i] as number;

    if (Number.isFinite(x) && Number.isFinite(y)) {
      const xPos = left + (x - xMin) * xFactor;
      const yPos = bottom - (y - yMin) * yFactor;

      if (grid.add(xPos, yPos)) {
        callback(xPos, yPos);
      }
    }
  }

  return Math.max(0, index1 - index0 + 1);
};

const markerPositions = (
  drawing: markerStyleUtils.MarkerDrawing,
  seriesIndex: number | undefined,
  xValues: Float64Array,
  yValues: Float64Array,
  area: PathArea
): { positions: number[]; nbOfPoints: number } => {
  // Return the position of the markers of the given trace, drawn as given, in the coordinates of the given area (as X
  // and Y pairs), and the number of points that we went through (see markerPoints()).

  const positions: number[] = [];
  const nbOfPoints = markerPoints(seriesIndex, xValues, yValues, area, drawing.reach, (x: number, y: number) => {
    positions.push(x, y);
  });

  return { positions, nbOfPoints };
};

class MarkerDrawer extends Map<string, Path2D> {
  // Some markers that uPlot "fills", but which we draw ourselves, one by one (see Note #2 above), using the colours and
  // line width that uPlot has set for them (see markerPaths()).
  // Note: uPlot fills the paths of a map (see doFill() in uPlot), so a map lets us draw our markers however we want.
  //       uPlot caches the style of its context, so we restore what we change once we are done.

  private readonly context: CanvasRenderingContext2D;
  private readonly drawing: markerStyleUtils.MarkerDrawing;
  private readonly positions: number[];

  constructor(context: CanvasRenderingContext2D, drawing: markerStyleUtils.MarkerDrawing, positions: number[]) {
    super();

    this.context = context;
    this.drawing = drawing;
    this.positions = positions;
  }

  override forEach(): void {
    const context = this.context;
    const { type, half, grow, fill, stroke } = this.drawing;
    const positions = this.positions;
    const previousLineJoin = context.lineJoin;
    const previousLineCap = context.lineCap;

    context.lineJoin = 'miter';
    context.lineCap = 'butt';

    for (let i = 0; i < positions.length; i += 2) {
      context.beginPath();

      markerStyleUtils.addMarker(context, type, positions[i] as number, positions[i + 1] as number, half, grow);

      if (fill) {
        context.fill();
      }

      if (stroke) {
        context.stroke();
      }
    }

    context.lineJoin = previousLineJoin;
    context.lineCap = previousLineCap;
  }
}

const markerPaths: uPlot.Series.Points.PathBuilder = (u: uPlot, seriesIndex: number) => {
  // Use our markers path builder, which draws our markers one by one (see MarkerDrawer), using their own colours and
  // line width (rather than those of our series), and clips them to our plotting area (see Note #3 above).

  const [xValues, yValues] = seriesData(u, seriesIndex) ?? [];
  const area = pathArea(u);
  const markers = seriesMarkers(seriesIndex);
  const drawing = markers && area ? markerStyleUtils.markerDrawing(markers, area.pxRatio) : undefined;
  const clip = new Path2D();
  const { left, top, width, height } = u.bbox;
  let drawer: MarkerDrawer | null = null;
  let nbOfDrawnPoints = 0;

  clip.rect(left, top, width, height);

  if (xValues && yValues && area && drawing) {
    const { positions, nbOfPoints } = markerPositions(drawing, seriesIndex, xValues, yValues, area);

    drawer = positions.length ? new MarkerDrawer(u.ctx, drawing, positions) : null;
    nbOfDrawnPoints = nbOfPoints;
    nbOfDrawnPaths +=
      Math.min(0.5 * positions.length, FIREFOX_MAX_MARKER_CACHE_MISSES) *
      (Number(!!drawing.fill) + Number(!!drawing.stroke)); // See Note #3 of Firefox's accelerated Canvas 2D.
  }

  drawnMarkerPoints[seriesIndex - 1] = nbOfDrawnPoints;

  return {
    fill: drawer,
    stroke: null,
    clip,
    flags: 0,
    _fill: drawing?.fill,
    _stroke: drawing?.stroke,
    _width: drawing && area ? drawing.lineWidth / area.pxRatio : 0

    // Note: uPlot's types don't allow a map for the paths of markers, but uPlot fills it like it does for the paths of
    //       a trace (see MarkerDrawer).
  } as unknown as uPlot.Series.Points.Paths;
};

const forgetRemovedTraces = (nbOfTraces: number): void => {
  // Forget about the levels of detail, smoothness, hover searches, and drawn points of the traces that we don't have
  // anymore (e.g. if our data now has fewer traces, or none at all), so that they don't keep using memory (and a
  // reference to our old data).
  // Note: this gets called whenever our data gets updated (see plotData()).

  for (const array of [
    pathLods,
    traceLods,
    traceSmoothnesses,
    tracePoints,
    hoverSearches,
    drawnPoints,
    drawnMarkerPoints
  ]) {
    if (array.length > nbOfTraces) {
      array.length = nbOfTraces;
    }
  }
};

// The last point of our visible traces when our data is live (e.g. while a simulation is running), which is shown using
// an overlay (see PlotLivePointsWidget.vue).
// Note: our live points are updated whenever our plot gets drawn (e.g. when our data gets updated, when we zoom in/out,
//       or when a trace gets highlighted), and our exports are not affected (which is what we want since they are only
//       a visual aid). The last point of a trace is its last point with finite X and Y values, if any.

const livePointsRef = vue.useTemplateRef<InstanceType<typeof PlotLivePointsWidget>>('livePointsRef');

const updateLivePoints = (u: uPlot | undefined): void => {
  // Determine the position (in CSS pixels, relative to our plotting area) of the last point of our visible traces, if
  // our data is live.

  if (!props.live || !u) {
    livePointsRef.value?.setPoints(plotRect.value, []);

    return;
  }

  const newLivePoints: PlotLivePoint[] = [];

  for (let seriesIndex = 1; seriesIndex < u.series.length; ++seriesIndex) {
    // Make sure that our trace is visible and that it has some data.

    const [xValues, yValues] = seriesData(u, seriesIndex) ?? [];
    const color = traceColor(seriesIndex - 1);

    if (!u.series[seriesIndex]?.show || !xValues || !yValues) {
      continue;
    }

    // Find the last point of our trace that has finite X and Y values, if any.

    let i = Math.min(xValues.length, yValues.length) - 1;

    while (i >= 0 && !(Number.isFinite(xValues[i]) && Number.isFinite(yValues[i]))) {
      --i;
    }

    if (i < 0) {
      continue;
    }

    // Convert the last point of our trace to the coordinates of our plotting area (in CSS pixels).

    const x = u.valToPos(xValues[i] as number, 'x');
    const y = u.valToPos(yValues[i] as number, 'y');

    if (Number.isFinite(x) && Number.isFinite(y)) {
      newLivePoints.push({ x, y, color, alpha: seriesAlpha(seriesIndex - 1) });
    }
  }

  livePointsRef.value?.setPoints(plotRect.value, newLivePoints);
};

const setPlotSize = (u: uPlot, width: number, height: number): void => {
  // Set the size of our plot.
  // Note: if some of our visible traces have markers, then our autorange depends on the length of our axes (since the
  //       padding for markers is in pixels), so we need to autorange our axes again, which we do by resetting our data.
  //       The same goes if our last autorange of an axis fell back to a tight range since our axis had no length (see
  //       autoRange()).

  u.batch(() => {
    u.setSize({ width, height });

    if (anyMarkers(u) || lengthlessAutoRanges.x || lengthlessAutoRanges.y) {
      u.setData(u.data);
    }
  });
};

// Hover functionality, i.e. a tooltip that lists the value of each of our visible traces at the X value that is under
// the mouse pointer (like Plotly's 'x unified' hover mode), with a vertical guide line at that X value and the
// corresponding points of our traces highlighted.
// Note #1: a trace which X values are not sorted (e.g. a phase plot) doesn't have one value per X value, so we use its
//          point that is closest to the mouse pointer instead (like Plotly's 'closest' hover mode).
// Note #2: if our X axis is synchronised with other plots (see axisSyncers), then we show our hover guide and tooltip
//          at the X value at which another plot of our group is hovered, if any (and we are not hovered ourselves), so
//          that the values of all of our plots can be read at once. We then do as if the mouse pointer was at that X
//          value and at the same relative height as the mouse pointer (or finger) in the hovered plot, i.e. our tooltip
//          is next to our guide line at that height. So, like when we are hovered ourselves, our guide line is at the X
//          value of our point that is the closest to that X value (which may not be that X value if our X values are
//          not the same as those of the hovered plot), so that it goes through our highlighted points and our tooltip
//          shows the X value of its values. Also, for a trace which X values are not sorted (see Note #1), we use its
//          point that is closest to that position, if any is close enough to it.
// Note #3: our hover tooltip is appended outside of our plot (see appendTo), so it doesn't get clipped with it. So, if
//          another plot of our X axis synchronisation group is hovered, then we only show our hover tooltip if we are
//          to (see syncHoverTooltip) and if some of our highlighted points are visible, i.e. within the visible part of
//          our plotting area (see common.visibleBounds()), and we keep it within that visible part (as much as
//          possible). Otherwise (e.g. if we are in a scrollable container and got partly or fully scrolled out of
//          view), our hover tooltip could be shown at the edge of our window, on top of those of the other plots of our
//          group that are not visible either. Our hover guide and points are still shown, though, since they get
//          clipped with our plot.
// Note #4: the hover tooltips of several plots may be shown at once (see Note #2), in which case they could overlap one
//          another (e.g. the hover tooltip of a plot may extend over a plot next to it, where the hover tooltip of that
//          plot is). So, like Plotly with its hover labels, we move them up or down, as little as possible, so that
//          they don't (see tooltipUtils.layOutTooltips()). They are stacked in the order of what they point to (i.e.
//          the mouse pointer or finger in the plot that is hovered and our guide line in the others, see
//          tooltipUtils.hoverTooltipBox()), so that the hover tooltip of a plot that is above another plot is always
//          above that of that other plot. The hover tooltip of the plot that is hovered moves as little as possible
//          (since it follows the mouse pointer or finger), so the others move around it, unless there isn't enough room
//          for them. They also stay within their bounds (see Note #3), if possible, and within our window, so that they
//          are fully visible, which means that they may still overlap if there isn't enough room for them.

interface HoverPoint {
  seriesIndex: number;
  x: number;
  y: number;
  color: string;
  marker: markerStyleUtils.LegendMarker | undefined; // Our marker, if any (see hoverMarker()).
}

interface HoverRow {
  seriesIndex: number;
  name: string;
  value: string;
  legendItem: LegendItem; // For our swatch.
}

interface Hover {
  local: boolean; // Whether we are hovered ourselves, rather than another plot of our X axis synchronisation group.
  xValue: number; // The X value of our guide line (as it is plotted).
  yFraction: number; // The relative height of the mouse pointer (or finger) in the hovered plot.
  clientX: number;
  clientY: number;
  tooltip: boolean; // Whether we show our hover tooltip (see Note #3 of the hover functionality section).
  bounds: common.ClientBounds | undefined; // Where our hover tooltip must be (see Note #3), if not just in our window.
  aboveFinger: boolean;
  guideX: number;
  guideWidth: number;
  points: HoverPoint[];
  x: string;
  rows: HoverRow[];
  otherRows: number;
}

// What identifies our hover tooltip when laying out hover tooltips (see Note #4 above).
// Note: it is empty since only its identity matters, i.e. each plot has its own object.

const HOVER_TOOLTIP_KEY = {};

const hover = vue.shallowRef<Hover | null>(null);
let hoverRafId: number | undefined;
let groupHover: SyncHover | undefined; // Where another plot of our X axis synchronisation group is hovered, if any.
let hoverMainDivRect: DOMRect | undefined; // Where our main div was when we last updated our hover, if ever.

vue.watch(hoverTooltipRef, (tooltip: HTMLElement | null) => {
  // Stop our hover tooltip from being laid out with those of other plots once it is not shown anymore (see Note #4 of
  // the hover functionality section).

  if (!tooltip) {
    tooltipUtils.removeTooltip(HOVER_TOOLTIP_KEY);
  }
});

// Whether we show our hover tooltip when another plot of our X axis synchronisation group is hovered (see Note #3 of
// the hover functionality section), i.e. what our syncHoverTooltip prop says when we get created, and what our group
// says while we are in one (see joinAxisSyncGroup()), unless the user has since changed it using the context menu of a
// plot of our group (see toggleSyncHoverTooltip()) or our syncHoverTooltip prop has since changed, in which case it
// gets changed for our whole group.
// Note #1: the setting is kept by our group rather than by each of its plots, so that a plot that joins our group
//          behaves like the other plots of our group, whatever its syncHoverTooltip prop says (as for the range and the
//          scale of our X axis), even if its parent set that prop when it got created (see Note #7).
// Note #2: like for our legend (see legendEnabled), we tell our parent when our setting changes (e.g. because the user
//          changed it or because we adopted that of a group that we joined), so that our syncHoverTooltip prop can say
//          the same (e.g. using v-model:syncHoverTooltip), but only if our syncHoverTooltip prop doesn't already say
//          it, i.e. not if our parent already set it to our new setting.
// Note #3: our syncHoverTooltip prop is only used when we get created and when it changes (see its watcher below), so
//          our parent must keep it in sync with our setting (see Note #2) to be able to set it to the value that it
//          already has (e.g. to hide our hover tooltip after we adopted the setting of a group that we joined while our
//          prop was false). If our parent doesn't apply our update:syncHoverTooltip event (e.g. if it keeps our prop at
//          true after the user or another plot of our group changed our setting to false), then our prop and our
//          setting differ until our parent changes our prop, at which point we use it (as for our legend, see
//          legendEnabled).
// Note #4: our parent may change our syncHoverTooltip and xAxisSync props at the same time (e.g. when restoring some
//          saved settings), in which case the watchers of both props get triggered in an order that depends on the
//          order in which our props got set. Our props are all set by then, so if our syncHoverTooltip prop watcher
//          sees that our xAxisSync prop is not the group that we are in (see xAxisSyncGroup), then it doesn't change
//          the setting of the group that we are about to leave, but it lets joinAxisSyncGroup() give our new setting to
//          our new group (see hoverTooltipPropPending), rather than have us adopt the setting of our new group. If our
//          group gets changed first, then we adopt the setting of our new group, before our syncHoverTooltip prop
//          watcher gives it our new setting. Either way, our new setting applies to our new group, as if our
//          syncHoverTooltip prop had changed after our xAxisSync prop.
// Note #5: when we leave our group (be it to join another group, to create a new one, or not to be in a group anymore),
//          we keep our setting, i.e. that of the group that we leave, which is also what we give to a new group that we
//          create (see joinAxisSyncGroup()). Going back to what our syncHoverTooltip prop says would otherwise lose
//          what the user chose using the context menu of a plot of our previous group if our parent doesn't use
//          v-model:syncHoverTooltip (see Note #3). With v-model:syncHoverTooltip, our syncHoverTooltip prop says the
//          same as our setting anyway (see Note #2).
// Note #6: our syncHoverTooltip prop may change to what our setting already is, i.e. what our group already has (e.g.
//          with v-model:syncHoverTooltip, our parent sets our prop to the setting that we told it about, see Note #2,
//          after we got it from another plot of our group or the user changed it using our context menu). Giving it to
//          our group again would have each of its plots give it to all the others when they all use
//          v-model:syncHoverTooltip (i.e. the number of updates would grow with the square of the number of plots in
//          our group), so we don't do it then. This doesn't rely on our parent applying our update:syncHoverTooltip
//          event (see Note #3), since, while we are in a group, our setting is always that of our group (see Note #1),
//          i.e. comparing our new setting to ours is the same as comparing it to that of our group.
// Note #7: we adopt the setting of the group that we join when we get created, even if our parent set our
//          syncHoverTooltip prop (e.g. using v-model:syncHoverTooltip with a new ref that is true by default or using
//          :syncHoverTooltip="false"), since our prop would otherwise override what the user chose for our group using
//          the context menu of one of its plots. If we are the first plot of our group, then we give it our setting,
//          i.e. what our prop says, and if our prop differs from the setting of our group, then we tell our parent
//          about it (see Note #2).

const hoverTooltipSynced = vue.ref<boolean>(props.syncHoverTooltip);

let xAxisSyncGroup: PlotGroup | undefined;
let hoverTooltipPropPending = false;

const toggleSyncHoverTooltip = (): void => {
  // Show (or not) our hover tooltip when another plot of our group is hovered, and have the other plots of our group do
  // the same, since the user most likely wants it for the whole group (e.g. to make hovering many plots less busy).

  hoverTooltipSynced.value = !hoverTooltipSynced.value;

  axisSyncers.x.setHoverTooltip(hoverTooltipSynced.value);
};

vue.watch(
  () => props.syncHoverTooltip,
  (syncHoverTooltip: boolean) => {
    // Use our new setting and give it to our group, unless our group already has it (see Note #6 above), or let
    // joinAxisSyncGroup() give it to our new group if our xAxisSync prop changed at the same time (see Note #4 above).

    const changed = syncHoverTooltip !== hoverTooltipSynced.value;

    hoverTooltipSynced.value = syncHoverTooltip;

    if (props.xAxisSync === xAxisSyncGroup) {
      if (changed) {
        axisSyncers.x.setHoverTooltip(syncHoverTooltip);
      }
    } else {
      hoverTooltipPropPending = true;
    }
  }
);

vue.watch(hoverTooltipSynced, (synced: boolean) => {
  // Tell our parent about our new setting, if needed, and show (or hide) our hover tooltip if another plot of our group
  // is hovered.

  if (synced !== props.syncHoverTooltip) {
    emit('update:syncHoverTooltip', synced);
  }

  if (groupHover) {
    queueHoverUpdate();
  }
});

const formatHoverValue = (axisKey: AxisKey, value: number): string => {
  // Return the label of the given value along the given axis, if it has one (see PlotAxis.labels), or, like Plotly,
  // format it using the value itself as the tick spacing and adding four digits of precision.

  const sortedLabels = plotLabels[axisKey];
  const label = sortedLabels ? axisLabelsUtils.labelOf(sortedLabels, value) : undefined;

  if (label !== undefined) {
    return label;
  }

  const absValue = Math.abs(value) || 1;
  const format = numberFormat(absValue, absValue);

  return formatNumber(value, {
    ...format,
    tickRound: format.tickRound + 4
  });
};

// The last search for the hovered point of each of our traces which X values are not sorted (see hoveredIndex()), so
// that if we search again with the same mouse pointer, radius, and plotting area (e.g. while a simulation is running),
// and for a continuation of the same values (see traceValues.ts), then we only need to look at the new points.

interface HoverSearch {
  xValues: Float64Array;
  yValues: Float64Array;
  nbOfPoints: number;
  left: number;
  top: number;
  radius: number;
  area: PathArea;
  index: number; // Index of the closest point, or -1 if there is none.
  distance: number; // Its distance from the mouse pointer (or HOVER_DISTANCE if there is no closest point).
}

const hoverSearches: (HoverSearch | undefined)[] = [];

const hoveredIndex = (
  traceIndex: number,
  xValues: Float64Array,
  yValues: Float64Array,
  left: number,
  top: number,
  radius: number,
  area: PathArea
): number => {
  // Return the index of the point of the given trace that gets hovered, if any, i.e. the finite point which X value is
  // the closest to the mouse pointer (within HOVER_DISTANCE pixels) if the X values of its finite points are sorted
  // (see Note #7 of levelOfDetailUtils.ts), or its finite point that is the closest to the mouse pointer (within
  // HOVER_DISTANCE pixels) otherwise.
  // Note: like Plotly (see its scatter hoverPoints() and Fx.getClosest()), the distance between the mouse pointer and a
  //       point is reduced by the "radius" of the point (i.e. the radius of its marker, if any, or HOVER_LINE_RADIUS
  //       pixels otherwise), with points within that radius being at a distance of zero. Also, in case of a tie, the
  //       last point wins, so that a point that is drawn on top of another one gets hovered.

  const { width, height, xMin, xMax, yMin, yMax } = area;
  const xFactor = width / (xMax - xMin);
  const yFactor = height / (yMax - yMin);
  const nbOfPoints = Math.min(xValues.length, yValues.length);
  let res = -1;
  let closestDistance = HOVER_DISTANCE;

  const lod = updatedTraceLod(traceIndex, xValues, yValues, nbOfPoints);

  if (lod.sortedLength === nbOfPoints) {
    // Look at the finite points on either side of the X value that is under the mouse pointer, skipping any gap between
    // them and that X value (using our level of detail, so that it costs O(log(number of points))).

    for (const i of levelOfDetailUtils.neighbouringPoints(lod, xValues, yValues, nbOfPoints, xMin + left / xFactor)) {
      if (i < 0 || i >= nbOfPoints) {
        continue;
      }

      const distance = Math.max(Math.abs(((xValues[i] as number) - xMin) * xFactor - left) - radius, 0);

      if (distance <= closestDistance) {
        res = i;
        closestDistance = distance;
      }
    }

    return res;
  }

  // Look at all the points of our trace or, if we can carry on from our previous search (see HoverSearch), only at its
  // points from the last point of our previous search (which may have changed), unless it was our closest point (in
  // which case we don't know which of our other points would be the closest one).

  const previous = hoverSearches[traceIndex];
  let from = 0;

  if (
    previous &&
    previous.left === left &&
    previous.top === top &&
    previous.radius === radius &&
    previous.area.width === width &&
    previous.area.height === height &&
    previous.area.xMin === xMin &&
    previous.area.xMax === xMax &&
    previous.area.yMin === yMin &&
    previous.area.yMax === yMax &&
    isContinuationOf(xValues, previous.xValues) &&
    isContinuationOf(yValues, previous.yValues) &&
    previous.index < previous.nbOfPoints - 1
  ) {
    from = Math.max(0, previous.nbOfPoints - 1);
    res = previous.index;
    closestDistance = previous.distance;
  }

  for (let i = from; i < nbOfPoints; ++i) {
    // Skip our point if its horizontal distance (less its radius) is greater than the distance of the closest point so
    // far (or than HOVER_DISTANCE pixels if we haven't found one yet), in which case it can't be as close to the mouse
    // pointer.
    // Note: we negate our comparison so that a point with a NaN X value gets skipped.

    const dx = ((xValues[i] as number) - xMin) * xFactor - left;

    if (!(Math.abs(dx) - radius <= closestDistance)) {
      continue;
    }

    // Keep track of our point if it is at least as close to the mouse pointer as the closest point so far (so that, in
    // case of a tie, the last point wins).
    // Note: a point with a NaN Y value gets skipped since its distance is NaN.

    const dy = height - ((yValues[i] as number) - yMin) * yFactor - top;
    const distance = Math.max(Math.sqrt(dx * dx + dy * dy) - radius, 0);

    if (distance <= closestDistance) {
      res = i;
      closestDistance = distance;
    }
  }

  hoverSearches[traceIndex] = {
    xValues,
    yValues,
    nbOfPoints,
    left,
    top,
    radius,
    area,
    index: res,
    distance: closestDistance
  };

  return res;
};

const hoverMarker = (seriesIndex: number, x: number, y: number): markerStyleUtils.LegendMarker | undefined => {
  // Return the marker of the given series, if any, at the given point (in CSS pixels, relative to our plotting area),
  // so that we can highlight it, i.e. a marker that is bigger (with an outline that is in proportion), so that it can
  // be noticed, even if our markers are small.

  const markers = seriesMarkers(seriesIndex);
  const drawing = markers
    ? markerStyleUtils.markerDrawing(markers, 1, Math.max(HOVER_MARKER_SCALE * markers.size, HOVER_MARKER_MIN_SIZE))
    : undefined;

  if (!drawing) {
    return undefined;
  }

  return {
    path: markerStyleUtils.markerPathData(drawing.type, x, y, drawing.half, drawing.grow),
    fill: drawing.fill,
    stroke: drawing.stroke,
    lineWidth: drawing.lineWidth
  };
};

const updateHover = (): void => {
  // Make sure that we have a plot and that we are not dragging (unless we are scrubbing, see the scrubbing section
  // above).

  const u = plot;
  const rect = plotRect.value;
  const mainDiv = mainDivRef.value;
  const area = u ? pathArea(u) : undefined;

  if (!u || !rect || !mainDiv || !area || (drag && !drag.scrubbing)) {
    hover.value = null;

    return;
  }

  // Determine where we are hovered, i.e. where the mouse pointer is, if it is over our plotting area, or where another
  // plot of our X axis synchronisation group is hovered, if anywhere (see Note #2 of the hover functionality section
  // above), and hide our hover tooltip if we are not hovered.
  // Note: we use our plotting area in CSS pixels (since the position of the mouse pointer is in CSS pixels).

  const cssArea: PathArea = { ...area, ...rect, pxRatio: 1 };
  const xFactor = cssArea.width / (cssArea.xMax - cssArea.xMin);
  const yFactor = cssArea.height / (cssArea.yMax - cssArea.yMin);
  const cursorLeft = u.cursor.left;
  const cursorTop = u.cursor.top;
  let local = false;
  let left: number | undefined;
  let top: number | undefined;

  if (cursorLeft != null && cursorTop != null && cursorLeft >= 0 && cursorTop >= 0) {
    local = true;
    left = cursorLeft;
    top = cursorTop;
  } else if (groupHover) {
    const groupLeft = (groupHover.x - cssArea.xMin) * xFactor;

    if (groupLeft >= 0 && groupLeft <= cssArea.width) {
      left = groupLeft;
      top = groupHover.yFraction * cssArea.height;
    }
  }

  if (left === undefined || top === undefined) {
    hover.value = null;

    return;
  }

  // Determine the point of each of our visible traces that gets hovered, if any, and the X value of the one that is the
  // closest to where we are hovered (horizontally), which is the X value that we show in our hover tooltip.

  const hoveredIndices = new Map<number, number>();
  let xValue = Number.NaN;
  let xDistance = Number.POSITIVE_INFINITY;

  for (let seriesIndex = 1; seriesIndex < u.series.length; ++seriesIndex) {
    // Make sure that our series is visible and that it has data.

    const [xValues, yValues] = seriesData(u, seriesIndex) ?? [];

    if (!u.series[seriesIndex]?.show || !xValues || !yValues) {
      continue;
    }

    // Determine the point of our series that gets hovered, if any.

    const radius = 0.5 * (seriesMarkers(seriesIndex)?.size ?? 2 * HOVER_LINE_RADIUS);
    const index = hoveredIndex(seriesIndex - 1, xValues, yValues, left, top, radius, cssArea);

    if (index !== -1) {
      const x = xValues[index] as number;
      const distance = Math.abs((x - cssArea.xMin) * xFactor - left);

      hoveredIndices.set(seriesIndex, index);

      if (distance < xDistance) {
        xValue = x;
        xDistance = distance;
      }
    }
  }

  // Make sure that some points get hovered, and hide our hover tooltip if none do.

  if (!hoveredIndices.size) {
    hover.value = null;

    return;
  }

  // Build our hover tooltip, listing our traces in the order of our legend, and highlight the hovered points that are
  // within our plotting area.

  const points: HoverPoint[] = [];
  const rows: HoverRow[] = [];

  for (const legendItem of legendItems.value) {
    const seriesIndex = legendItem.index + 1;
    const index = hoveredIndices.get(seriesIndex);
    const [xValues, yValues] = seriesData(u, seriesIndex) ?? [];

    if (index === undefined || !xValues || !yValues) {
      continue;
    }

    const x = ((xValues[index] as number) - cssArea.xMin) * xFactor;
    const y = cssArea.height - ((yValues[index] as number) - cssArea.yMin) * yFactor;

    if (x >= 0 && x <= cssArea.width && y >= 0 && y <= cssArea.height) {
      points.push({ seriesIndex, x, y, color: legendItem.color, marker: hoverMarker(seriesIndex, x, y) });
    }

    rows.push({
      seriesIndex,
      name: legendItem.name,
      value: formatHoverValue('y', actualValue('y', yValues[index] as number)),
      legendItem
    });
  }

  // Show our hover tooltip at the mouse pointer (in CSS pixels) or, if another plot of our X axis synchronisation group
  // is hovered, next to our guide line, and our guide line at our X value.
  // Note: like our grid and zero lines (see linesPath()), our guide line is snapped to whole device pixels and is a
  //       whole number of device pixels wide (see lineWidth()), so that it is crisp whatever our pixel ratio.

  const mainDivRect = mainDiv.getBoundingClientRect();
  const pxRatio = uPlot.pxRatio;
  const guideWidth = lineWidth(pxRatio);
  const guideX = (Math.round((xValue - cssArea.xMin) * xFactor * pxRatio) + 0.5 * (guideWidth % 2)) / pxRatio;

  // Determine whether we show our hover tooltip (see Note #3 of the hover functionality section), only checking which
  // part of our plotting area is visible if another plot of our group is hovered and we are to show it then.

  const plotLeft = mainDivRect.left + rect.left;
  const plotTop = mainDivRect.top + rect.top;
  const synced = !local && hoverTooltipSynced.value;
  const bounds = synced
    ? common.visibleBounds(mainDiv, {
        left: plotLeft,
        top: plotTop,
        right: plotLeft + rect.width,
        bottom: plotTop + rect.height
      })
    : undefined;
  const tooltip =
    (local || synced) &&
    tooltipUtils.isHoverTooltipShown(
      local,
      bounds,
      points.map((point: HoverPoint) => ({ x: plotLeft + point.x, y: plotTop + point.y }))
    );

  if (tooltip && !hover.value?.tooltip) {
    updateOverlayThemeStyle();
  }

  // Track the scrolling of the shadow roots in which we are now laid out, in case we got moved since we last updated
  // our hover (see Note #9 of hoverLayoutWindow).

  syncHoverLayoutShadowRoots();

  hoverMainDivRect = mainDivRect;
  hover.value = {
    local,
    xValue,
    yFraction: top / cssArea.height,
    clientX: plotLeft + (local ? left : guideX),
    clientY: plotTop + top,
    tooltip,
    bounds,
    aboveFinger: local && isDirectPointer(lastPointerType),
    guideX,
    guideWidth: guideWidth / pxRatio,
    points,
    x: formatHoverValue('x', actualValue('x', xValue)),
    rows: rows.slice(0, HOVER_TOOLTIP_MAX_ROWS),
    otherRows: Math.max(0, rows.length - HOVER_TOOLTIP_MAX_ROWS)
  };

  // Position our hover tooltip once it has been rendered (since its position depends on its size).

  void vue.nextTick().then(placeHoverTooltip);
};

const showHoverTooltip = (tooltip: HTMLElement, box: tooltipUtils.TooltipBox): void => {
  // Show our hover tooltip where it would like to be, moved up or down, if needed, so that it doesn't overlap the hover
  // tooltips of other plots (see Note #4 of the hover functionality section).
  // Note #1: we only position our hover tooltip once the hover tooltips of all the plots that are hovered at once have
  //          been placed (see tooltipUtils.placeTooltip()), so that the browser doesn't have to lay out our page again
  //          each time one of those plots measures its hover tooltip (see placeHoverTooltip()).
  // Note #2: like tooltipUtils.layOutTooltips() does vertically, we place our hover tooltip at a whole number of pixels
  //          horizontally, so that its contents are crisp.

  const left = Math.round(box.left);

  tooltipUtils.placeTooltip(HOVER_TOOLTIP_KEY, { ...box, left }, (top: number) => {
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
  });
};

const placeHoverTooltip = (): void => {
  // Make sure that our hover tooltip has been rendered and that we are still hovering.

  const tooltip = hoverTooltipRef.value;
  const currentHover = hover.value;

  if (!tooltip || !currentHover) {
    tooltipUtils.removeTooltip(HOVER_TOOLTIP_KEY);

    return;
  }

  // Place our hover tooltip next to what it is about (see tooltipUtils.hoverTooltipBox()), within our window (see
  // common.windowSize()), and let it be moved up or down, if needed, so that it doesn't overlap the hover tooltips of
  // other plots (see Note #4 of the hover functionality section).

  const { width, height } = tooltip.getBoundingClientRect();
  const { width: windowWidth, height: windowHeight } = common.windowSize(tooltip.ownerDocument);

  showHoverTooltip(
    tooltip,
    tooltipUtils.hoverTooltipBox({
      x: currentHover.clientX,
      y: currentHover.clientY,
      width,
      height,
      hovered: currentHover.local,
      aboveFinger: currentHover.aboveFinger,
      bounds: currentHover.bounds,
      windowWidth,
      windowHeight
    })
  );
};

const queueHoverUpdate = (): void => {
  // Coalesce multiple hover update requests into a single common.requestFrame() callback.

  if (hoverRafId !== undefined) {
    return;
  }

  hoverRafId = common.requestFrame(() => {
    hoverRafId = undefined;

    updateHover();
  });
};

const flushHoverUpdate = (): void => {
  // Update our hover straight away rather than on the next animation frame, forgetting about any pending hover update
  // request, which would otherwise update our hover again on the next animation frame for nothing.

  if (hoverRafId !== undefined) {
    common.cancelFrame(hoverRafId);

    hoverRafId = undefined;
  }

  updateHover();
};

// Update our hover whenever we may have moved, or the visible part of our plotting area may have changed, without our
// plot having changed, i.e. when the page or any of our ancestors gets scrolled or when the window gets resized, but
// only while we show a hover (see the hover functionality section).
// Note #1: our hover tooltip is positioned using client coordinates and, if another plot of our X axis synchronisation
//          group is hovered, kept within the visible part of our plotting area (see Note #3 of the hover functionality
//          section), both of which are only computed in updateHover(). So, without this, our hover tooltip would remain
//          where it was (e.g. if we got scrolled out of view while another plot of our group remained hovered).
// Note #2: a scroll event doesn't bubble, so we listen to it during its capture phase, so that we get told about the
//          scrolling of any of our ancestors (and not just of our document). This also tells us about the scrolling of
//          scrollers that are not our ancestors (e.g. an unrelated side panel or our legend), which usually doesn't
//          move us, so we don't want to update our hover (see updateHoverLayout()) for nothing in every plot that shows
//          a hover (e.g. in all the plots of our group if one of them is hovered). Such a scroller may still move us,
//          though (e.g. through a scroll-driven animation that transforms one of our ancestors, or through some code
//          that moves us when it gets scrolled, as for a parallax effect or a frozen header). So, we only update our
//          hover if we have moved since we last updated it (see hoverMainDivRect and onHoverLayoutScroll()), which we
//          check in our animation frame callback (see Note #6 below), i.e. once the browser has updated its
//          scroll-driven animations and the scroll event listeners of the page have been called. Our hover may,
//          however, have been updated in the same frame as, but before, our animation frame callback (see Note #8
//          below), in which case we wouldn't see that we have moved. This doesn't matter if our hover doesn't follow a
//          mouse pointer (or a pen), since updateHover() then takes our new position into account, but it would
//          otherwise leave uPlot's cursor where it was over our plotting area (see Note #4 below). So, we always update
//          our hover if it follows a mouse pointer (or a pen), which only ever happens in one plot at a time.
// Note #3: a resize of our container gets handled through our plot being resized (see onMounted()), but the window may
//          get resized without our container being resized (e.g. the visible part of our plotting area may change).
//          Also, our container may get resized at the same time as the window, in which case we get told about the
//          resize of the window (in our animation frame callback) before our resize observer tells us about that of our
//          container (after layout). So, we resize our plot first, so that we don't check where the mouse pointer is
//          against our old plotting area (e.g. we would otherwise move uPlot's cursor outside our new plotting area if
//          the window got narrower). Our resize observer then has nothing left to do, which it can tell from our plot
//          already having the size of our container (see onMounted()).
// Note #4: if we are hovered by a mouse, then the mouse pointer remains where it was in client coordinates, unlike our
//          plotting area, which uPlot only takes into account the next time that the mouse pointer moves, i.e. uPlot's
//          cursor (and therefore our hover, see updateHover()) would otherwise follow our plotting area, and we would
//          keep telling the other plots of our group that we are hovered where the mouse pointer was over our plotting
//          area. So, we move uPlot's cursor to where the mouse pointer now is over our plotting area or, if it isn't
//          over it anymore, we hide uPlot's cursor (as uPlot does when the mouse pointer leaves our plotting area). The
//          same goes for a pen that hovers us (see penHovering), since it also remains where it was in client
//          coordinates. A hover shown using a finger (or a pen that touched us), on the other hand, is meant to remain
//          where it was in our plotting area (see the scrubbing section above), so we leave uPlot's cursor where it is
//          then.
// Note #5: we may not be in the document of the window that runs us (e.g. if we are in an iframe or in a window opened
//          using window.open()), so we track the scrolling and resizing of the window of our document rather than of
//          the window that runs us (as placeHoverTooltip() uses the size of the window of the document of our hover
//          tooltip rather than that of the window that runs us).
// Note #6: a browser fires at most one scroll event per frame for a given scroller, but several scrollers may get
//          scrolled in the same frame (e.g. nested ones, or ones that are not our ancestors, see Note #2), and the
//          window may also get resized then. Their events are all fired once the scrolling of that frame has been done,
//          so only the first of them would move our hover, and the others would just read the layout of our page again
//          (see updateHoverLayout()). So, we update our hover once per frame (as queueHoverUpdate() does), rather than
//          for every event.
// Note #7: we update our hover in an animation frame callback, so if we were to queue a hover update (e.g. through our
//          setCursor hook when we move uPlot's cursor, or through our draw hook when we resize our plot), then it would
//          only be done on the next animation frame (see common.requestFrame()), i.e. our hover would lag one frame
//          behind the scrolling or the resizing, and would visibly jitter during a smooth scroll. So, we update our
//          hover straight away instead (see flushHoverUpdate()).
// Note #8: we can't work out where the mouse pointer (or the pen) is from our hover, since its client coordinates are
//          derived from uPlot's cursor and from where our plotting area was when updateHover() was last called. Indeed,
//          a hover update that was queued earlier (e.g. by our draw hook for a live trace or an animated zoom) may get
//          done in the same frame as, but before, our animation frame callback, in which case our hover would combine
//          our new plotting area with uPlot's old cursor, i.e. it would follow our plotting area. So, we keep track of
//          where the mouse pointer (or the pen) is using its pointer events instead (see pointerClient), and we also
//          listen to them on the window of our document, so that we still get told about them if the mouse pointer
//          leaves our panel while dragging (e.g. to zoom).
// Note #9: a scroll event is not composed, so the scroll event of a scroller that is in a shadow tree (e.g. that of a
//          web component into which we are slotted and which scrolls its contents) doesn't get out of its shadow root,
//          i.e. it never gets to the window of our document (see Note #2 above). So, we also listen to it on each of
//          the shadow roots in which we are laid out (see common.layoutShadowRoots()) while we show a hover. Those
//          shadow roots may, however, change while we show a hover (e.g. if we get slotted into another web component
//          or moved into one). So, we track them again whenever we update our hover (see updateHover()), as well as
//          whenever one of the slots of the shadow roots that we track has its assigned nodes changed (e.g. because we
//          left it). Indeed, if we got re-slotted, then the slot that we left fires a slotchange event, which, like a
//          scroll event, is not composed, so we listen to it on those shadow roots too. We then also update our hover
//          if we have moved (see onHoverLayoutSlotChange()).

let hoverLayoutWindow: Window | null = null; // The window whose scrolling and resizing we track, if any.
let hoverLayoutShadowRoots: ShadowRoot[] = []; // The shadow roots whose scrolling we track (see Note #9 above).
let hoverLayoutRafId: number | undefined;
let hoverLayoutMoveOnly = true; // Whether our pending hover layout change may not have moved us (see Note #2 above).

const queueHoverLayoutUpdate = (moveOnly: boolean): void => {
  // Coalesce multiple hover layout changes into a single common.requestFrame() callback (see Note #6 above), in which
  // we update our hover unless all of those changes were the scrolling of scrollers that are not our ancestors, our
  // hover doesn't follow a mouse pointer (or a pen), and we haven't moved since we last updated our hover (see Note #2
  // above).

  hoverLayoutMoveOnly &&= moveOnly;

  hoverLayoutRafId ??= common.requestFrame(() => {
    const moveOnly = hoverLayoutMoveOnly;

    hoverLayoutRafId = undefined;
    hoverLayoutMoveOnly = true;

    if (!moveOnly || hoverFollowsPointer() || hasMainDivMoved()) {
      updateHoverLayout();
    }
  });
};

const onHoverLayoutResize = (): void => {
  // Update our hover since the window got resized (see Note #3 above).

  queueHoverLayoutUpdate(false);
};

const onHoverLayoutSlotChange = (): void => {
  // Track the scrolling of the shadow roots in which we are now laid out, since we may have been re-slotted, and update
  // our hover if it has moved us (see Note #9 above).

  syncHoverLayoutShadowRoots();
  queueHoverLayoutUpdate(true);
};

const onHoverLayoutScroll = (event: Event): void => {
  // Update our hover since the page or one of our ancestors got scrolled or, if a scroller that is not one of our
  // ancestors got scrolled, only if it has moved us (see Note #2 above).

  const mainDiv = mainDivRef.value;

  queueHoverLayoutUpdate(mainDiv !== null && !common.isLayoutAncestor(event.target, mainDiv));
};

const hasMainDivMoved = (): boolean => {
  // Return whether our main div has moved (or got resized) since we last updated our hover (see Note #2 above).

  const mainDiv = mainDivRef.value;

  if (!mainDiv || !hoverMainDivRect) {
    return true;
  }

  const mainDivRect = mainDiv.getBoundingClientRect();

  return (
    mainDivRect.left !== hoverMainDivRect.left ||
    mainDivRect.top !== hoverMainDivRect.top ||
    mainDivRect.width !== hoverMainDivRect.width ||
    mainDivRect.height !== hoverMainDivRect.height
  );
};

const hoverFollowsPointer = (): boolean => {
  // Return whether our hover follows a mouse pointer (or a pen that hovers us), i.e. whether we are hovered by it and
  // know where it is (see Note #4 and Note #8 above).

  return (
    hover.value?.local === true && pointerClient !== undefined && (!isDirectPointer(lastPointerType) || penHovering)
  );
};

const updateHoverLayout = (): void => {
  // Move uPlot's cursor to where the mouse pointer (or the pen) now is (see Note #8 above), if we are hovered by a
  // mouse (or a pen), which updates our hover (see our setCursor hook in createPlot()), or just update our hover
  // otherwise (see Note #4 above), after having resized our plot to fit its container, if needed (see Note #3 above).
  // Either way, we update our hover straight away (see Note #7 above).

  resize();

  const rect = plotRect.value;
  const mainDiv = mainDivRef.value;

  if (!plot || !rect || !mainDiv || !pointerClient || !hoverFollowsPointer()) {
    flushHoverUpdate();

    return;
  }

  const mainDivRect = mainDiv.getBoundingClientRect();
  const left = pointerClient.x - mainDivRect.left - rect.left;
  const top = pointerClient.y - mainDivRect.top - rect.top;
  const over = left >= 0 && left <= rect.width && top >= 0 && top <= rect.height;

  plot.setCursor(over ? { left, top } : { left: -10, top: -10 });

  flushHoverUpdate();
};

const trackHoverLayoutShadowRoot = (shadowRoot: ShadowRoot, track: boolean): void => {
  // Start or stop tracking the scrolling of the given shadow root and the slot changes in it (see Note #9 above).

  if (track) {
    shadowRoot.addEventListener('scroll', onHoverLayoutScroll, { capture: true, passive: true });
    shadowRoot.addEventListener('slotchange', onHoverLayoutSlotChange, { passive: true });
  } else {
    shadowRoot.removeEventListener('scroll', onHoverLayoutScroll, { capture: true });
    shadowRoot.removeEventListener('slotchange', onHoverLayoutSlotChange);
  }
};

const syncHoverLayoutShadowRoots = (): void => {
  // Track the shadow roots in which we are now laid out, and stop tracking those in which we are not laid out anymore
  // (see Note #9 above), if we track the layout of our hover.

  if (!hoverLayoutWindow) {
    return;
  }

  const mainDiv = mainDivRef.value;
  const shadowRoots = mainDiv ? common.layoutShadowRoots(mainDiv) : [];

  for (const shadowRoot of hoverLayoutShadowRoots) {
    if (!shadowRoots.includes(shadowRoot)) {
      trackHoverLayoutShadowRoot(shadowRoot, false);
    }
  }

  for (const shadowRoot of shadowRoots) {
    if (!hoverLayoutShadowRoots.includes(shadowRoot)) {
      trackHoverLayoutShadowRoot(shadowRoot, true);
    }
  }

  hoverLayoutShadowRoots = shadowRoots;
};

const trackHoverLayout = (track: boolean): void => {
  // Start or stop tracking the scrolling and resizing of the window of our document (see Note #5 above), as well as the
  // pointer moves over it (see Note #8 above) and the shadow roots in which we are laid out (see Note #9 above),
  // stopping tracking those of the window and shadow roots that we were tracking, if any, whatever our document and
  // shadow roots now are, and forgetting about any pending hover layout change (see Note #6 above), which doesn't
  // matter anymore once we don't show a hover.

  if (track === (hoverLayoutWindow !== null)) {
    return;
  }

  if (track) {
    const mainDiv = mainDivRef.value;

    hoverLayoutWindow = mainDiv?.ownerDocument.defaultView ?? window;

    hoverLayoutWindow.addEventListener('scroll', onHoverLayoutScroll, { capture: true, passive: true });
    hoverLayoutWindow.addEventListener('resize', onHoverLayoutResize, { passive: true });
    hoverLayoutWindow.addEventListener('pointermove', trackPointerClient, { capture: true, passive: true });

    syncHoverLayoutShadowRoots();
  } else {
    hoverLayoutWindow?.removeEventListener('scroll', onHoverLayoutScroll, { capture: true });
    hoverLayoutWindow?.removeEventListener('resize', onHoverLayoutResize);
    hoverLayoutWindow?.removeEventListener('pointermove', trackPointerClient, { capture: true });

    for (const shadowRoot of hoverLayoutShadowRoots) {
      trackHoverLayoutShadowRoot(shadowRoot, false);
    }

    hoverLayoutWindow = null;
    hoverLayoutShadowRoots = [];
    hoverLayoutMoveOnly = true;

    if (hoverLayoutRafId !== undefined) {
      common.cancelFrame(hoverLayoutRafId);

      hoverLayoutRafId = undefined;
    }
  }
};

vue.watch(
  () => hover.value !== null,
  (hovered: boolean) => {
    trackHoverLayout(hovered && !isUnmounted);
  }
);

// Logarithmic axes.
// Note: rather than use a logarithmic scale for a logarithmic axis (in which case all our range computations, e.g. to
//       autorange, zoom, pan, or pinch, would have to be done in logarithmic space), we plot the decimal logarithm of
//       its values (with a non-positive value becoming NaN, i.e. not being plotted), so that everything remains linear.
//       So, the range of a logarithmic axis is the decimal logarithm of its actual range, and only what we are given
//       (i.e. the ranges of our axes, see naturalRange()) and what we show (i.e. our tick labels, hover tooltip, and
//       range editor) needs to be converted from/to actual values (see plotValue() and actualValue()). Our image
//       exports are of what we plot, so they are fine too, and our CSV export is of our actual data.

const plotValue = (axisKey: AxisKey, value: number): number => {
  // Return the value that we plot for the given actual value along the given axis.

  if (!logAxes.value[axisKey]) {
    return value;
  }

  return value > 0 ? Math.log10(value) : Number.NaN;
};

const actualValue = (axisKey: AxisKey, value: number): number => {
  // Return the actual value of the given plotted value along the given axis.

  return logAxes.value[axisKey] ? 10 ** value : value;
};

// The values that we plot for our traces, i.e. their actual values or, along a logarithmic axis, their decimal
// logarithm, as well as the statistics of those values (i.e. their range).
// Note #1: our data gets updated whenever new data is given to us (e.g. many times a second while a simulation is
//          running), typically with a few more values each time, so we process our values incrementally (see
//          traceValues.ts), i.e. updating a trace with N new values costs O(N) rather than O(number of values).
// Note #2: our traces may share their values (e.g. their X values), so we keep track of the values that we plot per
//          array of actual values (identified by its buffer, offset, and length) rather than per trace. This means that
//          shared values only get processed once and that their logarithm only gets computed (and stored) once. An
//          array that is a continuation of one that we processed the last time our data got updated (see
//          traceValues.ts) carries on from it, unless another array has already done so (e.g. if two of our traces have
//          values of different lengths from the same buffer and offset), in which case it gets processed from scratch,
//          so that each array gets what it should. Also, we only keep track of the arrays that we are plotting, so that
//          we don't keep the logarithm of values that we don't plot anymore.

interface PlottedAxisValues {
  source: Float64Array | undefined; // The actual values that we last processed.
  values: Float64Array; // The values that we plot for them.
  log: LogValues | undefined; // The decimal logarithm of our actual values, if our axis is logarithmic.
  statistics: ValuesStatistics | undefined; // The statistics of the values that we plot.
}

type PlottedValues = Record<AxisKey, PlottedAxisValues>;
type PlottedArrays = Map<ArrayBufferLike, Map<number, PlottedAxisValues[]>>; // By buffer and then by offset.

let plottedValues: PlottedValues[] = []; // The values that we plot for each of our traces.
let plottedArrays: Record<AxisKey, PlottedArrays> = { x: new Map(), y: new Map() }; // See Note #2 above.

const plotValues = (
  axisKey: AxisKey,
  values: Float64Array,
  previousArrays: PlottedArrays,
  arrays: PlottedArrays
): PlottedAxisValues => {
  // Return the values that we plot for the given actual values along the given axis, keeping track of them and of their
  // statistics (see Note #2 above).

  let arrayValues = arrays.get(values.buffer);

  if (!arrayValues) {
    arrayValues = new Map();

    arrays.set(values.buffer, arrayValues);
  }

  let offsetValues = arrayValues.get(values.byteOffset);

  if (!offsetValues) {
    offsetValues = [];

    arrayValues.set(values.byteOffset, offsetValues);
  }

  // Reuse what we have already done for the given values, if they have already been processed (i.e. if another of our
  // traces shares them, i.e. has values from the same buffer and offset, and of the same length).

  const processedValues = offsetValues.find((plotted: PlottedAxisValues) => plotted.source?.length === values.length);

  if (processedValues) {
    return processedValues;
  }

  // Carry on from what we did the last time our data got updated for the longest values of which the given values are a
  // continuation, if any and if no other values have already done so, or start from scratch (see Note #2 above).

  let res: PlottedAxisValues | undefined;

  for (const plotted of previousArrays.get(values.buffer)?.get(values.byteOffset) ?? []) {
    if (
      (plotted.source?.length ?? 0) <= values.length &&
      (plotted.source?.length ?? 0) > (res?.source?.length ?? -1) &&
      !offsetValues.includes(plotted)
    ) {
      res = plotted;
    }
  }

  res ??= {
    source: undefined,
    values,
    log: undefined,
    statistics: undefined
  };

  if (logAxes.value[axisKey]) {
    res.log = logValues(values, res.log);
    res.values = res.log.values;
  } else {
    res.log = undefined;
    res.values = values;
  }

  res.source = values;
  res.statistics = valuesStatistics(res.values, res.statistics);

  offsetValues.push(res);

  return res;
};

const plotData = (): uPlot.AlignedData => {
  // Return the data to be plotted, i.e. the values that we plot for our traces (see plotValues()), forgetting about the
  // traces that we don't have anymore (see forgetRemovedTraces()).
  // Note: uPlot needs at least one series, hence we use an empty one if we have no traces.

  forgetRemovedTraces(props.data.traces.length);

  const arrays: Record<AxisKey, PlottedArrays> = { x: new Map(), y: new Map() };

  plottedValues = props.data.traces.map(
    (trace: PlotTrace): PlottedValues => ({
      x: plotValues('x', trace.x, plottedArrays.x, arrays.x),
      y: plotValues('y', trace.y, plottedArrays.y, arrays.y)
    })
  );
  plottedArrays = arrays;

  const data = plottedValues.map((plotted: PlottedValues) => [plotted.x.values, plotted.y.values]);

  return [
    null,
    ...(data.length ? data : [[common.EMPTY_FLOAT64_ARRAY, common.EMPTY_FLOAT64_ARRAY]])
  ] as unknown as uPlot.AlignedData;
};

const createPlot = (width: number, height: number): void => {
  // Destroy any existing plot before creating a new one.

  plot?.destroy();

  laidOutMargins = undefined;

  // Use OpenCOR's font, i.e. the one that we inherit, for what gets drawn on uPlot's canvas (and measured using
  // textWidth()), so that it is consistent with our axis titles and legend (and the rest of OpenCOR).

  if (mainDivRef.value) {
    fontFamily = getComputedStyle(mainDivRef.value).fontFamily;
  }

  // Create a series for each trace, using the colour and thickness of the trace's line for the stroke (see
  // seriesLineStyle()), our linear path builder, and our markers path builder (for traces with markers). A trace that
  // is not displayed (i.e. that has neither a line nor markers, see isTraceDisplayed()) is never shown.

  const series: uPlot.Series[] = [{}];

  for (let i = 0; i < Math.max(1, props.data.traces.length); ++i) {
    series.push({
      show: isTraceShown(i),
      alpha: seriesAlpha(i),
      stroke: (_plot: uPlot, seriesIndex: number) => seriesColor(seriesIndex),
      width: seriesLineWidth(i + 1),

      // Note: uPlot shifts the path of a trace by up to half a canvas pixel if its line width is not an even number of
      //       canvas pixels (e.g. by half a canvas pixel with a device pixel ratio of 1.5), since its own path builders
      //       round the position of points to whole canvas pixels. Our path builders don't (and neither do our hover,
      //       live points, markers, and exports), so we don't want our traces to be shifted.

      pxAlign: 0,
      paths: linearPaths,
      points: {
        show: (_plot: uPlot, seriesIndex: number) => seriesMarkers(seriesIndex) !== undefined,
        paths: markerPaths, // Note: it gives the colours and line width of our markers (see markerDrawing()).
        size: markerStyleUtils.DEFAULT_MARKER_SIZE
      },
      facets: [
        { scale: 'x', auto: true },
        { scale: 'y', auto: true }
      ],
      auto: false // Note: we determine the range of our data ourselves (see naturalRange()).
    } as uPlot.Series);
  }

  // Create our plot.

  // Note #1: uPlot uses the stroke of an axis for its tick labels and title, which we draw ourselves (see
  //          drawTickLabels() and our template), so it never gets to draw anything with it.
  // Note #2: our grid colour is resolved whenever our plot gets drawn, like our other colours (see
  //          resolveCanvasColors()), so that it follows the CSS variables of our theme (e.g. if they get changed on one
  //          of our ancestors).
  // Note #3: whether the grid lines of an axis are shown is set for each axis (see gridAxes), and updated whenever it
  //          changes (see the watcher of gridAxes below).

  const axis: uPlot.Axis = {
    stroke: 'transparent',
    font: tickFont(),
    labelFont: `${TITLE_FONT_SIZE}px ${fontFamily}`,
    labelGap: 0,
    space: 1,
    ticks: {
      show: false
    },
    grid: {
      stroke: () => canvasColors.grid,
      width: 1
    }
  };

  plot = new uPlot(
    {
      mode: 2,
      width,
      height,
      padding: [
        () => {
          // Keep track of the margins that our plot is being laid out with (see onSharedMarginsChanged()).
          // Note: uPlot asks for our padding whenever it lays out our plot, which it does once it has sized our axes
          //       (see convergeSize() in uPlot), i.e. once we know our natural Y axis size (see yAxisSize()), and not
          //       whenever it draws our plot (e.g. when a trace gets highlighted, see highlightTrace()), which is why
          //       we don't do this in our draw hook. Otherwise, our plot could be drawn (without being laid out) after
          //       our shared margins have changed and before we get to relayout it, in which case we would wrongly
          //       think that it has been laid out with them.

          laidOutMargins = { x: currentMargins('x'), y: currentMargins('y') };

          return topPadding();
        },
        rightMargin,
        bottomPadding,
        leftPadding
      ],
      legend: {
        show: false
      },
      cursor: {
        // Note: we only use uPlot's cursor to keep track of the mouse pointer (see updateHover()), and we handle
        //       pointer presses and double-clicks ourselves (see onDragStart() and onDoubleClick()).

        x: false,
        y: false,
        points: {
          show: false
        },
        drag: {
          x: false,
          y: false,
          setScale: false,

          // Note: uPlot stops the propagation of a click on our plotting area if it thinks that it ends a drag, which
          //       it determines using the position of the last mouse press that it handled. However, we handle mouse
          //       presses ourselves, so uPlot would think that most clicks end a drag and stop their propagation (e.g.
          //       preventing our context menu from being hidden when clicking on our plotting area), hence we let them
          //       propagate.

          click: () => {}
        },
        bind: {
          mousedown: () => null,
          mouseup: () => null,
          dblclick: () => null
        }
      },
      scales: {
        x: {
          time: false,
          range: scaleRange('x')
        },
        y: {
          range: scaleRange('y')
        }
      },

      // Note: our axis titles may contain some basic HTML (e.g. "<i>I<sub>K,r</sub></i>") while uPlot can only render
      //       plain text, so we render them ourselves (see our template), where uPlot would have rendered them. We
      //       still give uPlot an empty label for an axis that has a title, so that it reserves some space for it.

      axes: [
        {
          ...axis,
          scale: 'x',
          side: 2,
          size: props.data.xAxis?.title ? X_AXIS_SIZE_WITH_TITLE : X_AXIS_SIZE_WITHOUT_TITLE,
          label: props.data.xAxis?.title ? '' : undefined,
          labelSize: X_AXIS_TITLE_SIZE,
          grid: { ...axis.grid, show: gridAxes.value.x },
          splits: axisSplits('x'),
          values: axisValues('x')
        },
        {
          ...axis,
          scale: 'y',
          side: 3,
          size: yAxisSize,
          label: props.data.yAxis?.title ? '' : undefined,
          labelSize: Y_AXIS_TITLE_SIZE,
          labelGap: Y_AXIS_TITLE_GAP,
          grid: { ...axis.grid, show: gridAxes.value.y },
          splits: axisSplits('y'),
          values: axisValues('y')
        }
      ],
      series,
      hooks: {
        drawClear: [resolveCanvasColors],
        draw: [
          (u: uPlot) => {
            fillTransparentPixels(u);
            updatePlotRect(u);
            updateLivePoints(u);
            updateMarginsAsync();
            updateRangesAsync();

            // Update our hover tooltip if we have one, if the mouse pointer is over our plotting area, or if another
            // plot of our X axis synchronisation group is hovered, since our plot may have changed (e.g. our data got
            // updated or we zoomed in/out), i.e. our tooltip may have to change, disappear, or appear (e.g. when a live
            // trace reaches the mouse pointer or the X value at which another plot of our group is hovered).

            if (hover.value || groupHover || (u.cursor.left ?? -1) >= 0) {
              queueHoverUpdate();
            }
          }
        ],
        setCursor: [queueHoverUpdate],
        drawAxes: [drawZeroLines, drawTickLabels],
        setSize: [
          (u: uPlot) => {
            // Make sure that our plotting area is at least one pixel wide and high (e.g. if our container is narrower
            // than our Y axis).
            // Note: uPlot doesn't prevent its plotting area from having a negative size, in which case it would render
            //       our plot mirrored. This hook gets called after our plotting area has been laid out and before our
            //       plot gets drawn, so we can check the size of our plotting area here.

            const enlargedSize = (): { width: number; height: number } | undefined => {
              // Return the size that our plot needs for its plotting area to be at least one pixel wide and high, if it
              // isn't already.

              const pxRatio = uPlot.pxRatio;
              const areaWidth = u.bbox.width / pxRatio;
              const areaHeight = u.bbox.height / pxRatio;

              if (areaWidth >= 1 && areaHeight >= 1) {
                return undefined;
              }

              return {
                width: Math.ceil(u.width + Math.max(0, 1 - areaWidth)),
                height: Math.ceil(u.height + Math.max(0, 1 - areaHeight))
              };
            };

            if (!enlargedSize()) {
              return;
            }

            // Enlarge our plot so that its plotting area is at least one pixel wide and high with whatever doesn't fit
            // in our container getting clipped.
            // Note #1: we can't enlarge our plot straight away since uPlot is in the middle of updating it, in which
            //          case it would only partly take our new size into account. So, we enlarge our plot once uPlot is
            //          done with its update, i.e. in a microtask, which also means that the mirrored plot that uPlot is
            //          about to draw gets redrawn before the browser gets to paint it.
            // Note #2: we check that our plot is still the same one as when this hook was called since it could have
            //          been destroyed (and possibly replaced) in the meantime.
            // Note #3: we check again whether our plot needs to be enlarged, and by how much, since it may have been
            //          laid out again in the meantime, possibly at the same size (e.g. when our container gets resized
            //          while our legend still has its old extent, and our legend's size observer then gets our plot to
            //          be laid out again at the size of our container, but with the new extent of our legend, see
            //          relayoutPlot()). Otherwise, we would enlarge our plot for a layout that no longer applies, and
            //          it would remain enlarged since nothing would then shrink it back to the size of our container.
            // Note #4: we only ever enlarge our plot here, so that we can't end up in an endless loop.

            queueMicrotask(() => {
              const size = plot === u ? enlargedSize() : undefined;

              if (size) {
                setPlotSize(u, size.width, size.height);
              }
            });
          }
        ]
      }
    } as uPlot.Options,
    plotData(),
    plotDivRef.value as HTMLElement
  ) as uPlot;

  // Handle pointer interaction with our plotting area.
  // Note: uPlot's plotting area (i.e. its "over" element) gets destroyed with our plot, and its event listeners with
  //       it.

  plot.over.addEventListener('pointerdown', (event: PointerEvent) =>
    onDragStart(event, event.shiftKey ? 'pan' : 'nsew')
  );
  plot.over.addEventListener('mousedown', onPressMouseDown);
  plot.over.addEventListener('dblclick', () => onDoubleClickEvent('nsew'));
  plot.over.addEventListener('wheel', (event: WheelEvent) => onWheel(event, 'nsew'), {
    passive: false
  });
  plot.over.addEventListener('touchmove', onPlotTouchMove, {
    passive: false
  });
};

const updatePlot = (): void => {
  // Make sure that we haven't been unmounted (e.g. if this was scheduled using vue.nextTick() just before we got
  // unmounted) and that we can be shown (e.g. we can't if we are in a hidden file tab, in which case we will be updated
  // once we can be shown, see resize()).

  const mainDiv = mainDivRef.value;

  if (isUnmounted || !mainDiv || !plotDivRef.value) {
    return;
  }

  // Make sure that we have a valid size.

  const width = mainDiv.clientWidth;
  const height = mainDiv.clientHeight;

  if (width <= 0 || height <= 0) {
    isPlotOutdated = true;

    return;
  }

  containerWidth.value = width;
  containerHeight.value = height;

  isPlotOutdated = false;

  // Reset our zoom, and forget our last autoranges (see naturalRange()) and our widest Y tick label (see yAxisSize()),
  // if we are plotting something else.

  const titles = `${props.data.xAxis?.title ?? ''}::${props.data.yAxis?.title ?? ''}`;

  if (titles !== zoomTitles) {
    // Note: we keep the zoom range of an axis that is synchronised with other plots, since it is theirs too (see
    //       axisSyncers).

    zoomTitles = titles;
    zoomRanges = Object.fromEntries(
      Object.entries(zoomRanges).filter(([axisKey]) => axisSyncers[axisKey as AxisKey].isInGroup())
    );

    delete lastAutoRanges.x;
    delete lastAutoRanges.y;

    widestYTickLabelWidth = 0;

    stopRangeAnimation();
  }

  // Create or update our plot.
  // Note: we only (re)create our plot if needed since it is much cheaper to update its data.

  const signature = `${props.data.traces.length}::${titles}::${plotTitlePosition.value ?? ''}::${isDarkMode.value}::${logAxes.value.x}::${logAxes.value.y}`;
  const legendExtentChanged = updateLegendExtent();

  // Check whether the labels of an axis have changed, i.e. whether they are new or have been added to (e.g. with live
  // data), in which case they are sorted again (see sortedAxisLabels()).
  // Note: our ticks (see axisSplits()) and hover tooltip (see formatHoverValue()) use the labels that we keep here
  //       rather than those of our data, so that they always agree, even if our data gets changed in place (e.g.
  //       data.xAxis.labels = newLabels) rather than replaced, which we don't notice (see the watcher of our data
  //       below).

  const sortedLabels = (labels: PlotAxisLabels | undefined): axisLabelsUtils.SortedAxisLabels | undefined =>
    labels ? axisLabelsUtils.sortedAxisLabels(labels) : undefined;
  const newPlotLabels = { x: sortedLabels(props.data.xAxis?.labels), y: sortedLabels(props.data.yAxis?.labels) };
  const labelsChanged = newPlotLabels.x !== plotLabels.x || newPlotLabels.y !== plotLabels.y;

  plotLabels = newPlotLabels;

  if (!plot || signature !== plotSignature) {
    // We don't yet have a plot or the signature of our plot has changed, so create a new plot.

    plotSignature = signature;

    createPlot(width, height);
  } else {
    // We already have a plot and its signature hasn't changed, so update the visibility and the line width of its
    // series (since our traces may be different ones, e.g. when runs get tracked in interactive mode), its data, and
    // its size (or layout, if the extent of our legend has changed since it is part of one of our margins), if needed.

    const currentPlot = plot;

    currentPlot.batch(() => {
      for (let i = 1; i < currentPlot.series.length; ++i) {
        const plotSeries = currentPlot.series[i];

        if (plotSeries) {
          plotSeries.show = isTraceShown(i - 1);
          plotSeries.width = seriesLineWidth(i);
        }
      }

      currentPlot.setData(plotData());

      if (currentPlot.width !== width || currentPlot.height !== height || legendExtentChanged) {
        currentPlot.setSize({ width, height });
      }

      // Recompute our ticks if the labels of an axis have changed, since they may not otherwise get recomputed (e.g. if
      // the range of the axis hasn't changed).
      // Note: we are in a batch, so this doesn't recompute our ticks and the size of our axes straight away, but only
      //       tells uPlot to do it when it commits our batch, i.e. only once, along with whatever our new data and size
      //       need. Our draw hook then updates our hover (see createPlot()), so that our hover tooltip shows the label
      //       of a hovered value that has just been given one.

      if (labelsChanged) {
        currentPlot.redraw(false, true);
      }
    });
  }
};

// Size tracking of an element, which may get (re)created or removed (e.g. our legend, see its v-if), hence we watch it
// and (re)observe it whenever it changes. Return a method to stop tracking the size of the element.

const trackElementSize = (element: vue.WatchSource<HTMLElement | null>, callback: () => void): (() => void) => {
  let stopObservingElement: (() => void) | undefined;
  const stopWatchingElement = vue.watch(
    element,
    (newElement: HTMLElement | null) => {
      stopObservingElement?.();

      stopObservingElement = newElement ? common.observeSize(newElement, callback) : undefined;
    },
    { immediate: true, flush: 'post' }
  );

  return () => {
    stopWatchingElement();
    stopObservingElement?.();
  };
};

// Vue lifecycle hooks.

vue.onMounted(() => {
  // Start tracking the size of our container so that we can update our plot when it changes.
  // Note: we resize our plot straight away rather than on the next animation frame. Indeed, a resize observer gets
  //       notified after layout but before paint, and uPlot (and Vue) update our plot (and legend) in a microtask, i.e.
  //       before paint too. So, our resized plot gets painted in the same frame as our resized container. This wouldn't
  //       be the case if we were to resize our plot on the next animation frame, in which case our plot (and legend)
  //       would be painted at their old size and position for one frame, i.e. they would flicker. Also, there is no
  //       need to coalesce our resizes since a resize observer gets notified at most once per frame.

  stopTrackingContainerSize = trackElementSize(mainDivRef, () => {
    // Resize our plot and, if we had to and we show a hover, update our hover, since our plotting area may have moved
    // or changed size while the mouse pointer (or the pen) remained where it was in client coordinates (see Note #4 of
    // hoverLayoutWindow). If we didn't have to resize our plot, then it was already resized, and our hover updated, in
    // our animation frame callback when the window got resized (see Note #3 of hoverLayoutWindow), so there is no need
    // to update our hover again.

    if (resize() && hoverLayoutWindow) {
      updateHoverLayout();
    }
  });

  // Start tracking the size of our legend so that we can update the layout of our plot when its extent changes since it
  // is part of one of our margins.
  // Note: its extent can change without our data changing, e.g. when our legend becomes scrollable (or stops being
  //       scrollable) as a result of our plot being resized, in which case it may get a (classic) scrollbar, or when
  //       our legend is above or below our plot and our container gets wider or narrower, in which case its items may
  //       wrap onto more or fewer rows.

  stopTrackingLegendSize = trackElementSize(legendRef, () => {
    syncLegendExtent();
  });

  // Start tracking whether the system uses light mode.

  if (prefersColorScheme) {
    systemUsesLightMode.value = prefersColorScheme.matches;

    prefersColorScheme.addEventListener('change', onPrefersColorSchemeChange);
  }

  // Start tracking whether a coarse pointer is available.

  if (anyCoarsePointer) {
    hasCoarsePointer.value = anyCoarsePointer.matches;

    anyCoarsePointer.addEventListener('change', onAnyCoarsePointerChange);
  }
});

vue.onBeforeUnmount(() => {
  // Make sure that we don't do anything else after we are unmounted.

  isUnmounted = true;

  // Leave our alignment groups, if any, so that the other plots in them stop making room for our margins.

  marginsAligners.x.setGroup(undefined);
  marginsAligners.y.setGroup(undefined);

  // Leave our axis synchronisation groups, if any, so that the other plots in them stop autoranging their axes to fit
  // our data.

  axisSyncers.x.setGroup(undefined, { zoomRange: zoomRanges.x, log: logAxes.value.x });
  axisSyncers.y.setGroup(undefined, { zoomRange: zoomRanges.y, log: logAxes.value.y });

  // Stop tracking whether the system uses light mode.

  prefersColorScheme?.removeEventListener('change', onPrefersColorSchemeChange);

  // Stop tracking whether a coarse pointer is available.

  anyCoarsePointer?.removeEventListener('change', onAnyCoarsePointerChange);

  // Stop zooming (including any zoom animation), hovering, and dragging, and close our range editor (discarding its
  // value).

  if (wheelRafId !== undefined) {
    common.cancelFrame(wheelRafId);

    wheelRafId = undefined;
  }

  if (hoverRafId !== undefined) {
    common.cancelFrame(hoverRafId);

    hoverRafId = undefined;
  }

  if (rangesFrameId !== undefined) {
    common.cancelFrame(rangesFrameId);

    rangesFrameId = undefined;
  }

  tooltipUtils.removeTooltip(HOVER_TOOLTIP_KEY);
  trackHoverLayout(false);

  stopDrag();
  stopLegendPress();
  stopTrackingLongPressRelease();
  stopRangeAnimation();

  closeRangeEditor(false);

  // Stop building our path levels (and forget about the data that they are for).

  stopBuildingPathLevels();

  // Destroy our plot, if any.

  plot?.destroy();

  plot = undefined;
  laidOutMargins = undefined;
});

vue.onUnmounted(() => {
  stopTrackingContainerSize?.();
  stopTrackingLegendSize?.();
});

// Update our plot when the data changes.

vue.watch(
  () => props.data,
  () => {
    void vue.nextTick().then(() => {
      updatePlot();
    });
  },
  { immediate: true }
);

// Update our plot when our plot title gets shown, hidden, or moved, so that it gets (or stops getting) some space.
// Note: our data may be mutated rather than replaced (e.g. data.title = 'Foo'), in which case our template would show
//       our plot title right away, but the above watcher wouldn't get triggered, so our plot title would overlap our
//       plotting area or tick labels. Changing the text of our plot title, though, doesn't change the space that it
//       takes (see plotTitleSize()), so there is nothing to do then.

vue.watch(plotTitlePosition, () => {
  void vue.nextTick().then(() => {
    updatePlot();
  });
});

// Make an axis logarithmic (or not) and show (or hide) its grid lines when our data says something else about them than
// it last did (see logAxes and gridAxes), as if the user had done it using our context menu (so that, for a logarithmic
// axis, the plots of the synchronisation group of that axis, if any, do the same).

vue.watch(
  () => props.data,
  () => {
    for (const axisKey of ['x', 'y'] as AxisKey[]) {
      const log = dataLog(axisKey);

      if (log !== dataLogs[axisKey]) {
        dataLogs[axisKey] = log;

        if (log !== undefined && log !== logAxes.value[axisKey]) {
          toggleLogAxis(axisKey);
        }
      }

      const grid = dataGrid(axisKey);

      if (grid !== dataGrids[axisKey]) {
        dataGrids[axisKey] = grid;

        if (grid !== undefined && grid !== gridAxes.value[axisKey]) {
          toggleGridAxis(axisKey);
        }
      }
    }
  }
);

// Show (or hide) the grid lines along our axes when they get shown (or hidden).
// Note: uPlot checks whether the grid lines of an axis are shown whenever it draws them, so we only need to redraw our
//       plot (without rebuilding the paths of our traces).

vue.watch(gridAxes, () => {
  plot?.axes.forEach((axis: uPlot.Axis, index: number) => {
    if (axis.grid) {
      axis.grid.show = gridAxes.value[index ? 'y' : 'x'];
    }
  });

  plot?.redraw(false);
});

// Emit the settings of our axes whenever they change (see the axesUpdated event), e.g. so that a consumer can keep its
// data in sync with them if the user changed them using our context menu.
// Note: our settings may get set to the same values (e.g. when an axis is made logarithmic, see setLogAxis()), so we
//       only emit them if they have actually changed.

const axesSettings = (): PlotAxesSettings => {
  return {
    x: { log: logAxes.value.x, grid: gridAxes.value.x },
    y: { log: logAxes.value.y, grid: gridAxes.value.y }
  };
};

let lastAxesSettings = axesSettings();

vue.watch([logAxes, gridAxes], () => {
  const settings = axesSettings();

  if (
    settings.x.grid !== lastAxesSettings.x.grid ||
    settings.x.log !== lastAxesSettings.x.log ||
    settings.y.grid !== lastAxesSettings.y.grid ||
    settings.y.log !== lastAxesSettings.y.log
  ) {
    lastAxesSettings = settings;

    emit('axesUpdated', settings);
  }
});

// Join the alignment group of our axes, if any, and leave their previous one, if any, when it changes.
// Note: our margins aligners let us know if our shared margins change as a result, in which case we relayout our plot
//       (see marginsAligners).

vue.watch(
  () => props.xAxisAlign,
  (xAxisAlign: PlotGroup | undefined) => {
    marginsAligners.x.setGroup(xAxisAlign);
  },
  { immediate: true }
);

vue.watch(
  () => props.yAxisAlign,
  (yAxisAlign: PlotGroup | undefined) => {
    marginsAligners.y.setGroup(yAxisAlign);
  },
  { immediate: true }
);

// Tell our margins aligners the sides on which we have a legend, so that they can tell us whether the plots in our
// alignment groups have legends on both sides (see Note #4 of the position and size of our legend).
// Note: we don't check whether our legend is shown (see legendShown) since that depends on whether the plots in our
//       alignment groups have legends on both sides.

vue.watch(
  () => (legendEnabled.value && legendItems.value.length > 0 ? currentLegendPosition.value : undefined),
  (position: PlotLegendPosition | undefined) => {
    marginsAligners.x.setLegendSides({ start: position === 'left', end: position === 'right' });
    marginsAligners.y.setLegendSides({ start: position === 'top', end: position === 'bottom' });
  },
  { immediate: true }
);

// Tell the other plots of our X axis synchronisation group, if any, where we are hovered, if anywhere, so that they can
// show their hover guide and tooltip there too (see Note #2 of the hover functionality section).
// Note: we only tell them where we are hovered ourselves, not where we show the hover of another plot of our group.

vue.watch(hover, (newHover: Hover | null) => {
  axisSyncers.x.setHover(newHover?.local ? { x: newHover.xValue, yFraction: newHover.yFraction } : undefined);
});

// Join the synchronisation group of our axes, if any, and leave their previous one, if any, when it changes (see
// axisSyncers).

vue.watch(
  () => props.xAxisSync,
  (xAxisSync: PlotGroup | undefined) => {
    joinAxisSyncGroup('x', xAxisSync);
  },
  { immediate: true }
);

vue.watch(
  () => props.yAxisSync,
  (yAxisSync: PlotGroup | undefined) => {
    joinAxisSyncGroup('y', yAxisSync);
  },
  { immediate: true }
);

// Redraw our plot when we are to use our level of detail or not.

vue.watch(
  () => props.levelOfDetail,
  () => {
    plot?.redraw(true);
  }
);

// Show (or hide) the last point of our traces when our data becomes (or stops being) live (see updateLivePoints()).

vue.watch(
  () => props.live,
  () => {
    updateLivePoints(plot);
  }
);

// Update the layout of our plot when our legend gets shown or hidden, whether because of our showLegend property, of
// our context menu, or of the size of our container (see legendShown), or when it gets moved (see
// currentLegendPosition).
// Note: our legend's size observer doesn't get told when our legend gets removed, so we need to do it ourselves. It
//       doesn't get told either when our legend gets moved without its size changing (e.g. from the right of our plot
//       to its left).

vue.watch([legendShown, currentLegendPosition], () => {
  void vue.nextTick().then(() => {
    syncLegendExtent();
  });
});

// Give the keyboard focus back to the legend item that has it, if any, when our legend gets moved before or after our
// plot (see legendAnchorRef), since our legend then gets removed from where it is and inserted where it goes, which
// makes it lose the keyboard focus (e.g. if our legendPosition prop changes from 'right' to 'left').
// Note #1: our watcher runs before Vue moves our legend (see the flush option of vue.watch()), so that we can tell
//          which legend item has the keyboard focus, and whether it shows it (see onLegendFocus()), which it then does
//          again (in browsers that support the focusVisible option of focus()).
// Note #2: we don't give the keyboard focus back if it has gone somewhere else in the meantime (i.e. somewhere else
//          than <body>), nor if our legend item has been removed (e.g. if our legend has been hidden at the same time).
//          If our legend gets moved using our context menu, then the keyboard focus is in our context menu rather than
//          in our legend, and it gets given back to our legend item when our context menu gets hidden (see
//          onContextMenuHide()).

vue.watch(legendBeforePlot, () => {
  const focusedElement = document.activeElement;

  if (!(focusedElement instanceof HTMLElement) || !legendRef.value?.contains(focusedElement)) {
    return;
  }

  const focusVisible = focusedElement.matches(':focus-visible');

  void vue.nextTick().then(() => {
    const activeElement = document.activeElement;

    if (
      !isUnmounted &&
      focusedElement.isConnected &&
      activeElement !== focusedElement &&
      (!activeElement || activeElement === document.body)
    ) {
      focusedElement.focus({ preventScroll: true, focusVisible });
    }
  });
});

// Update our plot when the theme changes.

vue.watch(
  () => isDarkMode.value,
  () => {
    void vue.nextTick().then(() => {
      updatePlot();
    });
  }
);
</script>

<style scoped>
  /**
   * Note: our elements (and those of uPlot, see uPlot.min.css) are sized using their border box, whatever the
   *       consumer's styles are, including our hover tooltip (which may be appended elsewhere, see appendTo).
   */

  .plot-widget,
  .plot-widget *,
  .plot-widget ::before,
  .plot-widget ::after,
  .hover-tooltip,
  .hover-tooltip * {
    box-sizing: border-box;
  }

  .plot-widget {
    display: flex;
    flex-direction: row;
    height: 100%;
  }

  .plot-panel {
    position: relative;
    flex-grow: 1;
    min-width: 0;
    height: 100%;
    overflow: hidden;
  }

  .plot-area {
    position: absolute;
    inset: 0;
  }

  .zoom-box,
  .hover-overlay {
    position: absolute;
    pointer-events: none;
  }

  .zoom-box {
    z-index: 2;
  }

  .hover-overlay {
    z-index: 3;
  }

  .dragger {
    position: absolute;
    z-index: 1;
  }

  .drag-cursor-overlay {
    position: fixed;
    inset: 0;
    z-index: 9999;
  }

  /**
   * Note: our plot's description is only for assistive technologies (see our template), so we hide it visually.
   */

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    padding: 0;
    overflow: hidden;
    clip-path: inset(50%);
    border-width: 0;
    white-space: nowrap;
  }

  /**
   * Note #1: our axis titles and plot title can't be longer than our plotting area (see our template and
   *          plotTitleStyle()), so if one of them is too long, then it gets truncated with an ellipsis.
   * Note #2: we hide (rather than clip) the overflow of a title on both axes, since some browsers (e.g. Safari) don't
   *          add an ellipsis to a vertical title (e.g. our Y axis title) if its overflow is only clipped along its
   *          length. (We can't hide it along its length and leave it visible across, since it would then be scrollable
   *          across, and we can't clip it along its length and hide it across, since it would then be hidden on both
   *          axes anyway.)
   * Note #3: a title is hidden at its padding box, so we give it some padding along its length, so that the ink of its
   *          first and last glyphs can stick out of its content box (e.g. the overhang of italic text), and across, so
   *          that the ink of its glyphs can stick out of its line (e.g. the descenders and accents of its glyphs, since
   *          its line height is 1). We cancel the latter padding with a negative margin, so that our titles are
   *          positioned as if they had no padding across. (The export of a title is clipped along its length like on
   *          screen, but not across, see svgTitle().)
   */

  .axis-title {
    position: absolute;
    margin-block: -0.5em;
    padding-block: 0.5em;
    padding-inline: 3px;
    overflow: hidden;
    line-height: 1;
    text-overflow: ellipsis;
    white-space: nowrap;
    pointer-events: none;
    user-select: none;
  }

  .axis-title :deep(sub),
  .axis-title :deep(sup),
  .hover-tooltip :deep(sub),
  .hover-tooltip :deep(sup),
  .legend :deep(sub),
  .legend :deep(sup) {
    position: static;
    font-size: 70%;
  }

  .axis-title :deep(sub),
  .hover-tooltip :deep(sub),
  .legend :deep(sub) {
    vertical-align: sub;
  }

  .axis-title :deep(sup),
  .hover-tooltip :deep(sup),
  .legend :deep(sup) {
    vertical-align: super;
  }

  /**
   * Note: our hover tooltip is shown above our panels (so that it doesn't get clipped by short panels), but below our
   *       context menu (see ContextMenuWidget.vue), which z-index is 1000.
   */

  .hover-tooltip {
    position: fixed;
    z-index: 999;
    max-width: 320px;
    padding: 6px 10px;
    border: 1px solid var(--theme-overlay-border-color);
    border-radius: 0.5rem;
    background-color: var(--theme-overlay-background);
    box-shadow: var(--theme-overlay-shadow);
    color: var(--theme-overlay-text-color);
    font-size: 12px;
    line-height: 18px;
    white-space: nowrap;
    pointer-events: none;
    user-select: none;
  }

  .hover-tooltip-header {
    display: flex;
    gap: 12px;
    margin-bottom: 2px;
    color: var(--theme-muted-text-color);
  }

  .hover-tooltip-header .hover-tooltip-value {
    color: var(--theme-overlay-text-color);
  }

  .hover-tooltip-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .hover-tooltip-other-rows {
    color: var(--theme-muted-text-color);
  }

  .hover-tooltip-row {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .hover-tooltip-value {
    margin-left: auto;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .legend-anchor {
    display: contents;
  }

  .legend {
    position: absolute;
    z-index: 2;
    padding: 5px 0;
    overflow-y: auto;
    scrollbar-width: thin;
    scrollbar-color: #808ba4 transparent;
    user-select: none;
  }

  /**
   * Note: our legend items are buttons (see our template), which we style like the rest of our legend (and which, to
   *       the left or right of our plot, take the whole width of our legend, so that their hover background is as wide
   *       as our legend). Their focus ring is drawn inside them since our legend would otherwise clip it (since it can
   *       scroll).
   */

  .legend-item {
    position: relative;
    display: block;
    width: calc(100% - 8px);
    min-height: 20px;
    margin: 0 4px;
    padding: 0 6px 0 42px;
    border: none;
    border-radius: var(--theme-border-radius);
    background-color: transparent;
    color: inherit;
    font: inherit;
    line-height: 20px;
    overflow: hidden;
    text-align: start;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;
    transition: background-color 0.15s;
  }

  /**
   * Note: above or below our plot, our legend items are next to one another (wrapping onto several rows if needed, each
   *       of which is centred), and only as wide as their contents (but no wider than our legend, with an ellipsis if
   *       needed).
   */

  .legend-horizontal {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    padding: 0;
  }

  .legend-horizontal .legend-item {
    width: auto;
    max-width: 100%;
    margin: 0;
  }

  .legend-item:hover {
    background-color: var(--theme-hover-background);
  }

  .legend-item:focus-visible {
    outline: var(--theme-focus-ring-width) solid var(--theme-focus-ring-color);
    outline-offset: calc(-1 * var(--theme-focus-ring-width));
  }

  .legend-item-hidden {
    color: var(--theme-muted-text-color);
  }

  /**
   * Note: our legend swatches are vertically centred on the first line of their legend item (i.e. 10px from its top).
   */

  .legend-swatch {
    position: absolute;
    top: 5px;
    left: 6px;
  }

  /**
   * Note: with a coarse pointer (e.g. a finger), our legend items are taller, so that they are easier to touch.
   */

  @media (any-pointer: coarse) {
    .legend-item {
      min-height: 28px;
      line-height: 28px;
    }

    .legend-swatch {
      top: 9px;
    }
  }

  /**
   * Note: we use OpenCOR's font (which we inherit, like our axis titles and legend), but with the font size that Plotly
   *       means to use for its range editor, i.e. 12px (Plotly gets its unit wrong, so it actually uses the font size
   *       of the page, i.e. 16px), and with the same line height (relative to its font size) as Plotly's range editor.
   */

  .range-editor {
    position: absolute;
    z-index: 4;
    box-sizing: border-box;
    margin: -0.5px 0 0 -1px;
    padding: 0;
    font-size: 12px;
    line-height: 1.5;
    white-space: nowrap;
    outline: none;
  }

  :deep(.u-over) {
    cursor: crosshair;
  }

  /**
   * Note #1: a finger (or a pen) used on one of our axes is for us to handle, while on our plotting area, it can also
   *          be used by the browser to scroll (but not zoom) the page (see Note #4 of the pointer interaction section),
   *          unless it is a pen that the browser doesn't turn into touch events (see penPointer).
   * Note #2: on our plotting area, our axes, and our legend, a long press is for us to handle (see the long presses
   *          section), i.e. not for the browser to show its callout (e.g. on iOS) or to select some text.
   * Note #3: on our legend, a finger can scroll our legend (and the page), but a double-tap isolates a trace rather
   *          than zooms the page.
   */

  :deep(.u-over) {
    touch-action: pan-x pan-y;
  }

  .pen-pointer :deep(.u-over) {
    touch-action: none;
  }

  .dragger {
    touch-action: none;
  }

  .legend {
    touch-action: manipulation;
  }

  :deep(.u-over),
  .dragger,
  .legend {
    -webkit-touch-callout: none;
    user-select: none;
  }

  /**
   * Note: our draggers can be touched beyond their edges, away from our plotting area (see Note #5 of the pointer
   *       interaction section).
   */

  .dragger::before {
    content: "";
    position: absolute;
    inset: var(--touch-inset, 0);
  }

  .long-press-indicator {
    position: absolute;
    z-index: 3;
    border: 2px solid;
    border-radius: 50%;
    transform: translate(-50%, -50%);
    pointer-events: none;
    animation: long-press-indicator 0.15s ease-out;
  }

  @keyframes long-press-indicator {
    from {
      transform: translate(-50%, -50%) scale(0.5);
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .long-press-indicator {
      animation: none;
    }
  }

  /**
   * Focus ring of our plot, which is drawn on top of everything (e.g. our legend) and inside our panel (since our panel
   * would otherwise clip it).
   */

  .plot-panel:has(> .plot-area:focus-visible)::after {
    content: "";
    position: absolute;
    inset: 0;
    z-index: 5;
    outline: var(--theme-focus-ring-width) solid var(--theme-focus-ring-color);
    outline-offset: calc(-1 * var(--theme-focus-ring-width));
    pointer-events: none;
  }

  .plot-area:focus-visible {
    outline: none;
  }
</style>
