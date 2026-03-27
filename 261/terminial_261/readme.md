现在整理完整分析报告：

  ---                                                                                                                                                                                                   终端注册与心跳机制完整分析
                                                                                                                                                                                                      
  一、系统架构概览                                                                                                                                                                                    

  ┌──────────────┬───────────────────────────────────────────────────────────┐
  │     组件     │                           说明                            │
  ├──────────────┼───────────────────────────────────────────────────────────┤
  │ 服务器       │ 192.168.3.12，Docker 容器 icsServer                       │
  ├──────────────┼───────────────────────────────────────────────────────────┤
  │ 核心服务     │ icsDeskServer (Python3)，负责终端注册、心跳、桌面管理     │
  ├──────────────┼───────────────────────────────────────────────────────────┤
  │ 消息队列     │ RabbitMQ (rabbitmq 容器)，SSL 端口 8679，非 SSL 端口 5672 │
  ├──────────────┼───────────────────────────────────────────────────────────┤
  │ 数据库       │ MariaDB，库 iSingle_data，用户 icsuser/123456             │
  ├──────────────┼───────────────────────────────────────────────────────────┤
  │ Redis        │ 心跳状态实时存储                                          │
  ├──────────────┼───────────────────────────────────────────────────────────┤
  │ 当前在线终端 │ 2 台：Huange(UOS/ARM)、RK3288001(UOS)                     │
  └──────────────┴───────────────────────────────────────────────────────────┘

  ---
  二、RabbitMQ 消息框架（ObjRegister）

  /usr/lib/python3/dist-packages/ics/framework/register.py 是整套消息系统的核心：

  终端 ──发消息──▶ RMQ 队列 ──▶ ObjRegister.on_request()
                                      │
                                      ▼
                               ExcRegFunc(obj_name, action, param)
                                      │
                                      ▼
                               具体处理类的方法 (e.g. host.create)

  队列命名规则：
  - {obj_name}__query — 查询请求（15个消费线程）
  - {obj_name}__excute — 执行请求（15个消费线程）

  消息体格式：
  {
    "obj_name": "host",
    "msg": {
      "action": "create",
      "param": { /* 具体参数 */ }
    },
    "consumer_tag": "...",
    "operator": ""
  }

  RMQ 连接参数：
  - 非 SSL：amqp://admin:123456@192.168.3.12:5672/
  - SSL：端口 8679，证书路径 /etc/rabbitmq/ssl/，账号 admin/rmqadmin1qaz2wsx

  ---
  三、终端注册流程

  终端上电
    │
    ▼
  终端客户端程序 → 发送 RMQ 消息
    Queue: host__excute
    Action: create
    Params: {
      mac, hostname, host_type("fatclient"/"thinclient"),
      os, cpu_arch, version, net_type, ...
    }
    │
    ▼
  服务器 icsDeskServer → host.create()
    1. 校验 License（剩余天数、终端数量上限）
    2. 检查主机名唯一性
    3. 生成 hostid（UUID，基于MAC）
    4. 写入数据库 tbl_host
    5. 创建网卡记录
    6. 设置 Redis 在线状态
    7. 返回终端配置信息（server_mode、policy等）
    │
    ▼
  终端收到响应（hostid、服务器配置）

  数据库记录（tbl_host）：
  hostid      = f59b0314-1b7f-11f1-a78e-90e2fcb7c281  (UUID)
  hostname    = Huange
  status      = complete
  host_type   = fatclient
  os          = uos
  create_time = 2026-03-09 14:19:42
  heartbeat_time = 2026-03-09 14:19:42

  ---
  四、心跳发送与检测机制

  4.1 配置参数（icsServer.config）

  {
    "host_heartbeat_interval_sec": 15,   // 终端发心跳间隔
    "host_heartbeat_timeout_sec":  30    // 服务器判定超时阈值
  }

  4.2 终端→服务器（每15秒）

  终端 → RMQ 队列: host__excute
    Action: heartbeat
    Params: {
      hostid: "f59b0314-...",
      domain_id: "",
      host_type: "fatclient",
      report_info: {
        host_info: { /* CPU/内存/磁盘状态 */ },
        desk_info: { /* 桌面使用信息 */ }
      },
      req_data: ["hosts", "desktops", "servers"]  // 按需请求数据
    }

  4.3 服务器处理（host.heartbeat()）

  def heartbeat(self, hostid, domain_id, host_type, report_info, req_data):
      current_time = time.time()

      # 1. 更新 Redis 在线状态（TTL = 90s = timeout * 3）
      redis_db.set(
          f"TERMINAL:ONLINE:{hostid}",
          json.dumps({"status": "online", "timeout": current_time, "domain_id": domain_id}),
          ex=90
      )

      # 2. 更新终端上报信息（host_info, desk_info）
      if report_info:
          self.update_hosts.append(host_info)  # 异步写库

      # 3. 返回服务器配置给终端（按 req_data 按需返回）
      return get_serverinfo(hostid, req_data)
      # 返回内容包括：hosts信息、desktops列表、servers地址、policys、usbdevs

  Redis 实时数据（当前状态）：
  Key: TERMINAL:ONLINE:f59b0314-1b7f-11f1-a78e-90e2fcb7c281
  Val: {"status": "online", "timeout": 1773046559.98, "domain_id": ""}
  TTL: 84s（剩余）

  Key: TERMINAL:ONLINE:110721de-1b80-11f1-95b5-5ec88c6413c9
  Val: {"status": "online", "timeout": 1773046564.72, "domain_id": ""}
  TTL: 89s（剩余）

  4.4 服务器超时检测（heartbeat_monitor 后台线程）

  def heartbeat_monitor(self, interval=15, timeout=30):
      while True:
          for hostid, heart_status in online_terminals:
              if heart_status["status"] == "online":
                  # 超过30秒没收到心跳 → 标记离线
                  if now_time - heart_status["timeout"] >= timeout:
                      db_change_offline_status(hostid, domain_id)
                      host_offline([hostid])

          time.sleep(interval)  # 每15秒检查一次

  ---
  五、VDI 桌面终端通信（额外）

  除了注册/心跳外，终端连接桌面时通过独立的 istream_desktop topic exchange 通信：

  Exchange: istream_desktop (topic, durable)
    ├── rpc-worker-queue-{vmid}         ← 服务器 → 终端（下行）
    │     routing_key: 无固定规则
    └── rpc-client-queue-imaintain-service ← imaintain服务接收
          routing_key: istream.rpc.client.imaintain-service

  发送给终端的消息示例（日志实测）：
  {"func": "remote_msg", "params": {"message": "xxx"}}
  {"func": "sync_file", "params": [{"url": "...", "name": "file.txt", ...}]}
  {"func": "remote_computer_name", "params": {"message": "xs_kylin"}}

  ---
  六、在线/离线历史记录

  数据库 tbl_host_online_statics 记录完整上下线历史：
  终端 RK3288001: online @ 14:20:40, offline @ 14:20:31 (上线后又离线过)
  终端 Huange:    online @ 14:20:00, offline @ 14:19:46 (初次注册后短暂离线再上线)

  如需进一步分析终端侧的客户端代码（如 ARM 终端上的心跳发送逻辑），可以尝试连接终端设备查看 /etc/ics/clientConfig.cfg 和客户端程序。

