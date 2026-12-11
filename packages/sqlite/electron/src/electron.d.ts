// The few Electron APIs the plugin uses, so the package does not need Electron to build.
declare module 'electron' {
  export const app: {
    getPath(name: 'userData'): string;
    on(event: 'will-quit', listener: () => void): void;
  };
}
