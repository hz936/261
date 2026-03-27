"""
vm_capacity_test.py — 批量创建 Nova Win10 虚拟机，验证最大可创建数量。
适配 Kolla-Ansible 部署（openstack 在 kolla_toolbox 容器中）。

用法（推荐，自动找 openrc）：
    python3 vm_capacity_test.py --host 192.168.3.20 --user root --password '1qaz@WSX'
    python3 vm_capacity_test.py --host 192.168.3.20 --user root --password '1qaz@WSX' --vm-count 5

用法（指定配置文件）：
    python3 vm_capacity_test.py --env config/env-example.ini --vm-count 5
"""
import argparse
import configparser
import os
import sys
import time
from datetime import datetime

sys.path.insert(0, os.path.dirname(__file__))
from lib.ssh import SSHClient
from lib.cli import make_auth_args, run_os, parse_json, run_ceph, find_openrc, parse_remote_openrc, auth_args_from_env
from ceph_monitor import find_ceph_mon_container
from lib.writer import CSVWriter


CAPACITY_FIELDS = [
    'VM名称', 'VM_ID', '批次',
    '创建时间', 'ACTIVE时间', '失败时间',
    '状态', '调度延迟秒', '创建耗时秒',
    '镜像', 'Flavor', '所在节点',
]


def ts():
    return datetime.now().strftime('%Y-%m-%d %H:%M:%S')


def log(msg):
    print('[{}] {}'.format(ts(), msg), flush=True)


def pre_check(ssh, auth_args, cfg):
    log('=== 预检：查询资源现状 ===')

    # Hypervisor 列表
    stdout, _, _ = run_os(ssh, auth_args, ['hypervisor', 'list', '--long', '--format', 'json'])
    hypervisors = parse_json(stdout) or []
    total_vcpu_free = 0
    total_ram_free = 0
    for h in hypervisors:
        vcpu_free = h.get('vCPUs', 0) - h.get('vCPUs Used', 0)
        ram_free = h.get('Memory MB', 0) - h.get('Memory MB Used', 0)
        total_vcpu_free += vcpu_free
        total_ram_free += ram_free
        log('  hypervisor={} vcpu_free={} ram_free_mb={} running_vms={}'.format(
            h.get('Hypervisor Hostname', '?'), vcpu_free, ram_free, h.get('Running VMs', 0)
        ))

    # Flavor 信息
    flavor = cfg.get('test', 'flavor')
    stdout, _, _ = run_os(ssh, auth_args, ['flavor', 'show', flavor, '--format', 'json'])
    flavor_info = parse_json(stdout) or {}
    flavor_vcpus = flavor_info.get('vcpus', 1)
    flavor_ram = flavor_info.get('ram', 4096)
    log('Flavor {} -> vcpus={} ram_mb={}'.format(flavor, flavor_vcpus, flavor_ram))

    max_by_cpu = total_vcpu_free // flavor_vcpus if flavor_vcpus else 0
    max_by_ram = total_ram_free // flavor_ram if flavor_ram else 0
    log('理论最大值: cpu限制={} ram限制={} -> 取min={}'.format(
        max_by_cpu, max_by_ram, min(max_by_cpu, max_by_ram)
    ))

    # Ceph 状态（快速检查）
    ceph_container = cfg.get('ceph', 'mon_container')
    stdout, _, _ = run_ceph(ssh, ceph_container, ['-s', '--format', 'json'])
    ceph_data = parse_json(stdout) or {}
    health = ceph_data.get('health', {}).get('status', 'UNKNOWN')
    log('Ceph 健康状态: {}'.format(health))
    if 'WARN' in health or 'ERR' in health:
        log('  警告：Ceph 集群状态异常，VM 创建可能受影响')

    return {
        'total_vcpu_free': total_vcpu_free,
        'total_ram_free_mb': total_ram_free,
        'max_by_cpu': max_by_cpu,
        'max_by_ram': max_by_ram,
    }


