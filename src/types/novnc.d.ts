declare module '@novnc/novnc/lib/rfb' {
  class RFB {
    constructor(target: HTMLElement, url: string, options?: {
      credentials?: {
        password?: string;
      };
      shared?: boolean;
    });
    connect(): void;
    disconnect(): void;
    addEventListener(event: string, callback: (event: any) => void): void;
    removeEventListener(event: string, callback: (event: any) => void): void;
  }
  export default RFB;
}
