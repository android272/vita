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
    getFood: unimplemented('getFood'),
    updateFood: unimplemented('updateFood'),
    deleteFood: unimplemented('deleteFood'),
    getSetting: (key) => {
      if (key !== 'core.theme') {
        return Promise.reject(
          new Error(`The test did not implement getSetting for ${key}.`),
        );
      }
      return Promise.resolve({
        key,
        value: 'system',
        source: 'default',
        declaredScope: 'user',
      });
    },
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
