import { app, BrowserWindow, ipcMain } from 'electron'
import path from 'path'
import { websockifyManager } from './websockify-manager'
import type { Terminal } from "../render/lib/types";

// httpServer 配置
import http, { IncomingMessage, ServerResponse } from 'http'
const url = require('url')

// 唤醒配置
import wol from 'wake_on_lan'
const WOL_PORT = 9; // WOL 默认端口
const WOL_BROADCAST_ADDRESS = '255.255.255.255'; // 你的子网广播地址
// 广播配置
const subnetBroadcast = '239.192.6.0';
import dgram from 'dgram'
const socket = dgram.createSocket('udp4');


let mainWindow: BrowserWindow | null = null
let vncWindows: Map<string, BrowserWindow> = new Map()

function createWindow() {
  
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1200,
    minHeight: 700,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false
    },
    show: false,
    autoHideMenuBar: true
  })

  const isDevelopment = process.env.NODE_ENV?.trim() === 'development'
  console.log('isDevelopment', isDevelopment)
  if (isDevelopment) {
    mainWindow.loadURL('http://localhost:3000')
    mainWindow.webContents.openDevTools()
  } else {
    const htmlPath = path.join(__dirname, '../render/index.html')
    mainWindow.loadFile(htmlPath)
  }


  mainWindow.once('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

async function createVNCWindow(terminalId: string, terminalName: string, ipAddress: string) {
  console.log('createVNCWindow', { terminalId, terminalName, ipAddress });
  
  let localWebsockifyPort: number;
  try {
    localWebsockifyPort = await websockifyManager.startProxy(ipAddress, 5900);
    console.log(`Websockify proxy started on port ${localWebsockifyPort}`);
  } catch (error) {
    console.error('Failed to start websockify proxy:', error);
    throw error;
  }

  const vncWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1200,
    minHeight: 700,
    resizable: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      nodeIntegration: true,
      contextIsolation: true,
      webSecurity: false,
      allowRunningInsecureContent: true,
      experimentalFeatures: true
    },
    frame: true,
    show: false,
    autoHideMenuBar: true,
    title: `${terminalName} - 远程控制`,
  })
  
  const isDevelopment = process.env.NODE_ENV?.trim() === 'development'
  if (isDevelopment) {
    const url = new URL('http://localhost:3000/vnc')
    url.searchParams.append('id', terminalId)
    url.searchParams.append('ip', ipAddress)
    url.searchParams.append('websockifyPort', localWebsockifyPort.toString())
    vncWindow.loadURL(url.toString())
    vncWindow.webContents.openDevTools()
  } else {
    const url = new URL('file://' + path.join(__dirname, '../render/vnc.html'))
    url.searchParams.append('route', '/vnc')
    url.searchParams.append('id', terminalId)
    url.searchParams.append('ip', ipAddress)
    url.searchParams.append('websockifyPort', localWebsockifyPort.toString())
    vncWindow.loadURL(url.toString())
  }

  vncWindow.once('ready-to-show', () => {
    vncWindow.show()
  })
  vncWindow.webContents.on('did-finish-load', () => {
    vncWindow.setTitle(`${terminalName} - 远程控制`);
  });

  vncWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL) => {
    console.error('VNC window failed to load:', errorCode, errorDescription, validatedURL);
    vncWindow.setTitle(`${terminalName} - 加载失败`);
  });

  // vncWindow.webContents.on('crashed', (event, killed) => {
  //   console.error('VNC window crashed:', killed);
  //   websockifyManager.stopProxy(ipAddress, 5900);
  //   vncWindows.delete(terminalId);
  // });

  vncWindow.webContents.on('unresponsive', () => {
    console.warn('VNC window unresponsive');
    vncWindow.setTitle(`${terminalName} - 无响应`);
  });

  vncWindow.webContents.on('responsive', () => {
    console.log('VNC window responsive again');
    vncWindow.setTitle(`${terminalName} - 远程控制`);
  });
  vncWindow.on('closed', () => {
    websockifyManager.stopProxy(ipAddress, 5900);
    vncWindows.delete(terminalId)
  })

  vncWindows.set(terminalId, vncWindow)
}

app.whenReady().then(() => {
  createWindow()
  
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
  creatHttpServer()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

ipcMain.handle('ping', () => {
  return 'pong'
})

ipcMain.handle('open-vnc-window', async (event, terminalId: string, terminalName: string, ipAddress: string) => {
  console.log('open-vnc-window', terminalId, terminalName, ipAddress)
  try {
    await createVNCWindow(terminalId, terminalName, ipAddress)
    return { success: true }
  } catch (error) {
    console.error('Failed to open VNC window:', error)
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Unknown error' 
    }
  }
})

ipcMain.handle('power-on', async (event, terminals: Terminal[]) => {
  const results = []
  const errors = []
  for (const terminal of terminals) {
    try {
      await new Promise<void>((resolve, reject) => {
        wol.wake(terminal.mac, {
          address: WOL_BROADCAST_ADDRESS,
          port: WOL_PORT,
          num_packets: 3,
        }, (error:any) => {
          if (error) {
            console.error(`唤醒 ${terminal.name} (${terminal.mac}) 失败:`, error.message || error)
            reject(error)
          } else {
            console.log(`成功发送 WOL 魔术包到 ${terminal.name} (${terminal.mac})`)
            resolve()
          }
        })
      })
      results.push({
        id: terminal.id,
        name: terminal.name,
        mac: terminal.mac,
        success: true
      })
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error)
      console.error(`唤醒 ${terminal.name} 失败:`, errorMsg)
      errors.push({
        id: terminal.id,
        name: terminal.name,
        mac: terminal.mac,
        error: errorMsg
      })
    }
  }

  const successCount = results.length
  const failCount = errors.length

  return {
    success: failCount === 0,
    message: `已发送开机指令到 ${successCount} 台终端${failCount > 0 ? `，失败 ${failCount} 台` : ''}`,
    results,
    errors
  }
})

