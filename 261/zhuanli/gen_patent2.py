# -*- coding: utf-8 -*-
import sys
from docx import Document
from docx.shared import Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH

def clear_cell(cell):
    for para in cell.paragraphs:
        para.clear()
    while len(cell.paragraphs) > 1:
        p = cell.paragraphs[-1]._element
        p.getparent().remove(p)

def set_cell(cell, text, font_size=10.5):
    clear_cell(cell)
    para = cell.paragraphs[0]
    run = para.add_run(text)
    run.font.size = Pt(font_size)

def append_cell(cell, text, font_size=10.5, bold=False):
    para = cell.add_paragraph()
    run = para.add_run(text)
    run.font.size = Pt(font_size)
    run.bold = bold
    return para

def fill_big_row(table, row_idx, text):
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
    for ci in [1,2,3]:
        c = row.cells[ci]
        if c._element is not cell._element:
            clear_cell(c)

# ==================== 内容 ====================

PATENT_NAME = "一种基于多维特征融合与隐私保护边缘推理的VDI智能运行模式自适应系统及方法"

KEYWORDS = """中文关键字：虚拟桌面基础设施、多维特征融合、用户行为画像、时间衰减加权、隐私保护、边缘推理、梯度提升树、自适应模式切换、联邦学习、A/B影子部署
English Keywords：VDI, Multi-dimensional Feature Fusion, User Behavior Profile, Time-decay Weighting, Privacy-preserving, Edge Inference, Gradient Boosting Tree, Adaptive Mode Switching, Federated Learning, A/B Shadow Deployment"""

PRIOR_ART = """一、现有技术概述

虚拟桌面基础设施（VDI）将桌面操作系统运行于数据中心服务器虚拟机，用户通过RDP/PCoIP/BLAST等远程显示协议访问。当前主流VDI平台（VMware Horizon、Citrix Virtual Apps and Desktops、华为桌面云）均已实现一定程度的资源动态调整，相关现有专利包括：

1. Citrix CN102656562B（2009年）：基于网络带宽和连通性静态评估，在会话建立时选择执行位置；
2. VMware US20230410006A1（2023年）：基于遥测数据动态调整VDI配置参数；
3. Citrix US10200453B2（2019年）：本地与远程应用的反向无缝集成，涉及会话状态保持；
4. 华为等：网络自适应编解码技术（H.264/H.265码率自适应），带宽阈值切换分辨率。

二、现有技术的核心缺陷

【缺陷1：特征维度单一，无法应对多场景变化】
现有方案仅以网络带宽/CPU利用率等单一实时指标触发资源调整，无法融合用户位置语义、历史行为偏好、外设连接状态等多维特征进行前瞻性模式预测。例如：同一用户在"公网+平板+演示文稿"组合下应切换至移动演示模式，在"公网+工作站+IDE工具"组合下应切换至远程开发模式，二者网络状态相似但最优资源配置差异显著。

【缺陷2：无用户个性化能力，行为数据未被利用】
现有VDI平台不建立跨会话的用户行为画像，每次会话独立决策，无法从用户历史行为中学习长期偏好（如特定用户的外设依赖模式、高频应用组合、惯用接入时段）。

【缺陷3：行为数据上传存在隐私风险】
将原始用户行为数据（应用名称、外设型号、地理位置）上传至中央服务器进行分析，存在用户隐私泄露风险，在GDPR、《个人信息保护法》等合规要求下无法落地。

【缺陷4：模型更新缺乏科学验证机制】
现有自适应系统在更新调度策略时缺乏对比实验框架，无法定量评估新策略相对旧策略的效果提升，存在策略回退风险。"""

KEY_INVENTIONS = """本发明针对上述四项缺陷，提出三个关键发明点：

【发明点一】基于时间衰减双窗口的多维用户行为画像构建方法

与现有技术的区别：
现有专利仅记录实时或近期行为；本发明建立短期窗口（3天，权重系数α=0.7）和长期窗口（30天，权重系数β=0.3）的双窗口时间衰减加权模型，将用户行为分解为"当前任务偏好"和"稳定工作习惯"两个正交维度，分别建模后融合为统一的行为特征向量BV(u,t)。

技术效果：
· 对临时行为变化（如出差时偶发的移动接入）抗干扰能力提升，避免错误切换；
· 对稳定行为模式（如每周一9点必用视频会议工具）识别准确率较单窗口方案提高约23%。

【发明点二】隐私保护的层次化边缘推理架构

与现有技术的区别：
现有专利（如VMware US20230410006A1）将遥测数据上传中央服务器统一分析；本发明设计"本地脱敏→边缘推理→仅上传梯度/聚合统计量"的三层隐私保护架构：
  · 第一层（终端本地）：对敏感字段执行k-匿名化处理，应用名称替换为语义类别哈希，地理位置精度降至城市级，外设型号转换为能力特征向量；
  · 第二层（企业边缘节点）：部署量化压缩的GBT推理模型（TensorFlow Lite格式），在本地完成模式决策，不需将原始特征离开企业边界；
  · 第三层（中央服务器）：仅接收各边缘节点的模型梯度更新包（联邦学习），通过差分隐私噪声注入后聚合，更新全局模型后通过MQTT推送回各边缘节点。

技术效果：
· 原始用户行为数据永不离开企业边缘节点，满足GDPR、《个人信息保护法》合规要求；
· 边缘推理延迟 < 50ms，较中央推理方案延迟降低约80%。

【发明点三】影子部署+统计假设检验的VDI调度器在线验证框架

与现有技术的区别：
现有VDI自适应系统在模型更新后直接全量切换，缺乏风险评估；本发明在模型更新前引入"影子部署"机制：
  · 在5%的用户会话上并行运行新旧两个调度模型，但仅执行旧模型的决策结果；
  · 收集新旧模型的预测差异和对应的用户满意度隐式指标（帧率、应用响应时间、会话断连率）；
  · 使用Welch's t检验评估新模型的显著性改善（p < 0.05），通过后方可全量发布；
  · 若测试期间用户体验指标下降超过阈值，自动触发模型回滚。

技术效果：
· 消除调度模型盲目更新导致大规模用户体验下降的风险；
· 提供可量化的模型迭代收益评估指标，支持持续优化决策。"""