✻ Worked for 35m 54s

● Background command "python << 'PYEOF'
import paramiko, base64
                                                                                                                                                                                                      def run(c, cmd, timeout=120):
    _, out, err = c.exec_command(cmd, timeout=timeout)                                                                                                                                                
    o = out.read().decode('utf-8', errors='replace')                                                                                                                                                  
    e = err.read().decode('utf-8', errors='replace')
    return o if o else ('[ERR] ' + e)

c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect('192.168.3.12', username='root', password='123456', timeout=10)

# 反编译 host.pyc - 终端注册/心跳的核心处理
print('=== host.pyc ===')
print(run(c, 'docker exec icsServer uncompyle6 /usr/lib/python3/dist-packages/ics/icsDeskServer/host.pyc 2>&1 | grep -A 50 "def.*heartbeat\|def.*register\|def.*online\|def.*offline" | head -200'))  

# 直接搜 heartbeat 方法
print('=== 搜索 heartbeat 方法 ===')
print(run(c, 'docker exec icsServer uncompyle6 /usr/lib/python3/dist-packages/ics/icsDeskServer/host.pyc 2>&1 | grep -n "heartbeat\|register\|online\|offline" | head -30'))

c.close()
PYEOF
" failed with exit code 1

● Background command "python << 'PYEOF'
import paramiko, base64

def run(c, cmd, timeout=120):
    _, out, err = c.exec_command(cmd, timeout=timeout)
    o = out.read().decode('utf-8', errors='replace')
    e = err.read().decode('utf-8', errors='replace')
    return o if o else ('[ERR] ' + e)

