import request from 'supertest'
import { createHash } from 'crypto'
import { app } from '../index'
import { PostgreSQLDatabase } from '../models/database-pg'
import { recipeModel } from '../models/recipeModel'
import { ShoppingListService } from '../services/shoppingListService'

describe('ShoppingListService.categorizeIngredient (multilingual)', () => {
  it('uses the recipe language when it is supported', () => {
    expect(ShoppingListService.categorizeIngredient('800 g zwarte bonen in blik', { recipeLanguage: 'nl' }).category.id).toBe('CANNED_JARRED')
    expect(ShoppingListService.categorizeIngredient('450 g diepvries paprikablokjes', { recipeLanguage: 'nl' }).category.id).toBe('FROZEN')
    expect(ShoppingListService.categorizeIngredient('500 g carne macinata', { recipeLanguage: 'it' }).category.id).toBe('MEAT_SEAFOOD')
    expect(ShoppingListService.categorizeIngredient('1 boîte de maïs', { recipeLanguage: 'fr-FR' }).category.id).toBe('CANNED_JARRED')
  })

  it('keeps the recipe language result when it matches', () => {
    expect(ShoppingListService.categorizeIngredient('200 g witte kaas', { recipeLanguage: 'nl' }).category.id).toBe('DAIRY_EGGS')
  })

  it('falls back to other languages for a mistagged recipe (nl text in an en recipe)', () => {
    const nlLines: Array<[string, string]> = [
      ['200 g witte kaas', 'DAIRY_EGGS'], ['2 rookworsten', 'MEAT_SEAFOOD'], ['4 eieren', 'DAIRY_EGGS'],
      ['250 ml slagroom', 'DAIRY_EGGS'], ['1 liter melk', 'DAIRY_EGGS'], ['500 g rundergehakt', 'MEAT_SEAFOOD'],
      ['3 teentjes knoflook', 'PRODUCE'], ['1 grote prei', 'PRODUCE'], ['2 el sojasaus', 'WORLD_FOODS'], ['400 g spaghetti', 'GRAINS_PASTA']
    ]
    for (const [line, id] of nlLines) {
      expect({ line, id: ShoppingListService.categorizeIngredient(line, { recipeLanguage: 'en', userLanguage: 'nl' }).category.id }).toEqual({ line, id })
    }
  })

  it('falls back to English for a mistagged recipe (English text in an nl recipe)', () => {
    const enLines: Array<[string, string]> = [
      ['2 cups chopped tomato', 'PRODUCE'], ['1 lb ground beef', 'MEAT_SEAFOOD'], ['3 cloves garlic', 'PRODUCE'],
      ['1 cup heavy cream', 'DAIRY_EGGS'], ['2 tbsp olive oil', 'PANTRY'], ['1 lb chicken breast', 'MEAT_SEAFOOD'],
      ['1 tsp baking powder', 'BAKING'], ['2 eggs', 'DAIRY_EGGS'], ['1 can black beans', 'CANNED_JARRED'], ['8 oz spaghetti', 'GRAINS_PASTA']
    ]
    for (const [line, id] of enLines) {
      expect({ line, id: ShoppingListService.categorizeIngredient(line, { recipeLanguage: 'nl' }).category.id }).toEqual({ line, id })
    }
  })

  it('returns the recipe-language result when nothing matches anywhere', () => {
    const result = ShoppingListService.categorizeIngredient('quantum particles', { recipeLanguage: 'nl' })
    expect(result.category.id).toBe('OTHER')
  })

  it('gives the user language an exact match before a weak English partial match', () => {
    expect(ShoppingListService.categorizeIngredient('jambon', { userLanguage: 'fr' }).category.id).toBe('MEAT_SEAFOOD')
    expect(ShoppingListService.categorizeIngredient('jamón', { userLanguage: 'es' }).category.id).toBe('MEAT_SEAFOOD')
    expect(ShoppingListService.categorizeIngredient('lardons', { userLanguage: 'fr' }).category.id).toBe('MEAT_SEAFOOD')
    expect(ShoppingListService.categorizeIngredient('paprika', { userLanguage: 'nl' }).category.id).toBe('PRODUCE')
    expect(ShoppingListService.categorizeIngredient('paprika', { userLanguage: 'de' }).category.id).toBe('PRODUCE')
  })

  it('uses a weak English result when no other language matches well', () => {
    const result = ShoppingListService.categorizeIngredient('jambon')
    expect(result.category.id).not.toBe('OTHER')
  })

  it('falls back to English for a missing or unsupported recipe language', () => {
    expect(ShoppingListService.categorizeIngredient('2 cups chopped tomato', { recipeLanguage: null }).category.id).toBe('PRODUCE')
    expect(ShoppingListService.categorizeIngredient('2 cups chopped tomato', { recipeLanguage: 'xx' }).category.id).toBe('PRODUCE')
    expect(ShoppingListService.categorizeIngredient('2 cups chopped tomato').displayName).toBe('Tomatoes')
  })

  it('tries other languages when English finds nothing', () => {
    expect(ShoppingListService.categorizeIngredient('200 g witte kaas').category.id).toBe('DAIRY_EGGS')
    expect(ShoppingListService.categorizeIngredient('2 rookworsten', { recipeLanguage: null }).category.id).toBe('MEAT_SEAFOOD')
    expect(ShoppingListService.categorizeIngredient('Hähnchenbrust', { userLanguage: 'de' }).category.id).toBe('MEAT_SEAFOOD')
  })

  it('prefers the user language among the fallbacks', () => {
    // "pasta" style words exist in several languages; the user language decides the display name
    const result = ShoppingListService.categorizeIngredient('crème fraîche', { userLanguage: 'fr' })
    expect(result.category.id).toBe('DAIRY_EGGS')
    expect(result.displayName).toBe('Crème fraîche épaisse')
  })

  it('does not accept weak (partial) matches from guessed languages', () => {
    const result = ShoppingListService.categorizeIngredient('quantum particles')
    expect(result.category.id).toBe('OTHER')
  })

  it('keeps English results when English knows the item', () => {
    expect(ShoppingListService.categorizeIngredient('2 lb ham', { userLanguage: 'nl' }).category.id).toBe('MEAT_SEAFOOD')
    expect(ShoppingListService.categorizeIngredient('ground beef', { userLanguage: 'it' }).category.id).toBe('MEAT_SEAFOOD')
  })
})

