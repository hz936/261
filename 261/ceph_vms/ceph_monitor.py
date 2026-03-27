"""
ceph_monitor.py — 并行采集 Ceph 指标 + 所有计算节点的 CPU/内存/磁盘IO。
适配 Kolla 部署。

用法：
    python3 ceph_monitor.py --host 192.168.3.20 --user root --password '1qaz@WSX' &
    kill $!
"""
import argparse
import configparser
import json
import os
import re
import signal
import sys
import threading
import time
from datetime import datetime

sys.path.insert(0, os.path.dirname(__file__))
from lib.ssh import SSHClient
from lib.cli import run_ceph, parse_json, make_auth_args, run_os
from lib.writer import CSVWriter

# ── Ceph 指标字段（中文列名）──────────────────────────────────────────────────
CEPH_FIELDS = [
    '时间戳',
    'Ceph健康状态', 'OSD总数', 'OSD在线', 'OSD在集群内',
    'PG总数', 'PG正常数', 'PG降级数',
    '存储已用GB', '存储可用GB', '存储使用率%',
    'OSD平均提交延迟ms', 'OSD平均写入延迟ms', 'OSD最大写入延迟ms',
    '客户端读MB/s', '客户端写MB/s', '客户端读IOPS', '客户端写IOPS',
]

# ── 计算节点指标字段（中文列名）──────────────────────────────────────────────
COMPUTE_FIELDS = [
    '时间戳', '节点名',
    'CPU使用率%', 'CPU等待IO%', 'CPU空闲%',
    '内存总量MB', '内存已用MB', '内存可用MB', '内存使用率%',
    'Swap已用MB',
    '磁盘读IOPS', '磁盘写IOPS', '磁盘读MB/s', '磁盘写MB/s', '磁盘IO等待ms',
    '运行中VM数',
]


def ts():
    return datetime.now().strftime('%Y-%m-%d %H:%M:%S')


def log(msg):
    print('[{}] monitor: {}'.format(ts(), msg), flush=True)


_running = True


def _handle_stop(signum, frame):
    global _running
    _running = False


# ── Ceph 采集 ─────────────────────────────────────────────────────────────────

def collect_ceph(ssh, ceph_container):
    row = {'时间戳': datetime.now().isoformat()}

    stdout, _, _ = run_ceph(ssh, ceph_container, ['-s', '--format', 'json'])
    try:
        data = json.loads(stdout)
        row['Ceph健康状态'] = data.get('health', {}).get('status', 'UNKNOWN')
        osd_map = data.get('osdmap', {})
        row['OSD总数'] = osd_map.get('num_osds', '')
        row['OSD在线'] = osd_map.get('num_up_osds', '')
        row['OSD在集群内'] = osd_map.get('num_in_osds', '')
        pg_map = data.get('pgmap', {})
        row['PG总数'] = pg_map.get('num_pgs', '')
        pg_ok, pg_deg = 0, 0
        for pg in pg_map.get('pgs_by_state', []):
            state = pg.get('state_name', '')
            cnt = pg.get('count', 0)
            if state == 'active+clean':
                pg_ok = cnt
            if 'degraded' in state:
                pg_deg += cnt
        row['PG正常数'] = pg_ok
        row['PG降级数'] = pg_deg
        row['客户端读MB/s'] = round(pg_map.get('read_bytes_sec', 0) / 1e6, 2)
        row['客户端写MB/s'] = round(pg_map.get('write_bytes_sec', 0) / 1e6, 2)
        row['客户端读IOPS'] = pg_map.get('read_op_per_sec', '')
        row['客户端写IOPS'] = pg_map.get('write_op_per_sec', '')
    except (ValueError, KeyError):
        pass

    stdout, _, _ = run_ceph(ssh, ceph_container, ['df', '--format', 'json'])
    try:
        data = json.loads(stdout)
        stats = data.get('stats', {})
        used = stats.get('total_used_bytes', stats.get('total_used_raw_bytes', 0))
        avail = stats.get('total_avail_bytes', 0)
        total = stats.get('total_bytes', 0)
        row['存储已用GB'] = round(used / 1e9, 2)
        row['存储可用GB'] = round(avail / 1e9, 2)
        row['存储使用率%'] = round(used / total * 100, 1) if total else 0
    except (ValueError, KeyError):
        pass

    stdout, _, _ = run_ceph(ssh, ceph_container, ['osd', 'perf'])
    c_lats, a_lats = [], []
    for line in stdout.splitlines():
        parts = line.split()
        if len(parts) >= 3 and parts[0].isdigit():
            try:
                c_lats.append(float(parts[1]))
                a_lats.append(float(parts[2]))
            except ValueError:
                pass
    if a_lats:
        row['OSD平均提交延迟ms'] = round(sum(c_lats) / len(c_lats), 1)
        row['OSD平均写入延迟ms'] = round(sum(a_lats) / len(a_lats), 1)
        row['OSD最大写入延迟ms'] = round(max(a_lats), 1)

    return row


