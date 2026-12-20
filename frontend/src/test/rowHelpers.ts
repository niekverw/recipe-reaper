import { act, fireEvent, screen } from '@testing-library/react'

/** Click the Save button of an open settings row editor and let async work settle. */
export const clickSave = async () => {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save' })) })
}
