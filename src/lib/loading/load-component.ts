export class ComponentLoadError extends Error {}

export function loadComponent<
  Key extends string,
  Module extends Record<Key, unknown>,
>(load: () => Promise<Module>, name: Key) {
  return async () => {
    try {
      return { default: (await load())[name] }
    } catch (cause) {
      throw new ComponentLoadError('加载失败，请刷新页面', { cause })
    }
  }
}
