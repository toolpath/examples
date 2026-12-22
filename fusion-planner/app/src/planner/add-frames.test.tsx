import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AddFrames, type AddFramesView } from '../quoting/plan/add-frames'

/** A 3+2 setup's Add frames with Frame 1 had, a face listed as Frame 2, a setup moved in as Frame 3. */
const view: AddFramesView = {
  existing: [
    {
      key: 'up',
      name: 'Frame 1',
      detail: '2 features',
      color: undefined,
      dropping: false,
      shown: false,
    },
  ],
  rows: [
    { key: 'face', name: 'Frame 2', from: 'Region 4', color: undefined, shown: false },
    {
      key: 'moved',
      name: 'Frame 3',
      from: '3 features from Setup 2',
      color: undefined,
      shown: false,
    },
  ],
  prompt: null,
  setups: [],
  onShowFrame: vi.fn(),
  onShow: vi.fn(),
  nudging: false,
  onLight: vi.fn(),
  onRemove: vi.fn(),
  onOpen: vi.fn(),
  onDrop: vi.fn(),
  onJoin: vi.fn(),
  footer: { label: 'Add 2 frames', live: true, tip: null },
  onDiscard: vi.fn(),
  onConfirm: vi.fn(),
}

describe('Add frames', () => {
  it('opens no frame from a listed row: the list is added by Confirm alone', () => {
    render(<AddFrames view={view} />)
    expect(screen.getByRole('button', { name: 'Edit Frame 1' })).toBeTruthy()
    for (const name of ['Frame 2', 'Frame 3']) {
      expect(screen.queryByRole('button', { name: `Add features to ${name}` })).toBeNull()
      expect(screen.queryByRole('button', { name: `Edit ${name}` })).toBeNull()
      expect(screen.getByRole('button', { name: `Take ${name} off the list` })).toBeTruthy()
    }
  })
})
