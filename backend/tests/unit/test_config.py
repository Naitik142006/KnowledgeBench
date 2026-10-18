from app.core.config import get_settings

def test_settings_load():
    settings = get_settings()
    assert settings is not None
    assert settings.openai_llm_model == "gpt-4o-mini"
    assert settings.openai_embedding_dims == 1536
    assert settings.database_url != ""
