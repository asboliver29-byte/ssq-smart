import json
import os
import re
import sys
from datetime import datetime, timezone
from urllib.request import Request, urlopen

URL = "https://www.cwl.gov.cn/cwl_admin/front/cwlkj/search/kjxx/findDrawNotice?name=ssq&issueCount=100&pageNo=1&pageSize=100&systemType=PC"
OUT = "data/draws.json"

def get_first(obj, keys):
    for key in keys:
        value = obj.get(key)
        if value not in (None, ""):
            return value
    return None

def parse_red(value):
    if isinstance(value, list):
        nums = [int(x) for x in value]
    else:
        nums = [int(x) for x in re.findall(r"\d+", str(value or ""))]
    if len(nums) != 6 or len(set(nums)) != 6 or any(n < 1 or n > 33 for n in nums):
        raise ValueError("invalid red balls")
    return sorted(nums)

def normalize(item):
    issue = str(get_first(item, ["code", "issue", "expect", "drawNum", "lotteryDrawNum"]) or "")
    date = str(get_first(item, ["date", "开奖日期", "开奖时间", "lotteryDrawTime"]) or "")
    red_raw = get_first(item, ["red", "redBall", "redBalls", "redOpenCode", "开奖号码"])
    blue_raw = get_first(item, ["blue", "blueBall", "blueBalls", "blueOpenCode"])
    if not issue or not re.fullmatch(r"\d{7}", issue):
        raise ValueError("invalid issue")
    red = parse_red(red_raw)
    blue_nums = [int(x) for x in re.findall(r"\d+", str(blue_raw or ""))]
    if len(blue_nums) != 1 or not 1 <= blue_nums[0] <= 16:
        raise ValueError("invalid blue ball")
    return {"issue": issue, "date": date, "red": red, "blue": blue_nums[0]}

def find_records(payload):
    if isinstance(payload, list):
        return payload
    if isinstance(payload, dict):
        for key in ("result", "data", "list", "records"):
            value = payload.get(key)
            if isinstance(value, list):
                return value
            if isinstance(value, dict):
                nested = find_records(value)
                if nested:
                    return nested
    return []

def main():
    req = Request(URL, headers={"User-Agent": "Mozilla/5.0 ssq-smart/1.0", "Referer": "https://www.cwl.gov.cn/"})
    with urlopen(req, timeout=30) as response:
        payload = json.loads(response.read().decode("utf-8"))
    records = find_records(payload)
    if not records:
        raise RuntimeError("官方接口没有返回可识别的开奖记录；保留旧数据，不覆盖。")
    valid = []
    for item in records:
        if not isinstance(item, dict):
            continue
        try:
            valid.append(normalize(item))
        except Exception:
            continue
    unique = {row["issue"]: row for row in valid}
    draws = sorted(unique.values(), key=lambda x: x["issue"], reverse=True)
    if not draws:
        raise RuntimeError("接口返回内容未通过号码校验；保留旧数据，不覆盖。")
    os.makedirs("data", exist_ok=True)
    result = {
        "source": "中国福利彩票官网开奖公告接口",
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "draws": draws
    }
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
    print(f"保存 {len(draws)} 期记录，最新期号：{draws[0]['issue']}")

if __name__ == "__main__":
    main()