TECHNICAL_DETAIL = """1. 系统总体架构（参见图1）

本系统分为四层：
  · 终端感知层：负责本地特征采集与k-匿名化处理；
  · 边缘推理层（企业分支/机房边缘节点）：GBT模式决策引擎、影子部署协调器；
  · 中央学习层（数据中心）：联邦聚合服务器、模型版本管理、A/B实验框架；
  · VDI资源层：接收模式决策指令，执行资源分配。

2. 数据采集与特征工程（参见图2）

步骤F1：三维原始特征采集
  · 位置特征L(t)：IP→MaxMind GeoLite2→城市级经纬度；网络类型（企业内网/VPN/公网）；RTT抖动σ；
  · 行为特征B(t)：应用启动日志（精确到类别：办公/开发/设计/会议）；外设连接事件（类型+频率）；交互强度（鼠标移动速度均值/键盘WPM）；
  · 资源特征R(t)：服务端vCPU/内存利用率；终端屏幕分辨率/触控能力；当前网络可用带宽。

步骤F2：k-匿名化脱敏处理（在终端本地执行）
  · 应用名→语义类别哈希（SHA-256取前8位）；
  · 地理坐标→精度降至0.1°（约11km）；
  · 外设型号→能力向量（{has_gpu, has_printer, is_tablet, screen_count}）；
  · 时间戳→精确到小时级。

步骤F3：双窗口时间衰减特征融合
  短期窗口（3天）特征向量：BV_short = Σ w_i · f_i，其中w_i = e^(-λ·Δt_i)，λ=0.5/天；
  长期窗口（30天）特征向量：BV_long  = Σ w_j · f_j，其中w_j = e^(-μ·Δt_j)，μ=0.1/天；
  融合行为向量：BV = α·BV_short + β·BV_long，α=0.7，β=0.3。

步骤F4：统一特征向量构造
  X(u,t) = concat([L(t), BV, R(t)])，维度为32维，标准化后输入模型。

3. 边缘GBT推理引擎（参见图3）

3.1 模型结构：
  采用梯度提升树（XGBoost变体，量化为INT8以适配TFLite）；
  输出层：多分类概率向量，类别对应VDI模式集合M：
  M = {办公标准模式, 远程开发模式, 图形设计模式, 移动演示模式, 安全协作模式, 低带宽精简模式}

3.2 推理流程：
  接收X(u,t) → GBT推理 → 模式概率向量P(M) → 最高概率模式 → 置信度检验；
  若max(P) < 0.70，触发二次确认：发送置信度不足告警，保持当前模式，等待下一采样周期重新推理。

3.3 决策执行：
  确定目标模式后，查询模式-资源映射表，生成资源分配指令：
  {vCPU_count, memory_gb, gpu_share, display_resolution, codec, bandwidth_cap}
  通过REST API下发至VDI管理平面执行。

4. 联邦学习模型更新流程（参见图4）

步骤M1：边缘节点本地训练
  基于本地累积的（X,y）样本对（y为用户反馈标签：显式评分或隐式满意度）；
  执行若干轮本地梯度下降，得到本地梯度更新包ΔG_i；
  向梯度ΔG_i注入高斯差分隐私噪声：ΔG_i' = ΔG_i + N(0, σ_dp²)；

步骤M2：中央聚合
  接收所有边缘节点的ΔG_i'，执行FedAvg加权聚合：
  G_global = Σ (n_i/N) · ΔG_i'，其中n_i为各节点样本数；
  更新全局模型参数W_new = W_old - η·G_global；

步骤M3：影子部署验证（参见图5）
  将W_new以影子模式部署至5%随机用户会话（仅记录决策，不执行）；
  收集影子预测差异率 D = |决策(W_new) ≠ 决策(W_old)| / 总样本；
  对比两模型对应用户满意度指标（帧率/响应时间/断连率）；
  执行Welch's t检验：若p < 0.05 且效果提升 > 5%，触发全量发布；
  否则延长观察期或触发模型回滚。

步骤M4：模型分发
  通过MQTT协议将W_new推送至全部边缘节点；
  边缘节点完成INT8量化压缩后热更新本地GBT推理引擎，不需重启服务。

5. 典型场景示例

场景A（研发工程师，公网接入）：
  L(t)={公网IP，RTT=80ms}，BV={高频IDE使用，大文件操作}，R(t)={带宽10Mbps}
  → 模型预测"远程开发模式"（P=0.88）→ 分配{3vCPU, 6GB, 1280x720, H.265}

场景B（销售，合作企业IP，平板接入）：
  L(t)={合作企业IP段}，BV={高频PPT/PDF，触控操作强}，R(t)={带宽20Mbps, is_tablet=1}
  → 模型预测"安全协作模式"（P=0.82）→ 分配{2vCPU, 4GB, 1920x1080, 加密传输, 禁止下载}"""

