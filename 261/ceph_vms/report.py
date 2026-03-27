"""
report.py — 读取采集的 CSV，分析瓶颈，生成 Markdown 报告。

用法：
    python3 report.py --results-dir results/
    python3 report.py --results-dir results/ --env-name prod
"""
import argparse
import csv
import os
import sys
from datetime import datetime


def ts():
    return datetime.now().strftime('%Y-%m-%d %H:%M:%S')


def log(msg):
    print('[{}] {}'.format(ts(), msg), flush=True)


def latest_csv(results_dir, prefix):
    files = [f for f in os.listdir(results_dir) if f.startswith(prefix) and f.endswith('.csv')]
    if not files:
        return None
    files.sort(reverse=True)
    return os.path.join(results_dir, files[0])


def read_csv(path):
    if not path or not os.path.exists(path):
        return []
    with open(path, 'r', encoding='utf-8') as f:
        return list(csv.DictReader(f))


def safe_float(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def percentile(sorted_list, p):
    if not sorted_list:
        return None
    idx = min(int(len(sorted_list) * p), len(sorted_list) - 1)
    return sorted_list[idx]


# ─── 分析函数 ────────────────────────────────────────────────────────────────

def analyze_capacity(rows):
    total = len(rows)
    active = [r for r in rows if r.get('status', '').upper() == 'ACTIVE']
    failed = [r for r in rows if r.get('status', '').upper() not in ('ACTIVE',)]

    prov_times = sorted([safe_float(r['provisioning_delay_s']) for r in active if safe_float(r['provisioning_delay_s']) is not None])

    # 按 batch 统计失败率
    batch_stats = {}
    for r in rows:
        bid = r.get('batch_id', '1')
        if bid not in batch_stats:
            batch_stats[bid] = {'total': 0, 'active': 0, 'failed': 0}
        batch_stats[bid]['total'] += 1
        if r.get('status', '').upper() == 'ACTIVE':
            batch_stats[bid]['active'] += 1
        else:
            batch_stats[bid]['failed'] += 1

    return {
        'total': total,
        'active_count': len(active),
        'failed_count': len(failed),
        'prov_times': prov_times,
        'batch_stats': batch_stats,
    }


def analyze_boot(rows):
    rdp_times = sorted([safe_float(r['rdp_delay_s']) for r in rows if safe_float(r['rdp_delay_s']) is not None])
    total_times = sorted([safe_float(r['total_s']) for r in rows if safe_float(r['total_s']) is not None])
    ping_times = sorted([safe_float(r['ping_delay_s']) for r in rows if safe_float(r['ping_delay_s']) is not None])
    return {
        'rdp_times': rdp_times,
        'total_times': total_times,
        'ping_times': ping_times,
        'sample_count': len(rdp_times),
    }


def analyze_ceph(rows):
    apply_latencies = [safe_float(r.get('avg_apply_latency_ms')) for r in rows if safe_float(r.get('avg_apply_latency_ms')) is not None]
    avail_gb_list = [safe_float(r.get('pool_avail_gb')) for r in rows if safe_float(r.get('pool_avail_gb')) is not None]
    used_pct_list = [safe_float(r.get('pool_used_pct')) for r in rows if safe_float(r.get('pool_used_pct')) is not None]
    return {
        'apply_latencies': apply_latencies,
        'avail_gb_list': avail_gb_list,
        'used_pct_list': used_pct_list,
        'sample_count': len(rows),
    }


# ─── 瓶颈诊断 ────────────────────────────────────────────────────────────────

def detect_bottlenecks(cap, boot, ceph):
    signals = []

    # Ceph 写延迟
    if ceph['apply_latencies']:
        max_lat = max(ceph['apply_latencies'])
        avg_lat = sum(ceph['apply_latencies']) / len(ceph['apply_latencies'])
        high_lat_count = sum(1 for v in ceph['apply_latencies'] if v > 100)
        if max_lat > 100:
            severity = 'critical' if max_lat > 200 else 'warning'
            signals.append({
                'category': 'Ceph_写延迟',
                'severity': severity,
                'detail': 'apply_latency 最大值={:.1f}ms，均值={:.1f}ms，超过100ms采样次数={}'.format(max_lat, avg_lat, high_lat_count),
                'recommendation': 'OSD 磁盘 I/O 存在压力，建议检查 OSD 盘 util%（iostat），考虑增加 OSD 数量或使用 SSD。',
            })

    # Ceph 存储容量
    if ceph['used_pct_list']:
        max_used = max(ceph['used_pct_list'])
        if max_used > 80:
            signals.append({
                'category': 'Ceph_容量告警',
                'severity': 'critical' if max_used > 90 else 'warning',
                'detail': 'pool_used_pct 最高达 {:.1f}%'.format(max_used),
                'recommendation': '存储空间不足，VM 创建会触发 ENOSPC。需要扩容 OSD 或清理无用卷。',
            })

    # VM 创建失败率
    if cap['total'] > 0:
        fail_rate = cap['failed_count'] / cap['total']
        if fail_rate > 0.1:
            signals.append({
                'category': 'VM_创建失败率高',
                'severity': 'critical' if fail_rate > 0.3 else 'warning',
                'detail': '失败率={:.1%}（{}/{}）'.format(fail_rate, cap['failed_count'], cap['total']),
                'recommendation': '检查 nova-scheduler 日志和 Ceph 错误日志，确认是资源不足还是配额限制。',
            })

    # 调度延迟随批次增大（简单趋势检测）
    batch_stats = cap['batch_stats']
    if len(batch_stats) >= 3:
        batch_ids = sorted(batch_stats.keys(), key=lambda x: int(x) if str(x).isdigit() else 0)
        fail_rates = [batch_stats[b]['failed'] / max(batch_stats[b]['total'], 1) for b in batch_ids]
        if fail_rates[-1] > fail_rates[0] * 2 and fail_rates[-1] > 0.2:
            signals.append({
                'category': 'Nova_调度压力增大',
                'severity': 'warning',
                'detail': '后期批次失败率（{:.0%}）远高于初期（{:.0%}），资源随时间耗尽'.format(fail_rates[-1], fail_rates[0]),
                'recommendation': '计算节点资源（vCPU/RAM）已接近上限，需扩容 compute 节点。',
            })

    # RDP 启动时间过长
    if boot['rdp_times']:
        p95_rdp = percentile(boot['rdp_times'], 0.95)
        if p95_rdp and p95_rdp > 120:
            signals.append({
                'category': 'Win10_启动慢',
                'severity': 'warning' if p95_rdp < 240 else 'critical',
                'detail': 'RDP 可用时间 p95={:.0f}s（从ACTIVE算起）'.format(p95_rdp),
                'recommendation': 'Windows 启动慢通常由 Ceph 读取镜像慢（高延迟/低带宽）或 compute 节点 CPU 争抢导致。',
            })

    if not signals:
        signals.append({
            'category': '无明显瓶颈',
            'severity': 'info',
            'detail': '所有指标在正常范围内',
            'recommendation': '环境资源充足，当前负载下表现正常。',
        })

    return signals


# ─── 报告生成 ─────────────────────────────────────────────────────────────────

def stat_line(sorted_list, label):
    if not sorted_list:
        return '{}: 无数据'.format(label)
    n = len(sorted_list)
    return '{}: n={} min={:.1f} mean={:.1f} p95={:.1f} p99={:.1f} max={:.1f}'.format(
        label, n,
        sorted_list[0],
        sum(sorted_list) / n,
        percentile(sorted_list, 0.95),
        percentile(sorted_list, 0.99),
        sorted_list[-1],
    )


def generate_report(cap, boot, ceph, bottlenecks, results_dir, env_name):
    stamp = datetime.now().strftime('%Y%m%d_%H%M%S')
    out_path = os.path.join(results_dir, 'report_{}_{}.md'.format(env_name, stamp))

    lines = []
    lines.append('# OpenStack + Ceph 性能测试报告')
    lines.append('')
    lines.append('**环境**: {}  **生成时间**: {}'.format(env_name, ts()))
    lines.append('')

    # 1. 容量测试
    lines.append('## 1. VM 容量测试结果')
    lines.append('')
    lines.append('| 指标 | 值 |')
    lines.append('|------|-----|')
    lines.append('| 总请求数 | {} |'.format(cap['total']))
    lines.append('| 成功 ACTIVE | {} |'.format(cap['active_count']))
    lines.append('| 失败 | {} |'.format(cap['failed_count']))
    lines.append('| 实际可创建上限 | **{}** |'.format(cap['active_count']))
    lines.append('')
    lines.append('### 各批次统计')
    lines.append('')
    lines.append('| Batch | 总数 | ACTIVE | 失败 | 失败率 |')
    lines.append('|-------|------|--------|------|--------|')
    for bid in sorted(cap['batch_stats'].keys(), key=lambda x: int(x) if str(x).isdigit() else 0):
        s = cap['batch_stats'][bid]
        fail_rate = s['failed'] / max(s['total'], 1)
        lines.append('| {} | {} | {} | {} | {:.0%} |'.format(
            bid, s['total'], s['active'], s['failed'], fail_rate
        ))
    lines.append('')
    if cap['prov_times']:
        lines.append('**创建到 ACTIVE 时间（provisioning_delay_s）**: ' + stat_line(cap['prov_times'], ''))
    lines.append('')

    # 2. Win10 启动时间
    lines.append('## 2. Win10 启动时间')
    lines.append('')
    lines.append('> 计时起点：ACTIVE 状态（Nova 调度完成）')
    lines.append('')
    if boot['sample_count'] == 0:
        lines.append('*无启动时间数据*')
    else:
        lines.append('| 指标 | 值 |')
        lines.append('|------|-----|')

        def fmt(sorted_list, label):
            if not sorted_list:
                return '| {} | 无数据 |'.format(label)
            n = len(sorted_list)
            return '| {} | min={:.0f}s  mean={:.0f}s  p95={:.0f}s  max={:.0f}s |'.format(
                label, sorted_list[0], sum(sorted_list)/n,
                percentile(sorted_list, 0.95), sorted_list[-1]
            )

        lines.append(fmt(boot['ping_times'], 'Ping 可达延迟'))
        lines.append(fmt(boot['rdp_times'], 'RDP 可用延迟'))
        lines.append(fmt(boot['total_times'], '全流程（创建→RDP）'))
    lines.append('')

    # 3. Ceph 指标
    lines.append('## 3. Ceph 存储指标（测试期间）')
    lines.append('')
    if ceph['sample_count'] == 0:
        lines.append('*无 Ceph 采样数据*')
    else:
        if ceph['apply_latencies']:
            lats = sorted(ceph['apply_latencies'])
            lines.append('**OSD apply_latency**: ' + stat_line(lats, ''))
        if ceph['used_pct_list']:
            lines.append('**存储使用率**: min={:.1f}%  max={:.1f}%'.format(
                min(ceph['used_pct_list']), max(ceph['used_pct_list'])
            ))
        if ceph['avail_gb_list']:
            lines.append('**可用空间**: min={:.1f}GB  max={:.1f}GB'.format(
                min(ceph['avail_gb_list']), max(ceph['avail_gb_list'])
            ))
    lines.append('')

    # 4. 瓶颈诊断
    lines.append('## 4. 瓶颈诊断')
    lines.append('')
    severity_order = {'critical': 0, 'warning': 1, 'info': 2}
    bottlenecks_sorted = sorted(bottlenecks, key=lambda x: severity_order.get(x['severity'], 9))
    for sig in bottlenecks_sorted:
        icon = {'critical': '🔴', 'warning': '🟡', 'info': '🟢'}.get(sig['severity'], '⚪')
        lines.append('### {} {} [{}]'.format(icon, sig['category'], sig['severity'].upper()))
        lines.append('')
        lines.append('**证据**: {}'.format(sig['detail']))
        lines.append('')
        lines.append('**建议**: {}'.format(sig['recommendation']))
        lines.append('')

    with open(out_path, 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines))

    return out_path


def main():
    parser = argparse.ArgumentParser(description='生成性能测试报告')
    parser.add_argument('--results-dir', default='results', help='结果目录')
    parser.add_argument('--env-name', default='env', help='环境名称（用于报告文件名）')
    args = parser.parse_args()

    cap_csv = latest_csv(args.results_dir, 'capacity_')
    boot_csv = latest_csv(args.results_dir, 'boot_times_')
    ceph_csv = latest_csv(args.results_dir, 'ceph_metrics_')

    log('容量CSV: {}'.format(cap_csv))
    log('启动CSV: {}'.format(boot_csv))
    log('CephCSV: {}'.format(ceph_csv))

    cap_rows = read_csv(cap_csv)
    boot_rows = read_csv(boot_csv)
    ceph_rows = read_csv(ceph_csv)

    cap = analyze_capacity(cap_rows)
    boot = analyze_boot(boot_rows)
    ceph = analyze_ceph(ceph_rows)
    bottlenecks = detect_bottlenecks(cap, boot, ceph)

    out = generate_report(cap, boot, ceph, bottlenecks, args.results_dir, args.env_name)
    log('报告已生成: {}'.format(out))


if __name__ == '__main__':
    main()
