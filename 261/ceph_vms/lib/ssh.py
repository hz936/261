"""
paramiko SSH 封装：连接远程节点执行命令（只读）。
用于连接 Ceph Monitor 节点采集 ceph 指标。
"""
import paramiko


class SSHClient:
    def __init__(self, host, username, password=None, key_path=None, port=22):
        self.host = host
        self.username = username
        self.password = password
        self.key_path = key_path
        self.port = port
        self._client = None

    def connect(self):
        client = paramiko.SSHClient()
        client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
        kwargs = dict(
            hostname=self.host,
            port=self.port,
            username=self.username,
            timeout=15,
        )
        if self.key_path:
            kwargs['key_filename'] = self.key_path
        else:
            kwargs['password'] = self.password
        client.connect(**kwargs)
        self._client = client

    def exec(self, cmd, timeout=30):
        """执行命令，返回 (stdout_str, stderr_str, exit_code)。"""
        if self._client is None:
            self.connect()
        stdin, stdout, stderr = self._client.exec_command(cmd, timeout=timeout)
        exit_code = stdout.channel.recv_exit_status()
        return stdout.read().decode('utf-8', errors='replace'), \
               stderr.read().decode('utf-8', errors='replace'), \
               exit_code

    def close(self):
        if self._client:
            self._client.close()
            self._client = None

    def __enter__(self):
        self.connect()
        return self

    def __exit__(self, *args):
        self.close()