# ── 计算节点采集 ──────────────────────────────────────────────────────────────

def collect_compute(ssh, node_name):
    """采集单个计算节点的 CPU/内存/磁盘IO 指标。"""
    row = {'时间戳': datetime.now().isoformat(), '节点名': node_name}

    # CPU：读 /proc/stat，计算使用率（两次采样差）
    stdout, _, _ = ssh.exec(
        'cat /proc/stat | grep "^cpu " && sleep 1 && cat /proc/stat | grep "^cpu "'
    )
    lines = [l for l in stdout.splitlines() if l.startswith('cpu ')]
    if len(lines) >= 2:
        def parse_cpu(line):
            vals = list(map(int, line.split()[1:]))
            idle = vals[3] + (vals[4] if len(vals) > 4 else 0)  # idle + iowait
            iowait = vals[4] if len(vals) > 4 else 0
            total = sum(vals)
            return total, idle, iowait

        t1, i1, w1 = parse_cpu(lines[0])
        t2, i2, w2 = parse_cpu(lines[1])
        dt = t2 - t1
        if dt > 0:
            row['CPU使用率%'] = round((1 - (i2 - i1) / dt) * 100, 1)
            row['CPU等待IO%'] = round((w2 - w1) / dt * 100, 1)
            row['CPU空闲%'] = round((i2 - i1) / dt * 100, 1)

    # 内存：/proc/meminfo
    stdout, _, _ = ssh.exec('cat /proc/meminfo')
    meminfo = {}
    for line in stdout.splitlines():
        m = re.match(r'^(\w+):\s+(\d+)', line)
        if m:
            meminfo[m.group(1)] = int(m.group(2))  # kB
    if meminfo:
        total_mb = meminfo.get('MemTotal', 0) // 1024
        avail_mb = meminfo.get('MemAvailable', meminfo.get('MemFree', 0)) // 1024
        used_mb = total_mb - avail_mb
        swap_used_mb = (meminfo.get('SwapTotal', 0) - meminfo.get('SwapFree', 0)) // 1024
        row['内存总量MB'] = total_mb
        row['内存已用MB'] = used_mb
        row['内存可用MB'] = avail_mb
        row['内存使用率%'] = round(used_mb / total_mb * 100, 1) if total_mb else 0
        row['Swap已用MB'] = swap_used_mb

    # 磁盘IO：iostat（如果有），否则用 /proc/diskstats
    stdout, _, _ = ssh.exec(
        'iostat -x 1 2 2>/dev/null | tail -n +$(iostat -x 1 2 2>/dev/null | grep -n "^Device" | tail -1 | cut -d: -f1) | awk \'NR>1 && $1!="" && $1!="Device" {r+=$4; w+=$5; rm+=$6/1024; wm+=$7/1024; aw+=$10} END {print r, w, rm, wm, aw}\''
    )
    parts = stdout.strip().split()
    if len(parts) >= 5:
        try:
            row['磁盘读IOPS'] = round(float(parts[0]), 1)
            row['磁盘写IOPS'] = round(float(parts[1]), 1)
            row['磁盘读MB/s'] = round(float(parts[2]), 2)
            row['磁盘写MB/s'] = round(float(parts[3]), 2)
            row['磁盘IO等待ms'] = round(float(parts[4]), 1)
        except ValueError:
            pass

    # 运行中 VM 数（通过 virsh list）
    stdout, _, _ = ssh.exec('virsh list --state-running 2>/dev/null | grep -c "running" || echo 0')
    try:
        row['运行中VM数'] = int(stdout.strip())
    except ValueError:
        pass

    return row


# ── 后台线程：持续采集一个计算节点 ───────────────────────────────────────────

def _compute_node_loop(node_name, node_ip, user, password, key, interval, writer):
    try:
        with SSHClient(node_ip, user, password=password, key_path=key) as ssh:
            log('已连接计算节点 {}({})'.format(node_name, node_ip))
            while _running:
                try:
                    row = collect_compute(ssh, node_name)
                    writer.write_row(row)
                except Exception as e:
                    log('采集 {} 异常: {}'.format(node_name, e))
                for _ in range(interval):
                    if not _running:
                        break
                    time.sleep(1)
    except Exception as e:
        log('无法连接计算节点 {}({}): {}'.format(node_name, node_ip, e))


def find_ceph_mon_container(ssh):
    stdout, _, _ = ssh.exec("docker ps --format '{{.Names}}' | grep ceph-mon | head -1")
    name = stdout.strip()
    return name if name else 'ceph-mon-node22'


