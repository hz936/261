 计划：OpenStack + Ceph 虚拟机容量与性能测试工具                                                                                                                                                      
                                                        
 Context

 用户需要在独立 Ubuntu 机器上，针对多套 OpenStack + Ceph 环境进行：
 1. 批量创建 Nova Win10 虚拟机，验证最大可创建数量
 2. 测量 Win10 从开机到可用（RDP 3389 可连接）的时间
 3. 采集资源指标，分析瓶颈所在

 独立 Ubuntu 作为控制端，好处是可以切换不同环境的 openrc 文件，同时测试多套系统。

 ---
 目录结构

 部署在 Ubuntu 上：

 ~/openstack-bench/
 ├── config/
 │   ├── env-prod.ini        # 生产环境配置
 │   └── env-test.ini        # 测试环境配置
 ├── openrc/
 │   ├── prod-openrc.sh      # 各套环境的 openrc 文件
 │   └── test-openrc.sh
 ├── vm_capacity_test.py     # 脚本1：批量创建 VM，验证最大数量
 ├── boot_timer.py           # 脚本2：测量 Win10 启动到 RDP 可用时间
 ├── ceph_monitor.py         # 脚本3：SSH 到 Ceph 节点采集指标
 ├── report.py               # 脚本4：汇总分析，输出 Markdown 报告
 ├── lib/
 │   ├── cli.py              # openstack CLI 封装，subprocess + openrc 加载
 │   ├── ssh.py              # paramiko SSH 封装，执行远程命令
 │   └── writer.py           # 线程安全 CSV 写入
 └── results/                # 运行时自动创建
     ├── capacity_YYYYMMDD_HHMMSS.csv
     ├── boot_times_YYYYMMDD_HHMMSS.csv
     ├── ceph_metrics_YYYYMMDD_HHMMSS.csv
     └── report_YYYYMMDD_HHMMSS.md

 ---
 Ubuntu 依赖安装

 pip install python-openstackclient paramiko
 # ceph 命令通过 SSH 远程执行，无需本地安装

 ---
 各脚本职责

 lib/cli.py — OpenStack CLI 封装

 - load_openrc(path): 解析 openrc.sh 文件，返回 OS_* 环境变量字典
 - run_os(args, env): 调用 openstack 命令，传入 env，返回 stdout/stderr/code
 - parse_json(stdout): 解析 --format json 输出

 lib/ssh.py — SSH 远程执行

 - SSHClient(host, user, password_or_key): 封装 paramiko
 - exec(cmd): 执行命令，返回 stdout
 - 用途：连接 Ceph Monitor 节点执行 ceph -s、ceph osd perf 等只读命令

 vm_capacity_test.py — 容量测试

 配置项（来自 config/env-xxx.ini）：
 [env]
 openrc = openrc/prod-openrc.sh

 [test]
 vm_prefix = bench-win10
 vm_count = 50           # 最多尝试创建数量
 flavor = m1.medium
 image = Windows10
 network = test-net
 batch_size = 5          # 每批并发创建数
 batch_delay = 15        # 批次间等待秒数
 create_timeout = 300    # 单 VM 等待 ACTIVE 超时秒
 stop_on_failures = 3    # 连续失败多少次停止

 执行流程：
 1. pre_check(): 查询 hypervisor 剩余 vCPU/RAM，查询 Ceph pool 剩余空间，计算理论最大值
 2. 按批次调用 openstack server create --no-wait，收集 VM ID
 3. 轮询 openstack server show 等待状态变为 ACTIVE 或 ERROR
 4. 记录每个 VM：创建时间 T1、ACTIVE 时间 T2、是否失败
 5. 连续失败超过阈值则停止
 6. 写入 capacity_YYYYMMDD.csv

 输出 CSV 字段：
 vm_name, vm_id, batch_id, t_create, t_active, t_error, status, scheduling_delay_s, provisioning_delay_s

 ---
 boot_timer.py — Win10 启动计时

 执行流程：
 1. 读取 capacity_YYYYMMDD.csv，过滤 status=ACTIVE 的 VM
 2. 获取每个 VM 的 IP（openstack server show）
 3. 并发（ThreadPoolExecutor，默认 10 线程）对每个 VM：
   - 轮询 ICMP ping → 记录 t_ping
   - 轮询 TCP 3389 socket connect → 记录 t_rdp（判断"可用"的标准）
   - 超时时间：300 秒
 4. 计算：
   - ping_delay_s = t_ping - t_active（网络就绪时间）
   - rdp_delay_s = t_rdp - t_active（Windows 桌面就绪时间）
   - total_s = t_rdp - t_create（全流程时间）

 输出 CSV 字段：
 vm_id, vm_name, ip, t_active, t_ping, t_rdp, ping_delay_s, rdp_delay_s, total_s

 ---
 ceph_monitor.py — Ceph 指标采集（并行运行）

 - SSH 到 Ceph Monitor 节点
 - 每 10 秒采集一次：
   - ceph -s --format json → 集群健康、PG 状态
   - ceph df --format json → 存储池用量
   - ceph osd perf → 各 OSD commit/apply 延迟
 - 写入 ceph_metrics_YYYYMMDD.csv

 与容量测试并行运行方式：
 python3 ceph_monitor.py --env config/env-prod.ini &
 CEPH_PID=$!
 python3 vm_capacity_test.py --env config/env-prod.ini
 python3 boot_timer.py --env config/env-prod.ini
 kill $CEPH_PID

 ---
 report.py — 瓶颈分析报告

 读取三个 CSV，生成 Markdown 报告，包含：

 1. 环境概览：hypervisor 数量、总 vCPU/RAM、Ceph 集群容量
 2. 容量测试结果：成功创建数、失败点、理论最大值 vs 实际最大值
 3. 启动时间统计：min/mean/p95/p99 的 total_s 和 rdp_delay_s
 4. 瓶颈诊断（规则引擎）：

 ┌───────────────┬───────────────────────────────────┬─────────────────────┐
 │    检测项     │             触发条件              │        结论         │
 ├───────────────┼───────────────────────────────────┼─────────────────────┤
 │ CPU 等待高    │ cpu_wa > 30% 持续 3 次采样        │ 磁盘 I/O 是瓶颈     │
 ├───────────────┼───────────────────────────────────┼─────────────────────┤
 │ 内存耗尽      │ mem_free < 2GB                    │ 计算节点内存不足    │
 ├───────────────┼───────────────────────────────────┼─────────────────────┤
 │ Ceph 写延迟高 │ apply_latency > 100ms             │ Ceph OSD 性能瓶颈   │
 ├───────────────┼───────────────────────────────────┼─────────────────────┤
 │ Ceph 容量紧张 │ pool_used > 80%                   │ 存储容量不足        │
 ├───────────────┼───────────────────────────────────┼─────────────────────┤
 │ 调度延迟增大  │ scheduling_delay_s 随批次线性增大 │ Nova Scheduler 压力 │
 ├───────────────┼───────────────────────────────────┼─────────────────────┤
 │ 创建失败集中  │ 失败 VM 对应时刻 Ceph 延迟飙升    │ 存储与创建失败相关  │
 └───────────────┴───────────────────────────────────┴─────────────────────┘

 ---
 完整调用示例

 # 针对一套环境
 python3 ceph_monitor.py --env config/env-prod.ini &
 CPID=$!
 python3 vm_capacity_test.py --env config/env-prod.ini
 python3 boot_timer.py --env config/env-prod.ini
 kill $CPID
 python3 report.py --results-dir results/ --env prod

 # 切换到另一套环境
 python3 vm_capacity_test.py --env config/env-test.ini

 ---
 关键文件

 - ~/openstack-bench/lib/cli.py — openrc 加载 + openstack 命令封装（新建）
 - ~/openstack-bench/lib/ssh.py — paramiko SSH 封装（新建）
 - ~/openstack-bench/vm_capacity_test.py — 容量测试主脚本（新建）
 - ~/openstack-bench/boot_timer.py — RDP 启动计时（新建）
 - ~/openstack-bench/ceph_monitor.py — Ceph 指标采集（新建）
 - ~/openstack-bench/report.py — 报告生成（新建）

 验证方式

 1. 先用 --vm-count 3 小批量测试脚本流程是否正常
 2. 确认 capacity_YYYYMMDD.csv 有正确的时间戳和状态
 3. 确认 boot_times_YYYYMMDD.csv 有 t_rdp 时间记录
 4. 确认 ceph_metrics_YYYYMMDD.csv 有持续采样数据
 5. 运行 report.py 生成报告，检查瓶颈诊断逻辑是否触发



 完成。现在用法非常简洁：                                
                                                                                          
  # 直接传地址和密码，无需任何配置文件
  bash run.sh --host 192.168.3.20 --user root --password '1qaz@WSX'                                                                                                                                      
  # 限制创建数量（先小规模验证）                                                                                                                                                                      
  bash run.sh --host 192.168.3.20 --user root --password '1qaz@WSX' --vm-count 5

  # 单独跑各脚本
  python3 vm_capacity_test.py --host 192.168.3.20 --user root --password '1qaz@WSX' --vm-count 5
  python3 ceph_monitor.py --host 192.168.3.20 --user root --password '1qaz@WSX' &
  python3 boot_timer.py --host 192.168.3.20 --user root --password '1qaz@WSX' --capacity-csv results/capacity_*.csv

  脚本自动做的事：
  1. SSH 进 192.168.3.20
  2. 自动找到 /opt/cloud-installer_amd64/kolla/admin-openrc.sh
  3. 解析里面的 OS_AUTH_URL/OS_USERNAME/OS_PASSWORD 等
  4. 自动发现 ceph-mon 容器名（docker ps | grep ceph-mon）
  5. 自动发现 compute 节点列表（openstack hypervisor list）


 现在可以用的参数：

  # 基础用法（openrc 在 node21）
  bash run.sh \
    --host 192.168.3.20 \
    --user root \
    --password '1qaz@WSX' \
    --openrc 192.168.3.21:/opt/cloud-installer_amd64/kolla/admin-openrc.sh \
    --vm-count 3

  # 指定镜像和规格
  bash run.sh ... --image WIN10_T_new --flavor F4x4 --vm-count 3

  # 测完自动删除
  bash run.sh ... --vm-count 3 --auto-cleanup

  # 手动指定计算节点（自动发现失败时用）
  bash run.sh ... --compute-nodes node21:192.168.3.21,node22:192.168.3.22,node23:192.168.3.23

  现在采集的指标（全中文列名）：

  ┌──────────────────┬─────────────────────────────────────────────────────────────────────────────────────────────────────┐
  │       脚本       │                                              新增字段                                               │
  ├──────────────────┼─────────────────────────────────────────────────────────────────────────────────────────────────────┤
  │ ceph_monitor     │ 全部字段中文化，新增：每个计算节点的 CPU使用率%、CPU等待IO%、内存使用率%、磁盘IOPS/MB/s、运行中VM数 │
  ├──────────────────┼─────────────────────────────────────────────────────────────────────────────────────────────────────┤
  │ vm_capacity_test │ 新增：镜像、Flavor、所在节点 列                                                                     │
  ├──────────────────┼─────────────────────────────────────────────────────────────────────────────────────────────────────┤
  │ boot_timer       │ 不变（已有中文）                                                                                    │
  └──────────────────┴─────────────────────────────────────────────────────────────────────────────────────────────────────┘


bash run.sh --host 192.168.3.20 --user root --password '1qaz@WSX' --openrc 192.168.3.21:/opt/cloud-installer_amd64/kolla/admin-openrc.sh --vm-count 3
