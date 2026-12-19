# Comment emoji font

Builds `frontend/src/assets/fonts/comment-emoji.woff2` (COLRv0, seven drawings, about 2 KB) from `svg/` (the SMALL set in `src/components/recipes/commentEmoji.tsx`; keep them the same). Run from the repo root, with a virtualenv outside the repo:

    python3 -m venv /tmp/emoji-font-venv && /tmp/emoji-font-venv/bin/pip install "fonttools[woff]==4.69.1" picosvg==0.23.0
    /tmp/emoji-font-venv/bin/python frontend/scripts/comment-emoji-font/build.py

The output is byte-for-byte the same each run.
