"""Prompt construction for hair-style image generation.

Two different jobs live here.  ``build_image_prompt`` writes the English
instruction sent to the image model, and ``build_barber_brief`` writes the
Turkish (or English) text the user actually reads out at the barber chair.
"""

from typing import Dict, List, Optional

from app.tool.hair_style.data import (
    FACE_SHAPES_TR,
    HAIR_TYPES_TR,
    MAINTENANCE_TR,
    ColorTechnique,
    HairColor,
    HairStyle,
)


# Camera angles the user can ask for.  A barber cares about the sides and the
# back at least as much as the front, so more than one view is worth the tokens.
VIEWS: Dict[str, str] = {
    "front": "photographed straight from the front, face and hairline fully visible",
    "side": "photographed from the side in full profile, showing the ear, sideburn and the side silhouette of the cut",
    "back": "photographed from directly behind, showing the nape, the back silhouette and how the length falls at the back",
    "three_quarter": "photographed from a three-quarter angle, showing both the front and the side of the cut",
}

VIEWS_TR: Dict[str, str] = {
    "front": "Önden",
    "side": "Yandan (profil)",
    "back": "Arkadan (ense)",
    "three_quarter": "Üç çeyrek açı",
}


def view_label(view: str, language: str = "tr") -> str:
    """Human-readable name of a camera angle in the requested language."""
    if language == "tr":
        return VIEWS_TR.get(view, view)
    return view.replace("_", " ").title()


# Shared photographic direction.  Without this the models drift towards
# illustration and over-retouched beauty renders, which are useless as a
# reference for a real haircut.
PHOTO_STYLE = (
    "Professional salon reference photograph, shot on an 85mm lens at f/2.8, "
    "soft diffused studio lighting from the front, plain neutral light grey background, "
    "sharp focus on the hair, individual strands and cut lines clearly visible, "
    "natural skin texture with no beauty retouching, no filter, realistic colours, "
    "photorealistic, high detail"
)

NEGATIVE_DIRECTION = (
    "Do not add any text, watermark, logo, caption or colour swatch to the image. "
    "Do not produce an illustration, painting, 3D render or cartoon. "
    "Do not distort the ears, hairline or facial proportions. "
    "Do not change the person's age, body shape or skin tone."
)

IDENTITY_DIRECTION = (
    "Keep the person in the reference photo exactly the same: the same face, "
    "the same facial features and proportions, the same skin tone, the same eyes, "
    "the same age and the same body. Change only the hair. "
    "The result must be recognisable as the same person."
)


def _subject_description(subject: Optional[Dict[str, str]]) -> str:
    """Describe the model to render when there is no reference photo."""
    subject = subject or {}
    gender = subject.get("gender", "unisex")
    person = {
        "male": "a man",
        "female": "a woman",
    }.get(gender, "a person")

    parts: List[str] = []
    if subject.get("age_range"):
        parts.append(f"in their {subject['age_range']}")
    if subject.get("skin_tone"):
        parts.append(f"with {subject['skin_tone']} skin")
    if subject.get("beard") and gender != "female":
        parts.append(f"with {subject['beard']}")
    if subject.get("glasses"):
        parts.append("wearing glasses")

    return f"{person} {' '.join(parts)}".strip()


def build_image_prompt(
    style: HairStyle,
    color: Optional[HairColor] = None,
    technique: Optional[ColorTechnique] = None,
    view: str = "front",
    subject: Optional[Dict[str, str]] = None,
    has_reference_photo: bool = False,
    extra_notes: str = "",
) -> str:
    """Build the English prompt for one generated image.

    Args:
        style: The haircut to render.
        color: Optional hair colour; omitted means the natural colour is kept.
        technique: Optional colouring technique (balayage, röfle, ...).
        view: One of the keys of ``VIEWS``.
        subject: Optional description of the person when no photo is supplied.
        has_reference_photo: True when the user's own photo is being edited,
            which switches the prompt into identity-preserving edit mode.
        extra_notes: Free-form user wishes appended verbatim.

    Returns:
        The prompt string to hand to the image model.
    """
    view_direction = VIEWS.get(view, VIEWS["front"])
    subject = subject or {}

    hair_type = subject.get("hair_type")
    hair_type_phrase = f" on {hair_type} hair" if hair_type else ""

    color_phrase = ""
    if color:
        color_phrase = f" The hair colour is {color.prompt_fragment}."
        if technique:
            color_phrase += f" The colour is {technique.prompt_fragment}."

    if has_reference_photo:
        lines = [
            f"Restyle the hair of the person in this photo into {style.prompt_fragment}{hair_type_phrase}."
            + color_phrase,
            IDENTITY_DIRECTION,
            f"Render the result {view_direction}.",
            PHOTO_STYLE + ".",
            NEGATIVE_DIRECTION,
        ]
    else:
        lines = [
            f"A photorealistic portrait of {_subject_description(subject)} "
            f"wearing {style.prompt_fragment}{hair_type_phrase}." + color_phrase,
            f"The subject is {view_direction}.",
            PHOTO_STYLE + ".",
            NEGATIVE_DIRECTION,
        ]

    if extra_notes:
        lines.append(f"Additional request from the client: {extra_notes}")

    return " ".join(line.strip() for line in lines if line.strip())


