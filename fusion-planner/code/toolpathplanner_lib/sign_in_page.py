"""The page the browser shows when it comes back from Toolpath's sign-in (`sign_in.Loopback`).

Styled after the old add-in's download page (toolpath repo, apps/addin/src/components/download):
Toolpath's logo, a handshake and Fusion's, a headline, and a white card, light or dark as the
system is. Self-contained, with no fonts, scripts or images fetched: it is served from
127.0.0.1 by the add-in and shown once.

No `adsk` imports: importable under pytest as-is.
"""

from __future__ import annotations

import html
from typing import Optional

from .sign_in import Account

_TOOLPATH_LOGO = """<svg class="logo" viewBox="0 0 28 28" aria-label="Toolpath" role="img"><g fill="none" fill-rule="evenodd">
<path fill="#68b688" d="m24.1818182 0c2.1087236 0 3.8181818 1.70945823 3.8181818 3.81818182v20.36363638c0 2.1087236-1.7094582 3.8181818-3.8181818 3.8181818h-20.36363638c-2.10872359 0-3.81818182-1.7094582-3.81818182-3.8181818v-20.36363638c0-2.10872359 1.70945823-3.81818182 3.81818182-3.81818182z"/>
<g fill="#fff">
<path d="m24.1818182 17.8181818c.7029078 0 1.2727273.5698194 1.2727273 1.2727273v5.0909091c0 .6909942-.5506672 1.2533731-1.2371031 1.2722383l-.0356242.000489h-10.1818182c-.7029079 0-1.2727273-.5698195-1.2727273-1.2727273 0-.7029079.5698194-1.2727273 1.2727273-1.2727273h8.4c.2811631 0 .5090909-.2279278.5090909-.5090909v-3.3090909c0-.7029079.5698194-1.2727273 1.2727273-1.2727273z"/>
<path d="m3.81818182 12.7272727c.70290786 0 1.27272727.5698194 1.27272727 1.2727273v8.4c0 .2811631.22792776.5090909.50909091.5090909h3.30909091c.70290786 0 1.27272729.5698194 1.27272729 1.2727273 0 .7029078-.56981943 1.2727273-1.27272729 1.2727273h-5.09090909c-.70290787 0-1.27272727-.5698195-1.27272727-1.2727273v-10.1818182c0-.7029079.5698194-1.2727273 1.27272727-1.2727273z"/>
<path d="m14 7.63636364c.7029079 0 1.2727273.56981941 1.2727273 1.27272727v10.18181819c0 .7029079-.5698194 1.2727273-1.2727273 1.2727273s-1.2727273-.5698194-1.2727273-1.2727273v-10.18181819c0-.70290786.5698194-1.27272727 1.2727273-1.27272727z"/>
<path d="m8.90909091 12.7272727c.70290786 0 1.27272729.5698194 1.27272729 1.2727273v5.0909091c0 .7029079-.56981943 1.2727273-1.27272729 1.2727273s-1.27272727-.5698194-1.27272727-1.2727273v-5.0909091c0-.7029079.56981941-1.2727273 1.27272727-1.2727273z"/>
<path d="m19.0909091 7.63636364c.7029079 0 1.2727273.56981941 1.2727273 1.27272727v5.09090909c0 .7029079-.5698194 1.2727273-1.2727273 1.2727273s-1.2727273-.5698194-1.2727273-1.2727273v-5.09090909c0-.70290786.5698194-1.27272727 1.2727273-1.27272727z"/>
<path d="m24.1818182 2.54545455c.7029078 0 1.2727273.5698194 1.2727273 1.27272727v10.18181818c0 .7029079-.5698195 1.2727273-1.2727273 1.2727273-.7029079 0-1.2727273-.5698194-1.2727273-1.2727273v-8.4c0-.28116315-.2279278-.50909091-.5090909-.50909091h-3.3090909c-.7029079 0-1.2727273-.56981941-1.2727273-1.27272727 0-.70290787.5698194-1.27272727 1.2727273-1.27272727z"/>
<path d="m14 2.54545455c.7029079 0 1.2727273.5698194 1.2727273 1.27272727 0 .70290786-.5698194 1.27272727-1.2727273 1.27272727h-8.4c-.28116315 0-.50909091.22792776-.50909091.50909091v3.30909091c0 .70290786-.56981941 1.27272729-1.27272727 1.27272729-.70290787 0-1.27272727-.56981943-1.27272727-1.27272729v-5.09090909c0-.69099417.55066719-1.25337313 1.23710302-1.27223832l.03562425-.00048895z"/>
</g></g></svg>"""

