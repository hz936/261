# -*- coding: utf-8 -*-
from docx import Document
from docx.shared import Pt

def clear_cell(cell):
    for para in cell.paragraphs:
        for run in para.runs:
            run.text = ''
    while len(cell.paragraphs) > 1:
        p = cell.paragraphs[-1]._element
        p.getparent().remove(p)
    cell.paragraphs[0].clear()

def set_cell_text(cell, text, font_size=10.5):
    clear_cell(cell)
    para = cell.paragraphs[0]
    run = para.add_run(text)
    run.font.size = Pt(font_size)

def fill_row_cols123(row_idx, text):
    row = table.rows[row_idx]
    cell = row.cells[1]
    set_cell_text(cell, text)
    for ci in [2, 3]:
        c = row.cells[ci]
        if c._element is not cell._element:
            set_cell_text(c, '')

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

# ============================================================
# 内容
# ============================================================

PATENT_NAME = "一种服务器根据网络状态自动调整终端网络配置并修复故障的方法及系统"

KEYWORDS = """中文关键字：服务器、终端、网络配置、网络状态监测、自动调整、故障修复、IP冲突、DNS异常、网关检测
English Keywords：server, terminal, network configuration, network monitoring, auto-adjustment, fault repair, IP conflict, DNS error, gateway detection"""

PRIOR_ART = """1. 现有技术

在学校机房、企业办公室等场景中，通常存在大量需要统一管理的终端设备。这些终端的网络配置（IP地址、网关、DNS等）一般由管理员手动设置，或者通过DHCP服务器在终端开机时自动分配一次。

常见问题如下：

（1）IP地址冲突：多台终端被分配了相同的IP地址，相互冲突导致部分终端无法上网，需要管理员手动逐台排查。

（2）DNS解析失败：终端的DNS服务器地址配置错误或DNS服务故障，导致无法访问网站，但故障终端难以被及时发现。

（3）网关不可达：终端配置的网关地址错误，或网络拓扑发生变化，终端无法连通外网。

（4）故障发现滞后：现有方案通常是用户反映问题后管理员才开始排查，缺乏主动检测和自动修复能力。

已查阅到的相关国内专利（通过Google Patents检索，CNIPA系统因网络限制未能直接访问）：

· CN101350734B（中兴通讯，2007年）：通过管理系统向终端批量自动下发配置服务器地址，解决的是初始配置问题，不涉及运行过程中的故障检测与修复。

· CN110868460A（深圳泰新通，2019年）：终端通过注册服务器自动获取联网参数，属于首次配置阶段，无持续监测能力。

· CN117176544A（成都斯普锐，2023年）：设备将故障上报给处理平台后由平台下发修复指令，依赖终端主动上报，服务器本身不主动检测各终端的网络状态。

2. 现有技术不足

（1）只负责初始配置，不管运行中出现的故障：现有方案解决终端首次接入时的配置下发，运行过程中出现的IP冲突、DNS失效、网关变化等问题无法自动处理。

（2）依赖终端主动上报或人工发现：网络出问题后需要用户反馈或管理员巡检，无法及时响应。

（3）故障修复不完整：遇到多种故障同时存在时（如IP冲突同时引发DNS请求异常），现有方案只能单独处理其中一种，无法一次完整修复。"""

KEY_INVENTIONS = """本发明包含以下三个主要创新点：

【创新点一】服务器主动周期性检测所有终端的网络状态

传统方案是等终端或用户报告问题后才处理。本方案改为由服务器定期（默认每60秒一轮）主动向所有受管终端发起检测，检测内容包括：
· ARP扫描：检测同一子网内是否有终端IP地址重复；
· Ping检测：向每台终端配置的网关地址发送探测包，判断网关是否可达；
· DNS检测：通过每台终端配置的DNS地址发起域名解析，判断DNS是否正常。

服务器汇总所有终端的检测结果，找出存在问题的终端及其故障类型，无需等待用户反映。

【创新点二】服务器根据故障类型自动生成修复方案并下发给终端

服务器发现异常后，根据不同故障类型自动生成对应的修复配置，并通过管理通道推送给终端，终端代理程序接收后自动应用新配置，无需管理员手动操作。修复规则如下：
· IP冲突：服务器从可用地址池中找一个空闲IP，推送给冲突终端，并通知DHCP服务器更新租约；
· DNS异常：服务器将终端的DNS地址切换为备用DNS服务器地址；
· 网关不可达：服务器重新下发正确的网关地址，并清除终端本地ARP缓存。

【创新点三】修复结果自动验证，失败时自动回退并告警

服务器在下发修复配置之前，先保存该终端当前配置的快照（备份）。配置下发后等待30秒，再次对该终端执行检测：
· 若检测通过，记录修复成功日志；
· 若仍然异常，服务器自动将终端配置还原为修复前保存的快照，避免错误修复使情况变得更糟，同时生成告警通知管理员人工处理。"""