def build_barber_brief(
    style: HairStyle,
    color: Optional[HairColor] = None,
    technique: Optional[ColorTechnique] = None,
    subject: Optional[Dict[str, str]] = None,
    extra_notes: str = "",
    language: str = "tr",
) -> str:
    """Build the text the user shows the barber, in Turkish or English."""
    subject = subject or {}
    lines: List[str] = []

    if language == "tr":
        lines.append(f"KESİM: {style.bilingual()}")
        lines.append(f"Kesim talimatı: {style.barber_brief_tr}")
        if style.styling_tr:
            lines.append(f"Şekillendirme: {style.styling_tr}")
        lines.append(
            f"Bakım sıklığı: {MAINTENANCE_TR.get(style.maintenance, style.maintenance)} "
            f"— yaklaşık {style.upkeep_weeks} haftada bir tazeleme"
        )
        if color:
            lines.append(f"RENK: {color.bilingual()} — {color.level} ton, {color.tone}")
            if technique:
                lines.append(
                    f"Uygulama: {technique.name_tr} — {technique.description_tr}"
                )
            if color.salon_note_tr:
                lines.append(f"Kuaför notu: {color.salon_note_tr}")
            if color.needs_bleach:
                lines.append(
                    "Uyarı: Bu renk için açma (bleach) gerekiyor. Saç geçmişini ve "
                    "dayanıklılığını kuaförünüzle konuşun."
                )
        if subject.get("hair_type"):
            lines.append(
                f"Saç tipi: {HAIR_TYPES_TR.get(subject['hair_type'], subject['hair_type'])}"
            )
        if subject.get("face_shape"):
            lines.append(
                f"Yüz şekli: {FACE_SHAPES_TR.get(subject['face_shape'], subject['face_shape'])}"
            )
        if extra_notes:
            lines.append(f"Ek istek: {extra_notes}")
        lines.append(
            "Not: Görseller yapay zekâ ile üretilmiş temsilî örneklerdir. Sonuç; saç "
            "yoğunluğu, doğal kıvrım ve mevcut renge göre değişebilir."
        )
    else:
        lines.append(f"CUT: {style.name_en}")
        lines.append(f"Cutting brief: {style.barber_brief_en}")
        lines.append(
            f"Upkeep: {style.maintenance} — refresh roughly every {style.upkeep_weeks} weeks"
        )
        if color:
            lines.append(f"COLOUR: {color.name_en} — level {color.level}, {color.tone}")
            if technique:
                lines.append(
                    f"Application: {technique.name_en} — {technique.description_en}"
                )
            if color.salon_note_en:
                lines.append(f"Salon note: {color.salon_note_en}")
            if color.needs_bleach:
                lines.append(
                    "Warning: this colour requires bleaching. Discuss your hair "
                    "history and its condition with your colourist."
                )
        if subject.get("hair_type"):
            lines.append(f"Hair type: {subject['hair_type']}")
        if subject.get("face_shape"):
            lines.append(f"Face shape: {subject['face_shape']}")
        if extra_notes:
            lines.append(f"Extra request: {extra_notes}")
        lines.append(
            "Note: the images are AI-generated illustrations. The real result "
            "varies with hair density, natural curl and the current colour."
        )

    return "\n".join(lines)
