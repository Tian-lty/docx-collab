"""生成端到端测试用的仿真取证单 sample.docx，内容全是编的。用法：python3 make-sample.py"""
from pathlib import Path
import docx
from docx.shared import Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH

d = docx.Document()
st = d.styles["Normal"]
st.font.name = "宋体"
st.font.size = Pt(12)
h = d.add_paragraph("审 计 取 证 单")
h.alignment = WD_ALIGN_PARAGRAPH.CENTER
h.runs[0].font.size = Pt(18)
h.runs[0].bold = True
d.add_paragraph("编号：SL-01\t\t\t\t第 1 页（共 1 页）")
t = d.add_table(rows=4, cols=2)
t.style = "Table Grid"
rows = [
    ("项目名称", "示例市 2024 年信息化项目专项审计调查"),
    ("被审计（调查）单位或个人", "单位1"),
    ("审计（调查）事项", "单位1异地新建项目信息化业务系统软件采购项目情况"),
    ("审计（调查）事项摘要", ""),
]
for r, (a, b) in zip(t.rows, rows):
    r.cells[0].text, r.cells[1].text = a, b
cell = t.rows[3].cells[1]
cell.paragraphs[0].text = "一、基本情况"
cell.paragraphs[0].runs[0].bold = True
for s in [
    "根据单位1提供资料：异地新建项目 2020 年 4 月由单位3代理公开招标，五家公司参与投标，单位10以2638万元中标。",
    "评审综合评分结果由多位专家按照综合评分表规则打分得到，综合评分表由技术部分、商务部分和价格部分组成。",
    "二、审计发现",
    "招标文件在设计方的技术指导下由招标代理拟定，评分标准存在不合理条件限制。",
]:
    cell.add_paragraph(s)
d.add_paragraph("审计人员：张三、李四\t\t编制日期：2024 年 6 月 1 日")
d.save(Path(__file__).with_name("sample.docx"))