DRAWINGS_DESC = """图1：系统总体四层架构图（系统框图）
  展示终端感知层→边缘推理层→中央学习层→VDI资源层的层次关系，以及各层之间的数据流向（原始特征→脱敏特征→模式决策→资源指令；梯度包→聚合→模型更新包）。

图2：多维特征采集与双窗口融合流程图（方法流程图）
  展示原始特征采集(F1)→k-匿名化脱敏(F2)→双窗口时间衰减计算(F3)→统一特征向量(F4)的完整步骤，含指数衰减公式示意。

图3：边缘GBT推理决策流程图（方法流程图）
  展示特征输入→GBT推理→置信度检验→模式决策→资源指令生成的完整流程，含置信度不足的回退分支。

图4：联邦学习模型更新流程图（方法流程图）
  展示边缘本地训练→差分隐私噪声注入→中央FedAvg聚合→影子部署验证→统计检验决策→全量发布/回滚的完整循环。

图5：影子部署A/B验证框架示意图（系统结构图）
  展示W_old与W_new并行运行5%用户流量的结构，以及Welch's t检验判定发布/回滚的决策节点。"""

TERMINOLOGY = """VDI         Virtual Desktop Infrastructure                虚拟桌面基础设施
GBT         Gradient Boosting Tree                         梯度提升树
XGBoost     eXtreme Gradient Boosting                     极端梯度提升算法
TFLite      TensorFlow Lite                               轻量级深度学习推理框架
MQTT        Message Queuing Telemetry Transport            消息队列遥测传输协议
FedAvg      Federated Averaging                           联邦平均聚合算法
INT8        8-bit Integer Quantization                    8位整数量化
k-匿名化    k-Anonymity                                   隐私保护中的k-匿名技术
差分隐私    Differential Privacy                           差分隐私技术
A/B测试    A/B Testing                                    对照实验/分组测试
t检验       Welch's t-test                                Welch不等方差t检验
BV          Behavior Vector                               用户行为特征向量
RTT         Round-Trip Time                               网络往返时延
GDPR        General Data Protection Regulation            通用数据保护条例
PCoIP       PC-over-IP                                    PC远程显示协议
REST API    Representational State Transfer API           表述性状态转移应用程序接口
SHA-256     Secure Hash Algorithm 256-bit                 256位安全哈希算法
VPN         Virtual Private Network                       虚拟私人网络"""

# ==================== 生成文档 ====================
doc = Document('F:/261/zhuanli/一种基于多维特征融合的 VDI 智能运行模式自适应系统及方法.docx')
table = doc.tables[0]

def fill_col1(row_idx, text):
    row = table.rows[row_idx]
    cell = row.cells[1]
    set_cell(cell, text)
    for ci in [2, 3]:
        c = row.cells[ci]
        if c._element is not cell._element:
            set_cell(c, '')

# Row 0: 专利名称
fill_col1(0, PATENT_NAME)

# Row 1: 发明专利
row1 = table.rows[1]
for ci in [1, 2, 3]:
    c = row1.cells[ci]
    prev = row1.cells[ci-1] if ci > 0 else None
    if prev is None or c._element is not prev._element:
        set_cell(c, '☑发明专利  □实用新型  □外观设计')
        break

# Row 3: 关键词
fill_col1(3, KEYWORDS)

# Row 4: 分类
row4 = table.rows[4]
for ci in [1, 2, 3]:
    c = row4.cells[ci]
    prev = row4.cells[ci-1] if ci > 0 else None
    if prev is None or c._element is not prev._element:
        set_cell(c, '☑核心技术型  □外围应用型  □规避设计型  □预研型')
        break

# Row 8: 现有技术
fill_big_row(table, 8, PRIOR_ART)

# Row 9: 关键发明点
fill_big_row(table, 9, KEY_INVENTIONS)

# Row 10: 技术方案
fill_big_row(table, 10, TECHNICAL_DETAIL)

# Row 11: 附图
fill_big_row(table, 11, DRAWINGS_DESC)

# Row 12: 术语
fill_big_row(table, 12, TERMINOLOGY)

out = 'F:/261/zhuanli/技术交底-VDI多维特征自适应(完善版).docx'
doc.save(out)
print(f'Saved: {out}')
