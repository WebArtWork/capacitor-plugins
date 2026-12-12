// The few Electron APIs the plugin uses, so the package does not need Electron to build.
declare module 'electron' {
  export const app: {
    on(event: 'will-quit', listener: () => void): void;
  };
  export const shell: {
    openExternal(url: string): Promise<void>;
  };
}
