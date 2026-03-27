# -*- coding: utf-8 -*-
import copy
from docx import Document
from docx.shared import Pt, RGBColor, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.oxml import OxmlElement
import docx

def clear_cell(cell):
    """清空单元格内容但保留格式"""
    for para in cell.paragraphs:
        for run in para.runs:
            run.text = ''
    while len(cell.paragraphs) > 1:
        p = cell.paragraphs[-1]._element
        p.getparent().remove(p)
    cell.paragraphs[0].clear()

def set_cell_text(cell, text, bold=False, font_size=10.5):
    """设置单元格文字"""
    clear_cell(cell)
    para = cell.paragraphs[0]
    run = para.add_run(text)
    run.font.size = Pt(font_size)
    run.bold = bold

def add_paragraph_to_cell(cell, text, bold=False, font_size=10.5):
    """向单元格追加段落"""
    para = cell.add_paragraph()
    run = para.add_run(text)
    run.font.size = Pt(font_size)
    run.bold = bold
    return para

# ============================================================
# 内容定义
# ============================================================

PATENT_NAME = "一种服务器驱动的终端网络状态自适应配置与故障自愈系统及方法"

KEYWORDS = """中文关键字：网络状态感知、自适应网络配置、终端管理、故障自愈、IP冲突检测、多维指标监测、版本化配置管理、智能回滚、多终端协同修复、预测性配置调整
English Keywords：Network State Awareness, Adaptive Network Configuration, Terminal Management, Self-healing, IP Conflict Detection, Multi-dimensional Metrics, Versioned Configuration Management, Intelligent Rollback, Multi-terminal Coordinated Repair, Predictive Configuration Adjustment"""

PRIOR_ART = """1. 现有技术概述

（1）终端自动网络配置领域
现有终端网络配置方案以零接触供应（Zero-Touch Provisioning）为主要形态，代表性专利包括：
· CN101237466B（华为）：终端预存服务器地址，在PDP请求因"配置错误"被拒绝时，自动触发连接配置服务器重新获取参数，属于单一故障类型触发的被动式响应；
· CN110191008A（中国联通）：服务器根据终端身份标识映射配置参数并下发，属于静态初始供应，不涉及运行期动态调整；
· CN101350734B：通过OMCI信道向CPE设备自动下发ACS地址完成初始注册，仅解决初始化问题，无运行期自适应能力；
· CN1558606A：终端出厂预存管理服务器域名，开机自动下载配置文件，属于一次性零接触供应，无故障感知与修复机制。

（2）网络故障自动修复领域
· CN103001801A（360奇虎）：客户端集成诊断工具包，覆盖网卡硬件、DHCP/DNS服务、浏览器代理、LSP/Winsock等检测，在本地执行修复，属于纯客户端侧单机修复方案，不涉及服务器协同；
· CN102447572A（中国电信）：客户端软件检测宽带故障后上传诊断数据，管理平台下发修复指令，属于被动式触发（故障发生后才响应），且故障诊断维度有限；
· CN100339848C（联想）：利用智能卡存储网络配置并在OS启动时恢复，属于单机本地恢复方案，无服务端协同能力。

（3）特定类型故障处理领域
· CN105577853A：仅针对IP网段冲突的单一故障类型进行自动解决，不涵盖DNS、网关、路由等其他故障；
· CN103957286B（360）：仅针对DNS故障（含劫持检测）进行检测和修复，不涉及IP层及以下故障；
· CN106210174A：仅针对VPN场景下的IP地址冲突问题进行处理，适用范围受限。

2. 现有技术缺点

（1）被动触发，无预测能力：现有所有方案均在故障已发生或业务已受损后才触发响应，缺乏对网络状态恶化趋势的预测与提前干预机制，用户已感知到故障再执行修复，体验损失不可避免。

（2）故障处理维度单一，缺乏跨层协同：现有方案分别针对IP冲突（CN105577853A）、DNS故障（CN103957286B）、宽带连接故障（CN102447572A）独立处理，当多层故障共存时（如IP冲突引发DNS请求异常，进而导致应用层连接失败），无法在一次事务中协同修复所有受影响层，存在修复不完整或修复顺序错误导致次生故障的问题。

（3）无版本化配置管理与自动回滚：现有方案推送配置后不进行效果验证，若推送的配置参数导致网络状态进一步恶化，无自动回滚机制保障，依赖人工介入，增加运维负担和业务中断时间。

（4）多终端修复缺乏事务性保证：在多终端教育/企业环境中，现有方案对各终端独立处理，当同一子网内多台终端存在相互关联的配置冲突时（如多台终端IP地址相互冲突、重新分配后需统一更新路由条目），缺乏跨终端的事务协调机制，容易出现部分终端修复后引发其他终端新的冲突。"""

