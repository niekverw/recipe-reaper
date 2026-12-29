import 'fake-indexeddb/auto'
import { describe, it, expect, vi } from 'vitest'
import * as store from '../shoppingListStore'
import * as outbox from '../outbox'
import { apiService } from '../../services/api'

const online = (value: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, value })

describe('adding a recipe to the shopping list offline', () => {
  it('queues one op per ingredient and later changes reach the right server rows', async () => {
    online(false)
    await store.addRecipeItems('u1', null, { id: 'rec', name: 'Soup' }, ['200g pasta', '1 onion', '2 eggs'], 2)

    const items = store.getView().items!
    expect(items.map(i => i.ingredient).sort()).toEqual(['2 onion', '4 eggs', '400g pasta'])
    const id = (text: string) => items.find(i => i.ingredient === text)!.id
    store.toggleItem(id('2 onion'), true) // the server merges this one into an existing row
    store.deleteItem(id('4 eggs')) // never sent: the add is cancelled
    expect(store.getView().items!.map(i => i.ingredient).sort()).toEqual(['2 onion', '400g pasta'])

    const add = vi.spyOn(apiService, 'addToShoppingList').mockImplementation(async d => ({
      message: '', items: [],
      idMap: { [d.clientId!]: d.ingredients[0] === '1 onion' ? 'row-onion' : d.clientId! },
    }))
    const put = vi.spyOn(apiService, 'updateShoppingListItem').mockResolvedValue({} as never)
    await outbox.drain() // lets the no-op offline run finish
    online(true)
    await outbox.drain()

    expect(add.mock.calls.map(c => [c[0].ingredients, c[0].scale, c[0].recipeId])).toEqual([
      [['200g pasta'], 2, 'rec'], [['1 onion'], 2, 'rec'],
    ])
    expect(put.mock.calls.map(c => c[0])).toEqual(['row-onion'])
  })
})
