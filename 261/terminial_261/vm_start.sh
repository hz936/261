#!/bin/bash

# 脚本：check_gg_active.sh
# 功能：每分钟检查 OpenStack 中名称包含 "gg" 且状态为 ACTIVE 的实例数量并打印
# 执行：拷贝脚本到nova_compute内执行，修改gg为实际需要查询的虚拟机参数

# 检查 OpenStack 环境变量是否已加载（例如通过 source openrc）
if [ -z "$OS_AUTH_URL" ]; then
    echo "错误：未检测到 OpenStack 环境变量，请先 source 您的 openrc 文件。"
    exit 1
fi

# 检查 nova 命令是否存在
if ! command -v nova &> /dev/null; then
    echo "错误：未找到 nova 命令，请确保已安装 python-novaclient。"
    exit 1
fi

echo "开始监控，每分钟输出一次结果（按 Ctrl+C 停止）..."

while true; do
    # 执行命令统计数量
    count=$(nova list | grep gg | grep ACTIVE | wc -l)

    # 获取当前时间戳
    timestamp=$(date "+%Y-%m-%d %H:%M:%S")

    # 打印结果
    echo "[$timestamp] 包含 'gg' 的 ACTIVE 实例数量: $count"

    # 等待 60 秒
    sleep 60
done


#每分钟检测 OpenStack 中名称包含 gg 的实例在 ACTIVE、HARD_REBOOT、REBUILD、SHUTOFF 四种状态下的数量，
# 并打印结果的 Bash 脚本。脚本使用一次 nova list 调用结合 awk 一次性统计所有状态，效率更高。

#!/bin/bash
# 脚本：check_gg_states.sh
# 功能：每分钟统计 OpenStack 中名称含 "gg" 的实例在指定状态的数量并打印

# 检查 OpenStack 环境变量是否已加载
if [ -z "$OS_AUTH_URL" ]; then
    echo "错误：未检测到 OpenStack 环境变量，请先 source 您的 openrc 文件。"
    exit 1
fi

# 检查 nova 命令是否存在
if ! command -v nova &> /dev/null; then
    echo "错误：未找到 nova 命令，请确保已安装 python-novaclient。"
    exit 1
fi

# 定义需要监控的状态列表（可根据需要增删）
STATES=("ACTIVE" "HARD_REBOOT" "REBUILD" "SHUTOFF")

echo "开始监控，每分钟输出一次包含 'gg' 的实例各状态数量（按 Ctrl+C 停止）..."

while true; do
    timestamp=$(date "+%Y-%m-%d %H:%M:%S")

    # 执行 awk 统计，输出四个数字，顺序对应 STATES 列表中的状态
    counts=$(nova list 2>/dev/null | awk -F'|' '
        NR>3 && NF>3 {
            name=$3; status=$4;
            gsub(/^[ \t]+|[ \t]+$/, "", name);
            gsub(/^[ \t]+|[ \t]+$/, "", status);
            if (name ~ /gg/) {
                if (status == "ACTIVE") active++;
                else if (status == "HARD_REBOOT") hard_reboot++;
                else if (status == "REBUILD") rebuild++;
                else if (status == "SHUTOFF") shutoff++;
            }
        }
        END {
            # 输出四个计数值，若变量未定义则输出0
            print (active?active:0), (hard_reboot?hard_reboot:0), (rebuild?rebuild:0), (shutoff?shutoff:0)
        }')

    # 如果 nova list 执行失败（如认证过期），counts 可能为空
    if [ -z "$counts" ]; then
        echo "[$timestamp] 错误：无法获取 nova list 输出，请检查认证。"
    else
        # 将四个数字读入对应变量（顺序：ACTIVE, HARD_REBOOT, REBUILD, SHUTOFF）
        read a h r s <<< "$counts"
        echo "[$timestamp] ACTIVE: $a, HARD_REBOOT: $h, REBUILD: $r, SHUTOFF: $s"
    fi

    sleep 60
done