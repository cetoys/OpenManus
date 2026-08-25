"""Tool that renders how a haircut and colour would look on the user."""

import base64
import inspect
import json
import re
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx
from openai import AsyncAzureOpenAI, AsyncOpenAI, OpenAIError

from app.config import WORKSPACE_ROOT, config
from app.logger import logger
from app.tool.base import BaseTool, ToolFailure, ToolResult
from app.tool.hair_style.data import (
    FACE_SHAPES,
    GENDERS,
    HAIR_TYPES,
    find_color,
    find_style,
    find_technique,
)
from app.tool.hair_style.prompts import (
    VIEWS,
    build_barber_brief,
    build_image_prompt,
    view_label,
)


# Output of every session lands under workspace/hair_style/<session>/.
HAIR_STYLE_DIR = Path(WORKSPACE_ROOT) / "hair_style"

# Formats the image APIs accept for the reference photo; anything else is
# converted to PNG first.
SUPPORTED_INPUT_SUFFIXES = {".png", ".jpg", ".jpeg", ".webp"}
MAX_REFERENCE_BYTES = 20 * 1024 * 1024

_SLUG_RE = re.compile(r"[^a-z0-9_-]+")


def _slugify(value: str) -> str:
    return _SLUG_RE.sub("-", value.lower()).strip("-") or "session"


