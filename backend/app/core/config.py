from pydantic_settings import BaseSettings


def normalize_database_url(url: str) -> str:
    """Normalize PostgreSQL URLs to use psycopg2 driver for SQLAlchemy 2.1+ compatibility."""
    if url.startswith("postgres://"):
        return "postgresql+psycopg2://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg2://" + url[len("postgresql://"):]
    return url


class Settings(BaseSettings):
    # Runtime database URL (use Supabase pooled URI in production; SQLite for local dev)
    DATABASE_URL: str = "sqlite:///./app.db"
    # Direct / session-mode database URL for Alembic migrations & DDL (falls back to DATABASE_URL)
    DATABASE_DIRECT_URL: str = ""
    DB_POOL_SIZE: int = 10
    DB_MAX_OVERFLOW: int = 20
    DB_POOL_RECYCLE: int = 300
    DB_CONNECT_TIMEOUT: int = 10
    DB_SSLMODE: str = ""
    REDIS_URL: str = "redis://localhost:6379/0"
    REDIS_REQUIRED: bool = False  # Set true in multi-instance production deployments with managed Redis
    ENV: str = "development"

    @property
    def resolved_database_url(self) -> str:
        return normalize_database_url(self.DATABASE_URL)

    @property
    def resolved_direct_database_url(self) -> str:
        raw = self.DATABASE_DIRECT_URL.strip() or self.DATABASE_URL
        return normalize_database_url(raw)

    # ── Phase 1: Per-agent rate limiting ──────────────────────────────────────
    # Master switch. Set false to disable rate limiting (e.g., unit tests).
    RATE_LIMIT_ENABLED: bool = False

    # Maximum number of /evaluate-action calls allowed per agent per window.
    RATE_LIMIT_REQUESTS: int = 60

    # Rolling window length in seconds.
    RATE_LIMIT_WINDOW_SECONDS: int = 60

    # ── Phase 2/4: Authentication ─────────────────────────────────────────────
    # Master switch. Set false to run in Phase 1 compatibility mode.
    AUTH_ENABLED: bool = True

    # ── Phase 4: Production Hardening ─────────────────────────────────────────
    INITIAL_ADMIN_USERNAME: str = "admin"
    INITIAL_ADMIN_PASSWORD: str = ""  # Must be provided in env
    
    JWT_SECRET_KEY: str = "dev-only-change-me-use-32-plus-random-chars-in-prod"
    JWT_EXPIRE_MINUTES: int = 15
    JWT_REFRESH_EXPIRE_DAYS: int = 7
    JWT_ISSUER: str = "aura-security-platform"
    JWT_AUDIENCE: str = "aura-api"
    REFRESH_COOKIE_NAME: str = "aura_refresh_token"
    REFRESH_COOKIE_SAMESITE: str = "lax"
    REFRESH_COOKIE_SECURE: bool = False
    PASSWORD_MIN_LENGTH: int = 8
    
    AUTH_LOGIN_RATE_LIMIT_REQUESTS: int = 10
    AUTH_LOGIN_RATE_LIMIT_WINDOW_SECONDS: int = 60
    AUTH_REGISTER_RATE_LIMIT_REQUESTS: int = 5
    AUTH_REGISTER_RATE_LIMIT_WINDOW_SECONDS: int = 300
    
    CORS_ALLOWED_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,https://ai-agent-hack-with-amypo.vercel.app"

    # ── Phase 5: Machine Learning Evaluation & Governance ─────────────────────
    ML_MODEL_VERSION: str = "1.0.0"
    ML_MODEL_REGISTRY_DIR: str = "app/ml/registry"
    ML_HIGH_RISK_THRESHOLD: float = 0.5
    ML_MEDIUM_RISK_THRESHOLD: float = 0.3
    ML_FAIL_CLOSED: bool = True
    POLICY_VERSION: str = "1.0.0"

    # ── Phase 6: Model Governance & Drift Monitoring ──────────────────────────
    MODEL_GOVERNANCE_ENABLED: bool = True
    ML_DRIFT_MONITORING_ENABLED: bool = True
    ML_DRIFT_WARNING_THRESHOLD: float = 0.10
    ML_DRIFT_CRITICAL_THRESHOLD: float = 0.25
    MODEL_SYNC_TIMEOUT_SECONDS: int = 30

    # ── Online Notifications & Security Alerting (Resend HTTPS 443) ───────────
    NOTIFICATIONS_ENABLED: bool = False
    EMAIL_ENABLED: bool = False
    RESEND_API_KEY: str = ""
    ALERT_EMAIL_FROM: str = "AMYPO Campus Security <onboarding@resend.dev>"
    ALERT_EMAIL_TO: str = ""
    ALERT_COOLDOWN_SECONDS: int = 60
    APP_PUBLIC_URL: str = "http://localhost:5173"

    # ── Optional GPU / Ollama OpenAI-Compatible Local LLM ─────────────────────
    AMYPO_LLM_BASE_URL: str = ""
    AMYPO_LLM_MODEL: str = ""
    AMYPO_LLM_API_KEY: str = ""

    class Config:
        env_file = ".env"
        extra = "ignore"


settings = Settings()