c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect('192.168.3.12', username='root', password='123456', timeout=10)

# 并行：反编译 host.pyc 并搜索心跳/注册方法
print('=== host.pyc heartbeat/register 方法 ===')
print(run(c, 'docker exec icsServer bash -c "uncompyle6 /usr/lib/python3/dist-packages/ics/icsDeskServer/host.pyc 2>&1 | grep -n \'def \'" | head -50'))

# 同时查询数据库中的终端心跳数据
script = (
    "import pymysql\n"
    "conn = pymysql.connect(host='127.0.0.1', port=3306, user='icsuser', password='123456', database='iSingle_data', charset='utf8', cursorclass=pymysql.cursors.DictCursor)\n"
    "cur = conn.cursor()\n"
    "print('=== tbl_host 所有终端 ===')\n"
    "cur.execute('SELECT hostid,hostname,status,ip,host_type,heartbeat_time,create_time,os,Version FROM tbl_host ORDER BY create_time DESC LIMIT 5')\n"
    "for r in cur.fetchall(): print(r)\n"
    "print('=== tbl_host_online_history 最近在线记录 ===')\n"
    "cur.execute('DESCRIBE tbl_host_online_history')\n"
    "for r in cur.fetchall(): print(r)\n"
    "print('=== tbl_host_online_statics ===')\n"
    "cur.execute('DESCRIBE tbl_host_online_statics')\n"
    "for r in cur.fetchall(): print(r)\n"
    "conn.close()\n"
)
encoded = base64.b64encode(script.encode()).decode()
run(c, f"echo '{encoded}' | base64 -d > /tmp/s.py && docker cp /tmp/s.py icsServer:/tmp/s.py")
print(run(c, "docker exec icsServer python3 /tmp/s.py 2>&1"))

c.close()
PYEOF
" failed with exit code 1

● Background command "python << 'PYEOF'
import paramiko, base64

def run(c, cmd, timeout=120):
    _, out, err = c.exec_command(cmd, timeout=timeout)
    o = out.read().decode('utf-8', errors='replace')
    e = err.read().decode('utf-8', errors='replace')
    return o if o else ('[ERR] ' + e)

c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect('192.168.3.12', username='root', password='123456', timeout=10)

# 在服务器上直接保存反编译结果，然后 grep
print('=== 保存 host.pyc 反编译结果 ===')
print(run(c, 'docker exec icsServer bash -c "uncompyle6 /usr/lib/python3/dist-packages/ics/icsDeskServer/host.pyc > /tmp/host_decompile.py 2>&1; echo done"'))

print('=== 搜索 heartbeat/register 相关方法 ===')
print(run(c, 'docker exec icsServer grep -n "def.*heartbeat\|def.*register\|def.*online\|def.*offline\|def.*host_heartbeat\|def.*host_register" /tmp/host_decompile.py 2>&1 | head -30'))

c.close()
PYEOF
" failed with exit code 1

● Background command "python << 'PYEOF'
import paramiko, time

c = paramiko.SSHClient()
c.set_missing_host_key_policy(paramiko.AutoAddPolicy())
c.connect('192.168.3.12', username='root', password='123456', timeout=10)

# 先提交后台任务
transport = c.get_transport()
chan = transport.open_session()
chan.exec_command('docker exec icsServer bash -c "uncompyle6 /usr/lib/python3/dist-packages/ics/icsDeskServer/host.pyc > /tmp/host_decompile.py 2>&1; echo DONE_MARKER" ')

# 等结果
output = ''
while True:
    if chan.recv_ready():
        output += chan.recv(4096).decode('utf-8', errors='replace')
        if 'DONE_MARKER' in output:
            break
    if chan.exit_status_ready():
        break
    time.sleep(2)
print('done:', output[:100])
c.close()
PYEOF
" completed (exit code 0)

● 后台任务通知已收到，这些任务的结果之前已经用于分析（bxjs9h8jt 成功完成了 host.pyc 反编译）。分析报告已在上面输出完整。

  如果你有进一步的问题，比如：                                                                                                                                                                          - 终端侧客户端代码（需连接到终端设备）
  - 特定终端的心跳数据追踪                                                                                                                                                                            
  - RMQ 消息的实际抓包分析                                                                                                                                                                            
  - 某个具体流程的更深层细节
