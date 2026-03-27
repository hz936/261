 terminal_simulator.py 已完整创建。可以直接运行验证：                                                                                                                                                
                                                 
  cd F:\261\terminial_261                                                                                                                                                                             
                                                                                                                                                                                                        # 单终端模拟（需先安装 pika）                                                                                                                                                                       
  pip install pika                                                                                                                                                                                    
                                                                                                                                                                                                    
  # 运行单台终端
  python terminal_simulator.py --mac "AA:BB:CC:11:22:33" --hostname "SIM-TERMINAL-001"

  # 或运行多台并发
  python terminal_simulator.py --multi 3

  脚本完整实现了以下流程：

  ┌────────────┬──────────────┬───────────┬──────────────────────────────────────────────────┐
  │    步骤    │     队列     │  Action   │                       说明                       │
  ├────────────┼──────────────┼───────────┼──────────────────────────────────────────────────┤
  │ 注册       │ host__excute │ create    │ 发送 mac/hostname/host_type/os/arch，获取 hostid │
  ├────────────┼──────────────┼───────────┼──────────────────────────────────────────────────┤
  │ 已存在处理 │ host__query  │ query     │ 若主机名冲突自动查询已有 hostid                  │
  ├────────────┼──────────────┼───────────┼──────────────────────────────────────────────────┤
  │ 心跳循环   │ host__excute │ heartbeat │ 每 15 秒发一次，携带 cpu/mem/disk 状态           │
  └────────────┴──────────────┴───────────┴──────────────────────────────────────────────────┘

  消息格式（与服务端 ObjRegister.on_request() 完全匹配）：
  {
    "obj_name": "host",
    "msg": {"action": "create", "param": {...}},
    "consumer_tag": "terminal-aabbcc112233",
    "operator": ""
  }

  服务端验证方法：
  # SSH 到服务器查看是否出现新终端记录
  ssh root@192.168.3.12
  docker exec icsServer redis-cli keys "TERMINAL:ONLINE:*"
  # 或查数据库
  docker exec icsServer mysql -u icsuser -p123456 iSingle_data -e "SELECT hostname,status,heartbeat_time FROM tbl_host ORDER BY create_time DESC LIMIT 5"


使用方式：                       

  cd F:\261\terminial_261                                                                                                                                                                               pip install pika paramiko
                                                                                                                                                                                                      
  # 交互模式（推荐）                                                                                                                                                                                  
  python terminal_simulator.py

  # 直接启动 5 台（非交互）
  python terminal_simulator.py --count 5

  # 指定服务器地址
  python terminal_simulator.py --host 192.168.3.12

  # 强制非 SSL（调试用）
  python terminal_simulator.py --no-ssl

  运行流程：
  1. 启动时自动 SSH 到 RMQ_HOST，把容器内 3 个证书下载到 certs/ 目录（只在首次或证书缺失时下载）
  2. 用 SSL（port 8679）连接 RabbitMQ
  3. 交互提示：
  请输入要创建的虚拟终端数量（q 退出）: 3
  3. 输入 3 → 立即创建 ICS-SIM-001 ICS-SIM-002 ICS-SIM-003，MAC 格式 52-54-00-AB-00-01
  4. 可多次输入追加更多终端，输入 q 停止所有终端并退出



整体架构梳理：                                                                                                                                                                                      
                                                                                                                                                                                                        终端模拟器                                                                                                                                                                                          
  ├── icsDeskServer 通信（已有）                                                                                                                                                                      
  │   └── RMQ host__excute 队列                                                                                                                                                                     
  │       ├── host/create   → 注册                                                                                                                                                                    
  │       └── host/heartbeat → 每15s心跳
  │
  └── iDesktopAS 通信（新增）
      └── istream_desktop exchange (topic)
          └── rpc-worker-queue-{hostid}
              routing_key: istream.service.{hostid}
              ↓ 接收服务端推送（独立线程）
              ├── remote_msg           → 打印消息通知
              ├── sync_file            → 打印文件下发列表
              ├── remote_computer_name → 打印主机名同步
              ├── remote_reboot        → 打印重启命令
              └── remote_poweroff      → 打印关机命令

  运行后会看到两类日志：
  - [心跳 OK] — icsDeskServer 心跳正常
  - [iDesktopAS→ICS-SIM-001] func=remote_msg — 管理员从 Web 控制台发的任何教育/控制指令实时打印出来

 icsEdu 协议分析 & 实现总结：
                                                                                                                                                                                                      
  协议流程：                                                                                                                                                                                          
  教育服务器 ──UDP广播──▶ 终端 UDP:65000
    {"ip": "x.x.x.x", "httpPort": 8080, "interval": 3, "name": "..."}

  终端 ──HTTP POST──▶ http://{ip}:{httpPort}/api/terminal/heartbeat
    {"terminal_id": hostid, "name": hostname, "ip": ..., "mac": ...,
     "screenshot": "data:image/jpeg;base64,...",
     "BroadcastStatus": "off",  ← gst-launch-1.0 是否在运行
     "timestamp": "2026-03-11 ..."}

  服务器响应可含 {"thumbnailRefreshInterval": N} 动态调整截图频率

  注意事项：
  - 原始 icsEdu 只在 thinclient 模式下启动，我们的模拟器忽略此限制，只要注册成功就激活
  - 多个模拟终端共享一个 IcsEduBroadcastListener（单例），避免重复绑定 UDP 65000
  - 截图用固定 dummy JPEG base64，BroadcastStatus 固定返回 "off"
  - 收到 UDP 广播后自动启动 HTTP 心跳；interval 变化时自动重启心跳线程
  - 终端退出时自动 unregister 并停止心跳



执行：python terminal_simulator.py --count 3 --edu-server 192.168.3.102:3001
    备注：conut 个数
         edu-server icsEdu 服务器地址