# Phosphor Handshake (fill), MIT licensed.
_HANDSHAKE = """<svg class="handshake" viewBox="0 0 256 256" aria-hidden="true"><path fill="currentColor" d="M254.3,107.91,228.78,56.85a16,16,0,0,0-21.47-7.15L182.44,62.13,130.05,48.27a8.14,8.14,0,0,0-4.1,0L73.56,62.13,48.69,49.7a16,16,0,0,0-21.47,7.15L1.7,107.9a16,16,0,0,0,7.15,21.47l27,13.51,55.49,39.63a8.06,8.06,0,0,0,2.71,1.25l64,16a8,8,0,0,0,7.6-2.1l40-40,15.08-15.08,26.42-13.21a16,16,0,0,0,7.15-21.46Zm-54.89,33.37L165,113.72a8,8,0,0,0-10.68.61C136.51,132.27,116.66,130,104,122L147.24,80h31.81l27.21,54.41Zm-41.87,41.86L99.42,168.61l-49.2-35.14,28-56L128,64.28l9.8,2.59-45,43.68-.08.09a16,16,0,0,0,2.72,24.81c20.56,13.13,45.37,11,64.91-5L188,152.66Zm-25.72,34.8a8,8,0,0,1-7.75,6.06,8.13,8.13,0,0,1-1.95-.24L80.41,213.33a7.89,7.89,0,0,1-2.71-1.25L51.35,193.26a8,8,0,0,1,9.3-13l25.11,17.94L126,208.24A8,8,0,0,1,131.82,217.94Z"/></svg>"""