KEY_INVENTIONS = """本发明的三个关键发明点及其技术效果如下：

【发明点一】多维网络状态实时感知与预测性配置自动调整机制
· 发明内容：部署分层网络状态采集探针，从L2（ARP/MAC层：冲突次数、广播风暴帧率）、L3（IP/子网层：地址冲突标志、地址池利用率）、L4/应用层（DNS解析成功率、网关可达性、路由跳数异常）、链路质量（带宽利用率、时延、丢包率）四个维度持续采集状态向量S(t)，构建轻量级异常预测模型计算未来Δ时间内发生网络故障的概率P_fault(t+Δ)，以及综合健康评分Score。当P_fault或Score触及预设阈值时，系统在故障真正中断业务前即主动生成并推送配置调整方案。
· 技术效果：将网络配置调整从"故障发生后响应"提前为"故障发生前干预"，消除用户感知的网络中断时间；多维度感知显著提升异常识别准确率，减少误报。

【发明点二】多层协同故障诊断与事务性原子修复机制
· 发明内容：服务器对检测到的网络异常执行结构化三层诊断（L2→L3→L4/应用层），构建故障关联图进行根因分析（Root Cause Analysis），将各层修复操作（IP重分配、DNS配置更新、路由修复）封装为一个原子事务（Transaction ID: TXN_ID）。事务采用两阶段提交：第一阶段服务器向所有受影响终端下发修复配置；第二阶段等待全部终端确认应用成功后统一提交；任意终端失败超过阈值则全事务回滚，确保同一子网内多终端的配置一致性。
· 技术效果：一次事务同时修复IP冲突、DNS异常、路由故障等多层问题，避免分步修复引发的次生故障和重复干预；事务性保证多终端配置的原子一致性，消除部分成功引发新冲突的问题。

【发明点三】版本化配置快照管理与智能效果验证回滚机制
· 发明内容：服务端维护每台终端的版本化配置历史（Snapshot_v1, v2, v3...），每次推送配置前自动创建新版本快照（含配置参数、时间戳、触发事件、SHA-256校验哈希）。配置下发后启动验证窗口T_verify（默认30秒），持续采集调整后的多维状态指标，计算评分改善量ΔScore。若ΔScore为负（状态恶化）或出现新异常，则自动触发回滚——服务器向受影响终端推送上一个known-good版本配置，无需人工介入；已确认有效的版本被标记为known-good状态，后续可作为回滚基准。
· 技术效果：形成"推送→验证→确认/回滚"的完整闭环，将配置错误导致的网络中断时间控制在T_verify以内；版本化历史支持故障溯源和配置变更审计，降低运维排障复杂度。"""

