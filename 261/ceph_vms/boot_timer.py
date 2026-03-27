"""
boot_timer.py — Win10 VM 启动时间测量。
适配 Kolla 部署：flat 网络无 OpenStack subnet，通过 virsh domifaddr 获取 VM IP。

用法（推荐，自动找 openrc + compute 节点）：
    python3 boot_timer.py --host 192.168.3.20 --user root --password '1qaz@WSX' \\
                          --capacity-csv results/capacity_*.csv

用法（配置文件）：
    python3 boot_timer.py --env config/env-example.ini --capacity-csv results/capacity_*.csv
"""
import argparse
import configparser
import csv
import os
import socket
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime

sys.path.insert(0, os.path.dirname(__file__))
from lib.ssh import SSHClient
from lib.cli import make_auth_args, run_os, parse_json, find_openrc, parse_remote_openrc, auth_args_from_env
from lib.writer import CSVWriter


BOOT_FIELDS = [
    'vm_id', 'vm_name', 'compute_host', 'ip',
    't_create', 't_active', 't_ping', 't_rdp',
    'ping_delay_s', 'rdp_delay_s', 'total_s',
]


def ts():
    return datetime.now().strftime('%Y-%m-%d %H:%M:%S')


def log(msg):
    print('[{}] {}'.format(ts(), msg), flush=True)


def load_active_vms(capacity_csv):
    vms = []
    with open(capacity_csv, 'r', encoding='utf-8') as f:
        for row in csv.DictReader(f):
            if row.get('状态', row.get('status', '')).upper() == 'ACTIVE':
                vms.append(row)
    return vms


def get_vm_host(ssh, auth_args, vm_id):
    """获取 VM 所在的 compute 节点主机名。"""
    stdout, _, _ = run_os(ssh, auth_args, ['server', 'show', vm_id, '--format', 'json'], timeout=30)
    data = parse_json(stdout) or {}
    return data.get('OS-EXT-SRV-ATTR:host', '')


def get_vm_ip_via_virsh(compute_ssh, instance_name, timeout=60, interval=10):
    """
    在 compute 节点上用 virsh domifaddr 获取 VM IP。
    因为 flat 网络无 OpenStack subnet，Nova 不记录 IP，必须用 virsh。
    轮询直到获取到 IP 或超时。
    """
    deadline = time.time() + timeout
    while time.time() < deadline:
        stdout, _, rc = compute_ssh.exec('virsh domifaddr {} 2>/dev/null'.format(instance_name))
        # 输出格式: " vnet0      52:54:00:xx:xx:xx  ipv4  192.168.3.x/24"
        for line in stdout.splitlines():
            parts = line.split()
            for p in parts:
                if '/' in p and p[0].isdigit():
                    ip = p.split('/')[0]
                    if ip and not ip.startswith('169.254'):
                        return ip
        time.sleep(interval)
    return None


def get_instance_name(ssh, auth_args, vm_id):
    """获取 libvirt 实例名，如 instance-0000xxxx。"""
    stdout, _, _ = run_os(ssh, auth_args, ['server', 'show', vm_id, '--format', 'json'], timeout=30)
    data = parse_json(stdout) or {}
    return data.get('OS-EXT-SRV-ATTR:instance_name', '')


def poll_ping(ip, timeout=180, interval=5):
    deadline = time.time() + timeout
    while time.time() < deadline:
        ret = subprocess.call(
            ['ping', '-c', '1', '-W', '2', ip],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
        )
        if ret == 0:
            return datetime.now().isoformat()
        time.sleep(interval)
    return None


def poll_rdp(ip, port=3389, timeout=300, interval=10):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            sock = socket.create_connection((ip, port), timeout=3)
            sock.close()
            return datetime.now().isoformat()
        except (socket.timeout, ConnectionRefusedError, OSError):
            pass
        time.sleep(interval)
    return None