_FUSION_LOGO = """<svg class="logo" viewBox="0 0 256 256" aria-label="Autodesk Fusion" role="img">
<path fill="#ff9548" d="M46.791-.002 7.815 23.85l.208.14 7.65-.68 30.06-17.36Z"/>
<path fill="#ff9548" d="M46.399.366 46.78 0c-.09 59.94-.13 119.88.02 179.82-6.626 3.994-34.558 20.822-38.97 23.43-.01-59.8.01-119.6-.01-179.4C16.709 15.663 38.796 8.836 46.399.366"/>
<path fill="#ff6b00" d="M46.78 0h171.61c6.13 1.02 11.96 5.71 12.23 12.27.19 9.33.01 18.66.07 28 .01 46.5-.01 93.01.01 139.51-61.3.1-122.6.02-183.9.04-.15-59.94-.11-119.88-.02-179.82m64.99 40.53c.03 33.12 0 66.25.02 99.37 8.3-.02 16.6.05 24.9-.04-.06-13.36-.02-26.73-.03-40.1 10.87.02 21.74-.07 32.62.04.1-5.89.16-11.8-.04-17.69-10.86.12-21.71.03-32.57.05-.06-7.88.07-15.76-.08-23.65 12.91-.24 25.83-.03 38.74-.1-.01-5.96-.01-11.93 0-17.89-21.18-.01-42.37-.02-63.56.01"/>
<path fill="#933c00" d="M230.69 40.27c5.94.06 11.87-.15 17.81.13-.24 71.86-.04 143.73-.1 215.6H40.9c-5.81-1.25-11.45-5.68-11.72-12.02-.18-17.83-.03-35.67-.07-53.51 5.9-3.54 11.8-7.1 17.69-10.65 61.3-.02 122.6.06 183.9-.04-.02-46.5 0-93.01-.01-139.51m-67.65 158.79c-5.98 3.18-6.67 13.1-.89 16.77 4.26 2.55 9.33 3.16 13.81 5.21 2.8 1.01 3.04 5.21.95 7.02-4.15 2.47-11.05.88-11.18-4.73-2.9 0-5.79.01-8.69 0 .21 3.27 1.31 6.63 3.86 8.84 4.07 3.74 10.03 4.07 15.26 3.52 4.91-.51 10.17-3.53 11.22-8.7.56-3.71.37-8.19-2.82-10.71-4.38-3.61-10.41-3.8-15.3-6.43-2.19-1.02-2.31-4.58-.27-5.79 3.7-2.14 9.43-.51 9.84 4.26 2.86.02 5.73.02 8.59 0-.24-4.26-2.65-8.43-6.73-10.04-5.58-2.23-12.33-2.14-17.65.78m-70.92-1.44c.17 12.52.04 25.05.07 37.57 3.08 0 6.16 0 9.24.09.34-5.14.03-10.28.17-15.42q6.15.015 12.3 0c0-2.21 0-4.41-.01-6.61-4.11.01-8.21.01-12.32.01.03-2.93.02-5.87-.08-8.79 4.91-.27 9.83-.06 14.75-.13 0-2.27 0-4.54.01-6.8-8.05.04-16.09-.12-24.13.08m28.92-.04c.34 9.78-.47 19.63.45 29.38 1.76 9.44 14.87 11.74 21.22 5.52.26.9.53 1.8.82 2.7 2.63.01 5.26.01 7.89.12.42-12.58.14-25.2.13-37.79-3.13.03-6.26.02-9.39.11.16 8.8 0 17.6.09 26.41.83 6.26-11.34 7.35-11.7.85-.28-9.1-.05-18.22-.11-27.32-3.13-.03-6.26-.03-9.4.02"/>
<g fill="#fff">
<path d="M111.77 40.53c21.19-.03 42.38-.02 63.56-.01-.01 5.96-.01 11.93 0 17.89-12.91.07-25.83-.14-38.74.1.15 7.89.02 15.77.08 23.65 10.86-.02 21.71.07 32.57-.05.2 5.89.14 11.8.04 17.69-10.88-.11-21.75-.02-32.62-.04.01 13.37-.03 26.74.03 40.1-8.3.09-16.6.02-24.9.04-.02-33.12.01-66.25-.02-99.37M163.04 199.06c5.32-2.92 12.07-3.01 17.65-.78 4.08 1.61 6.49 5.78 6.73 10.04-2.86.02-5.73.02-8.59 0-.41-4.77-6.14-6.4-9.84-4.26-2.04 1.21-1.92 4.77.27 5.79 4.89 2.63 10.92 2.82 15.3 6.43 3.19 2.52 3.38 7 2.82 10.71-1.05 5.17-6.31 8.19-11.22 8.7-5.23.55-11.19.22-15.26-3.52-2.55-2.21-3.65-5.57-3.86-8.84 2.9.01 5.79 0 8.69 0 .13 5.61 7.03 7.2 11.18 4.73 2.09-1.81 1.85-6.01-.95-7.02-4.48-2.05-9.55-2.66-13.81-5.21-5.78-3.67-5.09-13.59.89-16.77M92.12 197.62c8.04-.2 16.08-.04 24.13-.08-.01 2.26-.01 4.53-.01 6.8-4.92.07-9.84-.14-14.75.13.1 2.92.11 5.86.08 8.79 4.11 0 8.21 0 12.32-.01.01 2.2.01 4.4.01 6.61q-6.15.015-12.3 0c-.14 5.14.17 10.28-.17 15.42-3.08-.09-6.16-.09-9.24-.09-.03-12.52.1-25.05-.07-37.57M121.04 197.58c3.14-.05 6.27-.05 9.4-.02.06 9.1-.17 18.22.11 27.32.36 6.5 12.53 5.41 11.7-.85-.09-8.81.07-17.61-.09-26.41 3.13-.09 6.26-.08 9.39-.11.01 12.59.29 25.21-.13 37.79-2.63-.11-5.26-.11-7.89-.12-.29-.9-.56-1.8-.82-2.7-6.35 6.22-19.46 3.92-21.22-5.52-.92-9.75-.11-19.6-.45-29.38"/>
</g></svg>"""

