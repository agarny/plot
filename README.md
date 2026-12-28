# OpenCOR Plot

`@opencor/plot` is a [Vue 3](https://vuejs.org/) component for plotting data. It is used by [OpenCOR](https://opencor.ws/), but it can be used by any Vue 3 application.

Try it out in our [demo app](https://opencor.github.io/plot/), e.g. with millions of points, live data, or several plots whose axes are aligned and synchronised.

Key characteristics:
- Built as a [Vue 3](https://vuejs.org/) component using the [Composition API](https://vuejs.org/guide/extras/composition-api-faq).
- Uses [uPlot](https://github.com/leeoniya/uPlot) under the hood, and draws traces using Canvas 2D.
- It does not rely on any UI framework (e.g. [PrimeVue](https://primevue.org/)) or CSS framework (e.g. [Tailwind CSS](https://tailwindcss.com/)).

Contents:
- [OpenCOR Plot](#opencor-plot)
  - [Installation](#installation)
  - [Usage](#usage)
    - [Types](#types)
    - [Data](#data)
    - [Large and live data](#large-and-live-data)
    - [Several plots](#several-plots)
    - [Props](#props)
    - [Events](#events)
    - [Methods](#methods)
    - [Interaction](#interaction)
    - [Context menu items](#context-menu-items)
    - [Theming](#theming)
  - [Development](#development)
    - [Benchmarking](#benchmarking)
    - [Releasing](#releasing)
  - [Licence](#licence)

## Installation

```bash
bun add @opencor/plot  # Or npm install @opencor/plot, etc.
```

[Vue 3](https://vuejs.org/) is a peer dependency. [uPlot](https://github.com/leeoniya/uPlot) is our only other runtime dependency and gets installed along with `@opencor/plot`.

## Usage

```vue
<template>
  <div style="height: 640px">
    <OpenCORPlot :data="data" />
  </div>
</template>

<script setup lang="ts">
import OpenCORPlot, { type PlotData } from '@opencor/plot';
import '@opencor/plot/style.css';

const x = Float64Array.from({ length: 1000 }, (_, i) => i / 100);

const data: PlotData = {
  xAxis: { title: 'Time (s)' },
  yAxis: { title: 'Voltage (mV)' },
  traces: [
    {
      name: 'V',
      xValue: 'time',
      x,
      yValue: 'membrane.V',
      y: x.map((t) => Math.sin(t))
    }
  ]
};
</script>
```

The component fills its container, so the container must have a height. `@opencor/plot/style.css` contains all the CSS that is needed, including uPlot's.

### Types

The component is the default export of `@opencor/plot`, and is also exported as `OpenCORPlot`. These types are exported too:

| Type | Definition | Description |
|---|---|---|
| `PlotData` | `{ traces, title?, titlePosition?, xAxis?, yAxis? }` | The data to plot (see [Data](#data)). |
| `PlotTitlePosition` | `'top' \| 'left' \| 'right' \| 'bottom'` | Where the title of the plot is (see [Data](#data)). |
| `PlotLegendPosition` | `'top' \| 'left' \| 'right' \| 'bottom'` | The value of the [`legendPosition`](#props) prop, i.e. along which edge of the plot its legend is. |
| `PlotAxis` | `{ title?, labels?, range?, grid?, log? }` | An axis of the plot (see [Data](#data)). |
| `PlotAxisLabels` | `{ values: ArrayLike<number>; texts: ArrayLike<string> }` | The labels of some values of an axis (see [Data](#data)). |
| `PlotTrace` | `{ name, x, y, xValue, yValue, line?, marker?, traceId?, legendRank?, runLabel? }` | A trace to plot (see [Data](#data)). |
| `PlotLineStyle` | `{ type?, color?, thickness? }` | The style of the line of a trace (see [Data](#data)). |
| `PlotLineType` | `'none' \| 'solid' \| 'dash' \| 'dot' \| 'dashDot' \| 'dashDotDot'` | The type of the line of a trace (see [Data](#data)). |
| `PlotMarkerStyle` | `{ type?, size?, fill?, lineColor?, lineThickness? }` | The style of the markers of a trace (see [Data](#data)). |
| `PlotMarkerType` | `'none' \| 'square' \| 'circle' \| 'diamond' \| 'xCross' \| 'plus' \| 'star' \| 'triangleUp' \| 'triangleDown' \| 'triangleLeft' \| 'triangleRight' \| 'hDash' \| 'vDash'` | The type of the markers of a trace (see [Data](#data)). |
| `PlotTheme` | `'system' \| 'light' \| 'dark'` | The value of the [`theme`](#props) prop. |
| `PlotGroup` | `string \| symbol` | A group of plots, i.e. the value of the [`xAxisAlign`](#props), [`xAxisSync`](#props), [`yAxisAlign`](#props), and [`yAxisSync`](#props) props. A symbol is unique, so that unrelated parts of a page can't end up in the same group by using the same string. |
| `PlotAxesSettings` | `{ x: PlotAxisSettings; y: PlotAxisSettings }` | The payload of the [`axesUpdated`](#events) event, i.e. the current settings of the axes, which the user can change using the context menu, so that the data can say the same (see [`PlotAxis`](#types)). |
| `PlotAxisSettings` | `{ grid: boolean; log: boolean }` | The settings of an axis: whether its grid lines are shown and whether it is logarithmic. |
| `PlotRanges` | `{ x: [number, number]; y: [number, number]; zoomed: { x: boolean; y: boolean } }` | The payload of the [`rangesUpdated`](#events) event, i.e. the current ranges of the axes (in actual units, even along a logarithmic axis) and whether each axis is zoomed (rather than autoranged). To restore them later, give `{ x: zoomed.x ? x : null, y: zoomed.y ? y : null }` to [`setRanges()`](#methods), so that an autoranged axis stays autoranged. |
| `PlotRangesToSet` | `{ x?: [number, number] \| null; y?: [number, number] \| null }` | The ranges to give to [`setRanges()`](#methods), i.e. the range (in actual units, even along a logarithmic axis) into which to zoom an axis, `null` to reset the zoom of an axis, or nothing to leave an axis as it is. |
| `PlotCsvExportEvent` | `PlotCsvExportStartedEvent \| PlotCsvExportProgressEvent \| PlotCsvExportFinishedEvent` | The payload of the [`csvExport`](#events) event. Use its `type` to tell which one it is. |
| `PlotCsvExportStartedEvent` | `{ type: 'started' }` | An export to CSV has started. |
| `PlotCsvExportProgressEvent` | `{ type: 'progress'; percent: number }` | An export to CSV has made some progress: `percent` goes from 0 to 100 (an integer). |
| `PlotCsvExportFinishedEvent` | `{ type: 'finished'; success: boolean }` | An export to CSV has finished, whether successfully (and the file was downloaded) or not. |
| `PlotImageExportEvent` | `{ action: 'copy' \| 'export'; format: 'jpeg' \| 'png' \| 'svg' \| 'webp'; success: boolean }` | The payload of the [`imageExport`](#events) event: whether the plot was copied to the clipboard (always as PNG) or exported to an image file, in which format, and whether it worked. |
| `PlotContextMenuEvent` | `{ clientX: number; clientY: number; usingKeyboard: boolean; items: ContextMenuItem[] }` | The payload of the [`contextMenu`](#events) event: where the context menu was requested (in client coordinates), whether it was requested using the keyboard (in which case the custom menu should take the keyboard focus), and the items that our context menu would have shown. These items reflect the plot as it was when the context menu was requested and don't get updated if the data changes while the custom context menu is shown, but their commands always act on the plot as it is when they are chosen. |
| `ContextMenuItem` | `ContextMenuAction \| ContextMenuSeparator \| ContextMenuHeader` | An item of a context menu. |
| `ContextMenuAction` | `{ id?: string; label: string; icon?: IconName; checked?: boolean; radio?: boolean; disabled?: boolean; command?: () => void; items?: ContextMenuItem[] }` | An action: its `id` (so that it can be found, see [Context menu items](#context-menu-items)), its `label`, its `icon`, whether it is checked (only for a checkable action, e.g. to make an axis logarithmic), whether it is one of several mutually exclusive choices (`radio`, only for a checkable action, e.g. where the legend is, so that assistive technologies describe it as such), whether it is disabled (i.e. greyed out, can't be chosen, and its submenu, if any, can't be opened, although it can still be focused, so that assistive technologies announce it as disabled, and it still shows whether it is checked), the `command` to call when it is chosen, and its submenu `items`, if any. |
| `ContextMenuSeparator` | `{ separator: true }` | A separator. |
| `ContextMenuHeader` | `{ header: string }` | A header that can't be chosen, e.g. the full name of a trace when the context menu is requested from its legend item. It can contain a little HTML (see [Data](#data)). |
| `IconName` | `'angle-right' \| 'arrows-alt' \| 'arrows-h' \| 'arrows-v' \| 'chart-line' \| 'check' \| 'copy' \| 'download' \| 'eye' \| 'image' \| 'list' \| 'pencil' \| 'refresh' \| 'search-minus' \| 'search-plus'` | The name of an icon (from [PrimeIcons](https://primevue.org/icons/)). |
| `PlotPointCounts` | `{ nbOfPoints: number; nbOfDrawnPoints: number }` | The value returned by the [`pointCounts()`](#methods) method. |
| `PlotMemoryUsage` | `{ levelOfDetail: number; logValues: number }` | The value returned by the [`memoryUsage()`](#methods) method. |

### Data

[`PlotData`](#types):

| Property | Type | Description |
|---|---|---|
| `traces` | [`PlotTrace`](#types)`[]` | The traces to plot. |
| `title` | `string` | The title of the plot. |
| `titlePosition` | [`PlotTitlePosition`](#types) | Where the title of the plot is: above the plot (`'top'`, the default) or below it (`'bottom'`), centred on its plotting area, or to its left (`'left'`), centred on its plotting area and reading from bottom to top (like the title of the Y axis), or to its right (`'right'`), centred on its plotting area and reading from top to bottom. If the legend is on the same side of the plot (see [`legendPosition`](#props)), then the title is between the plotting area and the legend. |
| `xAxis`, `yAxis` | [`PlotAxis`](#types) | The axes. |

[`PlotAxis`](#types):

| Property | Type | Description |
|---|---|---|
| `title` | `string` | The title of the axis. |
| `labels` | [`PlotAxisLabels`](#types) | The labels of some values of the axis, e.g. times, dates, or categories (see below). |
| `range` | `[number \| null, number \| null]` | The range of the axis when the zoom is reset. By default, it fits the data. An end that is `null` (or that can't be plotted, e.g. a non-positive end along a logarithmic axis) fits the data, while the other end is kept (e.g. `[0, null]` for an axis that starts at 0). If there is no data to fit or it is all beyond the end that is kept, then the axis extends from that end by 1 or 1ppm of it, whichever is bigger. |
| `grid` | `boolean` | Whether to show the grid lines along the axis, i.e. the vertical grid lines for the X axis and the horizontal grid lines for the Y axis. It is used when the plot is created and whenever it changes. In between, the user can still show or hide the grid lines using the context menu, even while the data gets updated (handle the [`axesUpdated`](#events) event to keep the data in sync). By default, the grid lines are shown. The zero line of the axis, if any, is always shown. |
| `log` | `boolean` | Whether the axis is logarithmic. It is used when the plot is created (unless the plot joins a [synchronisation group](#several-plots) that already has some plots, in which case it takes on the scale of the group) and whenever it changes (in which case the plots of the synchronisation group of the axis, if any, do the same, as if the user had made the axis logarithmic, or not, using the context menu). In between, the user can still make the axis logarithmic, or not, using the context menu, even while the data gets updated (handle the [`axesUpdated`](#events) event to keep the data in sync). By default, the axis is linear. |

[`PlotAxisLabels`](#types):

| Property | Type | Description |
|---|---|---|
| `values` | `ArrayLike<number>` | The values that have a label (e.g. a `Float64Array` or an array), ideally sorted in ascending order, in which case they are used as they are (otherwise, they get sorted, once). A value that is not finite is ignored, as is any label of a value after its first one. |
| `texts` | `ArrayLike<string>` | The labels of the values (i.e. `texts[i]` is the label of `values[i]`), as plain text (i.e. not HTML). A label is only read when it may be shown (as a tick label or in the hover tooltip), so it can be computed when it is read (e.g. using a `Proxy`) rather than be created for every value up front. |

The ticks of an axis that has labels are picked among its labelled values that are in view, rather than being "nice" numbers: every *n*th of them (with *n* being 1, 2, 5, 10, 20, etc., and the labels being those which index, once sorted by value, is a multiple of *n*, so that they stay the same when panning or when labels are appended in order, e.g. with live data which values are sorted), as many as fit without their labels overlapping, but no more than the number of ticks that the axis would have without labels (i.e. one every 80 pixels along the X axis and every 40 pixels along the Y axis, with at most 10 of them). The last labelled value also has a tick, if it is in view and there is room for it (e.g. the time of the last row of a file, which is unlikely to be every *n*th label), but not if it is too close to the tick before it. So, when labels are appended, this tick moves to the new last labelled value, unlike the others. If not even two of them fit, then the axis has a single tick, at the one nearest the middle of the view. They get picked again whenever the axis is zoomed or panned, and only the labelled values that are in view are looked at, so there can be as many labels as points (e.g. one per row of a file). If none of them is in view (e.g. when zoomed in between two of them), then the axis has the numeric ticks it would have without labels. Labels that are not appended in order (e.g. categories which values are not sorted) get merged into the existing ones, and every label after them then gets a new index, so other labels may get picked (e.g. with *n* being 2, every label after them gets replaced with its neighbour). The hover tooltip shows the label of a hovered value that has one, rather than the value itself. The range of the axis (e.g. in the [`rangesUpdated`](#events) event or its range editor) and the CSV export still use the values themselves.

For example, an X axis with the time of day of each point, and a Y axis with categories:

```ts
const data: PlotData = {
  xAxis: { title: 'Time', labels: { values: x, texts: ['3:42:40.863 PM', '3:42:41.866 PM' /* ... */] } },
  yAxis: { title: 'Gene', labels: { values: [0, 1, 2], texts: ['BRCA1', 'TP53', 'EGFR'] } },
  traces: [{ name: 'Expression', xValue: 'time', x, yValue: 'gene', y }]
};
```

Give the same `values` and `texts` when the data gets updated (e.g. with live data), so that they only get processed again if they change. The `labels` object itself can be a new one (e.g. if the data, including its labels, is rebuilt on each update). Labels can be added, by appending them to `values` and `texts` (e.g. using `push()`) or by replacing them (e.g. with longer `Float64Array`s), but a label must not be changed in place (e.g. `values[i] = 3`), since it would go unnoticed. Either way, like the rest of the data, labels are only taken into account when the data is updated (see [Large and live data](#large-and-live-data)), so the ticks and the hover tooltip always show the same labels.

[`PlotTrace`](#types):

| Property | Type | Description |
|---|---|---|
| `name` | `string` | The name of the trace, as shown in the legend, the hover tooltip, and the CSV export. |
| `x`, `y` | `Float64Array` | The X and Y values of the trace. |
| `xValue`, `yValue` | `string` | What the X and Y values are (e.g. the name of a model variable), used in the CSV export. |
| `line` | [`PlotLineStyle`](#types) | The optional style of the line of the trace, which also gives the default colour of its markers (see below). |
| `marker` | [`PlotMarkerStyle`](#types) | The optional style of the markers of the trace (see below). Without it, the trace has circle markers if it has fewer than 20 points, and no markers otherwise. |
| `traceId` | `string` | An optional identifier that keeps the visibility of the trace when the data is updated. Otherwise, the trace is identified by its `name`, `xValue`, `yValue`, and `runLabel` (and, among traces that have the same ones, by their order), or by its position if it doesn't have a `name`, `xValue`, and `yValue`. |
| `legendRank` | `number` | The optional rank of the trace in the legend (lower ranks first, 1000 by default). |
| `runLabel` | `string` | An optional label that tells apart the X column of the trace from those of other runs in the CSV export. |

[`PlotLineStyle`](#types):

| Property | Type | Description |
|---|---|---|
| `type` | [`PlotLineType`](#types) | The type of the line: no line at all (`'none'`), a solid line (`'solid'`, the default), or a dashed line, with dashes (`'dash'`), dots (`'dot'`), dashes and dots (`'dashDot'`), or dashes and pairs of dots (`'dashDotDot'`). The dashes, dots, and gaps of a dashed line are 4, 1, and 2 times its thickness (or 8, 2, and 4 pixels if it is less than 2 pixels thick, so that it still looks dashed). |
| `color` | `string` | The colour of the line (and, by default, of the markers of its trace), as a CSS colour, which can be transparent (e.g. `'#1f77b4'`, `'#1f77b480'`, or `'rgba(31, 119, 180, 0.5)'`). By default, it is one of [Tableau 10](https://www.tableau.com/blog/colors-upgrade-tableau-10-56782)'s colours, based on the position of its trace in `traces`, i.e. `'#4e79a7'` (blue), `'#f28e2b'` (orange), `'#e15759'` (red), `'#76b7b2'` (teal), `'#59a14f'` (green), `'#edc948'` (yellow), `'#b07aa1'` (purple), `'#ff9da7'` (pink), `'#9c755f'` (brown), `'#bab0ac'` (grey), and then `'#4e79a7'` again, etc. |
| `thickness` | `number` | The thickness of the line, in pixels (2 by default). |

For example, a dashed red line that is 3 pixels thick and half transparent:

```ts
const trace: PlotTrace = {
  name: 'Membrane potential',
  xValue: 'time',
  x,
  yValue: 'V',
  y,
  line: { type: 'dash', thickness: 3, color: 'rgba(214, 39, 40, 0.5)' }
};
```

The style of a line is used wherever its trace is drawn: the plot, its legend and hover tooltip (whose swatches show a dashed line with a dash pattern of its own, which fits in them, so that it can be told apart from others), its hover points, its live point, and its copied and exported images (including SVG, where a transparent colour uses an opacity attribute, since SVG 1.1 has no transparent colours).

[`PlotMarkerStyle`](#types):

| Property | Type | Description |
|---|---|---|
| `type` | [`PlotMarkerType`](#types) | The type of the markers: no markers at all (`'none'`), a square (`'square'`), a circle (`'circle'`, the default), a diamond (`'diamond'`), an X cross (`'xCross'`), a plus (`'plus'`), a star (`'star'`, i.e. a plus and an X cross), a triangle that points up (`'triangleUp'`), down (`'triangleDown'`), left (`'triangleLeft'`), or right (`'triangleRight'`), or a horizontal (`'hDash'`) or vertical (`'vDash'`) dash. |
| `size` | `number` | The size of the markers, in pixels (6 by default), i.e. the width and height of the square in which the shape of a marker fits, outline excluded (like Plotly). |
| `fill` | `string` | The colour inside the markers, as a CSS colour, which can be transparent (e.g. `'transparent'` for hollow markers). By default, it is the colour of the line of the trace. An X cross, a plus, a star, and a dash have no inside, so they have no fill. |
| `lineColor` | `string` | The colour of the outline of the markers (or of the lines of an X cross, a plus, a star, or a dash), as a CSS colour, which can be transparent. By default, it is the colour of the line of the trace. |
| `lineThickness` | `number` | The thickness of the outline of the markers (or of the lines of an X cross, a plus, a star, or a dash), in pixels (1 by default, or 0 if the outline has the same colour as the fill, as it does by default, since it would then only make the markers look bigger). An outline is centred on the edge of the shape of a marker, so it makes it look bigger by its thickness (e.g. 7 pixels for a 6-pixel marker with a 1-pixel outline). It can be 0 for markers that only have a fill. |

For example, hollow red diamonds that are 10 pixels big, without a line:

```ts
const trace: PlotTrace = {
  name: 'Measurements',
  xValue: 'time',
  x,
  yValue: 'V',
  y,
  line: { type: 'none' },
  marker: { type: 'diamond', size: 10, fill: 'transparent', lineColor: '#d62728', lineThickness: 2 }
};
```

Giving a marker style, even an empty one (i.e. `marker: {}`), means that the trace has markers whatever its number of points, and `type: 'none'` means that it has no markers at all. A marker which fill and outline have the same colour (as they do by default) and which has an outline is drawn as one filled shape, including its outline, so that it looks the same, even if that colour is transparent (rather than its outline showing over its fill). Markers are drawn one by one, so a marker covers those drawn before it, and transparent markers get darker where they overlap. A trace with many points gets at most one marker per pixel (since more markers would look the same, but would be slower to draw). The axes get padded so that the markers of the points at the end of an axis are fully shown (by an amount that depends on their size and on the thickness of their outline).

Like the line of a trace, its markers are used wherever its trace is drawn: the plot, its legend and hover tooltip (whose swatches show its line, if any, and its marker, if any, up to 10 pixels big), its hover points (which are its marker, a third bigger, and at least 8 pixels big), and its copied and exported images (including SVG). A trace that has neither a line nor markers is not drawn at all, and it is not listed in the legend or the hover tooltip (but it is still exported to CSV).

A dashed line is dashed along the path that is actually drawn, which goes through up to four points per pixel column (see [Large and live data](#large-and-live-data)). So, a dense trace (e.g. noisy data) looks solid, like a solid line would, since its pixel columns are drawn as vertical segments. Its dash pattern also starts again where the trace comes back into the plotting area (e.g. when zoomed in) or carries on after a gap.

Notes:
- Titles and trace names can contain a little HTML (`b`, `br`, `code`, `em`, `i`, `strong`, `sub`, and `sup`). Anything else is removed.
- A trace can be a function of X (e.g. against time) or not (e.g. a phase plot). A point with a non-finite X or Y value (e.g. `NaN`) is a gap in its trace.
- A trace with fewer than 20 points also has circle markers, unless it has a [`marker`](#data) style.

### Large and live data

The component only goes through the points that are needed for a trace to look the same, and draws it using only as many segments as are needed for it to look the same (within a quarter of a canvas pixel), so a trace with millions of points can be zoomed, panned, and hovered smoothly.

The data is updated by giving the component a new [`data`](#props) object, since changes made to an existing `data` object (e.g. to its `traces` array or to one of its traces) are not watched.

When the data is updated, the work that has already been done is reused if the new values of a trace are a *continuation* of its previous ones, i.e. a view of the same buffer, from the same offset, and at least as long. Only the new values (and the last of the previous values, which may have changed) then get processed. The very same arrays (i.e. not new views) are assumed not to have changed at all. So, for live data (e.g. while a simulation is running), allocate a buffer for all the values, fill it as values become available, and give the component a view of the part that is filled:

```ts
const xBuffer = new Float64Array(nbOfPoints);
const yBuffer = new Float64Array(nbOfPoints);

// Each time some new values have been added to the buffers:

data.value = {
  ...data.value,
  traces: [{ ...trace, x: xBuffer.subarray(0, nbOfValues), y: yBuffer.subarray(0, nbOfValues) }]
};
```

Also set the [`live`](#props) prop while the data is live, so that the last point of each visible trace gets marked, making its latest value easy to spot (even where a trace overlaps itself, e.g. in a phase plot).

### Several plots

Plots can be shown together (e.g. stacked or side by side) and made to work as one, using a [`PlotGroup`](#types), i.e. a string or a symbol, which all the plots of a group share:
- **Aligned axes:** the plots of an [`xAxisAlign`](#props) group get the same left and right margins, so that their plotting areas line up when they are stacked, while those of a [`yAxisAlign`](#props) group get the same top and bottom margins, so that their plotting areas line up when they are side by side. This is also the case if some of them have a title and others don't, or if their titles are at different positions. In that case, a plot leaves room for the title of the plots that have one on the left (or right), so that its Y axis title (or legend) lines up with theirs. The same goes if some of them have their legend at another position (see [`legendPosition`](#props)). If some of them have their legend on the left (or at the top) while others have it on the right (or at the bottom), then each of those legends takes at most half as much room as usual (i.e. 20% of the width, or height, of its plot), since the plots leave room for the legends on both sides, so that, together, they don't leave next to no room for the plotting areas.
- **Synchronised axes:** the plots of an [`xAxisSync`](#props) (or [`yAxisSync`](#props)) group share the range and the scale (i.e. linear or logarithmic) of their X (or Y) axis. Zooming, panning, or resetting the zoom of one of them, or making its axis logarithmic (or not), does the same to the others, be it done by the user or using [`setRanges()`](#methods). Until one of them gets zoomed or panned, their axes fit the data of all of them. With a synchronised X axis, hovering one of them also shows the hover guide and tooltip (unless [`syncHoverTooltip`](#props) is `false`) of the others, at the same X value (or, for a plot that has no point there, at its closest point, as when it is hovered itself), and, if they share their legend position (see [`syncLegendPosition`](#props)), moving the legend of one of them moves those of the others (see [`legendPosition`](#props)), e.g. so that the legends of stacked plots stay lined up, while those that don't share it keep their own, e.g. so that some of them can have their legend on the left and others on the right.

Aligning and synchronising are independent of each other: plots can be aligned without being synchronised (e.g. when they show different X values), and synchronised without being aligned (e.g. when they are not shown next to each other). A plot can also be in different groups for its X and Y axes, and the groups of X axes are separate from those of Y axes, so the same group can be used for both.

For example, to stack a plot of the membrane potential of a cell and a plot of its membrane current, both against time, with their plotting areas lined up and, unless the user unchecks a checkbox, zooming or panning the time axis of one plot doing the same to the other:

```vue
<template>
  <label><input v-model="linked" type="checkbox" /> Linked time axes</label>
  <div style="height: 320px">
    <OpenCORPlot :data="voltageData" :xAxisAlign="TIME" :xAxisSync="linked ? TIME : undefined" />
  </div>
  <div style="height: 320px">
    <OpenCORPlot :data="currentData" :xAxisAlign="TIME" :xAxisSync="linked ? TIME : undefined" />
  </div>
</template>

<script setup lang="ts">
import OpenCORPlot, { type PlotData } from '@opencor/plot';
import '@opencor/plot/style.css';

import { ref } from 'vue';

const TIME = Symbol('time');

const linked = ref(true);
const t = Float64Array.from({ length: 1000 }, (_, i) => i / 100);

const voltageData: PlotData = {
  xAxis: { title: 'Time (s)' },
  yAxis: { title: 'Voltage (mV)' },
  traces: [
    {
      name: 'V',
      xValue: 'time',
      x: t,
      yValue: 'membrane.V',
      y: t.map((time) => 50 * Math.sin(time) - 30)
    }
  ]
};

const currentData: PlotData = {
  xAxis: { title: 'Time (s)' },
  yAxis: { title: 'Current (µA/cm²)' },
  traces: [
    {
      name: 'I',
      xValue: 'time',
      x: t,
      yValue: 'membrane.I',
      y: t.map((time) => 2000 * Math.cos(time)),
      line: { color: '#e15759' }
    }
  ]
};
</script>
```

Here, the plotting areas line up even though the Y axis of the current plot needs more room for its tick labels (e.g. `-2000` rather than `-80`). Both plots show the same 10 seconds, and hovering one of them also shows the values of the other at the same time.

A symbol is unique, so that unrelated parts of a page can't end up in the same group by using the same string. A plot joins or leaves a group whenever its props change (e.g. to let the user choose whether some plots are synchronised), and leaves its groups when it is unmounted. A plot that joins a group with a synchronised axis takes on the range and scale of that axis (even if its data says that the axis is logarithmic, or not, see [`PlotAxis`](#types)), unless it is the first plot of the group.

To keep track of the ranges of the axes of a plot (e.g. to restore them later), handle its [`rangesUpdated`](#events) event.

### Props

| Prop | Type | Default | Description |
|---|---|---|---|
| `data` | [`PlotData`](#types) | (required) | The data to plot. |
| `showLegend` | `boolean` | `true` | Whether to show the legend. To the left or right of the plot (see [`legendPosition`](#props)), the legend takes at most 40% of the width of the plot (with long trace names truncated, and shown in full when hovered or in the context menu of their legend item), and is hidden if the plot is too narrow for it to be useful. It is used when the plot is created and whenever it changes. In between, the user can still show or hide the legend using the context menu (use `v-model:showLegend` to keep it in sync). |
| `legendPosition` | [`PlotLegendPosition`](#types) | `'right'` | Where the legend is, i.e. along which edge of the plot. Above (`'top'`) or below (`'bottom'`) the plot, its items are centred and next to one another (wrapping onto several rows if needed), it is as wide as the plot, less a small margin on both sides (rather than as wide as the plotting area), with long trace names truncated, takes at most 40% of the height of the plot (and can be scrolled if it needs more room), and is hidden if the plot is too short or too narrow for it to be useful. To the left (`'left'`) or right (`'right'`) of the plot, its items are one below the other (see [`showLegend`](#props)). The legend is always on the outer side of the plot title, if they are on the same side of the plot. In a group of aligned plots that have legends on both sides of their plotting areas (e.g. some on the left and others on the right), each legend takes at most half as much room (see [Several plots](#several-plots)). It is used when the plot is created (unless the plot shares its legend position with an [`xAxisSync`](#props) group that already has some plots that share theirs, in which case it takes on their legend position, see [`syncLegendPosition`](#props)) and whenever it changes (in which case the plots with which it shares its legend position, if any, do the same, as if the user had moved the legend using the context menu). In between, the user can still move the legend using the context menu, which also moves the legends of the plots with which it shares its legend position, if any (use `v-model:legendPosition` to keep it in sync). |
| `theme` | [`PlotTheme`](#types) | `'system'` | Whether to use light or dark mode, or whatever the system uses. |
| `xAxisAlign` | [`PlotGroup`](#types) | | The group of plots whose X axes are to line up with this plot's, i.e. whose plotting areas are to have the same left and right edges (e.g. when they are stacked). |
| `xAxisSync` | [`PlotGroup`](#types) | | The group of plots whose X axis is to be synchronised with this plot's, i.e. which share the range and the scale of their X axis, so that zooming, panning, or resetting the zoom of one of them does the same to the others, as does making its X axis logarithmic (or not). Their X axes always show the same range, which, until one of them gets zoomed or panned, fits the data of all of them. Hovering one of them also shows the hover guide and tooltip (see [`syncHoverTooltip`](#props)) of the others at the same X value (next to their guide line, at the same relative height as the mouse pointer or finger), so that the values of all of them can be read at once. Like the hovered plot, a plot that has no point at that X value shows its closest point instead, so that its guide line goes through its highlighted points and its tooltip shows the X value of its values. For a trace whose X values are not sorted (e.g. a phase plot), the others show the point that is closest to where the mouse pointer would be, i.e. at their guide line and at that relative height, if any is close enough to it. |
| `syncHoverTooltip` | `boolean` | `true` | Whether to show this plot's hover tooltip when another plot of its [`xAxisSync`](#props) group is hovered. Either way, its hover guide and highlighted points are shown then, and its hover tooltip is shown when it is hovered itself. Not showing it makes hovering many synchronised plots less busy. It is the setting of the plot when it gets created, whereas the setting of its [`xAxisSync`](#props) group applies while it is in one, whatever this prop says (as for the range and the scale of the X axis). The first plot of a group gives it its setting, which then changes for all the plots of the group whenever the user changes it using the context menu of any of them or this prop of any of them changes. A plot that joins a group adopts its setting, even if it is created with this prop set, so that what the user chose for the group isn't lost. Similarly, a plot that leaves its group (be it to join another group, to create a new one, or not to be in a group anymore) keeps its setting, i.e. that of the group that it left. This prop is otherwise only used when it changes, so use `v-model:syncHoverTooltip` to keep it in sync, since setting it to the value it already has (e.g. `false` after the plot adopted the `true` setting of its group) would otherwise do nothing. Similarly, if the parent doesn't apply [`update:syncHoverTooltip`](#events), then this prop and the setting of the plot differ until this prop changes. |
| `syncLegendPosition` | `boolean` | `false` | Whether to share this plot's legend position with the other plots of its [`xAxisSync`](#props) group that also share theirs, i.e. whether moving its legend (be it using the context menu or the [`legendPosition`](#props) prop) moves theirs, and the other way round. Sharing it lets synchronised plots keep their legends on the same side (e.g. so that the legends of stacked plots line up), while not sharing it, as by default, lets each of them keep its own [`legendPosition`](#props) (e.g. some on the left and others on the right). A plot that starts sharing its legend position (be it when it joins a group or when this prop becomes `true`) adopts that of the plots of its group that already share theirs, if any, or gives them its own otherwise, unless its [`legendPosition`](#props) prop changes at the same time, in which case the plots of its group adopt its new legend position. A plot that stops sharing its legend position goes back to what its [`legendPosition`](#props) prop says if its legend position came from its group (i.e. from another plot of its group), rather than keep that of its group (unless `v-model:legendPosition` is used, in which case its [`legendPosition`](#props) prop already says it). It otherwise keeps its legend where it is (e.g. where the user moved it using the context menu). A group forgets its legend position once none of its plots share it anymore. |
| `yAxisAlign` | [`PlotGroup`](#types) | | The group of plots whose Y axes are to line up with this plot's, i.e. whose plotting areas are to have the same top and bottom edges (e.g. when they are side by side). |
| `yAxisSync` | [`PlotGroup`](#types) | | The group of plots whose Y axis is to be synchronised with this plot's, i.e. which share the range and the scale of their Y axis, so that zooming, panning, or resetting the zoom of one of them does the same to the others, as does making its Y axis logarithmic (or not). Their Y axes always show the same range, which, until one of them gets zoomed or panned, fits the data of all of them. |
| `appendTo` | `HTMLElement \| string` | `body` | Where to append our overlays (context menu, hover tooltip, etc.). |
| `customContextMenu` | `boolean` | `false` | Whether to emit a [`contextMenu`](#events) event rather than show our own context menu. To have no context menu at all, set it and don't handle the `contextMenu` event. |
| `contextMenuItems` | `(items: ContextMenuItem[]) => ContextMenuItem[]` | | A function that customises the items of the context menu, i.e. that is given the plot's items (a new array each time) and returns the items to show, e.g. to add an item that lets the user choose whether the X axis of the plot is synchronised with that of other plots (by setting the [`xAxisSync`](#props) prop accordingly). It gets called whenever the items are built (e.g. when the context menu is requested), so the items that it adds can reflect the current state of the app (e.g. whether an item is checked). Its items are also the `items` of the [`contextMenu`](#events) event. The plot's actions have an `id` (see [`ContextMenuAction`](#types)), so that they can be found whatever their label (see [Context menu items](#context-menu-items)).
| `levelOfDetail` | `boolean` | `true` | Whether to only go through the points that are needed for a trace to look the same when drawing it (see [Large and live data](#large-and-live-data)). Hovering a trace whose X values are sorted always does. Only meant to be disabled to see how much it helps. |
| `live` | `boolean` | `false` | Whether the data is live (e.g. while a simulation is running), in which case the last point of each visible trace is marked. |

To draw traces without our level of detail, use `:levelOfDetail="false"`. Our path builder then goes through every point of every trace (still only drawing the first, minimum, maximum, and last points of each pixel column, so that a trace looks the same) and draws all of those points (rather than only as many as are needed for a trace to look the same). Unlike uPlot's own, our path builder handles gaps (e.g. `NaN` values) and traces whose X values are not sorted (e.g. phase plots) at any number of points (splitting a path of more than 1,000,000 points into several paths, since Chrome draws nothing for a path of more than about 1,870,000 points), and in Firefox, it splits a path of more than 2,000 points into several paths, since Firefox only strokes a path quickly if it has no more than a few thousand points. This is also the reference that our optimisations can be benchmarked against.

### Events

| Event | Payload | Description |
|---|---|---|
| `axesUpdated` | [`PlotAxesSettings`](#types) | Whether an axis has its grid lines shown or is logarithmic has changed, e.g. because the user changed it using the context menu, or because the plot joined a [synchronisation group](#several-plots) whose axis has another scale. It is not emitted when the plot is created. Handle it to keep the data in sync (see [`PlotAxis`](#types)). |
| `csvExport` | [`PlotCsvExportEvent`](#types) | An export to CSV has `'started'`, made `'progress'` (with a `percent`), or `'finished'` (with whether it was a `success`), so that its progress can be shown. |
| `imageExport` | [`PlotImageExportEvent`](#types) | The plot has been copied to the clipboard or exported to an image (or has failed to be), so that the user can be told about it. |
| `rangesUpdated` | [`PlotRanges`](#types) | The range of an axis has changed, or whether it is zoomed has. It is emitted at most once per frame, including while the plot is being zoomed, panned, or animated, and while its data gets updated. |
| `update:showLegend` | `boolean` | The user has shown or hidden the legend using the context menu, so that the [`showLegend`](#props) prop can say the same (e.g. using `v-model:showLegend`). |
| `update:legendPosition` | [`PlotLegendPosition`](#types) | The legend has moved, be it because the user moved it using the context menu of this plot or, if this plot shares its legend position with its [`xAxisSync`](#props) group (see [`syncLegendPosition`](#props)), because the legend of another plot of its group that shares its own got moved (using the context menu of that plot or its [`legendPosition`](#props) prop) or because this plot adopted the legend position of its group (when joining it or when starting to share its legend position with it), so that the [`legendPosition`](#props) prop can say the same (e.g. using `v-model:legendPosition`). |
| `update:syncHoverTooltip` | `boolean` | Whether this plot shows its hover tooltip when another plot of its [`xAxisSync`](#props) group is hovered has changed, be it because the user changed it using the context menu of this plot or of another plot of its group, because the [`syncHoverTooltip`](#props) prop of another plot of its group changed, or because this plot joined a group whose setting differs, so that the [`syncHoverTooltip`](#props) prop can say the same (e.g. using `v-model:syncHoverTooltip`). |
| `contextMenu` | [`PlotContextMenuEvent`](#types) | Only with [`customContextMenu`](#props): the context menu was requested at `clientX`/`clientY`, with the `items` that our context menu would have shown. The custom menu should show the actions that are `disabled` (see [`ContextMenuAction`](#types)) as such, and not let them (or their submenu items) be chosen. If `usingKeyboard` is true, the custom menu should take the keyboard focus. The custom menu should call the `command` of the chosen item while handling the click (or tap, or key press) that chose it, and it shouldn't move the keyboard focus afterwards (calling [`contextMenuHidden()`](#methods) instead), since some commands (e.g. to edit the range of an axis) give the keyboard focus to an editor that closes when it loses it, and iOS only shows its virtual keyboard for such an editor while handling a user interaction. If it calls that `command` while handling a key press (e.g. Enter or Space), it should also prevent that key's default action (using `preventDefault()`), since the key would otherwise also be typed into such an editor, replacing its selected value. |

### Methods

Available through a template ref:

| Method | Description |
|---|---|
| `contextMenuHidden()` | Tell the plot that a custom context menu (see [`contextMenu`](#events)) has been hidden, so that it can get the keyboard focus back (unless something else, e.g. an editor opened by the chosen item, has it). |
| `setRanges(ranges, options?)` | Zoom the axes into the given ranges and/or reset their zoom (see [`PlotRangesToSet`](#types)), as if the user had done it (so, a synchronised axis gets updated in all the plots of its group), animating the change if `options.animate` is set (`false` by default). A range that can't be plotted (e.g. with a non-positive end along a logarithmic axis, or with two ends that are the same) is ignored. |
| `pointCounts()` | The number of points of the visible traces (`nbOfPoints`), and how many of them were last drawn (`nbOfDrawnPoints`), as a [`PlotPointCounts`](#types). Meant for testing and benchmarking. |
| `memoryUsage()` | The memory (in bytes) used by the component itself, not counting the data, as a [`PlotMemoryUsage`](#types): by its levels of detail (`levelOfDetail`) and by the logarithm of its values along logarithmic axes (`logValues`). Meant for testing and benchmarking. |

### Interaction

Like with [Plotly](https://plotly.com/javascript/):
- **Plotting area:** drag to zoom (along one axis if the drag is mostly horizontal or vertical), Shift+drag to pan, use the mouse wheel to zoom around the mouse pointer, and double-click to reset the zoom.
- **Middle of an axis:** drag to pan along that axis, use the mouse wheel to zoom along it, and double-click to reset its zoom.
- **Ends of an axis and bottom corners:** drag to move an end of the axis, or click an end of the axis to type its value.
- **Legend:** click a trace to show or hide it, double-click it to only show that trace (or all the traces again), and hover it to highlight its trace. Its context menu (right-click, or Shift+F10 once it has the focus) can also show only that trace (or all the traces again), or show or hide it if it is the only trace.
- **Touch** (or a pen): on the plotting area, swipe to scroll the page, use two fingers to zoom and pan, touch and hold, then drag to zoom (in browsers that don't turn a pen into touch events, e.g. Chrome on Windows, a pen doesn't scroll the page, but drags to zoom straight away, as a mouse does), and tap, then drag straight away to move the hover tooltip (which is shown above the finger). On the axes, drag with one finger as with a mouse. Tap and double-tap as you would click and double-click. Touch and hold, then release, to open the context menu (as with a right-click), including from a legend item. If a touchscreen is available, the axes can be dragged a bit further away from the plotting area, the ends of the axes are longer, and the legend items and context menu items are taller.
- **Keyboard** (once the plot has the focus): `+` and `−` to zoom in and out, `0` to reset the zoom, the arrow keys to pan, and Shift+F10 (or the context menu key) to open the context menu (e.g. to type the value of an end of an axis). Each legend item can also get the focus: Enter or Space shows or hides its trace, and Shift+F10 opens its context menu.
- **Escape**, or pressing another mouse button, cancels a drag.

Hovering shows the value of each visible trace at the X value under the mouse pointer. For a trace that is not a function of X (e.g. a phase plot), it shows the point closest to the mouse pointer instead.

With synchronised axes (see [Several plots](#several-plots)), zooming, panning, resetting the zoom, editing the range of an axis, and making an axis logarithmic (or not) apply to all the plots of the group of that axis, be it done with the mouse, by touch, with the keyboard, or from the context menu. Similarly, moving the legend of a plot that shares its legend position (see [`syncLegendPosition`](#props)) applies to all the plots of its [`xAxisSync`](#props) group that share theirs.

The context menu can zoom in and out, reset the zoom, show or hide the legend, move it to another edge of the plot, edit the range of an axis, show or hide its grid lines, and make it logarithmic (from the submenu of that axis), copy the plot to the clipboard, export it as JPEG, PNG, SVG, or WebP, and export its data to CSV, and an app can customise it (see [`contextMenuItems`](#props)). When requested from a legend item, it can also show only that trace (or all the traces again), or show or hide it if it is the only trace.

Copied and exported images always use the light colours (white background, dark text), whatever the current theme, since they are typically used in light documents.

### Context menu items

The items of the context menu can be customised using the [`contextMenuItems`](#props) prop, e.g. to add an item that lets the user choose whether the X axes of some plots are synchronised, in the submenu of the X axis (separated from its other items and just before the `syncHoverTooltip` item, which is only there when the X axis is synchronised), and which is disabled when there is no other plot to synchronise with:

```ts
import { type ContextMenuAction, type ContextMenuItem } from '@opencor/plot';

import { ref } from 'vue';

// The number of plots, which the app must keep up to date (e.g. using a computed from its list of plots), so that our
// item gets disabled when there is no other plot to synchronise with.

const nbOfPlots = ref(2);
const linkedXAxes = ref(true);

const contextMenuItems = (items: ContextMenuItem[]): ContextMenuItem[] => {
  const xAxisItems = items.find((item): item is ContextMenuAction => 'id' in item && item.id === 'xAxis')?.items;

  if (!xAxisItems) {
    return items;
  }

  const linkedItem: ContextMenuAction = {
    label: 'Linked',
    checked: linkedXAxes.value,
    disabled: nbOfPlots.value < 2,
    command: () => {
      // Note: the items don't get updated while a custom context menu (see customContextMenu) is shown, so this item
      //       may still be chosen after the number of plots has dropped to one, hence we check it again.

      if (nbOfPlots.value < 2) {
        return;
      }

      linkedXAxes.value = !linkedXAxes.value;
    }
  };
  const syncHoverTooltipIndex = xAxisItems.findIndex((item) => 'id' in item && item.id === 'syncHoverTooltip');

  if (syncHoverTooltipIndex === -1) {
    xAxisItems.push({ separator: true }, linkedItem);
  } else {
    xAxisItems.splice(syncHoverTooltipIndex, 0, linkedItem);
  }

  return items;
};
```

The plot's actions have an `id`, so that they can be found whatever their label:

| ID | Action |
|---|---|
| `traceVisibility` | Show only a trace (or all the traces again), or show or hide it if it is the only trace (only when the context menu is requested from a legend item, after a header with the name of its trace). |
| `zoomIn`, `zoomOut` | Zoom in and out. |
| `resetZoom` | Reset the zoom. |
| `legend` | Show or hide the legend. |
| `legendPosition` | Move the legend, with `legendPositionTop`, `legendPositionLeft`, `legendPositionRight`, and `legendPositionBottom` in its submenu. |
| `xAxis`, `yAxis` | The submenu of an axis, with the items below. |
| `xAxisMinimum`, `xAxisMaximum`, `yAxisMinimum`, `yAxisMaximum` | Edit the minimum or maximum of an axis. |
| `xGridLines`, `yGridLines` | Show or hide the grid lines along an axis. |
| `logarithmicXAxis`, `logarithmicYAxis` | Make an axis logarithmic (or not). |
| `syncHoverTooltip` | Show (or not) the hover tooltip of the plots of the [`xAxisSync`](#props) group when another plot of the group is hovered (only in the submenu of the X axis, and only when it is synchronised, after a separator). |
| `copyToClipboard` | Copy the plot to the clipboard. |
| `exportPlot` | Export the plot, with `exportPlotAsJpeg`, `exportPlotAsPng`, `exportPlotAsSvg`, and `exportPlotAsWebp` in its submenu. |
| `exportDataToCsv` | Export the data to CSV. |

### Theming

Set any of these CSS variables on an ancestor of the component. Each has a light and a dark default, based on [PrimeVue](https://primevue.org/)'s Aura theme. They don't affect copied and exported images, which always use the light defaults:

| Variable | Used for |
|---|---|
| `--opencor-plot-background` | The background of the plot. |
| `--opencor-plot-text-color` | The plot and axis titles, the legend, and the ring around the last point of a live trace. |
| `--opencor-plot-muted-text-color` | Tick labels, the hover guide line, hidden traces in the legend, and secondary text in overlays. |
| `--opencor-plot-primary-color` | The zoom box (and, by default, the keyboard focus ring). |
| `--opencor-plot-grid-color` | Grid lines. |
| `--opencor-plot-zero-line-color` | The zero lines. |
| `--opencor-plot-hidden-trace-color` | The legend swatch of a hidden trace. |
| `--opencor-plot-hover-background` | Hovered items (e.g. in the legend and context menu). |
| `--opencor-plot-overlay-background` | The background of the context menu and hover tooltip. |
| `--opencor-plot-overlay-border-color` | Their border. |
| `--opencor-plot-overlay-text-color` | Their text. |
| `--opencor-plot-overlay-shadow` | Their shadow. |
| `--opencor-plot-border-radius` | Rounded corners. |
| `--opencor-plot-focus-ring-width` | The width of the keyboard focus ring. |
| `--opencor-plot-focus-ring-color` | The colour of the keyboard focus ring (the primary colour by default). |

## Development

[Bun](https://bun.sh/) is required.

```bash
bun install          # Install the dependencies.
bun run build        # Build the library.
bun dev              # Run the demo app.
bun build:demo       # Build the demo app.
bun format           # Format the code.
bun format:check     # Check the code formatting (without fixing it).
bun lint             # Lint the code.
bun lint:check       # Lint the code (without fixing it).
bun test             # Run the tests.
bun test --coverage  # Run the tests with code coverage.
bun test --watch     # Run the tests in watch mode.
bun typecheck        # Type check the code.
bun clean            # Remove what we generate (e.g. dist, node_modules, and screenshots), as well as any .DS_Store file.
```

```bash
bun benchmark            # Benchmark the plot (see below).
bun conventions:check    # Check that the code follows some of our conventions (see AGENTS.md).
bun dependencies:update  # Check for and update outdated dependencies.
bun version:new          # Bump the version number.
```

Our [demo app](https://opencor.github.io/plot/) gets deployed to GitHub Pages whenever `main` gets updated (see our [demo workflow](.github/workflows/demo.yml)).

### Benchmarking

`bun benchmark` builds the demo app, serves it, and runs its benchmark (i.e. what the **Run benchmark** button of its **Benchmark** section does) in one or more browsers, for a set of scenarios. Its results get saved as a report in `benchmark-results/`, named after when the benchmark was run, as HTML (to be opened in a browser), Markdown (e.g. to be pasted in an issue), and JSON (e.g. to be compared with other results). The report is updated as results come in, so it is there even if the benchmark gets interrupted.

```bash
bun benchmark                                       # All the browsers and scenarios.
bun benchmark --browsers chrome                     # Only Chrome.
bun benchmark --scenarios noisy-3x1m,unsorted-3x1m  # Only some scenarios (see bun benchmark --list).
bun benchmark --line-type solid                     # Only solid lines (rather than a mix of line types).
bun benchmark --output ~/results                    # Save the report somewhere else.
bun benchmark --help                                # All the options.
```

Requirements:
- **Chrome and Firefox:** they must be installed, and are driven using [Puppeteer](https://pptr.dev/). Chrome runs headless (unless `--headed` is given), but a Firefox window opens, since headless Firefox doesn't draw using the GPU and caps its frame rate.
- **Safari** (macOS only): it is driven using `safaridriver`, which must be enabled once, using `safaridriver --enable` and Safari's **Develop › Allow Remote Automation** menu item (the **Develop** menu can be shown in Safari's **Advanced** settings). A Safari window opens.
- **Browsers:** by default, Chrome, Firefox, and (on macOS) Safari are used, skipping those that cannot be launched (e.g. if they are not installed).
- **Time:** each scenario takes about 40 seconds, so all of them take about 10 minutes per browser (i.e. about half an hour for all three browsers). Don't use the computer in the meantime, since it would affect the results. On macOS, the benchmark keeps the display on while it runs (browsers stop drawing when the display is off), and refuses to start if the screen is locked.

A scenario is a kind of data (e.g. `noisy` sine waves or `unsorted` Lissajous curves, like in the demo app) with a number of plots, traces, and points (e.g. `noisy-16-plots-3x100k` is 16 plots of 3 noisy traces of 100,000 points). For each scenario, the benchmark zooms the plots in and out, pans them at a zoom of 1×, 10×, and 100× (the more zoomed in, the fewer the visible points), plots their data live (as if it was being generated), and resizes them, each for 5 seconds. By default, the traces of a scenario use our types of lines in turn (i.e. solid, dashed, dotted, etc., like in the demo app). A dashed line takes much longer to draw than a solid one when its trace is dense, since it then has several dashes for each of its points (e.g. for 30 noisy traces of 10,000 points, about four times longer per frame in both Chrome and Firefox), so use `--line-type` to give all the traces the same type of line (e.g. `solid`) and tell the cost of drawing a trace from that of dashing it.

Reading the results:
- **Header:** each table is preceded by the browser's version, the GPU, and the device pixel ratio.
- **Cells:** the frame rate, and the average and 95th percentile of the redraw time (e.g. `800 FPS, 1.2/2.0 ms`). The redraw time is the time it takes to redraw all the plots in a frame, including the browser rendering the frame. The lower, the better, and a 95th percentile much higher than the average means occasional stutters. At 60 Hz, a frame lasts 16.7 ms.
- **Frame rate:** in Chrome and Firefox, it is not capped by the refresh rate of the display (unless `--capped` is given), so it tells how fast the plots can be redrawn. In Safari (or with `--capped`), it is capped by the refresh rate of the display, so compare redraw times instead.
- **First draw:** the time from giving the data to the plots to them having drawn it, which includes creating the plots, processing the data, and building the levels of detail.

The results depend on the computer, the browser (and its version), and the display, so only compare results from the same computer. To measure the effect of a change, run the same scenarios before and after it.

### Releasing

To publish a new version to [npm](https://www.npmjs.com/package/@opencor/plot), bump the version number (`bun version:new`), commit it, and push a tag named after it (i.e. `vX.YYYYMMDD.Z` for version `X.YYYYMMDD.Z`). Our [CD workflow](.github/workflows/cd.yml) then tests, builds, and publishes it. It fails if the tag doesn't match the version in `package.json`.

## Licence

[Apache License 2.0](LICENSE.txt).
