"""Settings, read from the environment or `backend/.env`."""

from pathlib import Path

from pydantic import SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url

BACKEND = Path(__file__).resolve().parents[2]


# what compose.yaml gives where nothing is set: fine on one's own machine, and known to everybody
DEV_LABS_KEY = "dev-labs-key"
DEV_DATABASE_PASSWORD = "ancientoj"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND / ".env", extra="ignore")

    # always given: compose's `db` for the site, backend/test.sh's throwaway one for the tests
    database_url: str
    # where the site is served from; a write sent from any other origin is refused
    site_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    # on wherever the site is served over https
    cookie_secure: bool = False
    session_days: int = 30
    # the judge (docs/judge); in compose it is http://judge:8080
    judge_url: str = "http://127.0.0.1:8090"
    # how long a run or a submission is waited for before it is given up on
    judge_wait_s: float = 600
    # how many runs and submissions the judge is given at once, each a different member's: enough
    # to keep its workers busy
    judge_at_once: int = 4
    # Labs (docs/labs), and the key it takes calls from the API with; in
    # compose it is http://labs:8081
    labs_url: str = "http://127.0.0.1:8091"
    labs_key: str = DEV_LABS_KEY
    # what Resend sends the site's mail for. With none, a link is written to the log instead, except
    # on a live site
    resend_api_key: SecretStr = SecretStr("")
    mail_from: str = "AncientOJ <noreply@ancientoj.dev>"
    # what OpenAI looks over members' pictures for. With none they go unchecked, except on a live
    # site, which takes none
    openai_api_key: SecretStr = SecretStr("")

    @model_validator(mode="after")
    def secret_where_live(self):
        """A site served over https does not start on the secrets this repository tells everybody."""
        known = [name for name, is_known in (
            ("LABS_KEY", self.labs_key in ("", DEV_LABS_KEY)),
            ("POSTGRES_PASSWORD", make_url(self.database_url).password in (None, "", DEV_DATABASE_PASSWORD)),
        ) if is_known]
        if self.live and known:
            # not a ValueError, which would be shown with every setting beside it
            raise SystemExit(f"this is a live site: set {' and '.join(known)} in .env to a secret of its own")
        return self

    @property
    def live(self) -> bool:
        return self.cookie_secure or any(o.startswith("https://") for o in self.origins)

    @property
    def site(self) -> str:
        """Where a link in a mail leads: the first of `site_origins`, never what a request says."""
        return self.site_origins.split(",")[0].strip().rstrip("/")

    @property
    def origins(self) -> set[str]:
        return {o.strip() for o in self.site_origins.split(",") if o.strip()}


settings = Settings()