# Phosphor CheckCircle and WarningCircle (fill), MIT licensed: the card's mark.
_CHECK = """<svg class="mark ok" viewBox="0 0 256 256" aria-hidden="true"><path fill="currentColor" d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm45.66,85.66-56,56a8,8,0,0,1-11.32,0l-24-24a8,8,0,0,1,11.32-11.32L112,148.69l50.34-50.35a8,8,0,0,1,11.32,11.32Z"/></svg>"""
_WARNING = """<svg class="mark warn" viewBox="0 0 256 256" aria-hidden="true"><path fill="currentColor" d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm-8,56a8,8,0,0,1,16,0v56a8,8,0,0,1-16,0Zm8,104a12,12,0,1,1,12-12A12,12,0,0,1,128,184Z"/></svg>"""

# The old page's Tailwind colours: gray-50 page, white card with a gray-100 border, gray-600
# headline, gray-400 text; zinc in dark mode. Toolpath's success green for a sign-in done.
_STYLE = """
:root{color-scheme:light dark}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3rem;
padding:1.5rem;text-align:center;background:#f9fafb;color:#4b5563;
font:16px/1.5 Nunito,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}
.logos{display:flex;align-items:center;gap:1.25rem}
.logo{width:4rem;height:4rem}
.handshake{width:3rem;height:3rem;color:#d1d5db}
section{display:flex;flex-direction:column;align-items:center;gap:.5rem;max-width:28rem;width:100%}
h1{margin:0;font-size:1.25rem;font-weight:700;color:#4b5563}
p{margin:0;font-size:.875rem;color:#9ca3af}
.card{display:flex;align-items:center;gap:.75rem;margin-top:1.5rem;width:100%;padding:1rem;text-align:left;
background:#fff;border:1px solid #f3f4f6;border-radius:.5rem}
.card p{color:#4b5563}
.card strong{display:block;font-weight:600;color:#374151;overflow-wrap:anywhere}
.mark{flex:none;width:1.75rem;height:1.75rem}
.ok{color:#68b688}
.warn{color:#e0a43b}
.note{margin-top:.75rem;font-size:.75rem}
@media (prefers-color-scheme:dark){
body{background:#09090b;color:#d4d4d8}
.handshake{color:#a1a1aa}
h1{color:#fafafa}
p{color:#d4d4d8}
.card{background:#18181b;border-color:#27272a}
.card p{color:#d4d4d8}
.card strong{color:#fafafa}
.note{color:#a1a1aa}
}
"""


def _page(title: str, intro: str, mark: str, card: str, note: str) -> str:
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title} · Toolpath</title><style>{_STYLE}</style></head>
<body>
<div class="logos">{_TOOLPATH_LOGO}{_HANDSHAKE}{_FUSION_LOGO}</div>
<section>
<h1>{title}</h1>
<p>{intro}</p>
<div class="card">{mark}<div>{card}</div></div>
<p class="note">{note}</p>
</section>
</body></html>"""


def render(account: Optional[Account] = None, error: Optional[str] = None, cancelled: bool = False) -> str:
    """The page for a sign-in that ended: signed in as `account`, failed with `error`, or cancelled."""
    if account is not None:
        team = html.escape(account.org_name or 'your team')
        who = account.name or account.email
        detail = f'<p>{html.escape(who)}</p>' if who else ''
        if account.name and account.email:
            detail = f'<p>{html.escape(account.name)} · {html.escape(account.email)}</p>'
        return _page(
            'You’re signed in to Toolpath',
            'Toolpath for Fusion can now plan parts and load their CAM into Fusion.',
            _CHECK, f'<strong>{team}</strong>{detail}',
            'You can close this tab and go back to Fusion.')
    if cancelled:
        return _page(
            'Sign-in cancelled',
            'Toolpath for Fusion wasn’t signed in.',
            _WARNING, '<strong>Nothing was changed</strong>',
            'You can close this tab. To try again, use Sign in with Toolpath in Fusion.')
    return _page(
        'Sign-in didn’t finish',
        'Toolpath for Fusion wasn’t signed in.',
        _WARNING, f'<strong>{html.escape(error or "Toolpath didn’t sign you in.")}</strong>',
        'You can close this tab. To try again, use Sign in with Toolpath in Fusion.')