TECHNICAL_DETAIL = """1. 系统总体架构（参见图1）

本系统采用三层架构：
· 管控决策层（部署于管理服务器）：网络状态感知引擎（NSE）、配置策略计算模块（CPM）、多终端协同调度器（MTS）、版本化配置仓库（VCR）；
· 网络状态采集层：ARP/MAC层探针（L2冲突检测）、IP/子网层探针（IP冲突与地址池监控）、DNS/路由层探针（解析率与路由可达性）、链路质量探针（带宽/时延/丢包率）；
· 终端执行层（受管终端）：配置执行代理（CEA）、自愈执行引擎（SHE）、状态上报模块（SRM）、配置快照代理（CSA）。

2. 发明点一详细流程（参见图2：网络状态感知与预测性配置调整流程）

步骤M1：建立基线档案
  系统初始化时为每台受管终端建立网络配置基线档案：
  Baseline = {IP, Subnet_Mask, Default_GW, DNS_Primary, DNS_Secondary, VLAN_ID, MTU}

步骤M2：多维状态采集
  每T_sample=10秒，通过分层探针采集状态向量：
  S(t) = {bandwidth_util, latency_ms, packet_loss_rate,
          arp_conflict_count, broadcast_storm_rate,
          ip_collision_flag, dhcp_pool_util,
          dns_fail_rate, dns_hijack_flag,
          gw_reachable, route_anomaly_flag}

步骤M3：预测与评分计算
  · 将过去K个采样点的状态序列输入预测模型，计算P_fault(t+Δ)（Δ=60s）；
  · 计算综合健康评分：
    Score = W1·(1-BW_util) + W2·(1-latency/Th_latency) +
            W3·(1-loss_rate) + W4·dns_ok_rate + W5·gw_reachable
    （各权重Wi之和=1，可根据网络场景动态调整）

  触发条件（满足任意一项）：
  · P_fault > 0.70（预测模型输出）
  · Score < T_score（综合评分低于阈值，默认0.75）
  · 任意单项指标超红线：ARP冲突>10次/分钟、IP冲突=true、DNS失败率>30%、网关不可达

步骤M4：配置策略生成
  查询配置策略库，生成配置差量包：
  Delta = {new_ip?, new_mask?, new_gw?,
           new_dns_primary?, new_dns_secondary?,
           new_vlan?, new_mtu?, static_route_additions[]}
  生成版本快照并调用多终端协同调度器批量推送。

步骤M5：推送与验证
  推送完成后启动T_verify=30s验证窗口，采集调整后指标计算ΔScore：
  · ΔScore > 0：确认有效，标记当前版本为known-good；
  · ΔScore ≤ 0 或出现新故障：触发智能回滚（见发明点三）。

3. 发明点二详细流程（参见图3：多层协同故障诊断与事务性修复流程）

步骤R1：L2层诊断（ARP/MAC）
  发送ARP探测包，检测同一子网内MAC地址冲突及广播风暴帧率。
  记录冲突终端集合：Conflict_L2 = {(mac_a, terminal_id_a), (mac_b, terminal_id_b), ...}

步骤R2：L3层诊断（IP/子网）
  扫描DHCP地址池使用情况，检测重复IP分配，验证子网掩码一致性。
  记录冲突IP集合：Conflict_L3 = {ip_list[], pool_exhausted_flag, mask_mismatch_list[]}

步骤R3：L4/应用层诊断（DNS/路由/网关）
  并行执行：
  · DNS诊断：发送标准查询测试包，统计解析成功率，检测响应IP是否匹配白名单（防劫持）；
  · 网关诊断：连续发送5次ICMP请求，记录可达性与RTT；
  · 路由诊断：Traceroute关键目标，检测路由环路与异常跳数。
  记录：Fault_App = {dns_state, dns_hijacked, gw_state, route_anomaly}

步骤R4：根因分析与事务构建
  基于三层诊断结果构建故障关联图，识别根因（如IP冲突→ARP混乱→DNS解析失败属同一根因）；
  生成原子事务修复计划，分配TXN_ID：
  TXN = {txn_id, operations: [IP重分配, DNS更新, 路由修复, 网关配置], affected_terminals[]}

步骤R5：两阶段提交
  Phase-1（准备）：向所有受影响终端预发修复配置，等待终端返回PREPARED确认；
  Phase-2（提交）：全部PREPARED后发送COMMIT指令，终端正式应用配置并返回SUCCESS；
  若超时或任意终端返回ABORT，则发送全局ROLLBACK回滚事务。

4. 发明点三详细流程（参见图5：版本化配置管理与回滚时序）

步骤V1：版本快照创建
  每次推送配置前创建版本快照：
  Snapshot = {version_id, config_full, delta_from_prev, timestamp,
              trigger_event, sha256_hash, status: "pending"}

步骤V2：验证窗口监测
  推送完成后启动T_verify监测，采集多时间点后指标：S_after(t+5s), S_after(t+15s), S_after(t+30s)
  计算ΔScore = Score_after_avg - Score_before

步骤V3：状态标记
  · ΔScore > 0 且无新异常 → status = "known-good"，可作为未来回滚基准；
  · ΔScore ≤ 0 或出现新异常 → status = "invalid"，立即触发回滚；

步骤V4：自动回滚
  查询版本仓库找到最近的known-good版本（Snapshot_v(n-1)）；
  通过多终端协同调度器推送回滚配置至受影响终端；
  回滚完成后重新进入T_verify验证，确认指标恢复；
  生成告警通知管理员，附带故障原因分析报告。

步骤V5：版本生命周期管理
  · 保留最近N_max=10个版本快照（可配置）；
  · 超出上限时清理最旧的非known-good版本；
  · known-good版本可配置保留期（默认7天）；
  · 全部版本变更记录纳入审计日志，支持合规查询。

5. 关键数据结构

（1）终端网络状态向量（每10秒采集一次）：
  S(t) = {terminal_id, timestamp, bandwidth_util[0,1], latency_ms,
          packet_loss_rate[0,1], arp_conflict_count, ip_collision: bool,
          dhcp_pool_util[0,1], dns_fail_rate[0,1], dns_hijack: bool,
          gw_ping_rtt_ms, gw_reachable: bool, route_anomaly: bool}

（2）配置差量包（推送单元）：
  Delta = {version_id, terminal_id_list[], txn_id,
           new_ip?: string, new_mask?: string, new_gw?: string,
           new_dns_primary?: string, new_dns_secondary?: string,
           new_vlan?: int, new_mtu?: int,
           add_static_routes?: [{dest, mask, gw}],
           del_static_routes?: [{dest}]}

（3）版本快照记录：
  Snapshot = {version_id, terminal_id, timestamp: ISO8601,
              config_full: {ip, mask, gw, dns_p, dns_s, vlan, mtu, routes[]},
              delta_from_prev: Delta,
              trigger_event: string,
              sha256_hash: string,
              status: enum{pending, known-good, invalid, archived}}"""

