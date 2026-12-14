/**
 * The left column of the Plan and Review steps: one width for both, dragged from its right edge
 * and remembered (`ResizablePanel`, id `left-column`), so the two steps stay alike. Double-click the
 * edge for the default.
 */
export const LEFT_COLUMN = { defaultWidth: 288, minWidth: 240, maxWidth: 560 } as const
