# 订单分析课前指南

这门课用合成订单练习完整的销售分析。读者应学过 Python 的变量、条件与列表。金额为人民币元，时间覆盖 2026 年 3 月 2 日至 15 日，资料均在本机使用。

## 先试三道题

这些问题不计分，不需要上传答案。

1. `len(['O001', 'O001', 'O002'])` 得到几？不同编号又有几个？
2. `x = 0` 时，`x is not None` 和 `x > 0` 分别是否成立？
3. 金额为 100、120、130 元时，`[n for n in [100, 120, 130] if n > 100]` 留下哪些数？

自查答案为 3 行、2 个不同编号。零是已知值，因此前一个判断为真，后一个为假。最后保留 120 和 130。若暂时答不出，先在本地交互窗口逐一打印结果。

## 本地环境

用空目录保存 orders.csv 与 analysis.py。课堂示例使用 Python 3、pandas 和 matplotlib。先检查已经安装的版本。

```sh
python --version
python -c "import pandas, matplotlib; print(pandas.__version__, matplotlib.__version__)"
```

若命令名是 python3，可替换以上 python。没有安装库时，先在表格里完成前九节的口径核对。用表格软件的分类汇总与条形图完成手工练习。脚本交付仍需在准备好上述库的本机环境重跑。

## 阅读文件

按 UTF-8 编码与英文逗号导入，保留首行列名。不要编辑原文件。订单号按文本导入，例如 O001 以字母 O 开头。空白单元格表示缺失，0.00 表示真实零金额。

| 术语 | 含义 |
| --- | --- |
| order_id | 订单号，同一订单可能重复出现 |
| order_date | 订单日期，YYYY-MM-DD |
| region | 地区，空值作为 Unknown 单列 |
| amount | 金额，人民币元，两位小数 |
| status | paid 已支付，refunded 已退款，cancelled 已取消 |
| amount_cents | 清洗后整数金额，单位为分，100 分等于 1 元 |
| duplicate / conflict | 重复记录 / 同号不同内容 |
| group / reconcile | 分组 / 对账 |
| baseline / evidence | 基线 / 证据 |

第 06 节生成 my-valid.csv。valid-orders.csv 是独立的参考结果，帮助读者单独复习后半程。交付时让脚本只依赖原始 orders.csv。第 12 节的自检分数不代表教师评分。

## 素材来源

Skill Tree Tracker 原创教学示例。订单均为虚构，无客户、学生或真实交易记录。可在本项目与本地课堂中使用、复制和改编这些练习数据。
