/**
 * View program's current operation: the one the tool is
 * drawn at, the timeline names and Play starts from. It is kept apart from the selection: with a
 * tool picked, every operation the tool runs stays selected and lit while the current one moves
 * through them. With anything else selected it is the one operation selected, or none.
 */

interface Keyed {
  sourceKey: string
}

/** Lines in machining order: the plan's, not the table's, which a person can rearrange. */
export const inMachiningOrder = <Line extends Keyed>(
  lines: ReadonlyArray<Line>,
  order: ReadonlyArray<Keyed>,
): Array<Line> => {
  const byKey = new Map(lines.map((line) => [line.sourceKey, line]))
  return order.flatMap((step) => byKey.get(step.sourceKey) ?? [])
}

/**
 * The current operation: the one selected; with a focus (`focusOps`, its operations in machining
 * order), the one stepped or played to in it. None until then: a focus starts on its whole
 * selection, every operation bold. Null with neither.
 */
export const currentOperation = <Line extends Keyed>({
  selectedOne,
  focusOps,
  cursor,
}: {
  selectedOne: Line | null
  focusOps: ReadonlyArray<Line>
  cursor: string | null
}): Line | null => selectedOne ?? focusOps.find((op) => op.sourceKey === cursor) ?? null

/**
 * The operation a step lands on among `ops`: the nearest before or after `current` that it can
 * land on (`lands`; a disabled operation is passed over). With nothing current, Next is the
 * first it can land on and Previous nothing; past either end, nothing. `current` itself need not be
 * one it can land on: a disabled operation pressed is stepped on from.
 */
export const stepFrom = <Line extends Keyed>(
  ops: ReadonlyArray<Line>,
  current: string | null,
  step: 1 | -1,
  lands: (op: Line) => boolean = () => true,
): Line | null => {
  const at = current === null ? -1 : ops.findIndex((op) => op.sourceKey === current)
  if (at === -1 && step === -1) {
    return null
  }
  for (let index = at + step; index >= 0 && index < ops.length; index += step) {
    if (lands(ops[index]!)) {
      return ops[index]!
    }
  }
  return null
}