describe('POST /api/shopping-list categorizes in the recipe language', () => {
  const db = () => PostgreSQLDatabase.getInstance()
  const email = 'sl-lang@email.com'
  let agent: ReturnType<typeof request.agent>
  let userId: string
  const recipeIds: string[] = []

  const wipe = async () => {
    await db().run('DELETE FROM shopping_lists WHERE user_id IN (SELECT id FROM users WHERE email = $1)', [email])
    await db().run('DELETE FROM shopping_list_ops WHERE user_id IN (SELECT id FROM users WHERE email = $1)', [email])
    await db().run('DELETE FROM recipes WHERE user_id IN (SELECT id FROM users WHERE email = $1)', [email])
    await db().run('DELETE FROM users WHERE email = $1', [email])
  }

  beforeAll(async () => {
    await wipe()
    agent = request.agent(app)
    const res = await agent.post('/api/auth/register').send({
      username: 'sl-' + createHash('md5').update('lang').digest('hex').slice(0, 10),
      displayName: 'lang', email, password: 'password'
    })
    expect(res.status).toBe(201)
    userId = (await db().get<{ id: string }>('SELECT id FROM users WHERE email = $1', [email]))!.id
  })

  afterAll(wipe)

  const makeRecipe = async (language: string | null) => {
    const recipe = await recipeModel.create({
      name: `SL language ${language}`, description: 'd', ingredients: ['1 ui'], instructions: ['mix'],
      language: language ?? undefined, tags: [], visibility: 'household', userId
    } as any)
    recipeIds.push(recipe.id)
    return recipe.id
  }

  const categoryOf = async (ingredient: string) => {
    const rows = await db().all<{ category: string, display_name: string }>(
      'SELECT category, display_name FROM shopping_lists WHERE user_id = $1 AND ingredient = $2', [userId, ingredient]
    )
    return rows[0]
  }

  it('uses the recipe language (Dutch)', async () => {
    const recipeId = await makeRecipe('nl')
    await agent.post('/api/shopping-list').send({
      recipeId, recipeName: 'Nederlands',
      ingredients: ['800 g zwarte bonen in blik', '450 g diepvries paprikablokjes', '2 tl gemalen komijn', '20 g verse platte peterselie', '200 g witte kaas']
    }).expect(201)
    expect((await categoryOf('800 g zwarte bonen in blik')).category).toBe('CANNED_JARRED')
    expect((await categoryOf('450 g diepvries paprikablokjes')).category).toBe('FROZEN')
    expect((await categoryOf('2 tl gemalen komijn')).category).toBe('SPICES_HERBS')
    expect((await categoryOf('20 g verse platte peterselie')).category).toBe('PRODUCE')
    expect((await categoryOf('200 g witte kaas')).category).toBe('DAIRY_EGGS')
  })

  it('falls back to English for a recipe without language', async () => {
    const recipeId = await makeRecipe(null)
    await agent.post('/api/shopping-list').send({ recipeId, ingredients: ['2 cups chopped tomato'] }).expect(201)
    expect((await categoryOf('2 cups chopped tomato')).category).toBe('PRODUCE')
  })

  it('guesses the language for manual items (no recipe)', async () => {
    await agent.post('/api/shopping-list').send({ ingredients: ['2 rookworsten', '1 lb sausage'] }).expect(201)
    expect((await categoryOf('2 rookworsten')).category).toBe('MEAT_SEAFOOD')
    expect((await categoryOf('1 lb sausage')).category).toBe('MEAT_SEAFOOD')
  })
})