DRAWINGS_DESC = """附图说明（图纸以PlantUML代码形式单独提供，见附件diagrams_patent3.puml）：

图1：系统总体架构图
  展示管控决策层（网络状态感知引擎NSE、配置策略计算模块CPM、多终端协同调度器MTS、版本化配置仓库VCR）、网络状态采集层（L2/L3/L4/链路质量四类探针）、终端执行层（配置执行代理CEA、自愈执行引擎SHE、状态上报模块SRM、配置快照代理CSA）三层架构及与DHCP/DNS/网关外部系统的交互数据流。

图2：网络状态实时感知与预测性配置自动调整流程图（方法类流程图）
  展示系统初始化建立基线→定时采集多维状态向量→预测模型计算P_fault→触发条件判断→策略生成与配置推送→验证窗口监测→确认或回滚的完整闭环流程，含异常处理分支（部分终端失败重试、验证超时回滚）。

图3：多层协同故障诊断与事务性自愈修复流程图（方法类流程图）
  展示L2（ARP/MAC）→L3（IP/子网）→L4/应用层（DNS/路由/网关）三层诊断流程，以及根因分析→事务构建→两阶段提交（Phase-1准备/Phase-2提交）→全局回滚的完整事务修复流程。

图4：多终端协同网络重配置与IP地址空间管理示意图（系统结构图）
  以教室网段192.168.1.0/24为例，展示正常终端组、冲突终端组（IP冲突）、DNS异常终端、网关不可达终端的分组管理，以及管理服务器通过IP地址池管理器（IPAM）、版本化配置仓库协同完成多终端统一重配置的过程。

图5：版本化配置管理与智能回滚时序图（时序图）
  展示感知引擎触发→版本快照创建→配置推送→终端执行确认→验证窗口监测→指标改善（标记known-good）或指标恶化（自动回滚至上一known-good版本）的完整时序交互过程。"""

