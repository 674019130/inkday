"""Synthetic regression matrix. The separate blind fixtures are never used here."""
import json
from pathlib import Path
from itertools import product
out = []
def add(text, *expected):
    out.append(dict(text=text, expected=list(expected)))
people = 'Sophia Mia Leo Amy Daniel Alice Emma Peter Kevin David 张姐 李老师 阿明 妈妈 小王 老周 爸爸 王老师 陈姐 哥哥'.split()
places = '深圳湾 香港 深圳 京都 东京 北京 上海 台北 南山 福田 铜锣湾 西九龙 广州 成都 重庆 西安 杭州 澳门 南京 首尔'.split()
for i,(person,place) in enumerate(product(people, places)):
    n = i % 97 + 1
    add(f'和{person}去了{place}', 'person','place')
    add(f'{person}想去{place}，我没去', 'person')
    add(f'在{place}跑了{n}公里', 'place','exercise')
    add(f'在{place}吃了午饭，花了{n}元', 'place','food','expense')
    add(f'{place}的酒店报价{n}元，没订')
    add(f'计划去{place}，预算{n}元', 'place','budget')
for title in '三体 沙丘 活着 乱世佳人 黑镜 流浪地球 红楼梦 小王子 星际穿越 海边的曼彻斯特'.split():
    for prefix in ['看完了','想看','正在读','已经读完','刚开始看','终于看完了','还没看','没读过','朋友看完了','不想看']:
        add(f'{prefix}《{title}》', *([] if prefix in ['还没看','没读过','朋友看完了','不想看'] else ['work']))
out=list({x['text']:x for x in out}.values())
print(len(out))
Path(__file__).with_name('matrix.json').write_text(json.dumps(out,ensure_ascii=False,indent=1))
