"""Try-on tool: restyle the user's own photo into several looks, then let them pick.

The flow this serves is photo first, opinions second. The user uploads a
picture of themselves, gets a small gallery of candidate looks rendered on
their own face, and marks the ones they like. Only the liked ones are worth
spending more images on - extra angles, the barber card.
"""

import base64
import json
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from openai import OpenAIError

from app.config import config
from app.logger import logger
from app.tool.base import BaseTool, ToolFailure, ToolResult
from app.tool.hair_style.data import (
    FACE_SHAPES,
    GENDERS,
    HAIR_TYPES,
    HairColor,
    HairStyle,
    find_color,
    find_style,
    find_technique,
    recommend_styles,
)
from app.tool.hair_style.prompts import build_image_prompt
from app.tool.hair_style.visualizer import HAIR_STYLE_DIR, HairStyleVisualizer, _slugify


# Each candidate costs one image, so the gallery stays small enough to pay for
# and small enough to actually look through.
DEFAULT_CANDIDATE_COUNT = 6
MAX_CANDIDATES = 12

TRYON_FILE = "tryon.json"


class HairTryOn(BaseTool):
    name: str = "hair_try_on"
    description: str = """Restyle the user's own photo into several candidate looks at once, then record which ones they like.

This is the starting point when someone wants to see a haircut on themselves: ask for their photo first, call action='generate', and show them the gallery. Each candidate is one image of their own face with a different cut (and colour), so they choose from real pictures rather than from names.

Actions:
- generate: needs `reference_image`. Renders one front-view image per candidate. Give `styles` and `colors` to try specific looks, or leave them out and the best matches for the described face shape, hair type and upkeep are chosen automatically.
- list: show the candidates of a session again, with their like status.
- rate: record the user's opinion - pass `liked` and/or `disliked` candidate ids.
- shortlist: return only the liked candidates, ready for extra angles (hair_style_visualizer) and the barber card (barber_reference_card).

Use a photo of the user themselves, or one they have said they have permission to use. The images are illustrations of a cut and colour, not a promise of the result.
"""
    parameters: dict = {
        "type": "object",
        "properties": {
            "action": {
                "type": "string",
                "enum": ["generate", "list", "rate", "shortlist"],
                "description": "(required) What to do.",
            },
            "reference_image": {
                "type": "string",
                "description": "(required for generate) Path to the user's own photo. Their face, features and skin tone are preserved; only the hair changes.",
            },
            "session": {
                "type": "string",
                "description": "(required for list/rate/shortlist) Session name returned by generate.",
            },
            "styles": {
                "type": "array",
                "items": {"type": "string"},
                "description": "(optional) Specific cuts to try, by catalog key or name. Omit to let the best matches be chosen.",
            },
            "colors": {
                "type": "array",
                "items": {"type": "string"},
                "description": "(optional) Colours to try. Omit to keep the natural colour in every candidate.",
            },
            "technique": {
                "type": "string",
                "description": "(optional) Colouring technique applied to every candidate: solid, balayage, ombre, highlights, babylights, root_shadow.",
            },
            "count": {
                "type": "integer",
                "description": f"(optional) How many candidates to render. Default {DEFAULT_CANDIDATE_COUNT}, maximum {MAX_CANDIDATES}.",
            },
            "gender": {"type": "string", "enum": GENDERS},
            "hair_type": {"type": "string", "enum": HAIR_TYPES},
            "face_shape": {"type": "string", "enum": FACE_SHAPES},
            "maintenance": {
                "type": "string",
                "enum": ["low", "medium", "high"],
                "description": "(optional) How much upkeep the user accepts, used when choosing candidates.",
            },
            "notes": {
                "type": "string",
                "description": "(optional) Free-form wishes applied to every candidate.",
            },
            "liked": {
                "type": "array",
                "items": {"type": "integer"},
                "description": "(for rate) Candidate ids the user liked.",
            },
            "disliked": {
                "type": "array",
                "items": {"type": "integer"},
                "description": "(for rate) Candidate ids the user rejected.",
            },
            "language": {
                "type": "string",
                "enum": ["tr", "en"],
                "description": "(optional) Language of the returned summary. Default 'tr'.",
            },
            "session_name": {
                "type": "string",
                "description": "(optional) Folder name under workspace/hair_style/. Defaults to a timestamp.",
            },
            "dry_run": {
                "type": "boolean",
                "description": "(optional) List the candidates that would be rendered, without calling the image API.",
            },
        },
        "required": ["action"],
    }

    async def execute(
        self,
        action: str,
        reference_image: Optional[str] = None,
        session: Optional[str] = None,
        styles: Optional[List[str]] = None,
        colors: Optional[List[str]] = None,
        technique: Optional[str] = None,
        count: int = DEFAULT_CANDIDATE_COUNT,
        gender: Optional[str] = None,
        hair_type: Optional[str] = None,
        face_shape: Optional[str] = None,
        maintenance: Optional[str] = None,
        notes: str = "",
        liked: Optional[List[int]] = None,
        disliked: Optional[List[int]] = None,
        language: str = "tr",
        session_name: Optional[str] = None,
        dry_run: bool = False,
        **kwargs: Any,
    ) -> ToolResult:
        """Run one step of the try-on flow."""
        if action == "generate":
            return await self._generate(
                reference_image=reference_image,
                styles=styles,
                colors=colors,
                technique=technique,
                count=count,
                gender=gender,
                hair_type=hair_type,
                face_shape=face_shape,
                maintenance=maintenance,
                notes=notes,
                language=language,
                session_name=session_name,
                dry_run=dry_run,
            )

        if action in ("list", "rate", "shortlist"):
            if not session:
                return ToolFailure(
                    error=f"'{action}' needs the `session` name that generate returned."
                )
            data = self._load(session)
            if data is None:
                return ToolFailure(
                    error=f"Try-on session not found: '{session}'. Expected it under {HAIR_STYLE_DIR}."
                )

            if action == "rate":
                return self._rate(session, data, liked or [], disliked or [], language)
            if action == "shortlist":
                return self._shortlist(data, language)
            return ToolResult(output=self._render(data, language))

        return ToolFailure(error=f"Unknown action: '{action}'.")

    # ---------------------------------------------------------------- generate

    async def _generate(
        self,
        reference_image: Optional[str],
        styles: Optional[List[str]],
        colors: Optional[List[str]],
        technique: Optional[str],
        count: int,
        gender: Optional[str],
        hair_type: Optional[str],
        face_shape: Optional[str],
        maintenance: Optional[str],
        notes: str,
        language: str,
        session_name: Optional[str],
        dry_run: bool,
    ) -> ToolResult:
        if not reference_image:
            return ToolFailure(
                error=(
                    "hair_try_on starts from the user's own photo: pass `reference_image`. "
                    "Ask the user to upload or point to a clear, front-facing picture of themselves. "
                    "To preview looks on a model instead, use hair_style_visualizer."
                )
            )

        try:
            reference_path = HairStyleVisualizer._prepare_reference(reference_image)
        except (FileNotFoundError, ValueError) as exc:
            return ToolFailure(error=str(exc))

        resolved_technique = None
        if technique:
            resolved_technique = find_technique(technique)
            if resolved_technique is None:
                return ToolFailure(error=f"Unknown colouring technique: '{technique}'.")

        try:
            pairs, truncated = self._build_candidates(
                styles=styles,
                colors=colors,
                count=count,
                gender=gender,
                hair_type=hair_type,
                face_shape=face_shape,
                maintenance=maintenance,
            )
        except ValueError as exc:
            return ToolFailure(error=str(exc))

        if not pairs:
            return ToolFailure(
                error="No candidate look could be built. Name some styles explicitly, or relax the filters."
            )

        subject = {
            key: value
            for key, value in {
                "gender": gender,
                "hair_type": hair_type,
                "face_shape": face_shape,
            }.items()
            if value
        }

        candidates: List[Dict[str, Any]] = []
        for index, (style, color) in enumerate(pairs, start=1):
            candidates.append(
                {
                    "id": index,
                    "style": style.key,
                    "color": color.key if color else None,
                    "technique": resolved_technique.key if resolved_technique else None,
                    "label": self._label(style, color, language),
                    "prompt": build_image_prompt(
                        style=style,
                        color=color,
                        technique=resolved_technique,
                        view="front",
                        subject=subject,
                        has_reference_photo=True,
                        extra_notes=notes,
                    ),
                    "path": None,
                    "liked": None,
                }
            )

        session_dir = HAIR_STYLE_DIR / _slugify(
            session_name or f"tryon_{datetime.now().strftime('%Y%m%d-%H%M%S')}"
        )

        if dry_run:
            listing = "\n".join(
                f"{candidate['id']}. {candidate['label']}" for candidate in candidates
            )
            return ToolResult(
                output=(
                    f"Dry run - no image was generated.\n"
                    f"Session folder would be: {session_dir}\n"
                    f"Reference photo: {reference_path}\n\n"
                    f"{len(candidates)} candidate(s):\n{listing}"
                )
            )

        image_settings = config.image_gen_config
        if image_settings is None:
            return ToolFailure(
                error=(
                    "Image generation is not configured. Add an [imagegen] section with an "
                    "api_key to config/config.toml (see config/config.example.toml)."
                )
            )

        try:
            client = HairStyleVisualizer._build_client(image_settings)
        except OpenAIError as exc:
            return ToolFailure(error=f"Could not initialise the image client: {exc}")

        session_dir.mkdir(parents=True, exist_ok=True)
        failures: List[str] = []
        first_image_b64: Optional[str] = None

        for candidate in candidates:
            try:
                image_bytes = await HairStyleVisualizer._generate_image(
                    client=client,
                    settings=image_settings,
                    prompt=candidate["prompt"],
                    reference_path=reference_path,
                )
            except Exception as exc:  # noqa: BLE001 - surfaced to the user verbatim
                logger.warning(
                    f"Try-on candidate {candidate['id']} ({candidate['label']}) failed: {exc}"
                )
                failures.append(f"{candidate['id']} {candidate['label']}: {exc}")
                continue

            file_path = session_dir / f"{candidate['id']}_{candidate['style']}.png"
            file_path.write_bytes(image_bytes)
            candidate["path"] = str(file_path)
            if first_image_b64 is None:
                first_image_b64 = base64.b64encode(image_bytes).decode("utf-8")

        rendered = [candidate for candidate in candidates if candidate["path"]]
        if not rendered:
            return ToolFailure(
                error="No candidate image could be generated. " + " | ".join(failures)
            )

        data = {
            "session": session_dir.name,
            "created_at": datetime.now().isoformat(timespec="seconds"),
            "language": language,
            "reference_photo": str(reference_path),
            "subject": subject,
            "notes": notes,
            "candidates": rendered,
        }
        (session_dir / TRYON_FILE).write_text(
            json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8"
        )

        output = self._render(data, language)
        if truncated:
            output += (
                f"\n\n{truncated} further combination(s) were left out to keep the "
                f"gallery at {MAX_CANDIDATES} images."
            )
        if failures:
            output += "\n\nFailed candidates: " + " | ".join(failures)

        return ToolResult(output=output, base64_image=first_image_b64)

    # ------------------------------------------------------------------ rating

    def _rate(
        self,
        session: str,
        data: Dict[str, Any],
        liked: List[int],
        disliked: List[int],
        language: str,
    ) -> ToolResult:
        if not liked and not disliked:
            return ToolFailure(
                error="Nothing to record: pass `liked` and/or `disliked` candidate ids."
            )

        known = {candidate["id"] for candidate in data["candidates"]}
        unknown = sorted((set(liked) | set(disliked)) - known)
        if unknown:
            return ToolFailure(
                error=(
                    f"Unknown candidate id(s): {', '.join(str(i) for i in unknown)}. "
                    f"This session has {', '.join(str(i) for i in sorted(known))}."
                )
            )

        both = sorted(set(liked) & set(disliked))
        if both:
            return ToolFailure(
                error=f"Candidate(s) {', '.join(str(i) for i in both)} are in both liked and disliked."
            )

        for candidate in data["candidates"]:
            if candidate["id"] in liked:
                candidate["liked"] = True
            elif candidate["id"] in disliked:
                candidate["liked"] = False

        self._save(session, data)
        return ToolResult(output=self._render(data, language))

    def _shortlist(self, data: Dict[str, Any], language: str) -> ToolResult:
        favourites = [c for c in data["candidates"] if c["liked"] is True]
        if not favourites:
            return ToolResult(
                output=(
                    "Henüz beğenilen bir görsel yok. Kullanıcıya galeriyi gösterip "
                    "beğendiklerini sor, sonra action='rate' ile kaydet."
                    if language == "tr"
                    else "Nothing has been liked yet. Show the gallery, ask which ones "
                    "work, then record them with action='rate'."
                )
            )

        lines = [
            f"{candidate['id']}. {candidate['label']} — {candidate['path']}"
            for candidate in favourites
        ]
        if language == "tr":
            header = f"Beğenilen {len(favourites)} görünüm:"
            footer = (
                "Sıradaki adım: seçilen görünüm için hair_style_visualizer ile yandan ve "
                "arkadan açıları üret, sonra barber_reference_card ile kartı hazırla."
            )
        else:
            header = f"{len(favourites)} liked look(s):"
            footer = (
                "Next: render the side and back angles for the chosen look with "
                "hair_style_visualizer, then build the card with barber_reference_card."
            )
        return ToolResult(output=f"{header}\n" + "\n".join(lines) + f"\n\n{footer}")

    # ----------------------------------------------------------------- helpers

    @staticmethod
    def _build_candidates(
        styles: Optional[List[str]],
        colors: Optional[List[str]],
        count: int,
        gender: Optional[str],
        hair_type: Optional[str],
        face_shape: Optional[str],
        maintenance: Optional[str],
    ) -> Tuple[List[Tuple[HairStyle, Optional[HairColor]]], int]:
        """Resolve the requested looks, or pick the best matches automatically."""
        limit = max(1, min(count or DEFAULT_CANDIDATE_COUNT, MAX_CANDIDATES))

        if styles:
            resolved_styles = []
            for name in styles:
                style = find_style(name)
                if style is None:
                    raise ValueError(
                        f"Unknown hair style: '{name}'. Use hair_style_catalog with action='list_styles'."
                    )
                resolved_styles.append(style)
        else:
            resolved_styles = recommend_styles(
                face_shape=face_shape,
                hair_type=hair_type,
                gender=gender,
                maintenance=maintenance,
                limit=limit,
            )

        resolved_colors: List[Optional[HairColor]] = [None]
        if colors:
            resolved_colors = []
            for name in colors:
                color = find_color(name)
                if color is None:
                    raise ValueError(
                        f"Unknown hair colour: '{name}'. Use hair_style_catalog with action='list_colors'."
                    )
                resolved_colors.append(color)

        # Walk colours within styles so a truncated gallery still shows every
        # cut at least once instead of one cut in every colour.
        pairs = [
            (style, color) for style in resolved_styles for color in resolved_colors
        ]
        truncated = max(0, len(pairs) - limit)
        return pairs[:limit], truncated

    @staticmethod
    def _label(style: HairStyle, color: Optional[HairColor], language: str) -> str:
        cut = style.label(language)
        if color is None:
            return f"{cut} — {'doğal renk' if language == 'tr' else 'natural colour'}"
        return f"{cut} — {color.label(language)}"

    @staticmethod
    def _session_dir(session: str) -> Path:
        candidate = Path(session).expanduser()
        return candidate if candidate.is_dir() else HAIR_STYLE_DIR / session

    @classmethod
    def _load(cls, session: str) -> Optional[Dict[str, Any]]:
        path = cls._session_dir(session) / TRYON_FILE
        if not path.exists():
            return None
        return json.loads(path.read_text(encoding="utf-8"))

    @classmethod
    def _save(cls, session: str, data: Dict[str, Any]) -> None:
        path = cls._session_dir(session) / TRYON_FILE
        path.write_text(
            json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8"
        )

    @staticmethod
    def _render(data: Dict[str, Any], language: str) -> str:
        marks = {True: "♥", False: "✕", None: "·"}
        lines = [
            f"{marks[candidate['liked']]} {candidate['id']}. {candidate['label']}\n   {candidate['path']}"
            for candidate in data["candidates"]
        ]
        pending = sum(1 for c in data["candidates"] if c["liked"] is None)
        session = data["session"]

        if language == "tr":
            header = (
                f"{len(data['candidates'])} deneme görseli hazır "
                f"(oturum: {session}):"
            )
            footer = (
                "Kullanıcıya görselleri göster; beğendiklerini "
                "action='rate', liked=[id...] ile kaydet."
                if pending
                else "Tüm görseller değerlendirildi. action='shortlist' ile beğenilenleri al."
            )
        else:
            header = (
                f"{len(data['candidates'])} try-on image(s) ready (session: {session}):"
            )
            footer = (
                "Show them to the user and record the ones they like with "
                "action='rate', liked=[id...]."
                if pending
                else "Every candidate has been rated. Use action='shortlist' for the favourites."
            )
        return f"{header}\n" + "\n".join(lines) + f"\n\n{footer}"
