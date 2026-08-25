"""Tool that builds the printable card the user shows at the barber."""

import base64
import html
import json
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.tool.base import BaseTool, ToolFailure, ToolResult
from app.tool.hair_style.data import (
    MAINTENANCE_TR,
    ColorTechnique,
    HairColor,
    HairStyle,
    find_color,
    find_style,
    find_technique,
)
from app.tool.hair_style.prompts import build_barber_brief, view_label
from app.tool.hair_style.visualizer import HAIR_STYLE_DIR


CARD_CSS = """
:root { color-scheme: light; }
* { box-sizing: border-box; }
body {
  margin: 0;
  padding: 32px 20px 48px;
  background: #f4f2ef;
  color: #1d1b19;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  line-height: 1.55;
}
.card {
  max-width: 900px;
  margin: 0 auto;
  background: #fff;
  border-radius: 16px;
  padding: 32px;
  box-shadow: 0 2px 24px rgba(0,0,0,.08);
}
h1 { font-size: 1.7rem; margin: 0 0 4px; letter-spacing: -.01em; }
.subtitle { color: #6b6560; margin: 0 0 24px; font-size: .95rem; }
.swatch-row { display: flex; align-items: center; gap: 12px; margin: 0 0 24px; flex-wrap: wrap; }
.swatch { width: 44px; height: 44px; border-radius: 50%; border: 1px solid rgba(0,0,0,.15); flex: none; }
.gallery { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin: 0 0 28px; }
figure { margin: 0; }
figure img { width: 100%; height: auto; border-radius: 12px; display: block; border: 1px solid rgba(0,0,0,.08); }
figcaption { margin-top: 6px; font-size: .85rem; color: #6b6560; text-align: center; }
section { border-top: 1px solid #e8e4df; padding-top: 18px; margin-top: 18px; }
section h2 { font-size: 1.05rem; margin: 0 0 10px; }
dl { display: grid; grid-template-columns: max-content 1fr; gap: 6px 18px; margin: 0; }
dt { color: #6b6560; font-size: .9rem; }
dd { margin: 0; }
.brief { white-space: pre-wrap; background: #faf8f6; border-left: 3px solid #c8a26a; padding: 14px 16px; border-radius: 8px; }
.warn { background: #fdf3e7; border-left-color: #d08b2c; }
footer { margin-top: 24px; font-size: .8rem; color: #8a837c; }
@media print {
  body { background: #fff; padding: 0; }
  .card { box-shadow: none; border-radius: 0; max-width: none; padding: 0; }
  .gallery { grid-template-columns: repeat(2, 1fr); }
}
"""

LABELS = {
    "tr": {
        "title": "Berber / Kuaför Kartı",
        "subtitle": "Bu görseller yapay zekâ ile üretilmiş temsilî örneklerdir.",
        "cut": "Kesim",
        "color": "Renk",
        "technique": "Uygulama",
        "level": "Ton seviyesi",
        "upkeep": "Bakım",
        "brief_heading": "Berbere okunacak talimat",
        "styling": "Şekillendirme",
        "salon_note": "Kuaför notu",
        "bleach_warning": "Bu renk için açma (bleach) gerekiyor. Saçın mevcut durumu ve geçmişi kuaförle konuşulmalı.",
        "notes": "Ek istek",
        "no_color": "Doğal renk korunuyor",
        "weeks": "haftada bir tazeleme",
        "generated": "Oluşturulma",
    },
    "en": {
        "title": "Barber / Salon Card",
        "subtitle": "These images are AI-generated illustrations, not photographs of a real result.",
        "cut": "Cut",
        "color": "Colour",
        "technique": "Application",
        "level": "Level",
        "upkeep": "Upkeep",
        "brief_heading": "Brief to read out at the chair",
        "styling": "Styling",
        "salon_note": "Salon note",
        "bleach_warning": "This colour requires bleaching. Discuss the hair's current condition and history with the colourist.",
        "notes": "Extra request",
        "no_color": "Natural colour kept",
        "weeks": "weeks between refreshes",
        "generated": "Created",
    },
}


