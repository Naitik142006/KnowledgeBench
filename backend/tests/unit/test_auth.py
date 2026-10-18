import pytest
from jose import jwt
from app.core.auth import get_password_hash, verify_password, create_access_token
from app.core.config import settings
from app.core.rate_limit import check_rate_limit, enforce_cost_budget
from fastapi import HTTPException

def test_password_hashing_and_verification():
    plain = "SuperSecurePassword123!"
    hashed = get_password_hash(plain)
    assert hashed != plain
    assert verify_password(plain, hashed)
    assert not verify_password("WrongPassword!", hashed)

def test_create_and_decode_jwt():
    data = {"sub": "12345678-1234-5678-1234-567812345678", "email": "test@example.com"}
    token = create_access_token(data)
    assert isinstance(token, str)

    payload = jwt.decode(token, settings.secret_key, algorithms=[settings.jwt_algorithm])
    assert payload["sub"] == data["sub"]
    assert payload["email"] == data["email"]
    assert "exp" in payload

def test_rate_limiter():
    client_id = "test-client-123"
    # Should allow initial requests
    assert check_rate_limit(client_id)

def test_cost_budget_enforcement():
    # Within limits: should not raise
    enforce_cost_budget(estimated_tokens=4000, estimated_cost_usd=0.20)

    # Exceeding tokens: should raise 400
    with pytest.raises(HTTPException) as exc:
        enforce_cost_budget(estimated_tokens=99999, estimated_cost_usd=0.20)
    assert exc.value.status_code == 400

    # Exceeding cost: should raise 400
    with pytest.raises(HTTPException) as exc:
        enforce_cost_budget(estimated_tokens=2000, estimated_cost_usd=5.00)
    assert exc.value.status_code == 400
