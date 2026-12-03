<template>
  <svg class="swatch" :width="lineStyleUtils.LEGEND_SWATCH_WIDTH" :height="lineStyleUtils.LEGEND_SWATCH_HEIGHT" aria-hidden="true" focusable="false">
    <line v-if="line" :x1="line.x1" :x2="line.x2"
      :y1="0.5 * lineStyleUtils.LEGEND_SWATCH_HEIGHT"
      :y2="0.5 * lineStyleUtils.LEGEND_SWATCH_HEIGHT"
      :stroke="swatchColor(lineColor)"
      :stroke-width="line.thickness"
      :stroke-dasharray="line.dash.join(' ') || undefined"
      stroke-linecap="round"
    />
    <path v-if="marker" :d="marker.path"
      :fill="marker.fill ? swatchColor(marker.fill) : 'none'"
      :stroke="marker.stroke ? swatchColor(marker.stroke) : 'none'"
      :stroke-width="marker.lineWidth || undefined"
      stroke-linejoin="miter"
    />
  </svg>
</template>

<script setup lang="ts">
import * as lineStyleUtils from '../common/lineStyleUtils';
import type * as markerStyleUtils from '../common/markerStyleUtils';

// The swatch of a trace, i.e. its line (see legendLine() in lineStyleUtils.ts), if any, and its marker (see
// legendMarker() in markerStyleUtils.ts), if any, which we use in our legend and in our hover tooltip, so that a trace
// looks the same in both. If a hidden colour is given (e.g., for a hidden trace), then it is used instead of our
// colours, except for a transparent colour (e.g., the fill of a hollow marker), which remains transparent.
// Note #1: our SVG export draws our swatch itself (see PlotWidget.vue), so it must be kept in sync with our template.
// Note #2: we let our marker overflow our swatch, since a sharp corner of its outline (e.g., the tip of a triangle)
//          sticks out by more than half its thickness.

const props = defineProps<{
  line: lineStyleUtils.LegendLine | undefined;
  lineColor: string;
  marker: markerStyleUtils.LegendMarker | undefined;
  hiddenColor?: string | undefined;
}>();

const swatchColor = (color: string): string => {
  // Return the given colour or our hidden colour, if any, unless the given colour is transparent.

  return props.hiddenColor && lineStyleUtils.colorOpacity(color)[1] > 0 ? props.hiddenColor : color;
};
</script>

<style scoped>
  .swatch {
    flex: none;
    overflow: visible;
  }
</style>