TECHNICAL_DETAIL = """1. 系统组成（参见图1）

本系统由以下几部分组成：
（1）管理服务器：部署在机房，包含网络检测模块、配置策略模块、配置下发模块、配置历史库四个功能模块；
（2）终端代理程序：安装在每台受管终端上，负责接收服务器的配置指令并执行，以及向服务器上报本机当前网络状态；
（3）配置历史库：保存每台终端的历史配置快照，用于修复失败时回退。

2. 网络检测与自动修复流程（参见图2）

步骤1：服务器启动检测任务，获取所有在线终端列表；
步骤2：对每台终端执行三项检测（ARP扫描、Ping网关、DNS解析）；
步骤3：汇总结果，对存在异常的终端标记故障类型；
步骤4：将各终端当前配置保存快照至配置历史库；
步骤5：生成对应修复配置，通过管理通道下发至终端代理；
步骤6：终端代理应用新配置，回复确认；
步骤7：等待30秒后重新检测；
步骤8：检测通过则记录日志，检测失败则执行回退流程。

3. 修复失败时的配置回退流程（参见图3）

步骤1：从配置历史库取出该终端修复前的配置快照；
步骤2：将原始配置重新下发给终端代理并执行；
步骤3：等待15秒后再次检测确认回退是否成功；
步骤4：生成告警通知管理员，附上故障描述和已尝试的修复记录。

4. IP冲突的具体处理方式（参见图4）

步骤1：服务器对子网发送ARP扫描，记录 IP→MAC 对应关系；
步骤2：检测同一IP是否对应多个不同MAC地址（即冲突）；
步骤3：查询IP地址管理表，找到可用的空闲IP；
步骤4：向冲突终端（通常选后加入的一方）下发新IP；
步骤5：服务器更新IP地址管理表，并通知DHCP服务器更新租约绑定；
步骤6：30秒后重新ARP扫描，确认冲突消除。

5. 主要数据格式

终端状态上报（终端代理返回给服务器）：
  {
    "terminal_id": "PC-001",
    "ip": "192.168.1.100",
    "mask": "255.255.255.0",
    "gateway": "192.168.1.1",
    "dns": "8.8.8.8",
    "gw_reachable": true,
    "dns_ok": false,
    "ip_conflict": false
  }

修复配置下发（服务器发给终端代理）：
  {
    "terminal_id": "PC-001",
    "action": "update_network",
    "new_dns": "114.114.114.114"
  }"""

DRAWINGS_DESC = """附图说明（图纸详见附件diagrams_patent4.puml）：

图1：系统整体组成示意图
  展示管理服务器（含网络检测模块、配置策略模块、配置下发模块、配置历史库）与受管终端、DHCP服务器、DNS服务器、网关之间的连接关系。

图2：网络状态检测与自动修复流程图
  展示服务器定期检测→发现异常→保存快照→生成修复方案→下发配置→验证结果→成功记录日志或失败执行回退的完整流程。

图3：修复失败时的配置回退流程图
  展示修复验证失败→取出历史快照→恢复原始配置→再次验证→生成告警的回退流程。

图4：IP冲突检测与处理流程图
  展示ARP扫描→发现冲突IP→查询空闲地址→下发新IP→更新DHCP→验证冲突消除的处理过程。"""

TERMINOLOGY = """IP      Internet Protocol                   网际协议（网络中标识设备的地址）
DNS     Domain Name System                  域名解析系统（将网址转为IP地址）
ARP     Address Resolution Protocol         地址解析协议（查询IP对应的物理地址）
DHCP    Dynamic Host Configuration Protocol 动态主机配置协议（自动分配IP地址）
Ping                                        检测网络连通性的工具
网关    Gateway                             终端访问外部网络的出口设备
快照    Snapshot                            某一时刻配置参数的完整备份记录
子网    Subnet                              同一网段内的设备集合
MAC地址 Media Access Control Address        网卡的物理硬件地址"""

# ============================================================
# 生成文档
# ============================================================
doc = Document('F:/261/zhuanli/技术交底-模板.docx')
table = doc.tables[0]

fill_row_cols123(0, PATENT_NAME)

row1 = table.rows[1]
for ci in [1, 2, 3]:
    c = row1.cells[ci]
    if c._element is not row1.cells[1]._element or ci == 1:
        try:
            set_cell_text(c, '☑发明专利  □实用新型  □外观设计')
        except:
            pass
        break

fill_row_cols123(2, '（请填写发明人姓名）')
fill_row_cols123(3, KEYWORDS)

row4 = table.rows[4]
for ci in [1, 2, 3]:
    c = row4.cells[ci]
    if c._element is not row4.cells[max(0, ci-1)]._element or ci == 1:
        try:
            set_cell_text(c, '☑核心技术型  □外围应用型  □规避设计型  □预研型  □其他（）')
        except:
            pass
        break

row5 = table.rows[5]
row5.cells[1].paragraphs[0].clear()
row5.cells[1].paragraphs[0].add_run('（请填写发明人代表姓名）').font.size = Pt(10.5)
row5.cells[3].paragraphs[0].clear()
row5.cells[3].paragraphs[0].add_run('（请填写联系电话）').font.size = Pt(10.5)

fill_row_cols123(6, '（请填写Email）')
fill_row_cols123(7, '（请填写身份证号码）')

fill_big_row(8, PRIOR_ART)
fill_big_row(9, KEY_INVENTIONS)
fill_big_row(10, TECHNICAL_DETAIL)
fill_big_row(11, DRAWINGS_DESC)
fill_big_row(12, TERMINOLOGY)

output_path = 'F:/261/zhuanli/技术交底-终端网络自动配置与故障修复.docx'
doc.save(output_path)
print(f'Saved: {output_path}')