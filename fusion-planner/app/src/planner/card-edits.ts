import type { Footer } from '../quoting/plan/region-session'

/*
  A setup card's own setting edits (its process, workholding and vise grip) as its Confirm and
  Discard take them. They are made at once, as quoting makes them, all of one card's as one Undo
  run (`coalesce`). While that run is still the draft's last step (`LocalDraft.editRun`), the card
  has them to Confirm, which closes it and keeps them, or to Discard, which undoes the run. Any
  other edit, an Undo or a Redo ends the run, and with it the card's hold on them: they are then
  edits like any other. Another card opened puts them down too, as it puts Add frames' list down.

  Quoting at 19027058 has no Confirm for these: they are made and kept at once. Holding them until
  Confirm, as Add frames' list is held, is the fuller fix, left for later.
*/

/** The setting edits made on setup `setupId`'s card, and the Undo run they are. */
export interface CardEdits {
  setupId: string
  run: string
}

/**
 * The run of setup `setupId`'s card's setting edits, while it is still the draft's last step
 * (`editRun`); null where it isn't, on another setup's card, or with none made.
 */
export const cardRunOf = (
  edits: CardEdits | null,
  setupId: string,
  editRun: string | null,
): string | null =>
  edits !== null && edits.setupId === setupId && edits.run === editRun ? edits.run : null

export const CARD_EDITS_TIP =
  'Keep the changes to this setup and close it. Discard takes them back.'

/**
 * A setup card's footer with its setting edits (`edited`): with nothing `staged`, Confirm is lit
 * to close the card, keeping them. With something staged, the footer is the staged work's own:
 * its Confirm adds that work and closes the card, the edits kept all the same.
 */
export const withCardEdits = (footer: Footer, edited: boolean, staged: boolean): Footer =>
  edited && !staged ? { label: 'Confirm', live: true, tip: CARD_EDITS_TIP } : footer
