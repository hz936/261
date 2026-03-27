#!/usr/bin/env bash
# run.sh — 一键执行完整测试流程（Kolla 部署适配版）
#
# 用法（推荐，自动找 openrc）：
#   bash run.sh --host 192.168.3.20 --user root --password '1qaz@WSX'
#   bash run.sh --host 192.168.3.20 --user root --password '1qaz@WSX' --vm-count 5
#
# 用法（配置文件）：
#   bash run.sh --env config/env-example.ini
#   bash run.sh --env config/env-example.ini --vm-count 5

set -e

# ── 解析参数 ──────────────────────────────────────────────────────────────────
HOST=""
SSH_USER="root"
SSH_PASS=""
OPENRC=""
ENV_FILE=""
VM_COUNT=""
IMAGE=""
FLAVOR=""
AUTO_CLEANUP=""
COMPUTE_NODES=""

while [[ $# -gt 0 ]]; do
    case "$1" in
        --host)           HOST="$2";           shift 2 ;;
        --user)           SSH_USER="$2";       shift 2 ;;
        --password)       SSH_PASS="$2";       shift 2 ;;
        --openrc)         OPENRC="$2";         shift 2 ;;
        --env)            ENV_FILE="$2";       shift 2 ;;
        --vm-count)       VM_COUNT="$2";       shift 2 ;;
        --image)          IMAGE="$2";          shift 2 ;;
        --flavor)         FLAVOR="$2";         shift 2 ;;
        --auto-cleanup)   AUTO_CLEANUP="1";    shift 1 ;;
        --compute-nodes)  COMPUTE_NODES="$2";  shift 2 ;;
        *) echo "未知参数: $1"; exit 1 ;;
    esac
done

if [ -z "$HOST" ] && [ -z "$ENV_FILE" ]; then
    echo "错误：请指定 --host 或 --env"
    echo "示例："
    echo "  bash run.sh --host 192.168.3.20 --user root --password '1qaz@WSX'"
    echo "  # 若 openrc 在其他节点："
    echo "  bash run.sh --host 192.168.3.20 --user root --password '1qaz@WSX' \\"
    echo "              --openrc 192.168.3.21:/opt/cloud-installer_amd64/kolla/admin-openrc.sh"
    exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"
PYTHON="${PYTHON:-python3}"

# 构造公共参数（不含 --openrc，ceph_monitor 不需要认证）
COMMON_ARGS=""
if [ -n "$HOST" ];          then COMMON_ARGS="$COMMON_ARGS --host $HOST"; fi
if [ -n "$SSH_USER" ];      then COMMON_ARGS="$COMMON_ARGS --user $SSH_USER"; fi
if [ -n "$SSH_PASS" ];      then COMMON_ARGS="$COMMON_ARGS --password $SSH_PASS"; fi
if [ -n "$ENV_FILE" ];      then COMMON_ARGS="$COMMON_ARGS --env $ENV_FILE"; fi

# --openrc 只传给需要 OpenStack 认证的脚本
OPENRC_ARGS=""
if [ -n "$OPENRC" ];        then OPENRC_ARGS="--openrc $OPENRC"; fi

if [ -n "$IMAGE" ];         then CAPACITY_EXTRA="$CAPACITY_EXTRA --image $IMAGE"; fi
if [ -n "$FLAVOR" ];        then CAPACITY_EXTRA="$CAPACITY_EXTRA --flavor $FLAVOR"; fi
if [ -n "$AUTO_CLEANUP" ];  then CAPACITY_EXTRA="$CAPACITY_EXTRA --auto-cleanup"; fi
if [ -n "$COMPUTE_NODES" ]; then MONITOR_EXTRA="$MONITOR_EXTRA --compute-nodes $COMPUTE_NODES"; fi

echo "=============================="
echo " OpenStack + Ceph 性能测试"
[ -n "$HOST" ]     && echo " 目标主机: $SSH_USER@$HOST"
[ -n "$ENV_FILE" ] && echo " 配置文件: $ENV_FILE"
echo "=============================="

$PYTHON -c "import paramiko" 2>/dev/null || { echo "缺少依赖: pip install paramiko"; exit 1; }

# 1. 启动 Ceph 指标采集（后台）
echo "[1/4] 启动 Ceph 指标采集..."
$PYTHON ceph_monitor.py $COMMON_ARGS $MONITOR_EXTRA &
CEPH_PID=$!
echo "  ceph_monitor PID=$CEPH_PID"

cleanup() {
    kill $CEPH_PID 2>/dev/null
    wait $CEPH_PID 2>/dev/null || true
}
trap cleanup EXIT
sleep 3

# 2. 容量测试
echo "[2/4] VM 容量测试..."
VM_COUNT_ARG=""
[ -n "$VM_COUNT" ] && VM_COUNT_ARG="--vm-count $VM_COUNT"
$PYTHON vm_capacity_test.py $COMMON_ARGS $OPENRC_ARGS $VM_COUNT_ARG $CAPACITY_EXTRA

# 3. 启动时间测量
LATEST_CAP=$(ls -t results/capacity_*.csv 2>/dev/null | head -1)
if [ -z "$LATEST_CAP" ]; then
    echo "未找到容量测试结果，跳过启动时间测量"
else
    echo "[3/4] Win10 启动时间测量... (CSV=$LATEST_CAP)"
    $PYTHON boot_timer.py $COMMON_ARGS $OPENRC_ARGS --capacity-csv "$LATEST_CAP"
fi

# 4. 停止 Ceph 采集，生成报告
echo "[4/4] 停止采集，生成报告..."
kill $CEPH_PID 2>/dev/null
wait $CEPH_PID 2>/dev/null || true
trap - EXIT

ENV_NAME="${HOST:-$(basename "$ENV_FILE" .ini)}"
$PYTHON report.py --results-dir results/ --env-name "$ENV_NAME"

echo ""
echo "完成！报告："
ls -lh results/*.md 2>/dev/null || true


#bash run.sh --host 192.168.3.20 --user root --password '1qaz@WSX' --openrc 192.168.3.21:/opt/cloud-installer_amd64/kolla/admin-openrc.sh --vm-count 3
