from app.core.config import Settings, get_settings


def test_settings_load():
    settings = get_settings()
    assert settings is not None
    assert settings.openai_llm_model == "gpt-4o-mini"
    assert settings.openai_embedding_dims == 1536
    assert settings.database_url != ""


def test_is_default_secret_rejects_empty_placeholder_and_short():
    assert Settings(secret_key="").is_default_secret is True
    assert Settings(secret_key="   ").is_default_secret is True
    assert Settings(secret_key="REPLACE_WITH_64_CHAR_RANDOM_HEX").is_default_secret is True
    assert Settings(secret_key="knowledgebench-insecure-dev-secret-key-change-in-production").is_default_secret is True
    assert Settings(secret_key="too-short").is_default_secret is True
    assert Settings(secret_key="a" * 32).is_default_secret is False
