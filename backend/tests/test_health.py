"""
Phase 0 smoke test — verifies the /health route returns the correct payload.
This is intentionally minimal; expand in Phase 1.
"""

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_returns_ok() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
