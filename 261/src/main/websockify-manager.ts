import { Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { createConnection, Socket } from 'net';

interface WebsockifyProcess {
  server: HttpServer;
  wsServer: WebSocketServer;
  localPort: number;
  remoteIp: string;
  remotePort: number;
}

class WebsockifyManager {
  private processes: Map<string, WebsockifyProcess> = new Map();
  private portCounter = 6080;

  async startProxy(remoteIp: string, remotePort: number = 5900): Promise<number> {
    const localPort = this.portCounter++;
    const key = `${remoteIp}:${remotePort}`;

    if (this.processes.has(key)) {
      console.log(`Websockify proxy already exists for ${key}`);
      return this.processes.get(key)!.localPort;
    }

    console.log(`Starting websockify proxy: localhost:${localPort} -> ${remoteIp}:${remotePort}`);

    try {
      const server = new HttpServer();

      const wsServer = new WebSocketServer({ server, path: '/' });

      wsServer.on('connection', (ws: WebSocket) => {
        console.log(`Websockify [${key}] New WebSocket connection`);

        const target = createConnection(remotePort, remoteIp, () => {
          console.log(`Websockify [${key}] Connected to target ${remoteIp}:${remotePort}`);
        });

        target.on('data', (data: Buffer) => {
          try {
            ws.send(data, { binary: true });
          } catch (e) {
            console.error(`Websockify [${key}] Error sending to WebSocket:`, e);
            target.end();
          }
        });

        target.on('end', () => {
          console.log(`Websockify [${key}] Target disconnected`);
          ws.close();
        });

        target.on('error', (err: Error) => {
          console.error(`Websockify [${key}] Target connection error:`, err);
          ws.close();
        });

        ws.on('message', (msg: Buffer) => {
          try {
            target.write(msg);
          } catch (e) {
            console.error(`Websockify [${key}] Error writing to target:`, e);
            ws.close();
          }
        });

        ws.on('close', (code: number, reason: Buffer) => {
          console.log(`Websockify [${key}] WebSocket client disconnected: ${code}`);
          target.end();
        });

        ws.on('error', (err: Error) => {
          console.error(`Websockify [${key}] WebSocket client error:`, err);
          target.end();
        });
      });

      wsServer.on('error', (err: Error) => {
        console.error(`Websockify [${key}] WebSocket server error:`, err);
        this.processes.delete(key);
      });

      server.listen(localPort, 'localhost', () => {
        console.log(`Websockify [${key}] listening on port ${localPort}`);
      });

      server.on('error', (err: Error) => {
        console.error(`Websockify [${key}] HTTP server error:`, err);
        this.processes.delete(key);
      });

      this.processes.set(key, {
        server,
        wsServer,
        localPort,
        remoteIp,
        remotePort
      });

      return localPort;
    } catch (error) {
      console.error(`Websockify [${key}] failed to start:`, error);
      this.processes.delete(key);
      throw error;
    }
  }

  stopProxy(remoteIp: string, remotePort: number = 5900): void {
    const key = `${remoteIp}:${remotePort}`;
    const proxy = this.processes.get(key);

    if (proxy) {
      console.log(`Stopping websockify proxy: ${key}`);
      try {
        proxy.wsServer.close();
        proxy.server.close();
      } catch (err) {
        console.error(`Error stopping websockify proxy:`, err);
      }
      this.processes.delete(key);
    }
  }

  stopAllProxies(): void {
    console.log('Stopping all websockify proxies');
    this.processes.forEach((proxy, key) => {
      console.log(`Stopping proxy: ${key}`);
      try {
        proxy.wsServer.close();
        proxy.server.close();
      } catch (err) {
        console.error(`Error stopping proxy ${key}:`, err);
      }
    });
    this.processes.clear();
  }

  isRunning(remoteIp: string, remotePort: number = 5900): boolean {
    const key = `${remoteIp}:${remotePort}`;
    return this.processes.has(key);
  }

  getLocalPort(remoteIp: string, remotePort: number = 5900): number | null {
    const key = `${remoteIp}:${remotePort}`;
    const proxy = this.processes.get(key);
    return proxy ? proxy.localPort : null;
  }
}

export const websockifyManager = new WebsockifyManager();
