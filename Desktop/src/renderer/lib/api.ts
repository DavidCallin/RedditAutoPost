import type { ElectronAPI } from '../../preload/index';

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}

type IpcResponse<T = unknown> = { success: true; data: T } | { success: false; error: string };

export async function ipc<T = unknown>(channel: string, ...args: unknown[]): Promise<T> {
  const result = await window.electronAPI.invoke(channel, ...args) as IpcResponse<T>;
  if (!result.success) {
    throw new Error(result.error);
  }
  return result.data;
}

export function onEvent(channel: string, callback: (...args: unknown[]) => void): () => void {
  return window.electronAPI.on(channel, callback);
}