def discover_compute_nodes_via_ssh(ssh):
    """
    通过 nova hypervisor-list 从 kolla_toolbox 获取计算节点列表。
    返回 {hostname: ip} 字典。
    """
    stdout, _, _ = ssh.exec(
        'docker ps --format "{{.Names}}" | grep nova_compute | head -1'
    )
    # 尝试通过 nova_compute 容器 inspect 获取节点 IP
    # 简单方案：直接从 nova_compute 的 hostname 推断
    nodes = {}
    stdout, _, _ = ssh.exec(
        'for h in node21 node22 node23; do '
        '  ip=$(getent hosts $h 2>/dev/null | awk \'{print $1}\'); '
        '  [ -n "$ip" ] && echo "$h $ip"; '
        'done'
    )
    for line in stdout.splitlines():
        parts = line.strip().split()
        if len(parts) == 2:
            nodes[parts[0]] = parts[1]
    return nodes


def main():
    signal.signal(signal.SIGTERM, _handle_stop)
    signal.signal(signal.SIGINT, _handle_stop)

    parser = argparse.ArgumentParser(description='Ceph + 计算节点 实时指标采集')
    parser.add_argument('--host', default=None, help='Ceph/控制节点 IP')
    parser.add_argument('--user', default=None, help='SSH 用户名')
    parser.add_argument('--password', default=None, help='SSH 密码')
    parser.add_argument('--key', default=None, help='SSH 私钥路径')
    parser.add_argument('--compute-nodes', default=None,
                        help='计算节点列表，格式 node21:192.168.3.21,node22:192.168.3.22\n'
                             '不传则自动发现')
    parser.add_argument('--env', default=None)
    parser.add_argument('--interval', type=int, default=10, help='采样间隔秒')
    parser.add_argument('--results-dir', default='results')
    args = parser.parse_args()

    cfg = configparser.ConfigParser()
    if args.env:
        cfg.read(args.env, encoding='utf-8')

    host = args.host or cfg.get('env', 'target_host', fallback=None)
    user = args.user or cfg.get('env', 'target_user', fallback='root')
    password = args.password or cfg.get('env', 'target_password', fallback=None)
    key = args.key or cfg.get('env', 'target_key', fallback=None)

    if not host:
        raise SystemExit('错误：请指定 --host')

    results_dir = args.results_dir
    os.makedirs(results_dir, exist_ok=True)
    stamp = datetime.now().strftime('%Y%m%d_%H%M%S')
    ceph_csv = os.path.join(results_dir, 'ceph_metrics_{}.csv'.format(stamp))
    compute_csv = os.path.join(results_dir, 'compute_metrics_{}.csv'.format(stamp))

    log('连接 {}@{}...'.format(user, host))
    with SSHClient(host, user, password=password, key_path=key) as ssh:
        ceph_container = (
            cfg.get('ceph', 'mon_container', fallback=None) if cfg.has_section('ceph') else None
        ) or find_ceph_mon_container(ssh)
        log('Ceph 容器: {}'.format(ceph_container))

        # 解析计算节点列表
        compute_nodes = {}
        if args.compute_nodes:
            for item in args.compute_nodes.split(','):
                item = item.strip()
                if ':' in item:
                    n, a = item.split(':', 1)
                    compute_nodes[n.strip()] = a.strip()
        elif cfg.has_option('boot', 'compute_nodes'):
            for item in cfg.get('boot', 'compute_nodes').split(','):
                item = item.strip()
                if ':' in item:
                    n, a = item.split(':', 1)
                    compute_nodes[n.strip()] = a.strip()
        else:
            log('自动发现计算节点...')
            compute_nodes = discover_compute_nodes_via_ssh(ssh)

        log('计算节点: {}'.format(compute_nodes))

        # 启动计算节点采集线程
        compute_writer = CSVWriter(compute_csv, COMPUTE_FIELDS)
        threads = []
        for node_name, node_ip in compute_nodes.items():
            t = threading.Thread(
                target=_compute_node_loop,
                args=(node_name, node_ip, user, password, key, args.interval, compute_writer),
                daemon=True
            )
            t.start()
            threads.append(t)

        log('Ceph CSV: {}  计算节点CSV: {}'.format(ceph_csv, compute_csv))

        sample_count = 0
        with CSVWriter(ceph_csv, CEPH_FIELDS) as ceph_writer:
            while _running:
                try:
                    row = collect_ceph(ssh, ceph_container)
                    ceph_writer.write_row(row)
                    sample_count += 1
                    log('#{}: 健康={} 可用={}GB 写延迟avg={}ms max={}ms 写入={}MB/s 计算节点已接入{}'.format(
                        sample_count,
                        row.get('Ceph健康状态', '?'),
                        row.get('存储可用GB', '?'),
                        row.get('OSD平均写入延迟ms', '?'),
                        row.get('OSD最大写入延迟ms', '?'),
                        row.get('客户端写MB/s', '?'),
                        len([t for t in threads if t.is_alive()]),
                    ))
                except Exception as e:
                    log('Ceph 采集异常: {}'.format(e))

                for _ in range(args.interval):
                    if not _running:
                        break
                    time.sleep(1)

        compute_writer.close()

    log('完成，Ceph {} 条。文件: {} / {}'.format(sample_count, ceph_csv, compute_csv))


if __name__ == '__main__':
    main()