ipcMain.handle('power-off', async (event, terminalIds: string[]) => {
  console.log('power-off', terminalIds)
  return { success: true, message: `已发送关机指令到 ${terminalIds.length} 台终端` }
})

ipcMain.handle('restart', async (event, terminalIds: string[]) => {
  console.log('restart', terminalIds)
  return { success: true, message: `已发送重启指令到 ${terminalIds.length} 台终端` }
})

ipcMain.handle('lock', async (event, terminalIds: string[]) => {
  console.log('lock', terminalIds)
  return { success: true, message: `已发送锁屏指令到 ${terminalIds.length} 台终端` }
})

ipcMain.handle('unlock', async (event, terminalIds: string[]) => {
  console.log('unlock', terminalIds)
  return { success: true, message: `已发送解锁指令到 ${terminalIds.length} 台终端` }
})

ipcMain.handle('start-broadcast', async (event, terminals: Terminal[]) => {
  const results = []
  const errors = []
  try {
  socket.bind(() => {
    socket.setBroadcast(true);
    const message = Buffer.from(JSON.stringify({ip:'192.168.3.11', name: 'AppServer'}));
    const port = 12345;
    const broadcastAddress = '255.255.255.255'; // 全局广播
    // 发送广播消息
    socket.send(message, port, broadcastAddress, (err) => {
      if (err) {
        console.error('发送失败:', err);
        socket.close();
        return;
      }
      socket.close();
      console.log(`广播消息已发送到端口 ${port}`);
    });
   });
      results.push({
        success: true
      })
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error)
      console.error(`广播失败:`, errorMsg)
      errors.push({
        error: errorMsg
      })
    }
 

  const successCount = results.length
  const failCount = errors.length

  return {
    success: failCount === 0,
    message: `已开始向 ${successCount} 台终端广播屏幕${failCount > 0 ? `，失败 ${failCount} 台` : ''}`,
    results,
    errors
  }
})

ipcMain.handle('stop-broadcast', async (event, terminalIds: string[]) => {
  console.log('stop-broadcast', terminalIds)
  return { success: true, message: `已停止广播到 ${terminalIds.length} 台终端` }
})

function creatHttpServer() {
  // 创建 HTTP 服务器
  const server = http.createServer(async (req: IncomingMessage, res: ServerResponse) => {
  // 设置 CORS 头
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  
  // 解析 URL
  const parsedUrl = url.parse(req.url, true);
  const pathname = parsedUrl.pathname;
  const query = parsedUrl.query;
  
  // 处理 OPTIONS 预检请求
  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();
    return;
  }
  
  try {
    // 解析请求体（支持 JSON 和表单）
    let body = {};
    if (req.method === 'POST' || req.method === 'PUT') {
      body = await parseBody(req) as Record<string, any>;
    }
    console.log(body);
    
    // 路由处理
    let response;
    switch (pathname) {
      case '/':
        response = handleRoot(req, query);
        break;
      default:
        response = { status: 404, data: { error: 'Not Found' } };
    }
    
    // 发送响应
    res.writeHead(response.status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(response.data));
    
  } catch (error) {
    console.error('Error:', error);
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Server Error', message: error instanceof Error ? error.message : String(error) }));
  }
});

// 解析请求体
  function parseBody(req:IncomingMessage) {
    return new Promise((resolve, reject) => {
      let body = '';
      req.on('data', chunk => body += chunk.toString());
      req.on('end', () => {
        try {
          if (!body) return resolve({});
          
          const contentType = req.headers['content-type'] || '';
          if (contentType.includes('application/json')) {
            resolve(JSON.parse(body));
          } else if (contentType.includes('application/x-www-form-urlencoded')) {
            // 简单解析表单数据
            const params = new URLSearchParams(body);
            const data = {};
            params.forEach((value, key) => (data as Record<string, string>)[key] = value);
            resolve(data);
          } else {
            resolve({ raw: body });
          }
        } catch (err) {
          reject(err);
        }
      });
      req.on('error', reject);
    });
  }

  // 根路由
  function handleRoot(req:IncomingMessage, query:string) {
    return {
      status: 200,
      data: {
        message: 'HTTP Server is running',
        timestamp: new Date().toISOString(),
        method: req.method,
        query: query
      }
    };
  }
  const HTTP_PORT = 3001;
  server.listen(HTTP_PORT, () => {
    console.log(`HTTP 服务器运行在 http://localhost:${HTTP_PORT}`);
    // console.log(`UDP 广播地址: ${UDP_BROADCAST_ADDRESS}:${UDP_BROADCAST_PORT}`);
  });
}