def measure_vm(vm_row, main_ssh, auth_args, compute_clients, cfg):
    """对单个 VM 进行启动计时。"""
    vm_id = vm_row.get('VM_ID', vm_row.get('vm_id', ''))
    vm_name = vm_row.get('VM名称', vm_row.get('vm_name', ''))
    t_create = vm_row.get('创建时间', vm_row.get('t_create', ''))
    t_active = vm_row.get('ACTIVE时间', vm_row.get('t_active', ''))

    # 获取 compute 主机名
    compute_host = get_vm_host(main_ssh, auth_args, vm_id)
    instance_name = get_instance_name(main_ssh, auth_args, vm_id)
    log('[{}] host={} instance={}'.format(vm_name, compute_host, instance_name))

    # 获取 IP via virsh（在 compute 节点上）
    compute_ssh = compute_clients.get(compute_host)
    ip = None
    if compute_ssh and instance_name:
        rdp_timeout = cfg.getint('boot', 'rdp_timeout', fallback=300)
        log('[{}] 通过 virsh 获取 IP...'.format(vm_name))
        ip = get_vm_ip_via_virsh(compute_ssh, instance_name, timeout=120)
        if ip:
            log('[{}] IP={}'.format(vm_name, ip))
        else:
            log('[{}] virsh 未能获取 IP，跳过 ping/RDP 检测'.format(vm_name))
    else:
        log('[{}] 无 compute SSH 客户端（host={}），跳过 IP 检测'.format(vm_name, compute_host))

    t_ping = None
    t_rdp = None
    ping_delay = ''
    rdp_delay = ''
    total_s = ''

    if ip:
        ping_timeout = cfg.getint('boot', 'ping_timeout', fallback=180)
        rdp_timeout = cfg.getint('boot', 'rdp_timeout', fallback=300)

        t_ping = poll_ping(ip, timeout=ping_timeout)
        if t_ping and t_active:
            ping_delay = round((datetime.fromisoformat(t_ping) - datetime.fromisoformat(t_active)).total_seconds(), 1)
            log('[{}] ping 通 delay={}s'.format(vm_name, ping_delay))

        t_rdp = poll_rdp(ip, timeout=rdp_timeout)
        if t_rdp:
            if t_active:
                rdp_delay = round((datetime.fromisoformat(t_rdp) - datetime.fromisoformat(t_active)).total_seconds(), 1)
            if t_create:
                total_s = round((datetime.fromisoformat(t_rdp) - datetime.fromisoformat(t_create)).total_seconds(), 1)
            log('[{}] RDP 可用 rdp_delay={}s total={}s'.format(vm_name, rdp_delay, total_s))
        else:
            log('[{}] RDP 超时'.format(vm_name))

    return {
        'vm_id': vm_id, 'vm_name': vm_name,
        'compute_host': compute_host, 'ip': ip or '',
        't_create': t_create, 't_active': t_active,
        't_ping': t_ping or '', 't_rdp': t_rdp or '',
        'ping_delay_s': ping_delay, 'rdp_delay_s': rdp_delay, 'total_s': total_s,
    }


def discover_compute_nodes(main_ssh, auth_args, main_password):
    """
    通过 openstack hypervisor list 自动发现 compute 节点列表。
    返回 {hostname: ip_address} 字典，IP 取 Host IP 字段。
    """
    from lib.cli import run_os, parse_json
    stdout, _, _ = run_os(main_ssh, auth_args, ['hypervisor', 'list', '--long', '--format', 'json'])
    hypervisors = parse_json(stdout) or []
    nodes = {}
    for h in hypervisors:
        name = h.get('Hypervisor Hostname', '')
        ip = h.get('Host IP', '')
        if name and ip:
            nodes[name] = ip
    return nodes


