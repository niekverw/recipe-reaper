import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { ConfirmProvider, useConfirm } from '../ConfirmDialog'

function Harness({ onResult }: { onResult: (v: boolean) => void }) {
  const confirm = useConfirm()
  return (
    <button onClick={async () => onResult(await confirm({ title: 'Delete?', confirmLabel: 'Delete', tone: 'danger' }))}>
      open
    </button>
  )
}

describe('useConfirm', () => {
  it('resolves true on confirm', async () => {
    let result: boolean | undefined
    render(<ConfirmProvider><Harness onResult={(v) => { result = v }} /></ConfirmProvider>)
    fireEvent.click(screen.getByText('open'))
    fireEvent.click(await screen.findByRole('button', { name: 'Delete', hidden: true }))
    await waitFor(() => expect(result).toBe(true))
  })

  it('resolves false on cancel', async () => {
    let result: boolean | undefined
    render(<ConfirmProvider><Harness onResult={(v) => { result = v }} /></ConfirmProvider>)
    fireEvent.click(screen.getByText('open'))
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel', hidden: true }))
    await waitFor(() => expect(result).toBe(false))
  })
})