TERMINOLOGY = """NSE    Network State Engine                  网络状态感知引擎
CPM    Configuration Policy Module             配置策略计算模块
MTS    Multi-Terminal Scheduler                多终端协同调度器
VCR    Versioned Configuration Repository      版本化配置仓库
CEA    Configuration Execution Agent           配置执行代理
SHE    Self-Healing Engine                     自愈执行引擎
SRM    Status Report Module                    状态上报模块
CSA    Configuration Snapshot Agent            配置快照代理
IPAM   IP Address Management                   IP地址管理
ARP    Address Resolution Protocol             地址解析协议
DHCP   Dynamic Host Configuration Protocol     动态主机配置协议
DNS    Domain Name System                      域名系统
MTU    Maximum Transmission Unit               最大传输单元
VLAN   Virtual Local Area Network              虚拟局域网
TXN    Transaction                             事务
ICMP   Internet Control Message Protocol       互联网控制消息协议
RTT    Round-Trip Time                         往返时延
SHA-256  Secure Hash Algorithm 256-bit         安全散列算法256位
RCA    Root Cause Analysis                     根因分析
TLS    Transport Layer Security                传输层安全协议
ZTP    Zero-Touch Provisioning                 零接触供应"""

# ============================================================
# 生成文档
# ============================================================
doc = Document('F:/261/zhuanli/技术交底-模板.docx')
table = doc.tables[0]

def fill_row_cols123(row_idx, text):
    row = table.rows[row_idx]
    cell = row.cells[1]
    set_cell_text(cell, text, font_size=10.5)
    for ci in [2, 3]:
        c = row.cells[ci]
        if c._element is not cell._element:
            set_cell_text(c, '', font_size=10.5)

def fill_big_row(row_idx, text):
    row = table.rows[row_idx]
    cell = row.cells[0]
    clear_cell(cell)
    para = cell.paragraphs[0]
    lines = text.split('\n')
    run = para.add_run(lines[0])
    run.font.size = Pt(10.5)
    for line in lines[1:]:
        p = cell.add_paragraph()
        r = p.add_run(line)
        r.font.size = Pt(10.5)
    for ci in [1, 2, 3]:
        c = row.cells[ci]
        if c._element is not cell._element:
            clear_cell(c)

# Row 0: 专利申请名称
fill_row_cols123(0, PATENT_NAME)

# Row 1: 专利申请类型
row1 = table.rows[1]
for ci in [1, 2, 3]:
    c = row1.cells[ci]
    if c._element is not row1.cells[1]._element or ci == 1:
        try:
            set_cell_text(c, '☑发明专利  □实用新型  □外观设计', font_size=10.5)
        except:
            pass
        break

# Row 2: 发明人姓名
fill_row_cols123(2, '（请填写发明人姓名）')

# Row 3: 中英文检索关键字
fill_row_cols123(3, KEYWORDS)

# Row 4: 分类
row4 = table.rows[4]
for ci in [1, 2, 3]:
    c = row4.cells[ci]
    if c._element is not row4.cells[max(0, ci-1)]._element or ci == 1:
        try:
            set_cell_text(c, '☑核心技术型  □外围应用型  □规避设计型  □预研型  □其他（）', font_size=10.5)
        except:
            pass
        break

# Row 5: 发明人代表 / 联系电话
row5 = table.rows[5]
row5.cells[1].paragraphs[0].clear()
row5.cells[1].paragraphs[0].add_run('（请填写发明人代表姓名）').font.size = Pt(10.5)
row5.cells[3].paragraphs[0].clear()
row5.cells[3].paragraphs[0].add_run('（请填写联系电话）').font.size = Pt(10.5)

# Row 6: Email
fill_row_cols123(6, '（请填写Email）')

# Row 7: 身份证
fill_row_cols123(7, '（请填写身份证号码）')

# Row 8: 现有技术
fill_big_row(8, PRIOR_ART)

# Row 9: 关键发明点
fill_big_row(9, KEY_INVENTIONS)

# Row 10: 技术方案详细
fill_big_row(10, TECHNICAL_DETAIL)

# Row 11: 附图说明
fill_big_row(11, DRAWINGS_DESC)

# Row 12: 术语解释
fill_big_row(12, TERMINOLOGY)

output_path = 'F:/261/zhuanli/技术交底-终端网络自适应配置与故障自愈.docx'
doc.save(output_path)
print(f'Saved: {output_path}')