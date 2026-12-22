import type { ApiClient, JsonValue } from '@vita/core';

function unimplemented(name: string): () => Promise<never> {
  return () => Promise.reject(new Error(`The test did not implement ${name}.`));
}

/** A full client whose methods fail until a test replaces them. */
export function stubApiClient(overrides: Partial<ApiClient> = {}): ApiClient {
  return {
    listModules: unimplemented('listModules'),
    login: unimplemented('login'),
    logout: unimplemented('logout'),
    me: unimplemented('me'),
    setupStatus: unimplemented('setupStatus'),
    setup: unimplemented('setup'),
    listUsers: unimplemented('listUsers'),
    createUser: unimplemented('createUser'),
    updateUser: unimplemented('updateUser'),
    deactivateUser: unimplemented('deactivateUser'),
    reactivateUser: unimplemented('reactivateUser'),
    resetUserPassword: unimplemented('resetUserPassword'),
    setModuleEnabled: unimplemented('setModuleEnabled'),
    getUnitSystem: unimplemented('getUnitSystem'),
    setInstanceUnitSystem: unimplemented('setInstanceUnitSystem'),
    getModuleUnitSystem: unimplemented('getModuleUnitSystem'),
    setModuleUnitSystem: unimplemented('setModuleUnitSystem'),
    setInstanceUnitDefaults: unimplemented('setInstanceUnitDefaults'),
    setModuleUnitDefaults: unimplemented('setModuleUnitDefaults'),
    createFood: unimplemented('createFood'),
    searchFoods: unimplemented('searchFoods'),
    getFood: unimplemented('getFood'),
    updateFood: unimplemented('updateFood'),
    deleteFood: unimplemented('deleteFood'),
    searchRecipes: async () => ({ recipes: [] }),
    getRecipe: unimplemented('getRecipe'),
    getRecipeNutrition: unimplemented('getRecipeNutrition'),
    createRecipe: unimplemented('createRecipe'),
    updateRecipe: unimplemented('updateRecipe'),
    deleteRecipe: unimplemented('deleteRecipe'),
    listPantryLocations: unimplemented('listPantryLocations'),
    createPantryLocation: unimplemented('createPantryLocation'),
    updatePantryLocation: unimplemented('updatePantryLocation'),
    deletePantryLocation: unimplemented('deletePantryLocation'),
    listPantryItems: unimplemented('listPantryItems'),
    createPantryItem: unimplemented('createPantryItem'),
    updatePantryItem: unimplemented('updatePantryItem'),
    deletePantryItem: unimplemented('deletePantryItem'),
    consumePantryItem: unimplemented('consumePantryItem'),
    consumePantry: unimplemented('consumePantry'),
    attachRecipePhoto: unimplemented('attachRecipePhoto'),
    removeRecipePhoto: unimplemented('removeRecipePhoto'),
    listCommands: async () => [],
    matchCommands: async () => [],
    dispatchCommand: unimplemented('dispatchCommand'),
    listWidgets: async () => [],
    loadWidgetData: unimplemented('loadWidgetData'),
    searchRecords: async () => ({ query: '', hits: [] }),
    readWorkspace: async () => ({
      status: 'restored',
      state: {
        schemaVersion: 1,
        destination: null,
        selectedRecordId: null,
        tabs: [],
        filters: {},
        sort: null,
        scroll: null,
      },
    }),
    writeWorkspace: async (_moduleId, state) => ({
      status: 'restored',
      state,
    }),
    listSampleNotes: async () => [],
    createSampleNote: unimplemented('createSampleNote'),
    getSetting: (key) =>
      Promise.resolve({
        key,
        value: key === 'core.theme' ? 'system' : '',
        source: 'default',
        declaredScope: 'user',
      }),
    setSetting: (key, value: JsonValue) =>
      Promise.resolve({
        key,
        value,
        source: 'user',
        declaredScope: 'user',
      }),
    ...overrides,
  };
}
