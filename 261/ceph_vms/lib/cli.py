"""
OpenStack CLI 封装：Kolla 部署专用。
openstack 命令在 kolla_toolbox 容器内，需要通过 SSH + docker exec 调用。
"""
import json
import re


# openrc 文件常见路径，按优先级搜索
_OPENRC_SEARCH_PATHS = [
    '/opt/cloud-installer_amd64/kolla/admin-openrc.sh',
    '/etc/kolla/admin-openrc.sh',
    '/root/admin-openrc.sh',
    '/root/openrc',
]

_OPENRC_FIND_CMD = (
    'find /opt /etc/kolla /root /home -maxdepth 6 '
    r'-name "admin-openrc*" -o -name "*-openrc.sh" -o -name "openrc" '
    '2>/dev/null | head -5'
)


def find_openrc(ssh_client):
    """
    在远程主机上自动查找 openrc 文件，返回文件路径字符串。
    先检查已知路径，找不到再用 find 扫描。
    """
    # 先检查已知路径
    paths_check = ' '.join('"{}"'.format(p) for p in _OPENRC_SEARCH_PATHS)
    stdout, _, _ = ssh_client.exec(
        'for f in {}; do [ -f "$f" ] && echo "$f" && break; done'.format(paths_check)
    )
    path = stdout.strip()
    if path:
        return path

    # fallback: find 扫描全盘（排除 /proc /sys /dev）
    stdout, _, _ = ssh_client.exec(
        'find / -maxdepth 10 -not \\( -path /proc -prune \\) -not \\( -path /sys -prune \\) '
        '-not \\( -path /dev -prune \\) '
        r'-name "admin-openrc*" -o -name "*-openrc.sh" -o -name "openrc" '
        '2>/dev/null | head -10'
    )
    lines = [l.strip() for l in stdout.splitlines() if l.strip()]
    for line in lines:
        if 'admin' in line.lower():
            return line
    return lines[0] if lines else None


def get_openrc_from_host(host, user, password, key_path, openrc_path):
    """
    SSH 到指定主机读取 openrc 文件内容，返回 OS_* 字典。
    用于 openrc 在不同节点上的场景（如 node21 有 openrc 但测试从 node22 发起）。
    """
    from lib.ssh import SSHClient
    with SSHClient(host, user, password=password, key_path=key_path) as ssh:
        return parse_remote_openrc(ssh, openrc_path)


def parse_remote_openrc(ssh_client, path):
    """
    读取远程 openrc 文件，解析 export KEY=VALUE 行，返回字典。
    """
    stdout, _, rc = ssh_client.exec('cat "{}"'.format(path))
    if rc != 0 or not stdout.strip():
        raise RuntimeError('无法读取 openrc 文件: {}'.format(path))

    env = {}
    for line in stdout.splitlines():
        line = line.strip()
        m = re.match(r'^(?:export\s+)?(\w+)=["\']?([^"\'#\n]*)["\']?', line)
        if m:
            key, val = m.group(1), m.group(2).strip()
            if key.startswith('OS_'):
                env[key] = val
    return env


def auth_args_from_env(env):
    """
    将 openrc 解析出的 OS_* 字典转为 openstack CLI 认证参数列表。
    """
    args = []
    mapping = {
        'OS_AUTH_URL': '--os-auth-url',
        'OS_USERNAME': '--os-username',
        'OS_PASSWORD': '--os-password',
        'OS_PROJECT_NAME': '--os-project-name',
        'OS_USER_DOMAIN_NAME': '--os-user-domain-name',
        'OS_PROJECT_DOMAIN_NAME': '--os-project-domain-name',
        'OS_IDENTITY_API_VERSION': '--os-identity-api-version',
        'OS_REGION_NAME': '--os-region-name',
    }
    for env_key, cli_flag in mapping.items():
        val = env.get(env_key, '')
        if val:
            args.extend([cli_flag, val])
    # 若 openrc 没有 identity version，默认 3
    if '--os-identity-api-version' not in args:
        args.extend(['--os-identity-api-version', '3'])
    return args


def make_auth_args(cfg):
    """从 config [auth] 段生成 openstack 命令认证参数列表（兼容旧配置文件方式）。"""
    return [
        '--os-auth-url', cfg.get('auth', 'auth_url'),
        '--os-username', cfg.get('auth', 'username'),
        '--os-password', cfg.get('auth', 'password'),
        '--os-project-name', cfg.get('auth', 'project_name'),
        '--os-user-domain-name', cfg.get('auth', 'user_domain_name'),
        '--os-project-domain-name', cfg.get('auth', 'project_domain_name'),
        '--os-identity-api-version', '3',
    ]


def run_os(ssh_client, auth_args, subcmd_args, timeout=60):
    """
    通过 SSH 在目标节点执行 docker exec kolla_toolbox openstack [auth] [subcmd]。
    返回 (stdout, stderr, exit_code)。

    ssh_client: lib.ssh.SSHClient 实例（已连接）
    auth_args: make_auth_args(cfg) 返回的列表
    subcmd_args: 子命令列表，如 ['server', 'list', '--format', 'json']
    """
    # 拼接完整命令（参数中若含空格需加引号）
    def quote(s):
        if ' ' in s or '"' in s:
            return "'{}'".format(s.replace("'", "'\\''"))
        return s

    auth_str = ' '.join(quote(a) for a in auth_args)
    subcmd_str = ' '.join(quote(a) for a in subcmd_args)
    cmd = 'docker exec kolla_toolbox openstack {} {}'.format(auth_str, subcmd_str)
    return ssh_client.exec(cmd, timeout=timeout)


def parse_json(stdout):
    """解析 openstack --format json 输出，失败返回 None。"""
    try:
        return json.loads(stdout)
    except (ValueError, TypeError):
        return None


def run_ceph(ssh_client, ceph_container, ceph_args, timeout=30):
    """
    通过 SSH 在目标节点执行 docker exec <ceph_container> ceph [args]。
    返回 (stdout, stderr, exit_code)。
    """
    args_str = ' '.join(ceph_args)
    cmd = 'docker exec {} ceph {}'.format(ceph_container, args_str)
    return ssh_client.exec(cmd, timeout=timeout)