def create_vm(ssh, auth_args, name, cfg):
    """发起单个 VM 创建（--no-wait），返回 vm_id 或 None。"""
    args = [
        'server', 'create',
        '--image', cfg.get('test', 'image'),
        '--boot-from-volume', cfg.get('test', 'volume_size'),
        '--flavor', cfg.get('test', 'flavor'),
        '--network', cfg.get('test', 'network'),
        '--format', 'json',
        name,
    ]
    stdout, stderr, rc = run_os(ssh, auth_args, args, timeout=120)
    data = parse_json(stdout)
    if rc != 0 or not data:
        log('  创建失败 name={} rc={} stderr={}'.format(name, rc, stderr.strip()))
        return None
    return data.get('id') or data.get('ID')


def poll_vm_state(ssh, auth_args, vm_id, timeout=300, interval=5):
    """轮询单个 VM 状态，返回 (status, host, timestamp)。"""
    deadline = time.time() + timeout
    while time.time() < deadline:
        stdout, _, rc = run_os(ssh, auth_args, ['server', 'show', vm_id, '--format', 'json'], timeout=30)
        data = parse_json(stdout)
        if data:
            status = data.get('status', '').upper()
            host = data.get('OS-EXT-SRV-ATTR:host', '')
            if status in ('ACTIVE', 'ERROR', 'DELETED'):
                return status, host, datetime.now().isoformat()
        time.sleep(interval)
    return 'TIMEOUT', '', datetime.now().isoformat()


def delete_vm(ssh, auth_args, vm_id, vm_name):
    """删除单个 VM。"""
    _, _, rc = run_os(ssh, auth_args, ['server', 'delete', '--wait', vm_id], timeout=120)
    if rc == 0:
        log('  已删除 {}'.format(vm_name))
    else:
        log('  删除失败 {} (可忽略，手动清理)'.format(vm_name))


