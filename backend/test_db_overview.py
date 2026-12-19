"""测试 SQLite 空库自动初始化与只读 /api/db/overview 接口。"""
from fastapi.testclient import TestClient
from backend.main import build


def test_empty_db_auto_seed_and_overview(tmp_path):
    db_path = tmp_path / "fresh.sqlite3"
    app = build(path=db_path)
    with TestClient(app) as client:
        assert db_path.exists()
        for url in ("/health", "/api/health"):
            r = client.get(url)
            assert r.status_code == 200
            body = r.json()
            assert body["status"] == "ok"
            assert body["journal_mode"] == "wal"

        r = client.get("/api/db/overview")
        assert r.status_code == 200
        info = r.json()
        assert info["status"] == "ok"
        assert info["database"] == "fresh.sqlite3"
        assert info["is_practice"] is False
        assert info["user_version"] == 13
        assert info["table_count"] >= 7
        assert info["total_rows"] == sum(t["rows"] for t in info["tables"])

        counts = {t["name"]: t["rows"] for t in info["tables"]}
        for core in ("students", "wallets", "mutual_orders", "a2a_messages", "ledger_entries", "reviews", "idempotency_keys"):
            assert core in counts
        assert counts["students"] == 20
        assert counts["wallets"] == 20

        # 确认只读概览不包含敏感字段或具体记录
        assert "phone_mock" not in str(info)
        assert "dorm_room" not in str(info)

        # 确认独立演练库也能正确返回 is_practice=True
        p = client.post(
            "/api/v1/practice",
            headers={
                "X-Demo-Actor": "S01",
                "Idempotency-Key": "11111111-1111-1111-1111-111111111111",
            },
            json={},
        )
        assert p.status_code == 200
        token = p.json()["space"]
        pr = client.get("/api/db/overview", headers={"X-Practice": token})
        assert pr.status_code == 200
        pinfo = pr.json()
        assert pinfo["is_practice"] is True
        assert {t["name"]: t["rows"] for t in pinfo["tables"]}["students"] == 20
