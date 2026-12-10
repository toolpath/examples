"""Per-user settings: which Toolpath Engine to use and the API key for it.

Lives in the user's home folder, never the add-in folder (AGENTS.md SEC-4), with
owner-only permissions. The palette never receives the key: `public_view` says only
whether one is set for each environment.

No `adsk` imports: importable under pytest as-is.
"""

from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from typing import Literal, Optional

Environment = Literal['staging', 'production']

ENGINE_URLS: dict[str, str] = {
    'staging': 'https://api.staging.toolpath.com',
    'production': 'https://api.toolpath.com',
}
DEFAULT_ENVIRONMENT: Environment = 'staging'


def default_path() -> str:
    return os.path.join(os.path.expanduser('~'), '.toolpath', 'planner.json')


def legacy_path() -> str:
    """Where settings were kept before the add-in was renamed Toolpath Planner."""
    return os.path.join(os.path.expanduser('~'), '.toolpath', 'shindig-scheduler.json')


@dataclass
class Settings:
    environment: Environment = DEFAULT_ENVIRONMENT
    # One key per environment: a staging key is refused by production and the other way round.
    api_keys: dict[str, str] = field(default_factory=dict)

    @property
    def engine_url(self) -> str:
        return ENGINE_URLS[self.environment]

    @property
    def api_key(self) -> Optional[str]:
        return self.api_keys.get(self.environment) or None

    def public_view(self) -> dict:
        """What the palette may see: no key, only whether each environment has one."""
        return {
            'environment': self.environment,
            'engineUrl': self.engine_url,
            'hasKey': {env: bool(self.api_keys.get(env)) for env in ENGINE_URLS},
        }


def load(path: Optional[str] = None, legacy: Optional[str] = None) -> Settings:
    """Settings from `path`; until the first save there, from the pre-rename `legacy` file."""
    path = path or default_path()
    if not os.path.exists(path):
        legacy = legacy or (legacy_path() if path == default_path() else None)
        if legacy is None or not os.path.exists(legacy):
            return Settings()
        path = legacy
    with open(path, 'r', encoding='utf-8') as f:
        raw = json.load(f)
    env = raw.get('environment')
    keys = raw.get('apiKeys') or {}
    return Settings(
        environment=env if env in ENGINE_URLS else DEFAULT_ENVIRONMENT,
        api_keys={k: v for k, v in keys.items() if k in ENGINE_URLS and isinstance(v, str) and v},
    )


def save(settings: Settings, path: Optional[str] = None) -> None:
    path = path or default_path()
    os.makedirs(os.path.dirname(path), mode=0o700, exist_ok=True)
    tmp = path + '.tmp'
    # Create owner-only before writing the key into it.
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, 'w', encoding='utf-8') as f:
        json.dump({'environment': settings.environment, 'apiKeys': settings.api_keys}, f, indent=2)
    os.replace(tmp, path)
    os.chmod(path, 0o600)


def apply_update(settings: Settings, update: dict) -> Settings:
    """A palette's settings form: `environment`, and `apiKey` for that environment.

    An empty `apiKey` leaves the stored key alone; `clearKey: true` removes it.
    """
    env = update.get('environment', settings.environment)
    if env not in ENGINE_URLS:
        raise ValueError(f'unknown environment: {env!r}')
    keys = dict(settings.api_keys)
    key = (update.get('apiKey') or '').strip()
    if update.get('clearKey'):
        keys.pop(env, None)
    elif key:
        keys[env] = key
    return Settings(environment=env, api_keys=keys)
