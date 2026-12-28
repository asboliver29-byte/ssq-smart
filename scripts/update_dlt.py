import json
from datetime import date, datetime, timezone
from urllib.request import Request, urlopen
from pathlib import Path

URL = "https://raw.githubusercontent.com/yangxb919/lottery-data/main/data/dlt.json"
OUT = Path("data/dlt.json")

def main():
    req = Request(URL, headers={"User-Agent": "Mozilla/5.0 ssq-smart-dlt/1.0", "Accept": "application/json"})
    with urlopen(req, timeout=45) as response:
        rows = json.loads(response.read().decode("utf-8"))
    if not isinstance(rows, list) or len(rows) < 100:
        raise RuntimeError("大乐透数据为空或记录数量异常，停止写入")
    checked, seen = [], set()
    for row in rows:
        issue = str(row.get("issue", ""))
        if not issue.isdigit() or len(issue) not in (5, 6, 7) or issue in seen:
            raise ValueError(f"期号格式错误或重复：{issue!r}")
        front = sorted(int(n) for n in row.get("front", []))
        back = sorted(int(n) for n in row.get("back", []))
        if len(front) != 5 or len(set(front)) != 5 or any(n < 1 or n > 35 for n in front):
            raise ValueError(f"前区号码校验失败：{issue}")
        if len(back) != 2 or len(set(back)) != 2 or any(n < 1 or n > 12 for n in back):
            raise ValueError(f"后区号码校验失败：{issue}")
        draw_date = date.fromisoformat(str(row.get("date", "")))
        checked.append({"issue": issue, "date": draw_date.isoformat(), "front": front, "back": back})
        seen.add(issue)
    checked.sort(key=lambda x: x["issue"], reverse=True)
    age = (datetime.now(timezone.utc).date() - date.fromisoformat(checked[0]["date"])).days
    if age > 20:
        raise RuntimeError(f"最新数据日期为{checked[0]['date']}，超过20天，拒绝覆盖")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    result = {"source": "yangxb919/lottery-data（500.com公开历史数据镜像，非官方发布渠道）",
              "updated_at": datetime.now(timezone.utc).isoformat(),
              "latest_issue": checked[0]["issue"], "draws": checked}
    OUT.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"校验通过：{len(checked)}期，最新期号{checked[0]['issue']}，日期{checked[0]['date']}")

if __name__ == "__main__":
    main()
