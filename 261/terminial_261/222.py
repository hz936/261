#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
终端注册与心跳模拟器
模拟 ICS 教育终端向服务器进行注册和周期性心跳上报

依赖：pip install pika paramiko
"""

import json
import time
import uuid
import threading
import logging
import random
import argparse
import ssl
import socket
import datetime
import subprocess
import urllib3
import requests
from pathlib import Path

# 关闭自签名证书警告（服务端 HTTPS 用自签证书）
urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

import pika
import paramiko

# ─────────────────────── 日志配置 ───────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
LOG = logging.getLogger("TerminalSimulator")

# ─────────────────────── 服务器配置 ───────────────────────
RMQ_HOST       = "192.168.3.20"
RMQ_PORT_SSL   = 8679          # SSL 端口
RMQ_PORT_PLAIN = 5672          # 非 SSL 端口（备用）
RMQ_USER       = "admin"
RMQ_PASS       = "rmqadmin1qaz2wsx"   # SSL 账号

SSH_USER       = "root"
SSH_PASS       = "1qaz@WSX"

# 证书本地存放目录（脚本同级 certs/）
SCRIPT_DIR = Path(__file__).parent
CERTS_DIR  = SCRIPT_DIR / "certs"

# 目标队列
QUEUE_EXCUTE = "host__excute"
QUEUE_QUERY  = "host__query"

# 心跳间隔（与服务端 host_heartbeat_interval_sec 一致）
HEARTBEAT_INTERVAL = 15

# 模拟终端静态 IP 规划
# 网段：192.168.3.0/24，从 .201 开始，与服务器（.11/.12）隔开
SIM_IP_BASE     = "192.168.3"
SIM_IP_START    = 201          # ICS-SIM-001 → 192.168.3.201
SIM_NETMASK     = "255.255.255.0"
SIM_GATEWAY     = "192.168.3.1"
SIM_DNS         = "192.168.1.1"
SIM_DNS2        = "8.8.8.8"


# ─────────────────────── 证书自动下载 ───────────────────────
CERT_FILES = {
    "cacert.pem":      "/etc/rabbitmq/ssl/ca/cacert.pem",
    "client.cert.pem": "/etc/rabbitmq/ssl/client/rmqclient.cert.pem",
    "client.key.pem":  "/etc/rabbitmq/ssl/client/rmqclient.key.pem",
}

def ensure_certs() -> bool:
    """
    检查本地 certs/ 目录，若证书不存在则通过 SSH 从 RMQ_HOST 自动下载。
    证书存放于容器 icsServer 内，需先 docker cp 到宿主机再 sftp 拉取。
    返回 True 表示证书就绪。
    """
    CERTS_DIR.mkdir(parents=True, exist_ok=True)

    missing = [name for name in CERT_FILES if not (CERTS_DIR / name).exists()]
    if not missing:
        LOG.info(f"[证书] 本地证书已就绪: {CERTS_DIR}")
        return True

    LOG.info(f"[证书] 缺少 {missing}，连接 {RMQ_HOST} 自动下载...")

    try:
        ssh = paramiko.SSHClient()
        ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
        ssh.connect(RMQ_HOST, username=SSH_USER, password=SSH_PASS, timeout=10)

        def run(cmd):
            _, o, e = ssh.exec_command(cmd, timeout=30)
            out = o.read().decode("utf-8", errors="replace").strip()
            err = e.read().decode("utf-8", errors="replace").strip()
            return out if out else err

        # 把容器内证书复制到宿主机 /tmp
        run("docker cp icsServer:/etc/rabbitmq/ssl/ca/cacert.pem /tmp/rmq_cacert.pem")
        run("docker cp icsServer:/etc/rabbitmq/ssl/client/rmqclient.cert.pem /tmp/rmq_client_cert.pem")
        run("docker cp icsServer:/etc/rabbitmq/ssl/client/rmqclient.key.pem /tmp/rmq_client_key.pem")

        # sftp 下载到本地
        remote_map = {
            "cacert.pem":      "/tmp/rmq_cacert.pem",
            "client.cert.pem": "/tmp/rmq_client_cert.pem",
            "client.key.pem":  "/tmp/rmq_client_key.pem",
        }
        sftp = ssh.open_sftp()
        for local_name, remote_path in remote_map.items():
            local_path = CERTS_DIR / local_name
            sftp.get(remote_path, str(local_path))
            size = local_path.stat().st_size
            LOG.info(f"[证书] 下载 {local_name} ({size} bytes)")
        sftp.close()
        ssh.close()

        LOG.info(f"[证书] 全部证书已保存至 {CERTS_DIR}")
        return True

    except Exception as e:
        LOG.error(f"[证书] 下载失败: {e}")
        LOG.warning("[证书] 将回退到非 SSL 模式 (port 5672)")
        return False


# ─────────────────────── RMQ RPC 客户端 ───────────────────────
class RmqRpcClient:
    """
    基于 RabbitMQ 的同步 RPC 客户端，优先使用 SSL（port 8679）。
    服务端 on_request() 通过 properties.reply_to 回调。
    """

    def __init__(self, use_ssl: bool = True):
        if use_ssl and all((CERTS_DIR / f).exists() for f in CERT_FILES):
            context = ssl.create_default_context(
                ssl.Purpose.SERVER_AUTH,
                cafile=str(CERTS_DIR / "cacert.pem"),
            )
            context.load_cert_chain(
                certfile=str(CERTS_DIR / "client.cert.pem"),
                keyfile=str(CERTS_DIR / "client.key.pem"),
            )
            context.check_hostname = False
            ssl_opts = pika.SSLOptions(context, RMQ_HOST)
            credentials = pika.PlainCredentials(RMQ_USER, RMQ_PASS)
            params = pika.ConnectionParameters(
                host=RMQ_HOST,
                port=RMQ_PORT_SSL,
                virtual_host="/",
                credentials=credentials,
                ssl_options=ssl_opts,
                heartbeat=60,
                blocked_connection_timeout=30,
            )
            self._mode = f"SSL port={RMQ_PORT_SSL}"
        else:
            credentials = pika.PlainCredentials("admin", "123456")
            params = pika.ConnectionParameters(
                host=RMQ_HOST,
                port=RMQ_PORT_PLAIN,
                virtual_host="/",
                credentials=credentials,
                heartbeat=60,
                blocked_connection_timeout=30,
            )
            self._mode = f"非SSL port={RMQ_PORT_PLAIN}"

        self._conn = pika.BlockingConnection(params)
        self._ch   = self._conn.channel()

        result = self._ch.queue_declare(queue="", exclusive=True)
        self._callback_queue = result.method.queue

        self._ch.basic_consume(
            queue=self._callback_queue,
            on_message_callback=self._on_response,
            auto_ack=True,
        )
        self._pending: dict = {}

    @property
    def mode(self):
        return self._mode

    def _on_response(self, ch, method, props, body):
        corr = props.correlation_id
        if corr in self._pending:
            try:
                self._pending[corr] = json.loads(body)
            except Exception:
                self._pending[corr] = body.decode("utf-8", errors="replace")

    def call(self, queue: str, message: dict, timeout: float = 15.0) -> dict:
        corr_id = str(uuid.uuid4())
        self._pending[corr_id] = None

        self._ch.basic_publish(
            exchange="",
            routing_key=queue,
            properties=pika.BasicProperties(
                reply_to=self._callback_queue,
                correlation_id=corr_id,
                content_type="application/json",
            ),
            body=json.dumps(message, ensure_ascii=False),
        )

        deadline = time.time() + timeout
        while self._pending.get(corr_id) is None:
            self._conn.process_data_events(time_limit=0.1)
            if time.time() > deadline:
                self._pending.pop(corr_id, None)
                raise TimeoutError(f"RPC 超时 {timeout}s, queue={queue}")

        return self._pending.pop(corr_id)

    def close(self):
        try:
            self._conn.close()
        except Exception:
            pass


# ─────────────────────── 随机终端信息生成 ───────────────────────
# MAC 前缀：52:54:00 为 QEMU/KVM 虚拟网卡前缀，用于区分模拟终端
_MAC_PREFIX = (0x52, 0x54, 0x00)

def _gen_mac(index: int) -> str:
    """生成格式 52-54-00-SIM-XX-YY 的虚拟 MAC（服务端期望大写+短横线）"""
    b4 = 0xAB                      # 固定标识字节，代表模拟终端
    b5 = (index >> 8) & 0xFF
    b6 = index & 0xFF
    return "{:02X}-{:02X}-{:02X}-{:02X}-{:02X}-{:02X}".format(
        *_MAC_PREFIX, b4, b5, b6
    )

def _gen_hostname(index: int) -> str:
    """生成主机名格式：ICS-SIM-001 ~ ICS-SIM-999"""
    return f"ICS-SIM-{index:03d}"

def _gen_ip(index: int) -> str:
    """ICS-SIM-001 → 192.168.3.201，ICS-SIM-002 → 192.168.3.202，以此类推"""
    return f"{SIM_IP_BASE}.{SIM_IP_START + index - 1}"


# ─────────────────────── iDesktopAS 指令监听器 ───────────────────────
class IDesktopASListener:
    """
    模拟 icsAgent 的 RabbitMQ 消费者，监听服务端下发的指令。

    真实架构（来自 hostapi.py / register.py 源码分析）：
      队列名 = hostid（UUID，直接队列，无 exchange）
      声明：durable=False, auto_delete=True, arguments={"use_type":"ics_host_communication"}
      服务端（icsDeskServer）发送消息到此队列，icsAgent 的 on_request 回调处理。

    消息格式（icsDeskServer → icsAgent）：
      {
        "obj_name":     "host",
        "msg":          {"action": "start_screen_broadcast",
                         "param":  {"rtsp_transport": "tcp",
                                    "output_url": "rtsp://192.168.3.102:18554/screen"}},
        "process_name": "icsDeskServer",
        "consumer_tag": "...",
        "operator":     null,
        "msg_type":     "sync"
      }

    已知 action（服务端→终端）：
      remote_msg              - 向终端弹出/显示消息
      sync_file               - 下发文件列表
      remote_computer_name    - 同步主机名
      remote_reboot           - 远程重启 {remote_timeout: N}
      remote_poweroff         - 远程关机
      start_screen_broadcast  - 开始屏幕广播
                                参数: {"rtsp_transport": "tcp", "output_url": "rtsp://..."}
      stop_screen_broadcast   - 停止屏幕广播（无参数）
    """

    def __init__(self, hostid: str, hostname: str, use_ssl: bool = True,
                 broadcast_receiver=None):
        self.hostid    = hostid
        self.hostname  = hostname
        self.queue     = hostid          # 队列名 = hostid，与真实 icsAgent 完全一致
        self._use_ssl  = use_ssl
        self._running  = False
        self._thread   = None
        self._bcast_rx = broadcast_receiver

    def _make_params(self) -> pika.ConnectionParameters:
        if self._use_ssl and all((CERTS_DIR / f).exists() for f in CERT_FILES):
            ctx = ssl.create_default_context(
                ssl.Purpose.SERVER_AUTH, cafile=str(CERTS_DIR / "cacert.pem")
            )
            ctx.load_cert_chain(
                certfile=str(CERTS_DIR / "client.cert.pem"),
                keyfile=str(CERTS_DIR / "client.key.pem"),
            )
            ctx.check_hostname = False
            return pika.ConnectionParameters(
                host=RMQ_HOST, port=RMQ_PORT_SSL, virtual_host="/",
                credentials=pika.PlainCredentials(RMQ_USER, RMQ_PASS),
                ssl_options=pika.SSLOptions(ctx, RMQ_HOST),
                heartbeat=60,
            )
        return pika.ConnectionParameters(
            host=RMQ_HOST, port=RMQ_PORT_PLAIN, virtual_host="/",
            credentials=pika.PlainCredentials("admin", "123456"),
            heartbeat=60,
        )

    def _loop(self):
        while self._running:
            try:
                conn = pika.BlockingConnection(self._make_params())
                ch   = conn.channel()

                # 声明直接队列（队列名 = hostid），与真实 icsAgent 完全一致
                # durable=False, auto_delete=True, arguments={"use_type":"ics_host_communication"}
                ch.queue_declare(
                    queue=self.queue,
                    durable=False,
                    auto_delete=True,
                    arguments={"use_type": "ics_host_communication"},
                )
                ch.basic_qos(prefetch_count=1)
                ch.basic_consume(
                    queue=self.queue,
                    on_message_callback=self._on_message,
                    auto_ack=False,
                )
                LOG.info(f"[{self.hostname}] icsAgent 监听已启动 queue={self.queue}")
                while self._running:
                    conn.process_data_events(time_limit=1)
                conn.close()
            except Exception as ex:
                if self._running:
                    LOG.warning(f"[{self.hostname}] icsAgent 监听断开，5秒后重连: {ex}")
                    time.sleep(5)

    def start(self):
        self._running = True
        self._thread  = threading.Thread(
            target=self._loop,
            name=f"idas-{self.hostname}",
            daemon=True,
        )
        self._thread.start()

    def stop(self):
        self._running = False

    # ───── 消息分发 ─────
    def _on_message(self, ch, method, props, body):
        try:
            raw = body.decode('utf-8', errors='replace')
            LOG.info(f"[icsAgent←{self.hostname}] RAW body={raw}")
            msg = json.loads(body)

            # 支持两种消息格式：
            # 格式1（旧格式）: {"func": "...", "params": {...}}
            # 格式2（icsDeskServer 真实格式）:
            #   {"obj_name":"host","msg":{"action":"start_screen_broadcast","param":{...}},"corr_id":"..."}
            if "func" in msg:
                func   = msg.get("func", "")
                params = msg.get("params", {})
            elif "msg" in msg and isinstance(msg["msg"], dict):
                inner  = msg["msg"]
                func   = inner.get("action", "")
                params = inner.get("param", {})
            else:
                func   = msg.get("action", "")
                params = msg.get("param", msg.get("params", {}))

            LOG.info(f"[icsAgent←{self.hostname}] action={func} params={params}")
            self._dispatch(func, params)

            # 服务端 icsDeskServer 是同步 RPC，等待回应；必须回复成功，否则服务端超时
            if props.reply_to:
                resp = json.dumps({
                    "header": {"code": 301, "desc": "成功", "desc_en": "Success"},
                    "body": {},
                }, ensure_ascii=False).encode()
                ch.basic_publish(
                    exchange="",
                    routing_key=props.reply_to,
                    properties=pika.BasicProperties(
                        correlation_id=props.correlation_id,
                        content_type="application/json",
                    ),
                    body=resp,
                )
                LOG.info(f"[icsAgent←{self.hostname}] 已回复 RPC 响应 → {props.reply_to}")
        except Exception as ex:
            LOG.warning(f"[{self.hostname}] icsAgent 消息处理异常: {ex}")
        finally:
            ch.basic_ack(delivery_tag=method.delivery_tag)

    def _dispatch(self, func: str, params):
        handlers = {
            # iDesktopAS 通用指令
            "remote_msg":              self._on_remote_msg,
            "sync_file":               self._on_sync_file,
            "remote_computer_name":    self._on_remote_computer_name,
            "remote_reboot":           self._on_remote_reboot,
            "remote_poweroff":         self._on_remote_poweroff,
            # 屏幕广播 - 真实系统(icsDeskServer→icsAgent)使用的 action 名
            "start_screen_broadcast":  self._on_start_screen_broadcast,
            "stop_screen_broadcast":   self._on_stop_screen_broadcast,
            # 兼容旧版 action 名
            "screen_broadcast":        self._on_screen_broadcast,
            "start_broadcast":         self._on_start_screen_broadcast,
            "stop_broadcast":          self._on_stop_screen_broadcast,
        }
        handler = handlers.get(func)
        if handler:
            handler(params)
        else:
            LOG.info(f"  [未知指令] func={func} params={params}")

    def _on_remote_msg(self, params):
        LOG.info(f"  [消息通知] {params.get('message', params)}")

    def _on_sync_file(self, params):
        files = params if isinstance(params, list) else [params]
        for item in files:
            LOG.info(f"  [文件下发] {item.get('name', '?')} <- {item.get('url', '?')}")

    def _on_remote_computer_name(self, params):
        LOG.info(f"  [主机名同步] {params.get('message', params)}")

    def _on_remote_reboot(self, params):
        LOG.info(f"  [远程重启] timeout={params.get('remote_timeout', 0)}s")

    def _on_remote_poweroff(self, params):
        LOG.info(f"  [远程关机] {params}")

    def _on_start_screen_broadcast(self, params):
        """
        处理 icsDeskServer 发来的 start_screen_broadcast 指令。
        真实参数格式: {"rtsp_transport": "tcp", "output_url": "rtsp://192.168.3.102:18554/screen"}
        """
        # output_url 是终端拉流地址
        url = (params.get("output_url") or params.get("outputUrl") or
               params.get("url") or "")
        rtsp_transport = params.get("rtsp_transport", "tcp")
        LOG.info(f"  [屏幕广播 开始] output_url={url} rtsp_transport={rtsp_transport}")
        if self._bcast_rx:
            if not url:
                url = ScreenBroadcastReceiver.DEFAULT_RTSP_TEMPLATE.format(
                    teacher_ip="192.168.3.102"
                )
            self._bcast_rx.start(url)

    def _on_stop_screen_broadcast(self, params):
        """处理 icsDeskServer 发来的 stop_screen_broadcast 指令。"""
        LOG.info(f"  [屏幕广播 停止] params={params}")
        if self._bcast_rx:
            self._bcast_rx.stop()

    def _on_screen_broadcast(self, params):
        """兼容旧格式: {"action": "start"/"stop", "url": "..."}"""
        action = params.get("action", "").lower()
        url    = params.get("url", "")
        LOG.info(f"  [屏幕广播 旧格式] action={action} url={url}")
        if not self._bcast_rx:
            return
        if action in ("start", ""):
            if not url:
                url = ScreenBroadcastReceiver.DEFAULT_RTSP_TEMPLATE.format(
                    teacher_ip=params.get("teacher_ip", "192.168.3.102")
                )
            self._bcast_rx.start(url)
        elif action == "stop":
            self._bcast_rx.stop()


# ─────────────────────── icsEdu 广播接收 & 心跳上报 ───────────────────────
# 教育服务器通过 UDP 65000 广播服务器信息，终端收到后开始 HTTP 心跳上报。
# 因多个模拟终端不能重复绑定同一 UDP 端口，使用单例共享监听器分发给所有终端。

_EDU_BROADCAST_PORT = 65000
_DUMMY_SCREENSHOT   = (
    "data:image/jpeg;base64,"
    "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8U"
    "HRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAARC"
    "AAQAAQMBEQACEQEDEQH/xAGiAAABBQEBAQEBAQAAAAAAAAAAAQIDBAUGBwgJ"
    "CgsQAAIBAwMCBAMFBQQEAAABfQECAwAEEQUSITFBBhNRYQcicRQygZGhCCNC"
    "scEVUtHwJDNicoIJChYXGBkaJSYnKCkqNDU2Nzg5OkNERUZHSElKU1RVVldY"
    "WVpjZGVmZ2hpanN0dXZ3eHl6g4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqy"
    "s7S1tre4ubrCw8TFxsfIycrS09TV1tfY2drh4uPk5ebn6Onq8fLz9PX29/j5"
    "+gEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoLEQACAQIEBAMEBwUEBAAB"
    "AgMAEQQhMRIFQVEGE2EicYEykqGxFCNCUcHRJDNi8BVSYeHxc4KCo4OTpKWm"
    "p6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uLj5OXm5+jp6vLz9PX2"
    "9/j5+v/aAAwDAQACEQMRAD8A9VAAAAAAAA//2Q=="
)


class IcsEduHeartbeat:
    """
    对应一台模拟终端的 icsEdu HTTP 心跳上报。
    当收到 UDP 广播后激活，按 interval 秒发 POST 给教育服务器。
    """

    def __init__(self, terminal_id: str, name: str, ip: str, mac: str,
                 broadcast_receiver=None):
        self.terminal_id  = terminal_id
        self.name         = name
        self.ip           = ip
        self.mac          = mac.replace("-", ":").upper()
        self._server      = None   # {"ip": ..., "httpPort": ..., "interval": ...}
        self._running     = False
        self._thread      = None
        self._lock        = threading.Lock()
        self._bcast_rx    = broadcast_receiver

    def on_broadcast(self, server: dict):
        """收到 UDP 广播时调用（可多次，仅在 interval 变化时重启线程）"""
        with self._lock:
            old_interval = (self._server or {}).get("interval")
            self._server = {
                "ip":       server["ip"],
                "httpPort": server["httpPort"],
                "interval": server.get("interval", 3),
                "name":     server.get("name", ""),
            }
            new_interval = self._server["interval"]

            if self._thread and self._thread.is_alive():
                if old_interval == new_interval:
                    return   # interval 未变，无需重启
                self._stop_thread()

            self._start_thread()

    def _start_thread(self):
        self._running = True
        self._thread  = threading.Thread(
            target=self._worker,
            name=f"edu-hb-{self.name}",
            daemon=True,
        )
        self._thread.start()
        LOG.info(f"[{self.name}] icsEdu 心跳已启动 → "
                 f"http://{self._server['ip']}:{self._server['httpPort']}"
                 f" interval={self._server['interval']}s")

    def _stop_thread(self):
        self._running = False
        if self._thread:
            self._thread.join(timeout=5)

    def _worker(self):
        while self._running:
            with self._lock:
                srv = dict(self._server) if self._server else None
            if srv:
                self._post_heartbeat(srv)
                interval = srv.get("interval", 3)
            else:
                interval = 1
            time.sleep(interval)

    def _post_heartbeat(self, srv: dict):
        url = f"http://{srv['ip']}:{srv['httpPort']}/api/terminal/heartbeat"
        data = {
            "terminal_id":    self.terminal_id,
            "name":           self.name,
            "ip":             self.ip,
            "mac":            self.mac,
            "screenshot":     _DUMMY_SCREENSHOT,
            "BroadcastStatus": self._bcast_rx.broadcast_status if self._bcast_rx else "off",
            "timestamp":      datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        }
        try:
            resp = requests.post(url, json=data, timeout=10)
            result = resp.json() if resp.status_code == 200 else {}
            # DEBUG: 打印完整心跳响应，确认服务端是否在响应里下发广播指令
            LOG.info(f"[{self.name}] icsEdu 心跳响应 FULL: {result}")
            # 服务端可动态更新 interval
            if "thumbnailRefreshInterval" in result:
                with self._lock:
                    if self._server:
                        self._server["interval"] = result["thumbnailRefreshInterval"]
        except Exception as e:
            LOG.warning(f"[{self.name}] icsEdu 心跳异常: {e}")

    def stop(self):
        self._stop_thread()


class IcsEduBroadcastListener:
    """
    全局单例，监听 UDP 65000，将收到的教育服务器广播分发给所有注册的终端。
    广播消息格式：{"ip": "x.x.x.x", "httpPort": N, "interval": N, "name": "..."}
    """

    def __init__(self):
        self._handlers: list[IcsEduHeartbeat] = []
        self._lock    = threading.Lock()
        self._running = False
        self._thread  = None

    def register(self, handler: IcsEduHeartbeat):
        with self._lock:
            self._handlers.append(handler)

    def unregister(self, handler: IcsEduHeartbeat):
        with self._lock:
            self._handlers = [h for h in self._handlers if h is not handler]

    def start(self):
        if self._running:
            return
        self._running = True
        self._thread  = threading.Thread(
            target=self._loop,
            name="edu-udp-listener",
            daemon=True,
        )
        self._thread.start()
        LOG.info(f"[icsEdu] UDP 广播监听已启动，端口={_EDU_BROADCAST_PORT}")

    def stop(self):
        self._running = False

    def _loop(self):
        while self._running:
            sock = None
            try:
                sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
                sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
                sock.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
                sock.settimeout(2.0)
                sock.bind(("", _EDU_BROADCAST_PORT))
                LOG.info(f"[icsEdu] 已绑定 UDP:{_EDU_BROADCAST_PORT}，等待广播...")
                while self._running:
                    try:
                        data, addr = sock.recvfrom(4096)
                        self._dispatch(data, addr)
                    except socket.timeout:
                        continue
            except OSError as e:
                LOG.warning(f"[icsEdu] UDP 绑定失败: {e}，10s 后重试")
                time.sleep(10)
            finally:
                if sock:
                    sock.close()

    def _dispatch(self, data: bytes, addr):
        try:
            msg = json.loads(data.decode("utf-8"))
            LOG.info(f"[icsEdu] 收到广播 from {addr}: {msg}")
            if "ip" not in msg:
                LOG.warning("[icsEdu] 广播消息缺少 ip 字段，忽略")
                return
            # httpPort 不一定在广播消息中，默认 3001
            msg.setdefault("httpPort", 3001)
            with self._lock:
                handlers = list(self._handlers)
            for h in handlers:
                try:
                    h.on_broadcast(msg)
                except Exception as e:
                    LOG.warning(f"[icsEdu] 分发广播异常: {e}")
        except json.JSONDecodeError as e:
            LOG.warning(f"[icsEdu] 广播消息解析失败: {e}")


# 全局单例监听器
_edu_listener = IcsEduBroadcastListener()


# ─────────────────────── 屏幕广播接收模拟（SR4）───────────────────────
class ScreenBroadcastReceiver:
    """
    模拟学生终端接收教师屏幕广播。
    收到 iDesktopAS screen_broadcast/start_broadcast 指令后：
      - 将 BroadcastStatus 切换为 "on"，反映在下次 icsEdu 心跳中
      - use_ffmpeg=True 时额外启动 ffmpeg 子进程真实连接 RTSP 流（-f null 仅解码不显示）
    """

    DEFAULT_RTSP_TEMPLATE = "rtsp://{teacher_ip}:18554/screen"

    def __init__(self, name: str, use_ffmpeg: bool = False):
        self.name       = name
        self.use_ffmpeg = use_ffmpeg
        self._status    = "off"
        self._url       = None
        self._proc      = None
        self._lock      = threading.Lock()

    @property
    def broadcast_status(self) -> str:
        with self._lock:
            return self._status

    def start(self, rtsp_url: str):
        with self._lock:
            if self._status == "on":
                return
            self._status = "on"
            self._url    = rtsp_url
        LOG.info(f"[{self.name}] 开始接收屏幕广播 url={rtsp_url}")
        if self.use_ffmpeg:
            self._start_ffmpeg(rtsp_url)

    def stop(self):
        with self._lock:
            if self._status == "off":
                return
            self._status = "off"
            self._url    = None
        LOG.info(f"[{self.name}] 停止接收屏幕广播")
        self._kill_ffmpeg()

    def _start_ffmpeg(self, url: str):
        cmd = [
            "ffmpeg",
            "-rtsp_transport", "udp",
            "-probesize",       "32",
            "-analyzeduration", "0",
            "-i",               url,
            "-f",               "null", "-",
            "-loglevel",        "quiet",
        ]
        try:
            proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            with self._lock:
                self._proc = proc
            LOG.info(f"[{self.name}] ffmpeg 接收子进程已启动 PID={proc.pid}")
        except FileNotFoundError:
            LOG.warning(f"[{self.name}] ffmpeg 未找到，仅模拟状态（不实际接收流）")
        except Exception as e:
            LOG.warning(f"[{self.name}] ffmpeg 启动失败: {e}")

    def _kill_ffmpeg(self):
        with self._lock:
            proc, self._proc = self._proc, None
        if proc and proc.poll() is None:
            try:
                proc.terminate()
                proc.wait(timeout=3)
            except Exception:
                proc.kill()


# ─────────────────────── 教师端广播控制器 ───────────────────────
class BroadcastController:
    """
    模拟教师机发起屏幕广播的完整流程（对应日志中的教师端操作）：
      1. start_push_stream() — 启动 FFmpeg gdigrab 捕获桌面，推流到本地 mediamtx
      2. start_broadcast()   — POST /lf/broadcast/start，服务端通知终端开始接收
      3. stop_broadcast()    — POST /lf/broadcast/stop，服务端通知终端停止
      4. stop_push_stream()  — 结束 FFmpeg 推流进程

    对应日志字段：
      outputUrl  = rtsp://{teacher_ip}:{rtsp_port}/{rtsp_path}
      服务端地址 = broadcast_server (e.g. https://192.168.3.20:6600)
    """

    def __init__(self, broadcast_server: str, teacher_ip: str,
                 rtsp_port: int = 18554, rtsp_path: str = "screen"):
        self.broadcast_server = broadcast_server   # https://192.168.3.20:6600
        self.teacher_ip       = teacher_ip         # 192.168.3.102
        self.rtsp_port        = rtsp_port
        self.rtsp_path        = rtsp_path
        # 推流目标（本地 mediamtx）
        self._push_url        = f"rtsp://127.0.0.1:{rtsp_port}/{rtsp_path}"
        # 终端拉流地址（通过网络访问教师机）
        self.output_url       = f"rtsp://{teacher_ip}:{rtsp_port}/{rtsp_path}"
        self._proc            = None
        self._lock            = threading.Lock()

    # ── 推流管理 ──────────────────────────────────────────
    def start_push_stream(self) -> bool:
        """启动 FFmpeg gdigrab 推流（对应日志"推流程序已运行"）"""
        cmd = [
            "ffmpeg",
            "-f",          "gdigrab",
            "-framerate",  "13",
            "-video_size", "1920x1080",
            "-draw_mouse", "1",
            "-i",          "desktop",
            "-pix_fmt",    "yuv420p",
            "-c:v",        "libx265",
            "-preset",     "fast",
            "-tune",       "zerolatency",
            "-b:v",        "1500k",
            "-maxrate",    "1500k",
            "-minrate",    "1500k",
            "-bufsize",    "3000k",
            "-g",          "40",
            "-keyint_min", "40",
            "-sc_threshold", "0",
            "-f",          "rtsp",
            "-rtsp_transport", "tcp",
            self._push_url,
        ]
        try:
            proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            with self._lock:
                self._proc = proc
            LOG.info(f"[广播控制] FFmpeg 推流已启动 PID={proc.pid} → {self._push_url}")
            return True
        except FileNotFoundError:
            LOG.error("[广播控制] ffmpeg 未找到，无法启动推流")
            return False
        except Exception as e:
            LOG.error(f"[广播控制] 推流启动失败: {e}")
            return False

    def stop_push_stream(self):
        with self._lock:
            proc, self._proc = self._proc, None
        if proc and proc.poll() is None:
            try:
                proc.terminate()
                proc.wait(timeout=5)
                LOG.info("[广播控制] FFmpeg 推流已停止")
            except Exception:
                proc.kill()

    # ── API 调用 ──────────────────────────────────────────
    def start_broadcast(self, terminal_ids: list) -> bool:
        """
        POST /lf/broadcast/start
        对应日志"发送屏幕广播启动请求"
        """
        url  = f"{self.broadcast_server}/lf/broadcast/start"
        body = {
            "terminal_ids":  terminal_ids,
            "rtspTransport": "tcp",
            "outputUrl":     self.output_url,
        }
        LOG.info(f"[广播控制] 发送 start_broadcast → {url} terminals={terminal_ids}")
        try:
            resp   = requests.post(url, json=body, timeout=10, verify=False)
            result = resp.json() if resp.content else {}
            LOG.info(f"[广播控制] start_broadcast 响应: {result}")
            return result.get("status_code") == 200
        except Exception as e:
            LOG.warning(f"[广播控制] start_broadcast 失败: {e}")
            return False

    def stop_broadcast(self, terminal_ids: list):
        """
        POST /lf/broadcast/stop
        对应日志"发送屏幕广播停止请求"
        """
        url  = f"{self.broadcast_server}/lf/broadcast/stop"
        body = {"terminal_ids": terminal_ids}
        LOG.info(f"[广播控制] 发送 stop_broadcast → {url} terminals={terminal_ids}")
        try:
            resp = requests.post(url, json=body, timeout=10, verify=False)
            LOG.info(f"[广播控制] stop_broadcast 响应: status={resp.status_code}")
        except Exception as e:
            LOG.warning(f"[广播控制] stop_broadcast 失败: {e}")


# ─────────────────────── 终端模拟器 ───────────────────────
class TerminalSimulator:
    """
    模拟一台 ICS 教育终端的完整生命周期：
      1. 首次上电 → 注册 (host/create)
      2. 获得 hostid → 每 15s 心跳 (host/heartbeat)
    """

    def __init__(self, index: int, mac: str = None, hostname: str = None,
                 host_type: str = "fatclient", os_type: str = "uos",
                 cpu_arch: str = "x86_64", shared_client: RmqRpcClient = None,
                 use_ffmpeg: bool = False, edu_server_info: dict = None):
        self.index          = index
        self.mac            = mac      or _gen_mac(index)
        self.hostname       = hostname or _gen_hostname(index)
        self.ip             = _gen_ip(index)
        self.host_type      = host_type
        self.os_type        = os_type
        self.cpu_arch       = cpu_arch
        self.hostid         = None
        self.domain_id      = ""
        self._running       = False
        self._client        = shared_client
        self._own_client    = shared_client is None
        self._use_ffmpeg    = use_ffmpeg
        self._edu_server    = edu_server_info

        self.consumer_tag = f"sim-{self.mac.replace('-', '').lower()}"

    def _make_msg(self, action: str, param: dict) -> dict:
        """
        消息体严格对齐服务端 message_base.py 解析格式。
        真实终端消息包含 operator/op_addr/corr_id/process_name/callback/msg_type。
        """
        return {
            "obj_name":     "host",
            "msg":          {"action": action, "param": param},
            "consumer_tag": self.consumer_tag,
            "operator":     None,
            "op_addr":      None,
            "corr_id":      None,
            "process_name": "terminalClient",
            "callback":     None,
            "msg_type":     "sync",
        }

    def register(self) -> bool:
        param = {
            "mac":       self.mac,
            "hostname":  self.hostname,
            "host_type": self.host_type,
            "os":        self.os_type,
            "cpu_arch":  self.cpu_arch,
            "net_type":  "1",           # 1 = 静态 IP
            "ip":        self.ip,
            "netmask":   SIM_NETMASK,
            "gateway":   SIM_GATEWAY,
            "dns":       SIM_DNS,
            "dns2":      SIM_DNS2,
            "version":   "v2.6.1-sim",
            "boot_mode": "uefi",
        }
        LOG.info(f"[{self.hostname}] 注册 MAC={self.mac}")
        try:
            resp = self._client.call(QUEUE_EXCUTE, self._make_msg("create", param), timeout=20)
        except TimeoutError as e:
            LOG.error(f"[{self.hostname}] 注册超时: {e}")
            return False

        header = resp.get("header", {})
        code   = header.get("code", -1)
        if code == 301:
            body  = resp.get("body", {})
            # create 响应 body 结构: {hosts: [{hostid, hostname, ip, ...}], server_mode: ...}
            hosts = body.get("hosts", [])
            host_info = hosts[0] if hosts else body
            self.hostid = host_info.get("hostid", body.get("hostid", ""))
            self._print_terminal_info(host_info)
            return True
        else:
            msg = header.get("desc", header.get("msg", ""))
            LOG.error(f"[{self.hostname}] 注册失败 code={code} msg={msg}")
            if code == 10001 or "exist" in msg.lower() or "已存在" in msg:
                LOG.info(f"[{self.hostname}] 终端已存在，查询已有 hostid")
                return self._query_existing()
            return False

    def _print_terminal_info(self, info: dict):
        """注册成功后打印终端关键信息"""
        LOG.info("=" * 55)
        LOG.info(f"  终端名称 : {info.get('hostname', self.hostname)}")
        LOG.info(f"  终端 ID  : {self.hostid}")
        LOG.info(f"  MAC 地址 : {info.get('mac', self.mac)}")
        LOG.info(f"  IP 地址  : {info.get('ip', info.get('current_ip', self.ip))}")
        LOG.info(f"  子网掩码 : {info.get('netmask', SIM_NETMASK)}")
        LOG.info(f"  网关     : {info.get('gateway', SIM_GATEWAY)}")
        LOG.info(f"  终端类型 : {info.get('host_type', self.host_type)}")
        LOG.info(f"  操作系统 : {info.get('os', self.os_type)}")
        LOG.info(f"  版本     : {info.get('Version', info.get('version', ''))}")
        LOG.info(f"  server_mode: {info.get('server_mode', '')}")
        LOG.info("=" * 55)

    def _query_existing(self) -> bool:
        try:
            resp = self._client.call(QUEUE_QUERY,
                                     self._make_msg("query", {"mac": self.mac}), timeout=10)
        except TimeoutError:
            return False
        hosts = resp.get("body", {}).get("hosts", [])
        if hosts:
            self.hostid = hosts[0].get("hostid", "")
            self._print_terminal_info(hosts[0])
            return True
        return False

    def send_heartbeat(self) -> bool:
        """发送一次心跳，返回 True 表示服务端确认收到。"""
        param = {
            "hostid":      self.hostid,
            "domain_id":   self.domain_id,
            "host_type":   self.host_type,
            "req_data":    ["hosts", "desktops", "servers"],
            "report_info": {
                "host_info": {
                    "cpu_usage":  round(random.uniform(5.0, 40.0), 1),
                    "mem_total":  4096,
                    "mem_free":   int(round(random.uniform(800, 2048))),
                    "disk_total": 32768,
                    "disk_free":  int(round(random.uniform(8000, 20000))),
                    "uptime":     int(time.time() % 86400),
                    "ip":         self.ip,
                    "version":    "v2.6.1-sim",
                },
                "desk_info": {},
            },
        }
        try:
            resp = self._client.call(QUEUE_EXCUTE, self._make_msg("heartbeat", param), timeout=15)
        except (TimeoutError, Exception) as e:
            LOG.warning(f"[{self.hostname}] 心跳失败: {type(e).__name__}: {e}")
            return False

        header = resp.get("header", {})
        body   = resp.get("body",   {})
        if header.get("code") == 301:
            servers  = body.get("servers", {})
            desktops = body.get("desktops", [])
            LOG.info(f"[{self.hostname}] 心跳 OK | server={servers.get('server_ip','')} "
                     f"desktops={len(desktops)}")
            return True
        else:
            LOG.warning(f"[{self.hostname}] 心跳异常 code={header.get('code')} "
                        f"desc={header.get('desc', header.get('msg', ''))}")
            return False

    def _connect(self, use_ssl: bool) -> bool:
        """建立 RMQ 连接，失败返回 False。"""
        try:
            if self._client:
                self._client.close()
            self._client = RmqRpcClient(use_ssl=use_ssl)
            LOG.info(f"[{self.hostname}] RMQ 已连接 ({self._client.mode})")
            return True
        except Exception as e:
            LOG.error(f"[{self.hostname}] RMQ 连接失败: {e}")
            return False

    def _idle_wait(self, seconds: float):
        """
        在等待期间持续调用 process_data_events，
        保持 pika TCP 连接心跳正常运转，避免服务端断开连接。
        """
        deadline = time.time() + seconds
        while self._running and time.time() < deadline:
            try:
                self._client._conn.process_data_events(time_limit=1)
            except Exception:
                break

    def run(self, use_ssl: bool = True):
        if self._own_client and not self._connect(use_ssl):
            return

        if not self.register() or not self.hostid:
            LOG.error(f"[{self.hostname}] 注册失败，退出")
            if self._own_client:
                self._client.close()
            return

        # 屏幕广播接收器（SR4 学生端）
        bcast_rx = ScreenBroadcastReceiver(
            name=self.hostname,
            use_ffmpeg=self._use_ffmpeg,
        )

        # 注册成功后启动 iDesktopAS 指令监听（独立线程）
        idas = IDesktopASListener(self.hostid, self.hostname, use_ssl,
                                  broadcast_receiver=bcast_rx)
        idas.start()

        # 注册 icsEdu 教育广播心跳（监听 UDP 65000，HTTP 上报截图/状态）
        edu_hb = IcsEduHeartbeat(
            terminal_id=self.hostid,
            name=self.hostname,
            ip=self.ip,
            mac=self.mac,
            broadcast_receiver=bcast_rx,
        )
        _edu_listener.register(edu_hb)
        _edu_listener.start()   # 单例，多次调用无副作用

        # 若指定了 --edu-server，跳过 UDP 等待，直接激活心跳
        if self._edu_server:
            edu_hb.on_broadcast(self._edu_server)

        self._running = True
        count = 0
        consecutive_failures = 0

        try:
            while self._running:
                count += 1
                ok = self.send_heartbeat()
                if ok:
                    consecutive_failures = 0
                else:
                    consecutive_failures += 1
                    # 连续失败 3 次，尝试重连
                    if consecutive_failures >= 3 and self._own_client:
                        LOG.warning(f"[{self.hostname}] 连续失败 {consecutive_failures} 次，重连中...")
                        if self._connect(use_ssl):
                            consecutive_failures = 0
                        else:
                            time.sleep(5)
                            continue

                # 等待下次心跳，期间保持 pika 连接活跃
                self._idle_wait(HEARTBEAT_INTERVAL)
        except KeyboardInterrupt:
            pass
        finally:
            self._running = False
            bcast_rx.stop()
            idas.stop()
            edu_hb.stop()
            _edu_listener.unregister(edu_hb)
            if self._own_client:
                self._client.close()
            LOG.info(f"[{self.hostname}] 停止，共 {count} 次心跳")

    def stop(self):
        self._running = False


# ─────────────────────── 批量创建终端 ───────────────────────
def launch_terminals(count: int, start_index: int = 1, use_ssl: bool = True,
                     use_ffmpeg: bool = False, edu_server_info: dict = None):
    """启动 count 台终端（多线程），index 从 start_index 开始"""
    terminals = []
    threads   = []

    for i in range(start_index, start_index + count):
        t = TerminalSimulator(index=i, use_ffmpeg=use_ffmpeg,
                              edu_server_info=edu_server_info)
        terminals.append(t)
        thd = threading.Thread(
            target=t.run,
            kwargs={"use_ssl": use_ssl},
            name=f"terminal-{i}",
            daemon=True,
        )
        threads.append(thd)

    LOG.info(f"启动 {count} 台虚拟终端 (index {start_index}~{start_index+count-1})...")
    for thd in threads:
        thd.start()
        time.sleep(0.3)   # 错开启动，避免同时注册冲突

    return terminals, threads


# ─────────────────────── 交互主循环 ───────────────────────
def interactive_loop(use_ssl: bool = True):
    """
    交互模式：
      - 启动后提示创建几台虚拟终端
      - 输入数字后立即创建并保持心跳
      - 可多次输入追加更多终端
      - 输入 q 退出
    """
    all_terminals = []
    all_threads   = []
    next_index    = 1

    print()
    print("=" * 55)
    print("  ICS 终端注册与心跳模拟器")
    print(f"  RabbitMQ: {RMQ_HOST}  {'SSL:' + str(RMQ_PORT_SSL) if use_ssl else '非SSL:' + str(RMQ_PORT_PLAIN)}")
    print("=" * 55)

    while True:
        try:
            raw = input("\n请输入要创建的虚拟终端数量（q 退出）: ").strip()
        except (EOFError, KeyboardInterrupt):
            break

        if raw.lower() == "q":
            break

        if not raw.isdigit() or int(raw) <= 0:
            print("  请输入正整数")
            continue

        count = int(raw)
        terminals, threads = launch_terminals(count, start_index=next_index, use_ssl=use_ssl)
        all_terminals.extend(terminals)
        all_threads.extend(threads)
        next_index += count
        print(f"  已启动 {count} 台终端（当前共 {len(all_terminals)} 台运行中）")

    # 退出时停止所有终端
    print("\n正在停止所有终端...")
    for t in all_terminals:
        t.stop()
    for thd in all_threads:
        thd.join(timeout=3)
    print(f"已停止全部 {len(all_terminals)} 台终端")


# ─────────────────────── 入口 ───────────────────────
if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="ICS 终端注册与心跳模拟器")
    parser.add_argument("--host",       default=RMQ_HOST,   help="RabbitMQ 服务器 IP")
    parser.add_argument("--no-ssl",     action="store_true", help="禁用 SSL，使用非加密端口 5672")
    parser.add_argument("--mac",        default=None,        help="单终端 MAC（不指定则随机生成）")
    parser.add_argument("--hostname",   default=None,        help="单终端主机名（不指定则随机生成）")
    parser.add_argument("--count",      type=int, default=0, help="直接启动 N 台终端（跳过交互提示）")
    parser.add_argument("--use-ffmpeg", action="store_true", help="启动 ffmpeg 子进程真实接收 RTSP 广播流")
    # 教师端广播自动化参数
    parser.add_argument("--auto-broadcast",  action="store_true",
                        help="自动启动推流并调用 API 发起广播，无需手动 cmd 推流")
    parser.add_argument("--broadcast-server", default="https://192.168.3.20:6600",
                        help="教育服务器地址 (default: https://192.168.3.20:6600)")
    parser.add_argument("--teacher-ip",  default=None,
                        help="教师机 IP（用于 outputUrl），默认自动获取本机 IP")
    parser.add_argument("--rtsp-port",   type=int, default=18554,
                        help="mediamtx RTSP 端口 (default: 18554)")
    parser.add_argument("--broadcast-delay", type=int, default=5,
                        help="推流启动后等待 N 秒再调用 API (default: 5)")
    parser.add_argument("--edu-server", default=None,
                        help="直接指定 icsEdu 服务器地址，格式 IP:PORT（跳过 UDP 广播等待），例如 192.168.3.102:3001")
    args = parser.parse_args()

    # 更新全局配置
    RMQ_HOST = args.host

    use_ssl    = not args.no_ssl
    use_ffmpeg = args.use_ffmpeg

    # 解析 --edu-server 参数
    edu_server_info = None
    if args.edu_server:
        try:
            edu_host, edu_port = args.edu_server.rsplit(":", 1)
            edu_server_info = {"ip": edu_host, "httpPort": int(edu_port), "interval": 3}
            LOG.info(f"[icsEdu] 使用指定服务器: {edu_host}:{edu_port}（跳过 UDP 广播等待）")
        except ValueError:
            LOG.error(f"[icsEdu] --edu-server 格式错误，应为 IP:PORT，例如 192.168.3.102:3001")
            edu_server_info = None

    # 自动下载证书
    cert_ok = ensure_certs()
    if not cert_ok:
        use_ssl = False

    if args.count > 0:
        # 非交互模式：直接启动指定数量
        if args.mac or args.hostname:
            t = TerminalSimulator(index=1, mac=args.mac, hostname=args.hostname,
                                  use_ffmpeg=use_ffmpeg, edu_server_info=edu_server_info)
            t.run(use_ssl=use_ssl)
        else:
            terminals, threads = launch_terminals(args.count, use_ssl=use_ssl,
                                                  use_ffmpeg=use_ffmpeg,
                                                  edu_server_info=edu_server_info)

            # ── 自动广播模式 ──────────────────────────────────
            bcast_ctrl = None
            if args.auto_broadcast:
                # 获取教师机 IP
                teacher_ip = args.teacher_ip
                if not teacher_ip:
                    try:
                        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
                        s.connect(("8.8.8.8", 80))
                        teacher_ip = s.getsockname()[0]
                        s.close()
                    except Exception:
                        teacher_ip = "127.0.0.1"
                LOG.info(f"[广播控制] 教师机 IP: {teacher_ip}")

                bcast_ctrl = BroadcastController(
                    broadcast_server=args.broadcast_server,
                    teacher_ip=teacher_ip,
                    rtsp_port=args.rtsp_port,
                )

                # 启动推流（Linux 上 gdigrab 不可用会失败，但不影响后续 API 调用）
                push_ok = bcast_ctrl.start_push_stream()
                if not push_ok:
                    LOG.warning("[广播控制] 推流启动失败（可能不在 Windows 或无 ffmpeg），"
                                "仍继续调用 API 通知终端（需确保教师机推流已在运行）")

                # 等待终端注册完成 + 推流稳定
                LOG.info(f"[广播控制] 等待 {args.broadcast_delay}s 后发起广播...")
                time.sleep(args.broadcast_delay)

                # 收集已注册的 hostid
                registered_ids = [t.hostid for t in terminals if t.hostid]
                if registered_ids:
                    bcast_ctrl.start_broadcast(registered_ids)
                else:
                    LOG.warning("[广播控制] 无已注册终端，跳过 start_broadcast")

            try:
                while True:
                    time.sleep(1)
            except KeyboardInterrupt:
                # 停止广播
                if bcast_ctrl:
                    registered_ids = [t.hostid for t in terminals if t.hostid]
                    if registered_ids:
                        bcast_ctrl.stop_broadcast(registered_ids)
                    bcast_ctrl.stop_push_stream()

                for t in terminals:
                    t.stop()
                for thd in threads:
                    thd.join(timeout=3)
    else:
        # 交互模式
        interactive_loop(use_ssl=use_ssl)