/**
 * Sandboxed preload. It may only require 'electron', so it imports types only
 * and exposes a fixed list of calls; the renderer never sees ipcRenderer itself.
 */
import { contextBridge, ipcRenderer } from 'electron';
import type { SwitcherApi, UpdateState } from '../shared/types';

const api: SwitcherApi = {
  getSnapshot: () => ipcRenderer.invoke('switcher:snapshot'),
  openProfile: (id) => ipcRenderer.invoke('switcher:open', id),
  createProfile: (input) => ipcRenderer.invoke('switcher:create', input),
  updateProfile: (input) => ipcRenderer.invoke('switcher:update', input),
  removeProfile: (id) => ipcRenderer.invoke('switcher:remove', id),
  revealProfile: (id) => ipcRenderer.invoke('switcher:reveal', id),
  chooseClaudePath: () => ipcRenderer.invoke('switcher:choose-claude-path'),
  resetClaudePath: () => ipcRenderer.invoke('switcher:reset-claude-path'),
  setCloseToTray: (value) => ipcRenderer.invoke('switcher:set-close-to-tray', value),
  setLaunchAtLogin: (value) => ipcRenderer.invoke('switcher:set-launch-at-login', value),
  setAutoUpdate: (value) => ipcRenderer.invoke('switcher:set-auto-update', value),
  getUpdateState: () => ipcRenderer.invoke('switcher:update-state'),
  checkForUpdates: () => ipcRenderer.invoke('switcher:check-updates'),
  installUpdate: () => ipcRenderer.invoke('switcher:install-update'),
  openLink: (key) => ipcRenderer.invoke('switcher:open-link', key),
  onUpdateState: (listener) => {
    // Hand the renderer only the state, never the IPC event object.
    const handler = (_event: Electron.IpcRendererEvent, state: UpdateState) => listener(state);
    ipcRenderer.on('switcher:update-state', handler);
    return () => ipcRenderer.removeListener('switcher:update-state', handler);
  },
};

contextBridge.exposeInMainWorld('switcher', Object.freeze(api));
