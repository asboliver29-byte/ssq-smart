import json
import os
import re
from datetime import datetime, timezone, date
from urllib.request import Request, urlopen

# GitHub Actions 运行环境访问福彩官网接口返回 HTTP 403，暂使用公开历史数据镜像。
MIRROR = "https://raw.githubusercontent.com/Robot20200229/ssq/main/data/{year}.json"
OUT = "data/draws.json"
YEARS = (2024, 2025, 2026)

def fetch_json(url):
    req = Request(url, headers={"User-Agent": "Mozilla/5.0 ssq-smart/1.1", "Accept": "application/json"})
    with urlopen(req, timeout=30) as response:
        return json.loads(response.read().decode("utf-8"))

def validate_record(item, year):
    issue = str(item.get("code", ""))
    if not re.fullmatch(r"\d{7}", issue) or int(issue[:4]) != year:
        raise ValueError(f"期号格式或年份不正确：{issue!r}（预期年份 {year}）")
    red = item.get("red")
    blue = item.get("blue")
    if not isinstance(red, list) or len(red) != 6:
        raise ValueError(f"红球数量不是6个：{issue}")
    red = [int(n) for n in red]
    if len(set(red)) != 6 or any(n < 1 or n > 33 for n in red) or red != sorted(red):
        raise ValueError(f"红球范围、重复或排序校验失败：{issue}")
    blue = int(blue)
    if not 1 <= blue <= 16:
        raise ValueError(f"蓝球超出1至16：{issue}")
    draw_date = date.fromisoformat(str(item.get("date", "")))
    return {"issue": issue, "date": draw_date.isoformat(), "red": red, "blue": blue}

def main():
    all_draws = []
    for year in YEARS:
        payload = fetch_json(MIRROR.format(year=year))
        rows = payload.get("data")
        if not isinstance(rows, list) or not rows:
            raise RuntimeError(f"{year}年镜像数据为空，停止更新。")
        if int(payload.get("year", 0)) != year or int(payload.get("count", -1)) != len(rows):
            raise RuntimeError(f"{year}年镜像元数据与记录数不一致，停止更新。")
        checked = [validate_record(row, year) for row in rows]
        issues = [row["issue"] for row in checked]
        if len(set(issues)) != len(issues):
            raise RuntimeError(f"{year}年出现重复期号，停止更新。")
        all_draws.extend(checked)

    # 镜像源可能延迟发布最新一期；合并仓库已有记录，避免一次成功但过期的抓取把新期号回滚掉。
    if os.path.exists(OUT):
        try:
            with open(OUT, "r", encoding="utf-8") as f:
                previous = json.load(f)
            previous_rows = previous.get("draws", [])
            known = {row.get("issue") for row in all_draws}
            for row in previous_rows:
                issue = str(row.get("issue", ""))
                if issue and issue not in known:
                    all_draws.append(row)
                    known.add(issue)
        except Exception as exc:
            raise RuntimeError(f"无法安全读取已有开奖数据，停止覆盖：{exc}")

    all_draws.sort(key=lambda row: row["issue"], reverse=True)
    if len({row["issue"] for row in all_draws}) != len(all_draws):
        raise RuntimeError("跨年度出现重复期号，停止更新。")
    latest_date = date.fromisoformat(all_draws[0]["date"])
    age = (datetime.now(timezone.utc).date() - latest_date).days
    if age > 20:
        raise RuntimeError(f"镜像最新开奖日期为{latest_date}，已超过20天未更新；为避免旧数据覆盖，停止写入。")

    os.makedirs("data", exist_ok=True)
    result = {
        "source": "Robot20200229/ssq 公共数据镜像（非官方发布渠道，数据需以福彩公告核对）",
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "latest_issue": all_draws[0]["issue"],
        "draws": all_draws
    }
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
    print(f"校验通过：{len(all_draws)}期（2024—2026年），最新期号{all_draws[0]['issue']}，开奖日期{latest_date}")

if __name__ == "__main__":
    main()
