/** The small checks every reader of a request body shares. */

import { isRecord } from '../../common/is-record'

export { isRecord }

export interface Range {
  min: number
  max: number
}

export const distinct = (values: ReadonlyArray<unknown>): boolean =>
  new Set(values).size === values.length
