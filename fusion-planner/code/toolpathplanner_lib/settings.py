"""The Engine the add-in talks to (config.json), and the API key and account Sign in with Toolpath
gave for it (`sign_in.py`).

config.json names one Engine: `api_url` (default Production's) and `oauth_client_id`, the add-in's
public client id in that Engine's Portal (not a secret: a public client has none). Portal is found
from the API's address (`api.` → `portal.`), or named outright with `portal_url`. To test against
another Engine, such as staging, change those values.

Sign-ins are kept per Engine URL, so going to another Engine and back keeps both. They live in the
user's home folder, never the add-in folder (AGENTS.md SEC-4), with owner-only permissions. The
palette never receives a key: `public_view` says only whether there is one, and who signed in.

No `adsk` imports: importable under pytest as-is.
"""

from __future__ import annotations

import json
import os
import urllib.parse
from dataclasses import dataclass, field
from typing import Optional

from .config_utils import load_config
from .sign_in import Account

DEFAULT_API_URL = 'https://api.toolpath.com'
DEFAULT_CLIENT_ID = 'tpc_48b485d3d27bb920'

# The Engines settings used to name, before config.json named the Engine. Their names stay the
# part caches' and library stores' folder names, so those are kept.
_NAMED_ENGINES = {
    'https://api.toolpath.com': 'production',
    'https://api.staging.toolpath.com': 'staging',
}


@dataclass(frozen=True)
class Engine:
    api_url: str
    portal_url: str
    client_id: str

    @property
    def name(self) -> str:
        """A short, file-safe name for the Engine: the part cache and library stores are per Engine."""
        named = _NAMED_ENGINES.get(self.api_url)
        if named:
            return named
        host = urllib.parse.urlsplit(self.api_url).netloc
        return ''.join(c if c.isalnum() or c in '.-' else '_' for c in host) or 'engine'


def _portal_for(api_url: str) -> str:
    """Portal beside the API: `https://api.X` → `https://portal.X`."""
    u = urllib.parse.urlsplit(api_url)
    if not u.netloc.startswith('api.'):
        raise ValueError(f'config.json: set portal_url; it can’t be found from api_url {api_url!r}')
    return f'{u.scheme}://portal.{u.netloc[len("api."):]}'


def engine(config: Optional[dict] = None) -> Engine:
    """The Engine config.json names."""
    config = load_config() if config is None else config
    api_url = (config.get('api_url') or DEFAULT_API_URL).rstrip('/')
    portal_url = (config.get('portal_url') or '').rstrip('/') or _portal_for(api_url)
    client_id = config.get('oauth_client_id')
    return Engine(api_url, portal_url, client_id if isinstance(client_id, str) else DEFAULT_CLIENT_ID)


def default_path() -> str:
    return os.path.join(os.path.expanduser('~'), '.toolpath', 'planner.json')


def legacy_path() -> str:
    """Where settings were kept before the add-in was renamed Toolpath Planner."""
    return os.path.join(os.path.expanduser('~'), '.toolpath', 'shindig-scheduler.json')


@dataclass
class SignIn:
    api_key: str
    # None for a key pasted before sign-in existed.
    account: Optional[Account] = None


@dataclass
class Settings:
    # By Engine API URL: a key is refused by any Engine but its own.
    sign_ins: dict[str, SignIn] = field(default_factory=dict)

    def sign_in_for(self, engine: Engine) -> Optional[SignIn]:
        return self.sign_ins.get(engine.api_url)

    def public_view(self, engine: Engine) -> dict:
        """What the palette may see: no key, only whether there is one and who signed in."""
        s = self.sign_in_for(engine)
        return {
            'engineUrl': engine.api_url,
            'hasKey': s is not None,
            'account': s.account.to_json() if s and s.account else None,
            'canSignIn': bool(engine.client_id),
        }


def _from_legacy(raw: dict) -> dict[str, SignIn]:
    """Sign-ins as kept before config.json named the Engine: by environment name."""
    urls = {name: url for url, name in _NAMED_ENGINES.items()}
    keys, accounts = raw.get('apiKeys') or {}, raw.get('accounts') or {}
    return {urls[env]: SignIn(key, Account.from_json(accounts.get(env)))
            for env, key in keys.items() if env in urls and isinstance(key, str) and key}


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
    if 'signIns' not in raw:
        return Settings(_from_legacy(raw))
    sign_ins = {}
    for url, kept in (raw.get('signIns') or {}).items():
        if isinstance(kept, dict) and isinstance(kept.get('apiKey'), str) and kept['apiKey']:
            sign_ins[url] = SignIn(kept['apiKey'], Account.from_json(kept.get('account')))
    return Settings(sign_ins)


def save(settings: Settings, path: Optional[str] = None) -> None:
    path = path or default_path()
    os.makedirs(os.path.dirname(path), mode=0o700, exist_ok=True)
    tmp = path + '.tmp'
    # Create owner-only before writing the key into it.
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, 'w', encoding='utf-8') as f:
        json.dump({'signIns': {
            url: {'apiKey': s.api_key, 'account': s.account.to_json() if s.account else None}
            for url, s in settings.sign_ins.items()
        }}, f, indent=2)
    os.replace(tmp, path)
    os.chmod(path, 0o600)


def signed_in(settings: Settings, engine: Engine, api_key: str, account: Account) -> Settings:
    """`settings` with a sign-in's key and account for `engine`, replacing any key it had."""
    return Settings({**settings.sign_ins, engine.api_url: SignIn(api_key, account)})


def signed_out(settings: Settings, engine: Engine) -> Settings:
    """`settings` without `engine`'s key and who signed in. Portal still holds the key until the
    person's next sign-in, their leaving the team, or an admin revoking the app: nothing here can
    revoke it."""
    return Settings({url: s for url, s in settings.sign_ins.items() if url != engine.api_url})


def forget_key(settings: Settings, api_key: str) -> tuple[Settings, bool]:
    """`settings` without `api_key`, and whether it was kept: the Engine refused it. Only that
    key: one a newer sign-in put in its place is kept."""
    kept = {url: s for url, s in settings.sign_ins.items() if s.api_key != api_key}
    return Settings(kept), len(kept) != len(settings.sign_ins)
