import json
import math
from datetime import date, datetime, timezone
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from urllib.error import URLError, HTTPError

# 中国体育彩票超级大乐透公开开奖查询接口（gameNo=85）。
# 该接口由官网页面调用，但不是带 SLA 的开发者开放 API。
API = "https://webapi.sporttery.cn/gateway/lottery/getHistoryPageListV1.qry"
OUT = Path("data/dlt.json")
MIRROR = "https://raw.githubusercontent.com/yangxb919/lottery-data/main/data/dlt.json"
PAGE_SIZE = 100
MAX_PAGES = 40

def fetch_page(page_no):
    params = urlencode({
        "gameNo": "85", "provinceId": "0",
        "pageSize": str(PAGE_SIZE), "pageNo": str(page_no),
        "isVerify": "1"
    })
    req = Request(API + "?" + params, headers={
        "User-Agent": "Mozilla/5.0 (compatible; ssq-smart/2.1)",
        "Accept": "application/json, text/plain, */*",
        "Referer": "https://www.lottery.gov.cn/kj/kjlb.html?dlt"
    })
    with urlopen(req, timeout=40) as response:
        payload = json.loads(response.read().decode("utf-8"))
    value = payload.get("value") or {}
    rows = value.get("list")
    if payload.get("success") is False or not isinstance(rows, list):
        raise RuntimeError("官网接口返回格式异常：" + str(payload)[:300])
    return rows, int(value.get("total", len(rows)))

def fetch_mirror():
    req = Request(MIRROR, headers={
        "User-Agent": "Mozilla/5.0 (compatible; ssq-smart/2.1)",
        "Accept": "application/json"
    })
    with urlopen(req, timeout=45) as response:
        rows = json.loads(response.read().decode("utf-8"))
    if not isinstance(rows, list) or len(rows) < 100:
        raise RuntimeError("公开历史镜像数据为空或记录数量异常")
    return rows

def normalize_issue(raw):
    issue = str(raw).strip()
    if not issue.isdigit():
        raise ValueError("期号不是数字：" + repr(issue))
    if len(issue) == 5:
        issue = "20" + issue
    if len(issue) != 7:
        raise ValueError("无法识别期号：" + repr(raw))
    return issue

def validate(row):
    issue = normalize_issue(row.get("lotteryDrawNum", ""))
    draw_date = date.fromisoformat(str(row.get("lotteryDrawTime", ""))[:10])
    parts = str(row.get("lotteryDrawResult", "")).split()
    if len(parts) != 7:
        raise ValueError(issue + "开奖号码不是7个：" + repr(parts))
    numbers = [int(x) for x in parts]
    front, back = sorted(numbers[:5]), sorted(numbers[5:])
    if len(set(front)) != 5 or any(n < 1 or n > 35 for n in front):
        raise ValueError(issue + "前区号码校验失败")
    if len(set(back)) != 2 or any(n < 1 or n > 12 for n in back):
        raise ValueError(issue + "后区号码校验失败")
    return {"issue": issue, "date": draw_date.isoformat(),
            "front": front, "back": back}

def main():
    source = "中国体育彩票公开开奖查询接口（gameNo=85）"
    try:
        first, total = fetch_page(1)
        if not first:
            raise RuntimeError("官网接口第一页为空")
        pages = min(MAX_PAGES, max(1, math.ceil(total / PAGE_SIZE)))
        raw_rows = list(first)
        for page in range(2, pages + 1):
            rows, _ = fetch_page(page)
            if not rows:
                break
            raw_rows.extend(rows)
        checked, seen = [], set()
        for raw in raw_rows:
            item = validate(raw)
            if item["issue"] not in seen:
                seen.add(item["issue"])
                checked.append(item)
    except Exception as official_error:
        print("官网查询接口暂不可用，切换至公开历史镜像并执行相同格式校验：" + str(official_error))
        raw_rows = fetch_mirror()
        checked, seen = [], set()
        for raw in raw_rows:
            issue = normalize_issue(raw.get("issue", ""))
            draw_date = date.fromisoformat(str(raw.get("date", ""))[:10])
            front = sorted(int(n) for n in raw.get("front", []))
            back = sorted(int(n) for n in raw.get("back", []))
            if len(front) != 5 or len(set(front)) != 5 or any(n < 1 or n > 35 for n in front):
                raise ValueError(issue + "镜像前区号码校验失败")
            if len(back) != 2 or len(set(back)) != 2 or any(n < 1 or n > 12 for n in back):
                raise ValueError(issue + "镜像后区号码校验失败")
            if issue not in seen:
                seen.add(issue)
                checked.append({"issue": issue, "date": draw_date.isoformat(), "front": front, "back": back})
        source = "yangxb919/lottery-data 公开历史镜像（官网接口暂不可用；已做格式校验）"

    if not checked:
        raise RuntimeError("没有取得可用的大乐透开奖记录")

        if item["issue"] not in seen:
            seen.add(item["issue"])
            checked.append(item)
    checked.sort(key=lambda x: x["issue"], reverse=True)
    if len(checked) < 100:
        raise RuntimeError("官网数据量异常：仅校验通过" + str(len(checked)) + "期。")
    latest_date = date.fromisoformat(checked[0]["date"])
    age = (datetime.now(timezone.utc).date() - latest_date).days
    if age > 20:
        raise RuntimeError("官网最新开奖日期为" + str(latest_date) + "，超过20天；拒绝覆盖旧数据。")

    OUT.parent.mkdir(parents=True, exist_ok=True)
    result = {
        "source": source,
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "latest_issue": checked[0]["issue"],
        "draws": checked
    }
    OUT.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print("官网数据校验通过：" + str(len(checked)) + "期，最新期号" + checked[0]["issue"] + "，日期" + str(latest_date))

if __name__ == "__main__":
    main()
