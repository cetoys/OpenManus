"""Tool for browsing the haircut and hair-colour catalog."""

from typing import Any, List, Optional

from app.tool.base import BaseTool, ToolFailure, ToolResult
from app.tool.hair_style.data import (
    COLOR_TECHNIQUES,
    FACE_SHAPES,
    FACE_SHAPES_TR,
    GENDERS,
    HAIR_TYPES,
    HAIR_TYPES_TR,
    LENGTHS,
    MAINTENANCE_TR,
    HairColor,
    HairStyle,
    filter_colors,
    filter_styles,
    find_color,
    find_style,
    recommend_styles,
)


LENGTHS_TR = {"short": "kısa", "medium": "orta", "long": "uzun"}
GENDERS_TR = {"male": "erkek", "female": "kadın", "unisex": "unisex"}


class HairStyleCatalog(BaseTool):
    name: str = "hair_style_catalog"
    description: str = """Browse the catalog of haircuts, hair colours and colouring techniques so the user can pick a look.

Actions:
- list_styles: list cuts, optionally filtered by gender, length, face shape, hair type or upkeep.
- list_colors: list colours, optionally filtered by level range, bleach requirement, upkeep or skin tone.
- list_techniques: list colouring techniques (solid, balayage, ombre, highlights, ...).
- recommend: rank the cuts that best fit a given face shape, hair type and upkeep appetite.
- describe_style / describe_color: full detail for one entry, including the barber brief and the salon note.

Every entry has both a Turkish and an English name, and either can be used to look one up. Run this before hair_style_visualizer so the choice is made from real options rather than guessed.
"""
    parameters: dict = {
        "type": "object",
        "properties": {
            "action": {
                "type": "string",
                "enum": [
                    "list_styles",
                    "list_colors",
                    "list_techniques",
                    "recommend",
                    "describe_style",
                    "describe_color",
                ],
                "description": "(required) What to look up.",
            },
            "query": {
                "type": "string",
                "description": "(required for describe_style/describe_color) Catalog key, Turkish name or English name.",
            },
            "gender": {"type": "string", "enum": GENDERS},
            "length": {"type": "string", "enum": LENGTHS},
            "face_shape": {"type": "string", "enum": FACE_SHAPES},
            "hair_type": {"type": "string", "enum": HAIR_TYPES},
            "maintenance": {
                "type": "string",
                "enum": ["low", "medium", "high"],
                "description": "(optional) How much daily/periodic upkeep the user accepts.",
            },
            "level_min": {
                "type": "integer",
                "description": "(optional) Lowest colour level, 1 = black ... 10 = platinum.",
            },
            "level_max": {
                "type": "integer",
                "description": "(optional) Highest colour level.",
            },
            "needs_bleach": {
                "type": "boolean",
                "description": "(optional) Filter colours by whether bleaching is required.",
            },
            "skin_tone": {
                "type": "string",
                "description": "(optional) Skin tone to match: cool, warm, neutral, olive, deep or fair.",
            },
            "language": {
                "type": "string",
                "enum": ["tr", "en"],
                "description": "(optional) Output language. Default 'tr'.",
            },
            "limit": {
                "type": "integer",
                "description": "(optional) Maximum number of entries to return. Default 12.",
            },
        },
        "required": ["action"],
    }

    async def execute(
        self,
        action: str,
        query: Optional[str] = None,
        gender: Optional[str] = None,
        length: Optional[str] = None,
        face_shape: Optional[str] = None,
        hair_type: Optional[str] = None,
        maintenance: Optional[str] = None,
        level_min: Optional[int] = None,
        level_max: Optional[int] = None,
        needs_bleach: Optional[bool] = None,
        skin_tone: Optional[str] = None,
        language: str = "tr",
        limit: int = 12,
        **kwargs: Any,
    ) -> ToolResult:
        """Answer one catalog question."""
        if action == "list_styles":
            styles = filter_styles(
                gender=gender,
                length=length,
                face_shape=face_shape,
                hair_type=hair_type,
                maintenance=maintenance,
            )
            if not styles:
                return ToolResult(
                    output="Hiçbir kesim bu filtrelere uymadı; filtreleri gevşetip tekrar deneyin."
                    if language == "tr"
                    else "No cut matched those filters; try relaxing them."
                )
            return ToolResult(output=self._render_styles(styles[:limit], language))

        if action == "list_colors":
            colors = filter_colors(
                level_min=level_min,
                level_max=level_max,
                needs_bleach=needs_bleach,
                maintenance=maintenance,
                skin_tone=skin_tone,
            )
            if not colors:
                return ToolResult(
                    output="Hiçbir renk bu filtrelere uymadı; filtreleri gevşetip tekrar deneyin."
                    if language == "tr"
                    else "No colour matched those filters; try relaxing them."
                )
            return ToolResult(output=self._render_colors(colors[:limit], language))

        if action == "list_techniques":
            lines = [
                f"- {technique.key} | {technique.label(language)}: "
                + (
                    technique.description_tr
                    if language == "tr"
                    else technique.description_en
                )
                for technique in COLOR_TECHNIQUES
            ]
            return ToolResult(output="\n".join(lines))

        if action == "recommend":
            styles = recommend_styles(
                face_shape=face_shape,
                hair_type=hair_type,
                gender=gender,
                maintenance=maintenance,
                limit=limit if limit else 5,
            )
            header = (
                "Sana en uygun kesimler (yüz şekli, saç tipi ve bakım tercihine göre):"
                if language == "tr"
                else "Best-matching cuts for that face shape, hair type and upkeep:"
            )
            return ToolResult(
                output=f"{header}\n{self._render_styles(styles, language)}"
            )

        if action == "describe_style":
            if not query:
                return ToolFailure(error="describe_style needs a 'query'.")
            style = find_style(query)
            if style is None:
                return ToolFailure(
                    error=f"Unknown hair style: '{query}'. Use action='list_styles' to see the options."
                )
            return ToolResult(output=self._render_style_detail(style, language))

        if action == "describe_color":
            if not query:
                return ToolFailure(error="describe_color needs a 'query'.")
            color = find_color(query)
            if color is None:
                return ToolFailure(
                    error=f"Unknown hair colour: '{query}'. Use action='list_colors' to see the options."
                )
            return ToolResult(output=self._render_color_detail(color, language))

        return ToolFailure(error=f"Unknown action: '{action}'.")

    @staticmethod
    def _render_styles(styles: List[HairStyle], language: str) -> str:
        lines = []
        for style in styles:
            if language == "tr":
                lines.append(
                    f"- {style.key} | {style.bilingual()} — "
                    f"{GENDERS_TR.get(style.gender, style.gender)}, {LENGTHS_TR.get(style.length, style.length)} boy, "
                    f"bakım: {MAINTENANCE_TR.get(style.maintenance, style.maintenance)}\n"
                    f"  {style.summary_tr}\n"
                    f"  Uyumlu yüz: {', '.join(FACE_SHAPES_TR.get(f, f) for f in style.face_shapes)} | "
                    f"saç tipi: {', '.join(HAIR_TYPES_TR.get(h, h) for h in style.hair_types)}"
                )
            else:
                lines.append(
                    f"- {style.key} | {style.name_en} ({style.name_tr}) — "
                    f"{style.gender}, {style.length}, upkeep: {style.maintenance}\n"
                    f"  {style.summary_en}\n"
                    f"  Face shapes: {', '.join(style.face_shapes)} | hair types: {', '.join(style.hair_types)}"
                )
        return "\n".join(lines)

    @staticmethod
    def _render_colors(colors: List[HairColor], language: str) -> str:
        lines = []
        for color in colors:
            if language == "tr":
                bleach = "açma gerekir" if color.needs_bleach else "açma gerekmez"
                lines.append(
                    f"- {color.key} | {color.bilingual()} — {color.level}. ton, "
                    f"{color.tone}, {bleach}, bakım: {MAINTENANCE_TR.get(color.maintenance, color.maintenance)}, "
                    f"örnek renk: {color.hex}"
                )
            else:
                bleach = "needs bleaching" if color.needs_bleach else "no bleaching"
                lines.append(
                    f"- {color.key} | {color.name_en} ({color.name_tr}) — level {color.level}, "
                    f"{color.tone}, {bleach}, upkeep: {color.maintenance}, swatch: {color.hex}"
                )
        return "\n".join(lines)

    @staticmethod
    def _render_style_detail(style: HairStyle, language: str) -> str:
        if language == "tr":
            return (
                f"{style.bilingual()} — {style.key}\n"
                f"{style.summary_tr}\n\n"
                f"Berber talimatı: {style.barber_brief_tr}\n"
                f"Şekillendirme: {style.styling_tr}\n"
                f"Bakım: {MAINTENANCE_TR.get(style.maintenance, style.maintenance)}, "
                f"{style.upkeep_weeks} haftada bir tazeleme\n"
                f"Uyumlu yüz şekilleri: {', '.join(FACE_SHAPES_TR.get(f, f) for f in style.face_shapes)}\n"
                f"Uyumlu saç tipleri: {', '.join(HAIR_TYPES_TR.get(h, h) for h in style.hair_types)}"
            )
        return (
            f"{style.name_en} ({style.name_tr}) — {style.key}\n"
            f"{style.summary_en}\n\n"
            f"Barber brief: {style.barber_brief_en}\n"
            f"Upkeep: {style.maintenance}, refresh every {style.upkeep_weeks} weeks\n"
            f"Face shapes: {', '.join(style.face_shapes)}\n"
            f"Hair types: {', '.join(style.hair_types)}"
        )

    @staticmethod
    def _render_color_detail(color: HairColor, language: str) -> str:
        if language == "tr":
            bleach = "Evet" if color.needs_bleach else "Hayır"
            return (
                f"{color.bilingual()} — {color.key}\n"
                f"Ton seviyesi: {color.level} | Ton ailesi: {color.tone} | Örnek renk: {color.hex}\n"
                f"Açma (bleach) gerekir mi: {bleach}\n"
                f"Bakım: {MAINTENANCE_TR.get(color.maintenance, color.maintenance)}\n"
                f"Uyumlu ten tonları: {', '.join(color.skin_tones) or '-'}\n"
                f"Kuaför notu: {color.salon_note_tr}"
            )
        return (
            f"{color.name_en} ({color.name_tr}) — {color.key}\n"
            f"Level: {color.level} | Tone: {color.tone} | Swatch: {color.hex}\n"
            f"Needs bleaching: {'yes' if color.needs_bleach else 'no'}\n"
            f"Upkeep: {color.maintenance}\n"
            f"Skin tones: {', '.join(color.skin_tones) or '-'}\n"
            f"Salon note: {color.salon_note_en}"
        )