class BarberReferenceCard(BaseTool):
    name: str = "barber_reference_card"
    description: str = """Build a single self-contained HTML card - images plus the technical brief - that the user opens on their phone at the barber chair.

Point it at the `session` returned by hair_style_visualizer or hair_try_on (which uses the looks the user liked) to include the generated previews, or call it with just a `style` (and optional `color`) to produce a text-only card. The images are embedded in the file, so it works offline and prints cleanly.
"""
    parameters: dict = {
        "type": "object",
        "properties": {
            "session": {
                "type": "string",
                "description": "(optional) Session name or folder returned by hair_style_visualizer or hair_try_on. A try-on session builds the card from the candidates the user liked.",
            },
            "style": {
                "type": "string",
                "description": "(optional) Haircut, when building a card without a generated session. Required if `session` is omitted.",
            },
            "color": {
                "type": "string",
                "description": "(optional) Hair colour, used when `session` is omitted or to override the session's colour.",
            },
            "technique": {
                "type": "string",
                "description": "(optional) Colouring technique.",
            },
            "notes": {
                "type": "string",
                "description": "(optional) Extra request to print on the card.",
            },
            "language": {
                "type": "string",
                "enum": ["tr", "en"],
                "description": "(optional) Card language. Default 'tr'.",
            },
            "output_name": {
                "type": "string",
                "description": "(optional) File name for the card. Default 'berber_karti.html'.",
            },
        },
        "required": [],
    }

    async def execute(
        self,
        session: Optional[str] = None,
        style: Optional[str] = None,
        color: Optional[str] = None,
        technique: Optional[str] = None,
        notes: str = "",
        language: str = "tr",
        output_name: str = "berber_karti.html",
        **kwargs: Any,
    ) -> ToolResult:
        """Render the card and save it next to the generated images."""
        metadata: Dict[str, Any] = {}
        session_dir: Optional[Path] = None

        if session:
            session_dir = self._resolve_session_dir(session)
            if session_dir is None:
                return ToolFailure(
                    error=f"Session folder not found: '{session}'. Expected it under {HAIR_STYLE_DIR}."
                )
            metadata_path = session_dir / "session.json"
            tryon_path = session_dir / "tryon.json"
            if metadata_path.exists():
                metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
            elif tryon_path.exists():
                metadata = self._from_tryon(
                    json.loads(tryon_path.read_text(encoding="utf-8"))
                )
                if metadata is None:
                    return ToolFailure(
                        error=(
                            "This try-on session has no liked candidate yet. Record the "
                            "user's favourites with hair_try_on action='rate' first, or "
                            "pass an explicit `style` to build the card without them."
                        )
                    )

        style_key = style or metadata.get("style")
        if not style_key:
            return ToolFailure(
                error="Nothing to build a card from: pass a `session` produced by hair_style_visualizer or hair_try_on, or a `style`."
            )

        resolved_style = find_style(style_key)
        if resolved_style is None:
            return ToolFailure(error=f"Unknown hair style: '{style_key}'.")

        color_key = color or metadata.get("color")
        resolved_color = find_color(color_key) if color_key else None
        if color_key and resolved_color is None:
            return ToolFailure(error=f"Unknown hair colour: '{color_key}'.")

        technique_key = technique or metadata.get("technique")
        resolved_technique = find_technique(technique_key) if technique_key else None

        subject = metadata.get("subject", {})
        card_notes = notes or metadata.get("notes", "")
        language = language or metadata.get("language", "tr")

        brief = build_barber_brief(
            style=resolved_style,
            color=resolved_color,
            technique=resolved_technique,
            subject=subject,
            extra_notes=card_notes,
            language=language,
        )

        images = self._load_images(metadata.get("images", []), language)
        document = self._render_html(
            style=resolved_style,
            color=resolved_color,
            technique=resolved_technique,
            brief=brief,
            images=images,
            notes=card_notes,
            language=language,
        )

        target_dir = session_dir or (HAIR_STYLE_DIR / "cards")
        target_dir.mkdir(parents=True, exist_ok=True)
        output_path = target_dir / output_name
        output_path.write_text(document, encoding="utf-8")

        summary = (
            f"Barber card saved to {output_path} "
            f"({len(images)} image(s) embedded).\n\n{brief}"
        )
        return ToolResult(output=summary)

    @staticmethod
    def _from_tryon(tryon: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        """Turn a try-on session into card metadata using the liked candidates.

        The card describes one cut, so the first liked candidate sets the cut
        and colour; the other liked images ride along as extra pictures.
        """
        favourites = [c for c in tryon.get("candidates", []) if c.get("liked") is True]
        if not favourites:
            return None

        chosen = favourites[0]
        return {
            "style": chosen.get("style"),
            "color": chosen.get("color"),
            "technique": chosen.get("technique"),
            "subject": tryon.get("subject", {}),
            "notes": tryon.get("notes", ""),
            "language": tryon.get("language", "tr"),
            "images": [
                {"view": "front", "path": candidate["path"]}
                for candidate in favourites
                if candidate.get("path")
            ],
        }

    @staticmethod
    def _resolve_session_dir(session: str) -> Optional[Path]:
        candidate = Path(session).expanduser()
        if candidate.is_dir():
            return candidate
        candidate = HAIR_STYLE_DIR / session
        return candidate if candidate.is_dir() else None

    @staticmethod
    def _load_images(
        entries: List[Dict[str, str]], language: str
    ) -> List[Dict[str, str]]:
        """Read the generated PNGs and inline them as data URIs."""
        images = []
        for entry in entries:
            path = Path(entry.get("path", ""))
            if not path.exists():
                continue
            encoded = base64.b64encode(path.read_bytes()).decode("utf-8")
            view = entry.get("view", "")
            caption = view_label(view, language)
            images.append(
                {"data_uri": f"data:image/png;base64,{encoded}", "caption": caption}
            )
        return images

    @staticmethod
    def _render_html(
        style: HairStyle,
        color: Optional[HairColor],
        technique: Optional[ColorTechnique],
        brief: str,
        images: List[Dict[str, str]],
        notes: str,
        language: str,
    ) -> str:
        labels = LABELS.get(language, LABELS["tr"])
        esc = html.escape

        gallery = ""
        if images:
            figures = "\n".join(
                f'      <figure><img src="{image["data_uri"]}" alt="{esc(image["caption"])}">'
                f"<figcaption>{esc(image['caption'])}</figcaption></figure>"
                for image in images
            )
            gallery = f'    <div class="gallery">\n{figures}\n    </div>'

        swatch = ""
        color_name = labels["no_color"]
        if color:
            color_name = f"{color.label(language)} ({color.hex}, {labels['level']} {color.level})"
            swatch = f'      <span class="swatch" style="background:{esc(color.hex)}"></span>'

        upkeep = (
            f"{MAINTENANCE_TR.get(style.maintenance, style.maintenance)} — "
            f"{style.upkeep_weeks} {labels['weeks']}"
            if language == "tr"
            else f"{style.maintenance} — {style.upkeep_weeks} {labels['weeks']}"
        )

        rows = [
            (labels["cut"], style.bilingual()),
            (labels["color"], color_name),
        ]
        if technique:
            rows.append((labels["technique"], technique.label(language)))
        rows.append((labels["upkeep"], upkeep))
        if style.styling_tr and language == "tr":
            rows.append((labels["styling"], style.styling_tr))
        if notes:
            rows.append((labels["notes"], notes))

        definition_list = "\n".join(
            f"        <dt>{esc(label)}</dt><dd>{esc(value)}</dd>"
            for label, value in rows
        )

        warning = ""
        if color and color.needs_bleach:
            warning = f'    <section><div class="brief warn">{esc(labels["bleach_warning"])}</div></section>'

        salon_note = color.salon_note(language) if color else ""
        salon_section = ""
        if salon_note:
            salon_section = (
                f'    <section><h2>{esc(labels["salon_note"])}</h2>'
                f"<p>{esc(salon_note)}</p></section>"
            )

        created = datetime.now().strftime("%d.%m.%Y %H:%M")

        return f"""<!DOCTYPE html>
<html lang="{language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(labels['title'])} — {esc(style.label(language))}</title>
<style>{CARD_CSS}</style>
</head>
<body>
  <main class="card">
    <h1>{esc(labels['title'])}</h1>
    <p class="subtitle">{esc(labels['subtitle'])}</p>
    <div class="swatch-row">
{swatch}
      <strong>{esc(style.label(language))}</strong>
      <span>·</span>
      <span>{esc(color_name)}</span>
    </div>
{gallery}
    <section>
      <dl>
{definition_list}
      </dl>
    </section>
    <section>
      <h2>{esc(labels['brief_heading'])}</h2>
      <div class="brief">{esc(brief)}</div>
    </section>
{salon_section}
{warning}
    <footer>{esc(labels['generated'])}: {created} · OpenManus</footer>
  </main>
</body>
</html>
"""
