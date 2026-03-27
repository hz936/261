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
    # 清掉多余段落只保留一个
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

PATENT_NAME = "一种基于应用负载特征预测与课程场景感知的VDI主动预迁移方法及系统"

KEYWORDS = """中文关键字：虚拟桌面基础设施、虚拟操作系统基础设施、桌面虚拟化、负载预测、主动预迁移、GPU感知调度、课程表驱动、应用级检查点、教育机房、分层镜像
English Keywords：VDI, VOI, Desktop Virtualization, Workload Prediction, Proactive Migration, GPU-aware Scheduling, Timetable-driven, Application-level Checkpoint, Education Lab, Layered Image"""

PRIOR_ART = """1. 现有技术概述

虚拟桌面基础设施（VDI）将桌面操作系统运行于数据中心服务器虚拟机中，用户通过远程显示协议（RDP/PCoIP/BLAST）访问。代表产品包括VMware Horizon、Citrix Virtual Apps and Desktops、华为桌面云等。

虚拟操作系统基础设施（VOI）将OS镜像集中存储于服务器，终端通过PXE/iSCSI启动后在本地硬件执行OS，代表产品包括深信服VOI、锐捷RCI等。

2. 现有技术缺点

（1）VDI的固有缺陷：
  · 强网络依赖：全部计算在服务端，网络中断即业务中断；
  · 服务器资源瓶颈：高并发时CPU/内存竞争激烈，用户体验下降；
  · 本地算力浪费：现代终端具备i5/i7+独立GPU，在VDI架构下完全闲置；
  · 图形性能严重受限：AutoCAD、SolidWorks、视频剪辑等GPU密集型应用在VDI下帧率极低，服务器端GPU虚拟化（vGPU）成本极高。

（2）现有VDI/VOI切换方案的缺陷：
  · 被动响应式：现有专利（Citrix CN102656562B、天科CN113220398B）均在网络已降级或负载已过载后才触发切换，切换时用户已感知明显卡顿；
  · 粗粒度切换：现有方案以整个桌面会话/虚拟机为切换单元，迁移数据量达数GB，切换耗时长；
  · 不感知教学业务语义：现有方案不与教务系统对接，无法根据课程表、学科类型提前准备合适的桌面交付模式；
  · VM级快照代价高：现有内存快照（Red Hat US9043454B2、VMware US9575688B2）针对整个VM，包含完整内存镜像，迁移数据量大且需挂起虚拟机，无法实现真正无感切换。"""

KEY_INVENTIONS = """本发明的三个关键发明点及其技术效果如下：

【发明点一】基于应用行为特征序列的GPU需求预测与主动预迁移机制
  · 发明内容：在VDI运行期间持续采集应用程序类型、操作文件类型（.blend/.psd/.dwg/.mp4等）、图形API调用频率（DirectX/OpenGL/CUDA调用次数）三维特征，构建GPU需求预测模型P_gpu(t+Δ)，在用户触发GPU密集操作之前，提前完成VOI镜像差量下发和客户端环境预热。
  · 技术效果：将用户感知切换延迟从现有技术的数十秒降低至趋近于零；避免了被动触发导致的体验断层。

【发明点二】单应用进程粒度的混合模式执行与应用内细粒度状态检查点（ALC）
  · 发明内容：以单个应用进程而非整个桌面会话为切换单元，使同一用户桌面的不同应用可同时处于VDI和VOI两种执行模式；定义应用内细粒度状态检查点（ALC），仅包含文档编辑位置、渲染帧缓存、操作撤销栈、窗口布局等应用层状态，数据量<50MB，不依赖Hypervisor层VM快照接口。
  · 技术效果：迁移数据量减少至完整VM快照的5%以下；其余应用在迁移期间不受影响，实现真正的无感切换。

【发明点三】基于课程表语义信息的教育场景三元映射与动态预热调度
  · 发明内容：通过标准化接口从教务管理系统获取课程表（含学科类型、上课时间、教室ID、软件需求列表），建立"学科-软件-交付模式"三元映射表M(subject, software, delivery_mode)，动态计算预热提前量T_pre，在课程开始前完成对应教室所有终端的VOI镜像差量预分发；下课后自动回写学生差量数据并清除本地个性化层。
  · 技术效果：教育机房无需人工干预，自动根据课程内容切换最优交付模式；服务器资源利用率降低40%~60%；下课后终端自动还原，运维成本趋近于零。"""

