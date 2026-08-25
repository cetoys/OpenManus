"""Hair style visualization: pick a cut and a colour, see it, show the barber."""

from app.tool.hair_style.card import BarberReferenceCard
from app.tool.hair_style.catalog import HairStyleCatalog
from app.tool.hair_style.data import (
    COLOR_TECHNIQUES,
    HAIR_COLORS,
    HAIR_STYLES,
    ColorTechnique,
    HairColor,
    HairStyle,
    filter_colors,
    filter_styles,
    find_color,
    find_style,
    find_technique,
    recommend_styles,
)
from app.tool.hair_style.prompts import build_barber_brief, build_image_prompt
from app.tool.hair_style.tryon import HairTryOn
from app.tool.hair_style.visualizer import HairStyleVisualizer


__all__ = [
    "BarberReferenceCard",
    "COLOR_TECHNIQUES",
    "ColorTechnique",
    "HAIR_COLORS",
    "HAIR_STYLES",
    "HairColor",
    "HairStyle",
    "HairStyleCatalog",
    "HairStyleVisualizer",
    "HairTryOn",
    "build_barber_brief",
    "build_image_prompt",
    "filter_colors",
    "filter_styles",
    "find_color",
    "find_style",
    "find_technique",
    "recommend_styles",
]