def main():
    parser = argparse.ArgumentParser(
        description='Win10 VM 启动时间测量',
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog='''
示例（推荐，自动找 openrc + compute 节点）：
  python3 boot_timer.py --host 192.168.3.20 --user root --password '1qaz@WSX' \\
                        --capacity-csv results/capacity_*.csv

示例（配置文件）：
  python3 boot_timer.py --env config/env-example.ini --capacity-csv results/capacity_*.csv
        '''
    )
    parser.add_argument('--host', default=None, help='目标主机 IP')
    parser.add_argument('--user', default=None, help='SSH 用户名，默认 root')
    parser.add_argument('--password', default=None, help='SSH 密码')
    parser.add_argument('--key', default=None, help='SSH 私钥路径')
    parser.add_argument('--openrc', default=None,
                        help='openrc 路径，支持 /path 或 host:/path 格式')
    parser.add_argument('--env', default=None, help='配置文件路径（可选）')
    parser.add_argument('--capacity-csv', required=True, help='容量测试输出的 CSV 文件')
    parser.add_argument('--max-workers', type=int, default=5, help='并发线程数')
    parser.add_argument('--results-dir', default='results', help='结果目录')
    args = parser.parse_args()

    cfg = configparser.ConfigParser()
    if args.env:
        cfg.read(args.env, encoding='utf-8')

    host = args.host or cfg.get('env', 'target_host', fallback=None)
    user = args.user or cfg.get('env', 'target_user', fallback='root')
    password = args.password or cfg.get('env', 'target_password', fallback=None)
    key = args.key or cfg.get('env', 'target_key', fallback=None)

    if not host:
        raise SystemExit('错误：请通过 --host 或配置文件指定目标主机地址')

    vms = load_active_vms(args.capacity_csv)
    log('共 {} 个 ACTIVE VM 待测量'.format(len(vms)))
    if not vms:
        log('没有可测量的 VM')
        return

    results_dir = args.results_dir
    os.makedirs(results_dir, exist_ok=True)
    stamp = datetime.now().strftime('%Y%m%d_%H%M%S')
    csv_path = os.path.join(results_dir, 'boot_times_{}.csv'.format(stamp))

    log('连接 {}@{}...'.format(user, host))
    main_ssh = SSHClient(host, user, password=password, key_path=key)
    main_ssh.connect()

    # 解析 openrc（支持 host:/path）
    openrc_arg = args.openrc or cfg.get('env', 'openrc', fallback=None)
    if openrc_arg and ':' in openrc_arg and not openrc_arg.startswith('/'):
        rc_host, rc_path = openrc_arg.split(':', 1)
        log('从 {} 读取 openrc: {}'.format(rc_host, rc_path))
        rc_ssh = SSHClient(rc_host, user, password=password, key_path=key)
        rc_ssh.connect()
        try:
            os_env = parse_remote_openrc(rc_ssh, rc_path)
        finally:
            rc_ssh.close()
    elif openrc_arg:
        os_env = parse_remote_openrc(main_ssh, openrc_arg)
    else:
        log('自动查找 openrc...')
        rc_path = find_openrc(main_ssh)
        if not rc_path:
            raise SystemExit(
                '错误：未找到 openrc。请用 --openrc 指定，例如：\n'
                '  --openrc 192.168.3.21:/opt/cloud-installer_amd64/kolla/admin-openrc.sh'
            )
        log('openrc: {}'.format(rc_path))
        os_env = parse_remote_openrc(main_ssh, rc_path)
    auth_args = auth_args_from_env(os_env)

    # 自动发现 compute 节点
    log('自动发现 compute 节点...')
    compute_nodes = discover_compute_nodes(main_ssh, auth_args, password)
    # 允许通过配置文件覆盖
    if cfg.has_option('boot', 'compute_nodes'):
        for item in cfg.get('boot', 'compute_nodes').split(','):
            item = item.strip()
            if ':' in item:
                n, a = item.split(':', 1)
                compute_nodes[n.strip()] = a.strip()
    log('compute 节点: {}'.format(compute_nodes))

    compute_user = args.user or cfg.get('boot', 'compute_user', fallback=user)
    compute_password = args.password or cfg.get('boot', 'compute_password', fallback=password)

    # 连接所有 compute 节点
    compute_clients = {}
    for name, addr in compute_nodes.items():
        try:
            c = SSHClient(addr, compute_user, password=compute_password, key_path=key)
            c.connect()
            compute_clients[name] = c
            log('已连接 compute 节点 {}({})'.format(name, addr))
        except Exception as e:
            log('无法连接 {}({}): {}'.format(name, addr, e))

    log('结果写入: {}'.format(csv_path))
    totals = []
    try:
        with CSVWriter(csv_path, BOOT_FIELDS) as writer:
            with ThreadPoolExecutor(max_workers=args.max_workers) as pool:
                futures = {
                    pool.submit(measure_vm, vm, main_ssh, auth_args, compute_clients, cfg): vm
                    for vm in vms
                }
                for future in as_completed(futures):
                    result = future.result()
                    writer.write_row(result)
                    if result['total_s'] != '':
                        totals.append(float(result['total_s']))
    finally:
        main_ssh.close()
        for c in compute_clients.values():
            c.close()

    if totals:
        totals.sort()
        n = len(totals)
        log('=== 启动时间统计 (total_s: 创建→RDP可用) ===')
        log('  n={} min={:.0f}s mean={:.0f}s p95={:.0f}s max={:.0f}s'.format(
            n, totals[0], sum(totals)/n,
            totals[min(int(n*0.95), n-1)],
            totals[-1],
        ))
    log('Boot CSV: {}'.format(csv_path))


if __name__ == '__main__':
    main()