def run_capacity_test(ssh, auth_args, cfg, writer, vm_count_override=None, auto_cleanup=False):
    prefix = cfg.get('test', 'vm_prefix')
    vm_count = vm_count_override or cfg.getint('test', 'vm_count')
    batch_size = cfg.getint('test', 'batch_size')
    batch_delay = cfg.getint('test', 'batch_delay')
    create_timeout = cfg.getint('test', 'create_timeout')
    stop_on_failures = cfg.getint('test', 'stop_on_failures')

    consecutive_failures = 0
    total_created = 0
    total_active = 0
    total_failed = 0
    image = cfg.get('test', 'image')
    flavor = cfg.get('test', 'flavor')
    created_vm_ids = []  # 用于 cleanup

    for batch_id in range((vm_count + batch_size - 1) // batch_size):
        batch_start = batch_id * batch_size
        batch_end = min(batch_start + batch_size, vm_count)
        batch_names = [
            '{}-{:03d}'.format(prefix, batch_start + i + 1)
            for i in range(batch_end - batch_start)
        ]

        log('--- 第{}批 共{}台 镜像={} Flavor={} ---'.format(
            batch_id + 1, len(batch_names), image, flavor))

        pending = {}
        for name in batch_names:
            t_create = datetime.now().isoformat()
            vm_id = create_vm(ssh, auth_args, name, cfg)
            if vm_id:
                pending[vm_id] = {'name': name, 't_create': t_create}
                log('  请求已发送 {} id={}'.format(name, vm_id))
            else:
                writer.write_row({
                    'VM名称': name, 'VM_ID': '', '批次': batch_id + 1,
                    '创建时间': t_create, 'ACTIVE时间': '', '失败时间': datetime.now().isoformat(),
                    '状态': '创建请求失败', '调度延迟秒': '', '创建耗时秒': '',
                    '镜像': image, 'Flavor': flavor, '所在节点': '',
                })
                consecutive_failures += 1
                total_failed += 1

        for vm_id, info in pending.items():
            status, host, t_event = poll_vm_state(ssh, auth_args, vm_id, timeout=create_timeout)
            t_create_dt = datetime.fromisoformat(info['t_create'])
            t_event_dt = datetime.fromisoformat(t_event)
            total_elapsed = (t_event_dt - t_create_dt).total_seconds()

            writer.write_row({
                'VM名称': info['name'], 'VM_ID': vm_id, '批次': batch_id + 1,
                '创建时间': info['t_create'],
                'ACTIVE时间': t_event if status == 'ACTIVE' else '',
                '失败时间': t_event if status != 'ACTIVE' else '',
                '状态': status,
                '调度延迟秒': '',
                '创建耗时秒': round(total_elapsed, 1) if status == 'ACTIVE' else '',
                '镜像': image, 'Flavor': flavor, '所在节点': host,
            })

            if status == 'ACTIVE':
                consecutive_failures = 0
                total_active += 1
                created_vm_ids.append((vm_id, info['name']))
                log('  ✓ ACTIVE {} 耗时={:.1f}s 节点={}'.format(info['name'], total_elapsed, host))
            else:
                consecutive_failures += 1
                total_failed += 1
                log('  ✗ {} {} 耗时={:.1f}s'.format(status, info['name'], total_elapsed))

        total_created += len(batch_names)

        if consecutive_failures >= stop_on_failures:
            log('连续失败 {} 次，停止测试'.format(consecutive_failures))
            break

        if total_created < vm_count:
            log('等待 {}s 后下一批...'.format(batch_delay))
            time.sleep(batch_delay)

    log('=== 容量测试完成: 共请求={} 成功ACTIVE={} 失败={} ==='.format(
        total_created, total_active, total_failed))

    # 自动清理
    if auto_cleanup and created_vm_ids:
        log('=== 开始清理测试 VM（共 {} 台）==='.format(len(created_vm_ids)))
        for vm_id, vm_name in created_vm_ids:
            delete_vm(ssh, auth_args, vm_id, vm_name)
        log('清理完成')

    return total_created, total_active, total_failed


def build_context(args):
    """
    解析参数，返回 (ssh, host, auth_args, cfg)。
    --openrc 支持三种格式：
      1. 不传：在 --host 上自动搜索
      2. /path/to/file：在 --host 上读取该路径
      3. 192.168.3.21:/path/to/file：SSH 到另一台机器读取
    """
    cfg = configparser.ConfigParser()
    if args.env:
        cfg.read(args.env, encoding='utf-8')

    host = args.host or cfg.get('env', 'target_host', fallback=None)
    user = args.user or cfg.get('env', 'target_user', fallback='root')
    password = args.password or cfg.get('env', 'target_password', fallback=None)
    key = args.key or cfg.get('env', 'target_key', fallback=None)

    if not host:
        raise SystemExit('错误：请通过 --host 或配置文件指定目标主机地址')

    log('连接 {}@{}...'.format(user, host))
    ssh = SSHClient(host, user, password=password, key_path=key)
    ssh.connect()

    # 解析 openrc
    openrc_arg = getattr(args, 'openrc', None) or cfg.get('env', 'openrc', fallback=None)

    if openrc_arg and ':' in openrc_arg and not openrc_arg.startswith('/'):
        # 格式 host:/path，SSH 到另一台机器读取
        rc_host, rc_path = openrc_arg.split(':', 1)
        log('从 {} 读取 openrc: {}'.format(rc_host, rc_path))
        rc_ssh = SSHClient(rc_host, user, password=password, key_path=key)
        rc_ssh.connect()
        try:
            os_env = parse_remote_openrc(rc_ssh, rc_path)
        finally:
            rc_ssh.close()
    elif openrc_arg:
        # 格式 /path，在目标主机上读取
        log('读取 openrc: {}'.format(openrc_arg))
        os_env = parse_remote_openrc(ssh, openrc_arg)
    else:
        # 自动在目标主机上搜索
        log('自动查找 openrc...')
        rc_path = find_openrc(ssh)
        if not rc_path:
            raise SystemExit(
                '错误：在 {} 上未找到 openrc 文件。\n'
                '请用 --openrc 指定路径，例如：\n'
                '  --openrc 192.168.3.21:/opt/cloud-installer_amd64/kolla/admin-openrc.sh\n'
                '  --openrc /etc/kolla/admin-openrc.sh'.format(host)
            )
        log('找到 openrc: {}'.format(rc_path))
        os_env = parse_remote_openrc(ssh, rc_path)

    log('认证: auth_url={} project={}'.format(
        os_env.get('OS_AUTH_URL', '?'), os_env.get('OS_PROJECT_NAME', '?')
    ))
    auth_args = auth_args_from_env(os_env)
    return ssh, host, auth_args, cfg


def main():
    parser = argparse.ArgumentParser(
        description='OpenStack VM 容量测试（Kolla 部署）',
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog='''
示例（推荐，自动找 openrc）：
  python3 vm_capacity_test.py --host 192.168.3.20 --user root --password '1qaz@WSX'
  python3 vm_capacity_test.py --host 192.168.3.20 --user root --password '1qaz@WSX' --vm-count 5

示例（配置文件方式）：
  python3 vm_capacity_test.py --env config/env-example.ini
        '''
    )
    parser.add_argument('--host', default=None, help='目标主机 IP，如 192.168.3.20')
    parser.add_argument('--user', default=None, help='SSH 用户名，默认 root')
    parser.add_argument('--password', default=None, help='SSH 密码')
    parser.add_argument('--key', default=None, help='SSH 私钥路径（与 --password 二选一）')
    parser.add_argument('--openrc', default=None,
                        help='openrc 路径，支持 /path 或 host:/path 格式')
    parser.add_argument('--env', default=None, help='配置文件路径（可选）')
    parser.add_argument('--vm-count', type=int, default=None, help='最多创建 VM 数量')
    parser.add_argument('--image', default=None, help='VM 镜像名称，默认 WIN10_T_new')
    parser.add_argument('--flavor', default=None, help='VM 规格名称，默认 F4x4')
    parser.add_argument('--auto-cleanup', action='store_true',
                        help='测试完成后自动删除所有测试 VM（默认不删除）')
    parser.add_argument('--results-dir', default='results', help='结果目录，默认 results/')
    args = parser.parse_args()

    results_dir = args.results_dir
    os.makedirs(results_dir, exist_ok=True)
    stamp = datetime.now().strftime('%Y%m%d_%H%M%S')
    csv_path = os.path.join(results_dir, 'capacity_{}.csv'.format(stamp))

    ssh, host, auth_args, cfg = build_context(args)

    # 若没有配置文件，为测试参数设置默认值
    if not cfg.has_section('test'):
        cfg.add_section('test')
    defaults = {
        'vm_prefix': 'bench-win10',
        'vm_count': '30',
        'image': 'WIN10_T_new',
        'volume_size': '100',
        'flavor': 'F4x4',
        'network': 'flat',
        'batch_size': '5',
        'batch_delay': '20',
        'create_timeout': '300',
        'stop_on_failures': '3',
    }
    for k, v in defaults.items():
        if not cfg.has_option('test', k):
            cfg.set('test', k, v)

    # 命令行参数覆盖配置文件
    if args.image:
        cfg.set('test', 'image', args.image)
    if args.flavor:
        cfg.set('test', 'flavor', args.flavor)

    if not cfg.has_section('ceph'):
        cfg.add_section('ceph')
    if not cfg.has_option('ceph', 'mon_container'):
        log('自动查找 Ceph monitor 容器...')
        ceph_container = find_ceph_mon_container(ssh)
        cfg.set('ceph', 'mon_container', ceph_container)
        log('Ceph 容器: {}'.format(ceph_container))

    log('测试参数: 镜像={} Flavor={} 网络={} 每批={}台'.format(
        cfg.get('test', 'image'), cfg.get('test', 'flavor'),
        cfg.get('test', 'network'), cfg.get('test', 'batch_size'),
    ))
    if args.auto_cleanup:
        log('注意：测试完成后将自动删除所有测试 VM')
    else:
        log('注意：测试 VM 不会自动删除，需手动清理（bench-win10-* 前缀）')

    try:
        pre_check(ssh, auth_args, cfg)
        log('结果写入: {}'.format(csv_path))
        with CSVWriter(csv_path, CAPACITY_FIELDS) as writer:
            run_capacity_test(ssh, auth_args, cfg, writer, args.vm_count,
                              auto_cleanup=args.auto_cleanup)
    finally:
        ssh.close()

    log('Capacity CSV: {}'.format(csv_path))


if __name__ == '__main__':
    main()
