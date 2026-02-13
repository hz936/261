"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState, useRef, useCallback, Suspense } from "react";

let RFBClass: any = null;

async function loadRFB() {
  if (!RFBClass) {
    const module = await import('@novnc/novnc/lib/rfb');
    RFBClass = module.default;
  }
  return RFBClass;
}

function VNCPageContent() {
  const searchParams = useSearchParams();
  const terminalIp = searchParams.get("ip");
  const terminalName = searchParams.get("id");
  const vncPort = '5900';
  const websockifyPortParam = searchParams.get("websockifyPort");
  const localWebsockifyPort = websockifyPortParam || '6080';

  const [isConnecting, setIsConnecting] = useState(true);
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string>("");
  const [needsPassword, setNeedsPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [clipboardContent, setClipboardContent] = useState<string>("");
  const [showClipboard, setShowClipboard] = useState(false);

  const vncContainerRef = useRef<HTMLDivElement>(null);
  const rfbRef = useRef<any>(null);
  const isManualDisconnectRef = useRef(false);
  const hasConnectedOnceRef = useRef(false);
  const connectionStartTimeRef = useRef<number>(0);
  const localClipboardRef = useRef<string>("");
  const isConnectedRef = useRef(false);

  const connect = useCallback(async (pwd?: string) => {
    if (!terminalIp || !vncContainerRef.current) return;

    try {
      setIsConnecting(true);
      setError("");

      if (rfbRef.current) {
        try {
          rfbRef.current.disconnect();
        } catch (err) {
          console.error('Error disconnecting old connection:', err);
        }
        rfbRef.current = null;
      }

      const RFB = await loadRFB();
      const wsUrl = `ws://localhost:${localWebsockifyPort}`;
      console.log(`[${new Date().toLocaleTimeString()}] Connecting to:`, wsUrl);

      const connectionStartTime = Date.now();

      const rfb = new RFB(vncContainerRef.current, wsUrl, {
        credentials: {
          password: pwd || password || "",
        },
        shared: false,
        wsProtocols: ['binary'],
        encrypt: false,
        localCursor: true,
        desktopName: 'VNC Session',
        qualityLevel: 9,
        compressionLevel: 0,
        repeaterID: '',
        resizeSession: false,
        checkRate: 250,
        focusOnClick: true,
        clipViewport: false,
        dragViewport: false,
        scaleViewport: false,
        showDotCursor: false,
      });

      rfbRef.current = rfb;

      rfb.addEventListener('connect', () => {
        const elapsed = Date.now() - connectionStartTime;
        console.log(`[${new Date().toLocaleTimeString()}] VNC connected successfully (took ${elapsed}ms)`);
        connectionStartTimeRef.current = Date.now();
        
        setIsConnecting(false);
        setIsConnected(true);
        isConnectedRef.current = true;
        setError("");
        setNeedsPassword(false);
        hasConnectedOnceRef.current = true;
      });

      rfb.addEventListener('disconnect', (e: any) => {
        const connectionDuration = connectionStartTimeRef.current ? 
          Date.now() - connectionStartTimeRef.current : 0;
        const reason = e.detail?.reason || '未知原因';
        const clean = e.detail?.clean || false;

        console.log(`[${new Date().toLocaleTimeString()}] VNC disconnected:`, {
          reason,
          clean,
          isManual: isManualDisconnectRef.current,
          connectionDuration: `${connectionDuration}ms`,
          hasConnectedOnce: hasConnectedOnceRef.current
        });

        setIsConnected(false);
        isConnectedRef.current = false;
        setIsConnecting(false);
      });

      rfb.addEventListener('credentialsrequired', () => {
        console.log('VNC requires credentials');
        setIsConnecting(false);
        setNeedsPassword(true);
      });

      rfb.addEventListener('securityfailure', (e: any) => {
        console.error('VNC security failure:', e.detail);
        setIsConnecting(false);
        setError(`认证失败: ${e.detail.reason || '密码错误'}`);
      });

      rfb.addEventListener('desktopname', (e: any) => {
        console.log('VNC desktop name:', e.detail.name);
      });

      rfb.addEventListener('clipboard', (e: any) => {
        const text = e.detail?.text || '';
        console.log('VNC clipboard received:', text);
        if (text && text !== localClipboardRef.current) {
          setClipboardContent(text);
          setShowClipboard(true);
          localClipboardRef.current = text;
          
          setTimeout(() => {
            setShowClipboard(false);
          }, 3000);
        }
      });

    } catch (err) {
      console.error('Failed to create RFB connection:', err);
      setIsConnecting(false);
      setError(`连接失败: ${err instanceof Error ? err.message : '未知错误'}`);
    }
  }, [terminalIp, localWebsockifyPort, password]);

  useEffect(() => {
    if (!terminalIp) return;

    isManualDisconnectRef.current = false;

    const timer = setTimeout(() => {
      connect();
    }, 100);

    const handleClipboardChange = async () => {
      try {
        const text = await navigator.clipboard.readText();
        if (text && text !== localClipboardRef.current && rfbRef.current && isConnectedRef.current) {
          console.log('Sending clipboard to VNC:', text);
          rfbRef.current.clipboardPasteFrom(text);
          localClipboardRef.current = text;
        }
      } catch (err) {
        console.error('Failed to read clipboard:', err);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'v') {
        setTimeout(handleClipboardChange, 100);
      }
    };
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      clearTimeout(timer);
      document.removeEventListener('keydown', handleKeyDown);
      isManualDisconnectRef.current = true;

      if (rfbRef.current) {
        try {
          rfbRef.current.disconnect();
        } catch (err) {
          console.error('Error disconnecting:', err);
        }
        rfbRef.current = null;
      }
    };
  }, [terminalIp, connect]);

  const handlePasswordSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (rfbRef.current) {
      isManualDisconnectRef.current = true;
      rfbRef.current.disconnect();
    }
    isManualDisconnectRef.current = false;
    connect(password);
  };

  const handleManualReconnect = () => {
    setError("");
    isManualDisconnectRef.current = false;
    connect(password);
  };

  if (!terminalIp) {
    return (
      <div className="h-screen bg-black text-white flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-xl font-bold mb-2">未找到终端信息</h1>
          <p className="text-gray-400">请从终端详情页面打开远程控制</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen w-full bg-black">
      {isConnected && (
        <div className="bg-gray-900 border-b border-gray-800 px-4 py-2 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
              <span className="text-white text-sm">已连接</span>
            </div>
            <span className="text-gray-400 text-sm">
              {terminalName && `终端: ${terminalName} | `}
              {terminalIp}:{vncPort}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-gray-500">Ctrl+V 粘贴到远程</span>
          </div>
        </div>
      )}

      {showClipboard && clipboardContent && (
        <div className="fixed top-20 right-4 bg-gray-900 border border-gray-700 rounded-lg p-4 max-w-md z-50 shadow-lg">
          <div className="flex items-start gap-3">
            <div className="text-green-500 text-2xl">📋</div>
            <div className="flex-1">
              <h3 className="text-sm font-bold text-white mb-1">已复制到剪贴板</h3>
              <p className="text-xs text-gray-400 break-all">{clipboardContent}</p>
            </div>
            <button
              onClick={() => setShowClipboard(false)}
              className="text-gray-400 hover:text-white transition-colors"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 relative">
        {isConnecting && (
          <div className="absolute inset-0 flex items-center justify-center text-white bg-black z-10">
            <div className="text-center">
              <div className="w-12 h-12 border-4 border-white border-t-transparent rounded-full animate-spin mx-auto mb-4" />
              <p className="text-lg mb-2">正在连接到终端</p>
              <p className="text-sm text-gray-400">{terminalIp}:{vncPort}</p>
              <p className="text-xs text-gray-500 mt-4">
                通过本地 websockify 代理连接
              </p>
            </div>
          </div>
        )}

        {needsPassword && !isConnecting && (
          <div className="absolute inset-0 flex items-center justify-center text-white bg-black z-10">
            <div className="bg-gray-900 p-8 rounded-lg border border-gray-700 max-w-md w-full mx-4">
              <h2 className="text-xl font-bold mb-4">需要认证</h2>
              <form onSubmit={handlePasswordSubmit}>
                <div className="mb-4">
                  <label className="block text-sm mb-2 text-gray-300">VNC 密码</label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded text-white focus:outline-none focus:border-blue-500"
                    placeholder="请输入 VNC 密码"
                    autoFocus
                  />
                </div>
                <button
                  type="submit"
                  className="w-full px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded transition-colors"
                >
                  连接
                </button>
              </form>
            </div>
          </div>
        )}

        {error && !isConnecting && !needsPassword && (
          <div className="absolute inset-0 flex items-center justify-center text-white bg-black z-10">
            <div className="text-center max-w-2xl mx-4">
              <div className="text-red-500 text-5xl mb-4">⚠</div>
              <h1 className="text-2xl font-bold mb-4">连接失败</h1>
              <p className="text-lg mb-2">{error}</p>

              <div className="mt-6 text-left bg-gray-900 p-6 rounded-lg border border-gray-800">
                <h3 className="text-sm font-bold mb-3 text-yellow-400">故障排查提示：</h3>
                <ul className="text-sm text-gray-300 space-y-2">
                  <li>• 确保终端 <span className="text-blue-400">{terminalIp}</span> 在线</li>
                  <li>• 确保 VNC 服务器运行在端口 <span className="text-blue-400">{vncPort}</span></li>
                  <li>• 确保本地 websockify 代理正在运行（端口 {localWebsockifyPort}）</li>
                  <li>• 检查防火墙是否允许端口 {vncPort} 访问</li>
                  <li>• 检查网络连接是否稳定</li>
                </ul>
              </div>

              <div className="flex gap-4 mt-6 justify-center">
                <button
                  onClick={handleManualReconnect}
                  className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded transition-colors"
                >
                  立即重连
                </button>
              </div>
            </div>
          </div>
        )}

        <div
          ref={vncContainerRef}
          className="w-full h-full"
          style={{ display: isConnected ? 'block' : 'none' }}
        />
        
        {isConnectedRef.current && (
          <button
            onClick={async () => {
              try {
                const text = await navigator.clipboard.readText();
                if (text && rfbRef.current) {
                  console.log('Manual paste to VNC:', text);
                  rfbRef.current.clipboardPasteFrom(text);
                  localClipboardRef.current = text;
                }
              } catch (err) {
                console.error('Failed to read clipboard:', err);
              }
            }}
            className="fixed bottom-4 right-4 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg shadow-lg transition-colors flex items-center gap-2 z-40"
            title="粘贴剪贴板内容到远程终端"
          >
            <span className="text-lg">📋</span>
            <span className="text-sm">粘贴</span>
          </button>
        )}
      </div>
    </div>
  );
}

export default function VNCPage() {
  return (
    <Suspense fallback={<div className="h-screen bg-black text-white flex items-center justify-center">加载中...</div>}>
      <VNCPageContent />
    </Suspense>
  );
}
