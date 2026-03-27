import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('electronAPI', {
  ping: () => ipcRenderer.invoke('ping'),
  on: (channel: string, callback: (...args: any[]) => void) => {
    ipcRenderer.on(channel, callback)
  },
  send: (channel: string, ...args: any[]) => {
    ipcRenderer.send(channel, ...args)
  },
  invoke: (channel: string, ...args: any[]) => {
    return ipcRenderer.invoke(channel, ...args)
  },
  openVNCWindow: (terminalId: string, terminalName: string, ipAddress: string) => {
    return ipcRenderer.invoke('open-vnc-window', terminalId, terminalName, ipAddress)
  }
})

declare global {
  interface Window {
    electronAPI: {
      ping: () => Promise<string>
      on: (channel: string, callback: (...args: any[]) => void) => void
      send: (channel: string, ...args: any[]) => void
      invoke: (channel: string, ...args: any[]) => Promise<any>
      openVNCWindow: (terminalId: string, terminalName: string, ipAddress: string) => Promise<boolean>
    }
  }
}