TECHNICAL_DETAIL = """1. 系统总体架构（参见图1）

本系统采用三层架构：
  · 管控决策层（部署于数据中心）：负载预测模块、课程表解析模块、预热调度模块、混合模式协调器；
  · 镜像存储分发层：VOI分层镜像库（基础层/驱动层/应用层/用户差量层）、差量计算引擎、安全分发服务；
  · 终端执行层：客户端引导代理、ALC采集与注入探针、本地GPU调度器、混合桌面视图聚合器。

2. 发明点一详细流程（参见图2：应用负载预测与预迁移流程）

步骤S1：特征采集
  在VDI模式下，系统在服务器端持续监控用户进程，每5秒采集一次特征向量：
  F(t) = {app_name, file_ext, dx_calls_per_sec, ogl_calls_per_sec, cuda_calls_per_sec, opened_file_size}

步骤S2：GPU需求预测
  将过去N个采样点的特征序列输入预训练的轻量级分类模型（随机森林/轻量LSTM），输出未来Δ=30秒内发生GPU密集操作的概率P_gpu(t+Δ)。

  判断规则（三者满足其一即触发）：
  · P_gpu > 0.75（模型预测）
  · 文件类型命中GPU白名单（.blend/.psd/.ae/.dwg/.mp4等）且文件大小 > 100MB
  · 单应用DirectX/OpenGL API调用频率突增（环比上一周期 > 300%）

步骤S3：终端GPU能力验证
  向目标终端发送能力查询，验证：本地GPU显存 ≥ 预估需求值；VOI引导代理版本兼容；本地缓存分区剩余空间 ≥ 镜像差量包 × 1.2。

步骤S4：静默预热（用户无感知）
  T-30s：推送目标VOI镜像差量包（仅GPU驱动层+目标应用差量层，典型<500MB）；
  T-10s：终端后台完成VOI环境挂载，进入"热备"状态，不切换用户显示；
  T=0s：监测到目标应用进程发起GPU密集型系统调用时，触发ALC采集与进程迁移。

步骤S5：ALC采集与注入
  通过进程注入探针采集目标应用的ALC数据：
  ALC = {doc_state:{file_path, cursor_pos, selection_range, unsaved_diff},
         render_cache:{last_frame_buffer, viewport_params},
         undo_stack:[最近32步],
         clipboard:{content_type, content_hash},
         window_layout:{pos, size, z_order}}
  ALC数据经TLS1.3加密传至终端，注入本地VOI中已启动的同名应用进程。

步骤S6：无感切换完成
  本地VOI中的目标应用从ALC恢复工作状态，服务端进程释放资源；
  其余应用（如邮件、浏览器）继续在VDI模式运行，桌面视图聚合器合并两侧窗口显示。

3. 发明点三详细流程（参见图3：课程表驱动预热流程）

步骤C1：课程表同步
  系统每天0:00从教务管理系统拉取次日课程表，解析为标准化课程对象：
  Course = {course_id, subject_type, room_id, start_time, duration, required_software[], student_count, gpu_intensive}

步骤C2：三元映射查询
  对每门课程查询三元映射表M，确定交付模式：
  · gpu_intensive=true → VOI（本地GPU执行）
  · 考试/锁定场景 → VDI（强管控，数据不落地）
  · 普通办公类 → VDI（合规优先）

步骤C3：动态计算预热提前量
  T_pre = ceil((DeltaSize_MB × TerminalCount) / (Bandwidth_Mbps × 0.8 × ParallelFactor)) + 120秒
  其中ParallelFactor根据历史同时段传输并发数自适应取值0.3~0.8。
  系统根据计算结果在 start_time - T_pre 时刻自动触发预热任务。

步骤C4：差量下发与学生数据加载
  按教室终端列表批量推送VOI镜像差量包；
  同步加载学生个人差量层（上次课程保存的个人配置和作业文件）；
  全部终端完成预热后，管控台显示绿色就绪状态。

步骤C5：下课自动清理
  在 start_time + duration 时刻触发下课流程：
  · 将各学生终端本地差量层回写至个人云存储（仅新增/修改块）；
  · 清除终端本地个性化层，恢复基准镜像；
  · 释放服务端资源预留；
  · 生成本次课程运营报告（各终端切换耗时、资源利用率、异常事件）。

4. 关键数据结构

（1）学科-软件-模式三元映射表示例：
  [CAD/图形设计] → [AutoCAD, SolidWorks, Blender, Adobe CC] → VOI
  [编程实验]     → [IDEA, VSCode, Python, GCC]              → VOI或VDI（按GPU需求）
  [文字/办公]    → [Word, Excel, WPS]                       → VDI
  [考试监控]     → [锁屏浏览器, 答题系统]                   → VDI（强制）

（2）ALC数据格式（JSON序列化后典型大小2~20MB）：
  详见发明点一步骤S5。

5. 反向切换（VOI→VDI）机制

当检测到以下条件时，执行反向切换：
  · GPU任务完成（进程退出或GPU调用频率降至阈值以下持续60秒）；
  · 用户主动触发高安全等级操作（访问敏感文档、开启摄像头考试模式）；
  · 管理员下发强制VDI策略。
反向切换流程与正向对称，ALC在VDI恢复后注入服务端应用进程，本地VOI实例释放。"""

