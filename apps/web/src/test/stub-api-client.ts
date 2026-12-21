import type { ApiClient } from '@vita/core';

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
    getFood: unimplemented('getFood'),
    updateFood: unimplemented('updateFood'),
    deleteFood: unimplemented('deleteFood'),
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
    readSetting: async (key) => emptySetting(key),
    writeSetting: async (key, value) => ({
      key,
      value,
      source: 'user',
      declaredScope: 'user',
    }),
    listSampleNotes: async () => [],
    createSampleNote: unimplemented('createSampleNote'),
    ...overrides,
  };
}

function emptySetting(key: string): {
  key: string;
  value: string;
  source: 'default';
  declaredScope: 'user';
} {
  return { key, value: '', source: 'default', declaredScope: 'user' };
}