class HairStyleVisualizer(BaseTool):
    name: str = "hair_style_visualizer"
    description: str = """Generate photorealistic preview images of a haircut and hair colour, so the user can show the barber or hairdresser exactly what they want.

Pick a cut and a colour from the hair_style_catalog first, then call this tool. Two modes:
- With `reference_image`: the user's own photo is restyled, keeping their face and identity, so they see the look on themselves.
- Without it: a model portrait is generated from the described attributes (gender, hair type, face shape, ...).

Ask for several `views` (front / side / back) when the result is meant for a barber - the nape and the profile matter as much as the front. Use `reference_image` only with a photo of the user themselves or one they have permission to use.

The images plus a barber brief are saved into the workspace and the returned session name can be handed to barber_reference_card.
"""
    parameters: dict = {
        "type": "object",
        "properties": {
            "style": {
                "type": "string",
                "description": "(required) Haircut to render. Accepts a catalog key ('low_fade'), a Turkish name ('Künt Bob') or an English name.",
            },
            "color": {
                "type": "string",
                "description": "(optional) Hair colour from the catalog, e.g. 'ash_blonde' or 'Küllü Sarı'. Omit to keep the natural colour.",
            },
            "technique": {
                "type": "string",
                "description": "(optional) Colouring technique: solid, balayage, ombre, highlights, babylights, root_shadow.",
            },
            "views": {
                "type": "array",
                "items": {"type": "string", "enum": list(VIEWS.keys())},
                "description": "(optional) Camera angles to render. Default ['front', 'side']. One image is generated per view.",
            },
            "reference_image": {
                "type": "string",
                "description": "(optional) Path to the user's own photo. When given, the face is preserved and only the hair is restyled.",
            },
            "gender": {
                "type": "string",
                "enum": GENDERS,
                "description": "(optional) Used to describe the model when no reference photo is given.",
            },
            "hair_type": {
                "type": "string",
                "enum": HAIR_TYPES,
                "description": "(optional) Natural hair texture: straight, wavy, curly or coily.",
            },
            "face_shape": {
                "type": "string",
                "enum": FACE_SHAPES,
                "description": "(optional) Face shape, recorded on the barber card.",
            },
            "age_range": {
                "type": "string",
                "description": "(optional) Age band for the generated model, e.g. '20s', 'late 30s'.",
            },
            "skin_tone": {
                "type": "string",
                "description": "(optional) Skin tone for the generated model, e.g. 'olive', 'fair', 'deep'.",
            },
            "beard": {
                "type": "string",
                "description": "(optional) Facial hair for the generated model, e.g. 'a short stubble beard'.",
            },
            "notes": {
                "type": "string",
                "description": "(optional) Free-form wishes, e.g. 'perçem biraz daha uzun kalsın'.",
            },
            "language": {
                "type": "string",
                "enum": ["tr", "en"],
                "description": "(optional) Language of the barber brief. Default 'tr'.",
            },
            "session_name": {
                "type": "string",
                "description": "(optional) Folder name under workspace/hair_style/. Defaults to style, colour and a timestamp.",
            },
            "dry_run": {
                "type": "boolean",
                "description": "(optional) Build and return the prompts and the barber brief without calling the image API. Useful to review the plan before spending credits.",
            },
        },
        "required": ["style"],
    }

    async def execute(
        self,
        style: str,
        color: Optional[str] = None,
        technique: Optional[str] = None,
        views: Optional[List[str]] = None,
        reference_image: Optional[str] = None,
        gender: Optional[str] = None,
        hair_type: Optional[str] = None,
        face_shape: Optional[str] = None,
        age_range: Optional[str] = None,
        skin_tone: Optional[str] = None,
        beard: Optional[str] = None,
        notes: str = "",
        language: str = "tr",
        session_name: Optional[str] = None,
        dry_run: bool = False,
        **kwargs: Any,
    ) -> ToolResult:
        """Render the requested look and save it into the workspace."""
        resolved_style = find_style(style)
        if resolved_style is None:
            return ToolFailure(
                error=f"Unknown hair style: '{style}'. Use hair_style_catalog with action='list_styles' to see the available cuts."
            )

        resolved_color = None
        if color:
            resolved_color = find_color(color)
            if resolved_color is None:
                return ToolFailure(
                    error=f"Unknown hair colour: '{color}'. Use hair_style_catalog with action='list_colors' to see the available colours."
                )

        resolved_technique = None
        if technique:
            resolved_technique = find_technique(technique)
            if resolved_technique is None:
                return ToolFailure(
                    error=f"Unknown colouring technique: '{technique}'. Use hair_style_catalog with action='list_techniques'."
                )

        requested_views = views or ["front", "side"]
        unknown_views = [view for view in requested_views if view not in VIEWS]
        if unknown_views:
            return ToolFailure(
                error=f"Unknown view(s): {', '.join(unknown_views)}. Valid views: {', '.join(VIEWS)}."
            )

        reference_path: Optional[Path] = None
        if reference_image:
            try:
                reference_path = self._prepare_reference(reference_image)
            except (FileNotFoundError, ValueError) as exc:
                return ToolFailure(error=str(exc))

        subject = {
            key: value
            for key, value in {
                "gender": gender,
                "hair_type": hair_type,
                "face_shape": face_shape,
                "age_range": age_range,
                "skin_tone": skin_tone,
                "beard": beard,
            }.items()
            if value
        }

        prompts = {
            view: build_image_prompt(
                style=resolved_style,
                color=resolved_color,
                technique=resolved_technique,
                view=view,
                subject=subject,
                has_reference_photo=reference_path is not None,
                extra_notes=notes,
            )
            for view in requested_views
        }

        barber_brief = build_barber_brief(
            style=resolved_style,
            color=resolved_color,
            technique=resolved_technique,
            subject=subject,
            extra_notes=notes,
            language=language,
        )

        session = session_name or self._default_session_name(
            resolved_style.key, resolved_color.key if resolved_color else None
        )
        session_dir = HAIR_STYLE_DIR / _slugify(session)

        if dry_run:
            preview = "\n\n".join(
                f"[{view_label(view, language)}] {prompt}"
                for view, prompt in prompts.items()
            )
            return ToolResult(
                output=(
                    f"Dry run - no image was generated.\n"
                    f"Session folder would be: {session_dir}\n\n"
                    f"{barber_brief}\n\n--- Image prompts ---\n{preview}"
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
            client = self._build_client(image_settings)
        except OpenAIError as exc:
            return ToolFailure(error=f"Could not initialise the image client: {exc}")

        session_dir.mkdir(parents=True, exist_ok=True)
        images: List[Dict[str, str]] = []
        failures: List[str] = []
        first_image_b64: Optional[str] = None

        for index, view in enumerate(requested_views, start=1):
            try:
                image_bytes = await self._generate_image(
                    client=client,
                    settings=image_settings,
                    prompt=prompts[view],
                    reference_path=reference_path,
                )
            except Exception as exc:  # noqa: BLE001 - surfaced to the user verbatim
                logger.warning(f"Hair style image failed for view '{view}': {exc}")
                failures.append(f"{view}: {exc}")
                continue

            file_path = session_dir / f"{index}_{view}.png"
            file_path.write_bytes(image_bytes)
            images.append(
                {"view": view, "path": str(file_path), "prompt": prompts[view]}
            )
            if first_image_b64 is None:
                first_image_b64 = base64.b64encode(image_bytes).decode("utf-8")

        if not images:
            return ToolFailure(
                error="No image could be generated. " + " | ".join(failures)
            )

        metadata = {
            "session": session_dir.name,
            "created_at": datetime.now().isoformat(timespec="seconds"),
            "language": language,
            "style": resolved_style.key,
            "color": resolved_color.key if resolved_color else None,
            "technique": resolved_technique.key if resolved_technique else None,
            "subject": subject,
            "notes": notes,
            "used_reference_photo": reference_path is not None,
            "barber_brief": barber_brief,
            "images": images,
        }
        metadata_path = session_dir / "session.json"
        metadata_path.write_text(
            json.dumps(metadata, ensure_ascii=False, indent=2), encoding="utf-8"
        )

        listed = "\n".join(
            f"- {view_label(image['view'], language)}: {image['path']}"
            for image in images
        )
        output = (
            f"{len(images)} image(s) generated in {session_dir}\n{listed}\n\n"
            f"{barber_brief}\n\n"
            f"Session name for barber_reference_card: {session_dir.name}"
        )
        if failures:
            output += "\n\nFailed views: " + " | ".join(failures)

        return ToolResult(output=output, base64_image=first_image_b64)

    @staticmethod
    def _default_session_name(style_key: str, color_key: Optional[str]) -> str:
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
        parts = [style_key]
        if color_key:
            parts.append(color_key)
        parts.append(stamp)
        return "_".join(parts)

    @staticmethod
    def _prepare_reference(reference_image: str) -> Path:
        """Validate the user's photo and convert it to PNG when needed."""
        path = Path(reference_image).expanduser()
        if not path.is_absolute():
            candidate = Path(WORKSPACE_ROOT) / path
            path = candidate if candidate.exists() else path.resolve()

        if not path.exists() or not path.is_file():
            raise FileNotFoundError(f"Reference photo not found: {reference_image}")
        if path.stat().st_size > MAX_REFERENCE_BYTES:
            raise ValueError(
                f"Reference photo is larger than {MAX_REFERENCE_BYTES // (1024 * 1024)} MB: {path}"
            )

        if path.suffix.lower() in SUPPORTED_INPUT_SUFFIXES:
            return path

        try:
            from PIL import Image
        except ImportError as exc:  # pragma: no cover - pillow is a dependency
            raise ValueError(
                f"Unsupported reference photo format '{path.suffix}'. Convert it to PNG or JPEG first."
            ) from exc

        converted = HAIR_STYLE_DIR / "_input" / f"{path.stem}.png"
        converted.parent.mkdir(parents=True, exist_ok=True)
        with Image.open(path) as image:
            image.convert("RGB").save(converted, format="PNG")
        return converted

    @staticmethod
    def _build_client(settings) -> AsyncOpenAI:
        """Create the OpenAI (or Azure OpenAI) client for image generation."""
        if settings.api_type == "azure":
            return AsyncAzureOpenAI(
                api_key=settings.api_key,
                azure_endpoint=settings.base_url,
                api_version=settings.api_version,
                timeout=settings.timeout,
            )
        return AsyncOpenAI(
            api_key=settings.api_key,
            base_url=settings.base_url,
            timeout=settings.timeout,
        )

    @staticmethod
    def _supported(method, params: Dict[str, Any]) -> Dict[str, Any]:
        """Drop parameters the installed openai client does not accept.

        The image API keeps gaining parameters (`quality` only reached
        `images.edit` with gpt-image-1), so filtering against the actual
        signature keeps this working on both older and newer clients instead
        of raising TypeError on one of them.
        """
        try:
            accepted = inspect.signature(method).parameters
        except (TypeError, ValueError):  # pragma: no cover - exotic clients
            return params
        if any(
            parameter.kind is inspect.Parameter.VAR_KEYWORD
            for parameter in accepted.values()
        ):
            return params

        dropped = [key for key in params if key not in accepted]
        if dropped:
            logger.debug(
                f"Image client does not support {', '.join(dropped)}; sending without it."
            )
        return {key: value for key, value in params.items() if key in accepted}

    @staticmethod
    async def _generate_image(
        client: AsyncOpenAI,
        settings,
        prompt: str,
        reference_path: Optional[Path],
    ) -> bytes:
        """Call the image API once and return the raw PNG bytes."""
        request: Dict[str, Any] = {
            "model": settings.model,
            "prompt": prompt,
            "size": settings.size,
            "n": 1,
        }
        # gpt-image-1 always answers with base64 and rejects response_format;
        # the dall-e models need to be asked for it explicitly.
        if settings.model.startswith("gpt-image"):
            request["quality"] = settings.quality
        else:
            request["response_format"] = "b64_json"

        if reference_path is not None:
            call = client.images.edit
            with reference_path.open("rb") as image_file:
                response = await call(
                    image=image_file, **HairStyleVisualizer._supported(call, request)
                )
        else:
            call = client.images.generate
            response = await call(**HairStyleVisualizer._supported(call, request))

        if not response.data:
            raise ValueError("The image API returned no image.")

        payload = response.data[0]
        if getattr(payload, "b64_json", None):
            return base64.b64decode(payload.b64_json)

        url = getattr(payload, "url", None)
        if not url:
            raise ValueError("The image API returned neither image data nor a URL.")

        async with httpx.AsyncClient(timeout=settings.timeout) as http_client:
            downloaded = await http_client.get(url)
            downloaded.raise_for_status()
            return downloaded.content