DRAWINGS_DESC = """附图说明（图纸以PlantUML代码形式单独提供，见附件）：

图1：系统总体架构图
  展示管控决策层（负载预测模块、课程表解析模块、预热调度模块）、镜像分发层（VOI分层镜像库、差量计算引擎）、终端执行层（客户端引导代理、ALC探针、GPU调度器）三层架构及数据流向。

图2：应用负载预测与主动预迁移流程图（方法类流程图）
  展示特征采集→GPU需求预测→终端能力验证→静默预热→ALC采集→进程迁移→状态注入恢复的完整步骤序列，包含判断分支和时序标注（T-30s/T-10s/T=0s）。

图3：课程表驱动VOI预热调度流程图（方法类流程图）
  展示课程表同步→三元映射查询→T_pre动态计算→差量下发→就绪确认→下课清理的完整流程，含异常处理分支（预热超时重试、终端离线跳过）。

图4：单应用进程粒度混合桌面示意图（系统结构图）
  展示同一用户桌面中，浏览器/邮件在VDI模式（服务端执行）、AutoCAD/Blender在VOI模式（本地GPU执行）的混合执行状态，以及桌面视图聚合器的工作原理。

图5：ALC数据结构与采集注入示意图
  展示ALC的数据组成（文档状态/渲染缓存/撤销栈/剪贴板/窗口布局），以及探针注入→状态序列化→加密传输→目标进程注入的数据流。"""

TERMINOLOGY = """VDI    Virtual Desktop Infrastructure          虚拟桌面基础设施
VOI    Virtual OS Infrastructure                虚拟操作系统基础设施
ALC    Application-level Checkpoint             应用内细粒度状态检查点
GPU    Graphics Processing Unit                 图形处理单元
PXE    Preboot eXecution Environment            预启动执行环境
iSCSI  Internet Small Computer System Interface 互联网小型计算机系统接口
TLS    Transport Layer Security                 传输层安全协议
RDP    Remote Desktop Protocol                  远程桌面协议
PCoIP  PC-over-IP Protocol                      PC远程协议
BLAST  Browser-Local-As-Server Technology       VMware远程显示协议
LMS    Learning Management System              学习管理系统
SIS    Student Information System              学生信息系统
CUDA   Compute Unified Device Architecture      NVIDIA统一计算设备架构
DirectX  Direct Extended                        微软图形API
OpenGL   Open Graphics Library                  开放图形库
COW    Copy-On-Write                            写时复制
FTO    Freedom to Operate                       自由实施分析
IPC    International Patent Classification      国际专利分类号"""

# ============================================================
# 生成文档
# ============================================================
doc = Document('F:/261/zhuanli/技术交底-模板.docx')
table = doc.tables[0]

def fill_row_cols123(row_idx, text):
    """填写行的col1~col3合并区域（实际上3列内容相同表示merged）"""
    row = table.rows[row_idx]
    # 找到第一个非标签单元格（col1）写入
    cell = row.cells[1]
    set_cell_text(cell, text, font_size=10.5)
    # 其余相同单元格（merged）不重复写
    # 判断是否真的独立
    for ci in [2, 3]:
        c = row.cells[ci]
        if c._element is not cell._element:
            set_cell_text(c, '', font_size=10.5)

def fill_big_row(row_idx, text):
    """填写大文本行（cols 0-3 merged）"""
    row = table.rows[row_idx]
    cell = row.cells[0]
    # 清空并写入
    clear_cell(cell)
    para = cell.paragraphs[0]
    lines = text.split('\n')
    run = para.add_run(lines[0])
    run.font.size = Pt(10.5)
    for line in lines[1:]:
        p = cell.add_paragraph()
        r = p.add_run(line)
        r.font.size = Pt(10.5)
    # 清空其余merged的独立cell
    for ci in [1, 2, 3]:
        c = row.cells[ci]
        if c._element is not cell._element:
            clear_cell(c)

# Row 0: 专利申请名称
fill_row_cols123(0, PATENT_NAME)

# Row 1: 专利申请类型 - 在"发明专利"前加"☑"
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

# Row 4: 分类 - 核心技术型
row4 = table.rows[4]
for ci in [1, 2, 3]:
    c = row4.cells[ci]
    if c._element is not row4.cells[max(0,ci-1)]._element or ci == 1:
        try:
            set_cell_text(c, '☑核心技术型  □外围应用型  □规避设计型  □预研型  □其他（）', font_size=10.5)
        except:
            pass
        break

# Row 5: 发明人代表 / 联系电话（保持原格式，只填值列）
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

output_path = 'F:/261/zhuanli/技术交底-VDI主动预迁移.docx'
doc.save(output_path)
print(f'Saved: {output_path}')