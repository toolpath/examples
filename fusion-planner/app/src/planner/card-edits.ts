import type { Footer } from '../quoting/plan/region-session'

/*
  A setup card's own setting edits (its process, workholding and vise grip) as its Confirm and
  Discard take them. They are made at once, as quoting makes them, all of one card's in one Undo
  run (`coalesce`: a key made fresh each time a card opens). While that run is still the draft's
  last step (`LocalDraft.editRun`), with nothing staged on the card, it has them to Confirm, which
  closes it and keeps them, or to Discard, which undoes the run. With something staged, Confirm and
  Discard are the staged work's, and the edits are kept either way. Any other edit, an Undo or a Redo ends the run, and with it
  the card's hold on them: they are then edits like any other. Another card opened puts them down
  too, as it puts Add frames' list down.

  Quoting at 19027058 has no Confirm for these: they are made and kept at once. Holding them until
  Confirm, as Add frames' list is held, is the fuller fix, left for later.
*/

export const CARD_EDITS_TIP =
  'Keep the changes to this setup and close it. Discard takes them back.'

/** A box's footer and its Discard, as Add frames and Selection Mode each give them. */
export interface BoxEnd {
  footer: Footer
  onDiscard: () => void
}

/**
 * A setup card's footer with its setting edits (`edited`): with nothing `staged`, the footer is the
 * card's own: Confirm is lit to close the card, keeping them, and Discard takes them back
 * (`discardEdits`). With something staged, the footer and Discard are the staged work's own: its
 * Confirm adds that work and closes the card, and its Discard drops it; the edits kept either way.
 */
export const withCardEdits = (
  box: BoxEnd,
  edited: boolean,
  staged: boolean,
  discardEdits: () => void,
): BoxEnd =>
  edited && !staged
    ? {
        footer: { label: 'Confirm', live: true, tip: CARD_EDITS_TIP },
        onDiscard: () => {
          box.onDiscard()
          discardEdits()
        },
      }
    : box
