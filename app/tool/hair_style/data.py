"""Curated catalog of haircuts, hair colours and colouring techniques.

The catalog is the shared vocabulary of the hair-style feature: the browsing
tool searches it, the image prompts are built from it and the barber card is
rendered from it.  Every entry carries a Turkish and an English label because
the end user picks the look in their own language while the image model is
prompted in English.
"""

from typing import Dict, List, Optional

from pydantic import BaseModel, Field


# Face shapes and hair types used across the catalog.
FACE_SHAPES = ["oval", "round", "square", "heart", "oblong", "diamond", "triangle"]
HAIR_TYPES = ["straight", "wavy", "curly", "coily"]
GENDERS = ["male", "female", "unisex"]
LENGTHS = ["short", "medium", "long"]

FACE_SHAPES_TR = {
    "oval": "oval",
    "round": "yuvarlak",
    "square": "kare",
    "heart": "kalp",
    "oblong": "uzun/dikdörtgen",
    "diamond": "elmas",
    "triangle": "üçgen",
}

HAIR_TYPES_TR = {
    "straight": "düz",
    "wavy": "dalgalı",
    "curly": "kıvırcık",
    "coily": "afro/sıkı bukle",
}

MAINTENANCE_TR = {"low": "düşük", "medium": "orta", "high": "yüksek"}


def bilingual(name_tr: str, name_en: str) -> str:
    """Render 'Türkçe (English)', collapsing the pair when both names match."""
    return name_tr if name_tr == name_en else f"{name_tr} ({name_en})"


class HairStyle(BaseModel):
    """A haircut the user can pick and take to the barber."""

    key: str = Field(..., description="Stable slug used by the tools")
    name_tr: str
    name_en: str
    gender: str = Field(..., description="male, female or unisex")
    length: str = Field(..., description="short, medium or long")
    summary_tr: str
    summary_en: str
    barber_brief_tr: str = Field(
        ..., description="Technical cutting instructions to hand to the barber"
    )
    barber_brief_en: str
    prompt_fragment: str = Field(
        ..., description="English visual description fed to the image model"
    )
    face_shapes: List[str] = Field(default_factory=list)
    hair_types: List[str] = Field(default_factory=list)
    maintenance: str = Field("medium", description="low, medium or high")
    upkeep_weeks: str = Field("4-6", description="Weeks between refresh cuts")
    styling_tr: str = ""

    def label(self, language: str = "tr") -> str:
        return self.name_tr if language == "tr" else self.name_en

    def summary(self, language: str = "tr") -> str:
        return self.summary_tr if language == "tr" else self.summary_en

    def bilingual(self) -> str:
        return bilingual(self.name_tr, self.name_en)

    def barber_brief(self, language: str = "tr") -> str:
        return self.barber_brief_tr if language == "tr" else self.barber_brief_en


class HairColor(BaseModel):
    """A hair colour the user can pick, with a salon-friendly note."""

    key: str
    name_tr: str
    name_en: str
    level: int = Field(..., description="Colour level, 1 (black) to 10 (platinum)")
    tone: str = Field(..., description="Tonal family, e.g. ash, golden, copper")
    hex: str = Field(..., description="Approximate swatch colour")
    prompt_fragment: str
    needs_bleach: bool = False
    maintenance: str = "medium"
    salon_note_tr: str = ""
    salon_note_en: str = ""
    skin_tones: List[str] = Field(
        default_factory=list, description="cool, warm, neutral, olive, deep, fair"
    )

    def label(self, language: str = "tr") -> str:
        return self.name_tr if language == "tr" else self.name_en

    def salon_note(self, language: str = "tr") -> str:
        return self.salon_note_tr if language == "tr" else self.salon_note_en

    def bilingual(self) -> str:
        return bilingual(self.name_tr, self.name_en)


class ColorTechnique(BaseModel):
    """How the colour is applied - solid, balayage, highlights and friends."""

    key: str
    name_tr: str
    name_en: str
    prompt_fragment: str
    description_tr: str
    description_en: str

    def label(self, language: str = "tr") -> str:
        return self.name_tr if language == "tr" else self.name_en


HAIR_STYLES: List[HairStyle] = [
    HairStyle(
        key="classic_taper",
        name_tr="Klasik Taper",
        name_en="Classic Taper",
        gender="male",
        length="short",
        summary_tr="Ense ve favoriler yumuşak geçişle kısalır, üst kısım doğal kalır. Her ortama uyan güvenli kesim.",
        summary_en="Nape and sideburns taper softly while the top stays natural. The safe cut that fits any setting.",
        barber_brief_tr="Yanlar 2 numara ile başlayıp enseye doğru 1 ve 0.5'e iner, geçişler makasla yumuşatılır. Üst 4-6 cm bırakılır, uçlar makasla inceltilir. Ense köşeleri yuvarlatılır, çizgi çekilmez.",
        barber_brief_en="Sides start at a #2 guard and taper down to #1 and #0.5 at the nape, blended with scissors. Leave 4-6 cm on top, point-cut the ends. Round the nape corners, no hard outline.",
        prompt_fragment="a classic tapered haircut, short blended sides that fade gradually into the nape, natural medium-short length on top combed neatly with a soft side transition",
        face_shapes=["oval", "square", "round", "heart", "diamond"],
        hair_types=["straight", "wavy", "curly"],
        maintenance="low",
        upkeep_weeks="4-5",
        styling_tr="Nemli saça az miktarda krem wax, parmakla geriye doğru şekillendir.",
    ),
    HairStyle(
        key="low_fade",
        name_tr="Alçak Fade",
        name_en="Low Fade",
        gender="male",
        length="short",
        summary_tr="Geçiş kulak hizasının altından başlar. Fade'in en sade, en ofis dostu hâli.",
        summary_en="The fade starts below the ear line. The subtlest, most office-friendly fade.",
        barber_brief_tr="Fade çizgisi kulak memesinin 1-2 cm altından başlar. 0.5 numaradan 2 numaraya kadar açılır, geçiş bandı yaklaşık 3 cm. Üstte 5-7 cm bırakılır, dokulu bitiş için makasla nokta kesim.",
        barber_brief_en="Fade line begins 1-2 cm below the earlobe, running from #0.5 up to #2 over a blend band of roughly 3 cm. Leave 5-7 cm on top, point-cut for a textured finish.",
        prompt_fragment="a low fade haircut, the fade starting just below the ear line and blending from skin to short length, textured medium-short hair on top",
        face_shapes=["oval", "round", "heart", "diamond", "triangle"],
        hair_types=["straight", "wavy", "curly", "coily"],
        maintenance="medium",
        upkeep_weeks="3-4",
        styling_tr="Mat wax veya kil, kurutma makinesiyle hacim vererek şekillendir.",
    ),
    HairStyle(
        key="mid_fade",
        name_tr="Orta Fade",
        name_en="Mid Fade",
        gender="male",
        length="short",
        summary_tr="Geçiş şakak hizasından başlar; kontrast ile sadelik arasında dengeli seçim.",
        summary_en="The fade starts at temple height - the balanced middle ground between contrast and subtlety.",
        barber_brief_tr="Fade şakak kemiği hizasından başlar, 0 numaradan 3 numaraya açılır. Şakak köşeleri hafif yuvarlatılır. Üst 6-8 cm, arkaya doğru uzayan dokulu kesim.",
        barber_brief_en="Fade starts at the temple bone, running from #0 to #3. Slightly round the temple corners. Top at 6-8 cm, textured and slightly longer towards the back.",
        prompt_fragment="a mid fade haircut, fade beginning at temple height and blending cleanly upward, textured hair on top with visible separation",
        face_shapes=["oval", "square", "round", "diamond"],
        hair_types=["straight", "wavy", "curly", "coily"],
        maintenance="medium",
        upkeep_weeks="3-4",
        styling_tr="Ön kısmı kurutma makinesiyle yukarı kaldır, mat kil ile ayır.",
    ),
    HairStyle(
        key="high_skin_fade",
        name_tr="Sıfır Fade",
        name_en="High Skin Fade",
        gender="male",
        length="short",
        summary_tr="Yanlar cilde kadar sıfırlanır, üstte belirgin kontrast oluşur. Keskin ve bakımlı görünür.",
        summary_en="Sides taken down to skin for a bold contrast with the top. Sharp and well-groomed.",
        barber_brief_tr="Yanlar jiletle/0 numarayla cilde sıfırlanır, geçiş şakağın üstünden başlar ve 4 numaraya kadar açılır. Üstte 7-9 cm bırakılır. İsteğe bağlı keskin ön çizgi (line-up).",
        barber_brief_en="Sides taken to skin with a foil shaver or #0, blending from above the temple up to a #4. Leave 7-9 cm on top. Optional sharp line-up at the hairline.",
        prompt_fragment="a high skin fade, sides shaved down to bare skin with a crisp high blend line, noticeably longer styled hair on top creating strong contrast",
        face_shapes=["oval", "square", "diamond", "triangle"],
        hair_types=["straight", "wavy", "curly", "coily"],
        maintenance="high",
        upkeep_weeks="2-3",
        styling_tr="Üstü fönle kaldır, güçlü tutuşlu mat ürünle sabitle.",
    ),
    HairStyle(
        key="buzz_cut",
        name_tr="Numara Tıraş",
        name_en="Buzz Cut",
        gender="unisex",
        length="short",
        summary_tr="Tüm saç tek numarayla kısaltılır. Bakımı en kolay, en dürüst kesim.",
        summary_en="One guard length all over. The lowest-maintenance, most honest cut there is.",
        barber_brief_tr="Tüm kafa 1 veya 2 numarayla tek boy kesilir; yanlar istenirse yarım numara daha kısa. Ense ve favoriler yumuşak taper ile bitirilir, keskin çizgi tercihe bağlı.",
        barber_brief_en="Single #1 or #2 guard all over; optionally drop half a guard on the sides. Finish the nape and sideburns with a soft taper, hard lines optional.",
        prompt_fragment="a buzz cut, uniformly very short clipped hair over the entire head showing the natural head shape",
        face_shapes=["oval", "square", "diamond"],
        hair_types=["straight", "wavy", "curly", "coily"],
        maintenance="low",
        upkeep_weeks="2-3",
        styling_tr="Şekillendirme gerekmez; kafa derisine nemlendirici sürmek yeterli.",
    ),
    HairStyle(
        key="crew_cut",
        name_tr="Crew Cut",
        name_en="Crew Cut",
        gender="male",
        length="short",
        summary_tr="Üstte önden arkaya doğru azalan kısa saç, yanlarda taper. Klasik ve pratik.",
        summary_en="Short top graduating from front to back with tapered sides. Classic and practical.",
        barber_brief_tr="Yanlar 1-2 numara taper. Üstte önde 3-4 cm bırakılıp arkaya doğru kısalarak 1.5 cm'e iner. Ön saç çizgisi hafif yuvarlatılır.",
        barber_brief_en="Sides tapered at #1-#2. On top leave 3-4 cm at the front graduating down to 1.5 cm at the back. Softly round the front hairline.",
        prompt_fragment="a crew cut, short tapered sides and a short top that gradually shortens from front to back, clean and tidy",
        face_shapes=["oval", "square", "oblong", "diamond"],
        hair_types=["straight", "wavy"],
        maintenance="low",
        upkeep_weeks="3-4",
        styling_tr="Az miktarda krem ürünle öne doğru tara, doğal mat bitiş.",
    ),
    HairStyle(
        key="french_crop",
        name_tr="Fransız Kesim",
        name_en="French Crop",
        gender="male",
        length="short",
        summary_tr="Küt, dokulu perçem öne doğru taranır; yanlar fade'lidir. Geniş alına ve seyrek ön saça çok yakışır.",
        summary_en="A blunt textured fringe brushed forward over faded sides. Great for a broad forehead or a receding hairline.",
        barber_brief_tr="Yanlar low veya mid fade. Üst 4-6 cm, ağır dokulandırma (point cut). Perçem alnın üzerine küt bırakılır, kaşın 2-3 cm üstünde biter.",
        barber_brief_en="Low or mid fade on the sides. Top at 4-6 cm with heavy point-cutting. Leave the fringe blunt across the forehead, ending 2-3 cm above the brow.",
        prompt_fragment="a French crop, faded sides with a short textured top and a blunt fringe brushed forward across the forehead",
        face_shapes=["oval", "oblong", "square", "diamond"],
        hair_types=["straight", "wavy", "curly"],
        maintenance="medium",
        upkeep_weeks="3-4",
        styling_tr="Nemli saça mat kil, parmakla öne doğru dağıt.",
    ),
    HairStyle(
        key="textured_quiff",
        name_tr="Dokulu Quiff",
        name_en="Textured Quiff",
        gender="male",
        length="medium",
        summary_tr="Ön saç hacimli biçimde yukarı kaldırılır, yanlar kısadır. Dolgun ve modern.",
        summary_en="Front lifted into volume over short sides. Full-bodied and modern.",
        barber_brief_tr="Yanlar 1-2 numara fade veya taper. Üstte önde 8-10 cm, arkaya doğru 5 cm'e iner. Ağırlık alınır ama küt uç bırakılmaz.",
        barber_brief_en="Sides faded or tapered at #1-#2. Top 8-10 cm at the front graduating to 5 cm at the back. Remove weight but keep the ends soft, not blunt.",
        prompt_fragment="a textured quiff, short faded sides with longer hair on top swept up and back into a voluminous textured front",
        face_shapes=["oval", "round", "square", "triangle"],
        hair_types=["straight", "wavy"],
        maintenance="high",
        upkeep_weeks="4-5",
        styling_tr="Hacim spreyi + fön ile kökten kaldır, mat pasta ile ayır.",
    ),
    HairStyle(
        key="pompadour",
        name_tr="Pompadour",
        name_en="Pompadour",
        gender="male",
        length="medium",
        summary_tr="Ön saç yüksek ve parlak biçimde geriye taranır. Retro, iddialı bir duruş.",
        summary_en="The front swept high and glossy straight back. Retro and confident.",
        barber_brief_tr="Yanlar undercut veya sıkı taper. Üstte önde 10-14 cm uzunluk korunur, kademesiz bırakılır. Arkaya doğru yumuşak geçiş, ense temiz.",
        barber_brief_en="Undercut or tight taper on the sides. Keep 10-14 cm at the front with minimal layering. Soft transition towards the back, clean nape.",
        prompt_fragment="a pompadour, long hair on top swept upward and backward into a high glossy volume with short disconnected sides",
        face_shapes=["oval", "round", "square", "heart"],
        hair_types=["straight", "wavy"],
        maintenance="high",
        upkeep_weeks="4-6",
        styling_tr="Fön + yuvarlak fırça ile kökü kaldır, pomad ile geriye tara.",
    ),
    HairStyle(
        key="slick_back_undercut",
        name_tr="Undercut Slick Back",
        name_en="Slick Back Undercut",
        gender="male",
        length="medium",
        summary_tr="Yanlar tek boy kısa, üst tamamen geriye taranır. Net ve keskin bir kontrast.",
        summary_en="Uniformly short sides with the top slicked straight back. A sharp, clean contrast.",
        barber_brief_tr="Yanlar 1 numara tek boy, geçiş yok (disconnected). Üstte 12-15 cm bırakılır, uçlar hafif inceltilir. Ense düz kesilir.",
        barber_brief_en="Sides at a single #1 guard with no blend (disconnected). Leave 12-15 cm on top, lightly thin the ends. Straight nape line.",
        prompt_fragment="a slick back undercut, sharply disconnected short sides and long hair on top combed straight back with a smooth finish",
        face_shapes=["oval", "square", "diamond", "heart"],
        hair_types=["straight", "wavy"],
        maintenance="high",
        upkeep_weeks="4-6",
        styling_tr="Nemli saça güçlü pomad, geniş dişli tarakla geriye tara.",
    ),
    HairStyle(
        key="side_part",
        name_tr="Yandan Ayrık Klasik",
        name_en="Classic Side Part",
        gender="male",
        length="short",
        summary_tr="Belirgin ayrım çizgisi ile yana taranan saç. Resmi ortamların değişmeyeni.",
        summary_en="Hair combed to one side along a defined part. The evergreen formal look.",
        barber_brief_tr="Yanlar 2 numaradan taper. Üstte 6-8 cm bırakılır. Doğal ayrım hattı takip edilir; istenirse ustura ile ince ayrım çizgisi açılır.",
        barber_brief_en="Sides tapered from a #2. Leave 6-8 cm on top. Follow the natural part line; optionally razor a fine hard part.",
        prompt_fragment="a classic side part haircut, neatly combed to one side with a defined parting line and tapered sides",
        face_shapes=["oval", "round", "heart", "diamond"],
        hair_types=["straight", "wavy"],
        maintenance="medium",
        upkeep_weeks="4-5",
        styling_tr="Fönle yana yatır, hafif parlak krem ile sabitle.",
    ),
    HairStyle(
        key="curly_top_fade",
        name_tr="Kıvırcık Üst + Fade",
        name_en="Curly Top with Fade",
        gender="male",
        length="short",
        summary_tr="Buklelerin tamamı üstte toplanır, yanlar fade ile temizlenir. Kıvırcık saçın en rahat hâli.",
        summary_en="All the curl kept on top with clean faded sides. The easiest way to wear curly hair.",
        barber_brief_tr="Yanlar low/mid fade, kuru kesim tercih edilir. Üstte bukleler 6-9 cm korunur, kıvrım yönü bozulmadan makasla şekillendirilir. Kesinlikle makine ile üst kesilmez.",
        barber_brief_en="Low or mid fade on the sides, cut dry. Keep 6-9 cm of curl on top, shaped with scissors following the curl pattern. Never clipper the top.",
        prompt_fragment="a curly top with faded sides, defined natural curls kept full on top and clean short faded sides",
        face_shapes=["oval", "square", "oblong", "diamond"],
        hair_types=["curly", "coily"],
        maintenance="medium",
        upkeep_weeks="4-5",
        styling_tr="Nemli saça bukle kremi, difüzörle kurut, ovalamadan sıkarak kurula.",
    ),
    HairStyle(
        key="man_bun_undercut",
        name_tr="Topuz + Undercut",
        name_en="Man Bun with Undercut",
        gender="male",
        length="long",
        summary_tr="Uzun üst saç topuz yapılır, yanlar ve ense kısa tutulur. Uzatma sürecini toparlayan çözüm.",
        summary_en="Long top tied into a bun with short sides and nape. The cut that makes growing hair out bearable.",
        barber_brief_tr="Yanlar ve ense 1-2 numara undercut, kulak üstünden başlar. Üst saç 18 cm+ korunur, sadece uçtan 1 cm alınır. Bağlandığında undercut hattı görünür kalır.",
        barber_brief_en="Undercut the sides and nape at #1-#2 starting above the ear. Keep the top at 18 cm+, trimming only 1 cm off the ends. The undercut line stays visible when tied.",
        prompt_fragment="long hair on top gathered into a neat man bun at the back of the head with short undercut sides",
        face_shapes=["oval", "square", "diamond"],
        hair_types=["straight", "wavy", "curly"],
        maintenance="medium",
        upkeep_weeks="6-8",
        styling_tr="Nemli saça yağ bazlı serum, sıkı olmayan lastikle topuz yap.",
    ),
    HairStyle(
        key="modern_mullet",
        name_tr="Modern Mullet",
        name_en="Modern Mullet",
        gender="unisex",
        length="medium",
        summary_tr="Önde ve yanlarda kısa, ensede uzun. Yumuşatılmış, günümüz yorumu.",
        summary_en="Short at the front and sides, long at the nape - the softened contemporary reading.",
        barber_brief_tr="Yanlar 2-3 numara taper, şakaklar yumuşak. Üst 6-8 cm dokulu. Ense 12-18 cm uzun bırakılır, geçiş kademeli olur; keskin basamak yapılmaz.",
        barber_brief_en="Sides tapered at #2-#3 with soft temples. Top textured at 6-8 cm. Leave 12-18 cm at the nape with a gradual, non-stepped transition.",
        prompt_fragment="a modern mullet, short textured hair at the front and sides blending into deliberately longer hair at the nape",
        face_shapes=["oval", "square", "heart", "diamond"],
        hair_types=["straight", "wavy", "curly"],
        maintenance="medium",
        upkeep_weeks="6-8",
        styling_tr="Tuz spreyi ile dokulandır, havada kurumaya bırak.",
    ),
    HairStyle(
        key="medium_flow",
        name_tr="Orta Boy Salınımlı (Flow)",
        name_en="Medium Flow",
        gender="male",
        length="medium",
        summary_tr="Kulak arkasına atılan, doğal akışlı orta boy saç. Uzatma sürecinin ödülü.",
        summary_en="Medium-length hair with natural movement tucked behind the ears. The payoff of growing it out.",
        barber_brief_tr="Yanlar kesilmez, sadece kulak üstü hafifletilir. Uzunluk 12-15 cm, uçlardan 1-2 cm alınır. Ense düz bitiş, hafif kademe ile hacim dengelenir.",
        barber_brief_en="Do not cut the sides, only remove weight above the ears. Length 12-15 cm, trimming 1-2 cm off the ends. Straight nape finish with light layering to balance volume.",
        prompt_fragment="medium length flowing hair with natural movement, swept back and tucked behind the ears, soft layered ends",
        face_shapes=["oval", "square", "heart", "diamond"],
        hair_types=["straight", "wavy"],
        maintenance="medium",
        upkeep_weeks="8-10",
        styling_tr="Tuz spreyi ile nemlendir, parmakla geriye tara, doğal kurut.",
    ),
    HairStyle(
        key="blunt_bob",
        name_tr="Künt Bob",
        name_en="Blunt Bob",
        gender="female",
        length="short",
        summary_tr="Çene hizasında tek boy, kademesiz kesim. Saçı kalın ve dolgun gösterir.",
        summary_en="A single-length, unlayered cut at the jawline. Makes hair look thicker and fuller.",
        barber_brief_tr="Çene hizasında tek boy, kademe yok. Kesim ıslak yapılıp kuru kontrol edilir; uçlar küt bırakılır, inceltme makası kullanılmaz. Ense hattı düz.",
        barber_brief_en="Single length at the jawline with no layers. Cut wet, check dry; keep the ends blunt and skip thinning shears. Straight nape line.",
        prompt_fragment="a blunt bob haircut, all one length ending sharply at the jawline with a straight solid baseline and no layers",
        face_shapes=["oval", "heart", "oblong", "diamond"],
        hair_types=["straight", "wavy"],
        maintenance="medium",
        upkeep_weeks="6-8",
        styling_tr="Düzleştirici ile uçları içe kıvır, parlaklık serumu kullan.",
    ),
    HairStyle(
        key="french_bob_bangs",
        name_tr="Fransız Bob + Küt Perçem",
        name_en="French Bob with Bangs",
        gender="female",
        length="short",
        summary_tr="Çene üstü kısa bob ve küt perçem. Zarif, iddialı ve bakımı kolay.",
        summary_en="A chin-grazing bob with a blunt fringe. Elegant, bold and easy to keep.",
        barber_brief_tr="Boy çenenin 2-3 cm üstünde biter. Hafif iç kademe ile hareket verilir. Perçem kaş hizasında küt kesilir, şakaklara doğru 0.5 cm uzar.",
        barber_brief_en="Length finishes 2-3 cm above the chin with slight internal layering for movement. Blunt fringe cut at brow level, extending 0.5 cm longer at the temples.",
        prompt_fragment="a short French bob ending above the chin with a blunt straight fringe at eyebrow level, soft internal movement",
        face_shapes=["oval", "heart", "oblong"],
        hair_types=["straight", "wavy"],
        maintenance="high",
        upkeep_weeks="4-6",
        styling_tr="Perçemi fönle düz kurut, uçlara hafif krem uygula.",
    ),
    HairStyle(
        key="curtain_bangs_lob",
        name_tr="Perde Kâkül + Lob",
        name_en="Curtain Bangs Lob",
        gender="female",
        length="medium",
        summary_tr="Omuz hizası uzunluk ve yüzü çerçeveleyen açılır kâkül. En affedici kesimlerden biri.",
        summary_en="Shoulder-length with a face-framing parted fringe. One of the most forgiving cuts around.",
        barber_brief_tr="Boy omuz hizasında, uçlarda yumuşak kademe. Kâkül burun ile elmacık kemiği arasında başlar, ortadan ayrılıp yanlara doğru açılır (V hattı).",
        barber_brief_en="Shoulder-length with soft layering at the ends. The fringe starts between nose and cheekbone, parted in the middle and angled outward in a V.",
        prompt_fragment="a shoulder-length lob with curtain bangs parted in the middle and sweeping outward to frame the face, soft face-framing layers",
        face_shapes=["oval", "round", "square", "heart", "oblong", "diamond"],
        hair_types=["straight", "wavy"],
        maintenance="medium",
        upkeep_weeks="8-10",
        styling_tr="Kâkülü yuvarlak fırça ile dışa doğru fönle, boyları doğal bırak.",
    ),
    HairStyle(
        key="long_layers",
        name_tr="Uzun Katlı",
        name_en="Long Layers",
        gender="female",
        length="long",
        summary_tr="Uzunluk korunurken kademelerle hareket ve hafiflik kazanılır.",
        summary_en="Keeps the length while layers add movement and lightness.",
        barber_brief_tr="Boy korunur, sadece 1-2 cm uç alınır. Elmacık kemiği hizasından başlayan uzun kademeler, dikey kesim ile yumuşatılır. Ağırlık uçlarda bırakılır.",
        barber_brief_en="Keep the length, taking only 1-2 cm off the ends. Long layers starting at cheekbone level, softened with vertical cutting. Keep the weight at the ends.",
        prompt_fragment="long layered hair falling well past the shoulders with soft cascading layers and movement",
        face_shapes=["oval", "round", "square", "heart", "diamond", "triangle"],
        hair_types=["straight", "wavy", "curly"],
        maintenance="low",
        upkeep_weeks="10-12",
        styling_tr="Uçlara yağ, gövdeye hacim spreyi; maşayla gevşek dalga yap.",
    ),
    HairStyle(
        key="shag_wolf_cut",
        name_tr="Wolf Cut",
        name_en="Shag / Wolf Cut",
        gender="unisex",
        length="medium",
        summary_tr="Tepede yoğun kademe, uçlarda hafiflik ve dağınık doku. Dalgalı saçın en iyi arkadaşı.",
        summary_en="Heavy layering up top, light shattered ends and a lived-in texture. Wavy hair's best friend.",
        barber_brief_tr="Tepe kademeleri kısa başlar (10-12 cm), uçlara doğru hızla uzar. Uçlar ustura veya nokta kesim ile inceltilir. Yüzü çerçeveleyen kâkül eklenir.",
        barber_brief_en="Crown layers start short (10-12 cm) and lengthen quickly towards the ends. Thin the ends with a razor or point-cutting. Add face-framing fringe pieces.",
        prompt_fragment="a shaggy wolf cut, heavily layered crown with wispy shattered ends and face-framing fringe, lived-in texture",
        face_shapes=["oval", "round", "square", "heart", "diamond"],
        hair_types=["wavy", "curly", "straight"],
        maintenance="medium",
        upkeep_weeks="8-10",
        styling_tr="Tuz spreyi ile dokulandır, difüzörle kurut, uçlara krem uygula.",
    ),
    HairStyle(
        key="pixie_cut",
        name_tr="Pixie",
        name_en="Pixie Cut",
        gender="female",
        length="short",
        summary_tr="Kısa, dokulu ve enerjik. Yüz hatlarını öne çıkarır, bakımı hızlıdır.",
        summary_en="Short, textured and energetic. Puts the face forward and takes minutes to style.",
        barber_brief_tr="Ense ve yanlar 1-2 numara ile taper, kulak üstü açılır. Tepe 5-8 cm dokulu, ön saç uzun bırakılıp yana taranabilir. Uçlar nokta kesim.",
        barber_brief_en="Taper the nape and sides at #1-#2, opening above the ears. Crown textured at 5-8 cm with a longer front that can sweep to the side. Point-cut the ends.",
        prompt_fragment="a textured pixie cut, very short tapered sides and nape with a slightly longer piecey top swept to one side",
        face_shapes=["oval", "heart", "diamond"],
        hair_types=["straight", "wavy", "curly"],
        maintenance="high",
        upkeep_weeks="4-6",
        styling_tr="Parmak ucu kadar wax ile uçları ayır, hacmi kökten kaldır.",
    ),
    HairStyle(
        key="butterfly_cut",
        name_tr="Kelebek Kesim",
        name_en="Butterfly Cut",
        gender="female",
        length="long",
        summary_tr="Kısa üst kademeler uzun boyla birleşir; toplandığında bile dolgun görünür.",
        summary_en="Short upper layers blended into long lengths - full-looking even when tied up.",
        barber_brief_tr="En kısa kademe çene hizasında, en uzun boy göğüs altında. Kademeler yüzü çerçeveleyecek şekilde yumuşak açıyla kesilir, sert basamak olmaz.",
        barber_brief_en="Shortest layer at the jaw, longest length below the chest. Cut the layers at a soft angle to frame the face, with no hard steps.",
        prompt_fragment="a butterfly cut, long hair with short face-framing layers around the jaw blending into long lengths, voluminous and bouncy",
        face_shapes=["oval", "round", "square", "oblong", "triangle"],
        hair_types=["straight", "wavy"],
        maintenance="medium",
        upkeep_weeks="10-12",
        styling_tr="Yuvarlak fırça ile üst kademeleri dışa doğru fönle.",
    ),
    HairStyle(
        key="layered_curly",
        name_tr="Katlı Kıvırcık",
        name_en="Layered Curly Cut",
        gender="unisex",
        length="medium",
        summary_tr="Bukle yönü korunarak kuru kesim yapılır; hacim yanlarda değil tepede toplanır.",
        summary_en="Cut dry along the curl pattern so volume sits on top instead of the sides.",
        barber_brief_tr="Kuru kesim, bukle bukle çalışılır. Yanlardaki üçgen hacim alınır, tepe kademeleri kısaltılarak yükseklik verilir. İnceltme makası kullanılmaz.",
        barber_brief_en="Cut dry, curl by curl. Remove the triangular volume at the sides and shorten the crown layers for height. No thinning shears.",
        prompt_fragment="a layered curly cut with well-defined springy curls, rounded silhouette with height at the crown and no triangular width at the sides",
        face_shapes=["oval", "square", "oblong", "heart"],
        hair_types=["curly", "coily"],
        maintenance="medium",
        upkeep_weeks="10-12",
        styling_tr="Islak saça bukle jölesi, difüzörle kurut, kabuk kırılana kadar dokunma.",
    ),
    HairStyle(
        key="asymmetric_bob",
        name_tr="Asimetrik Bob",
        name_en="Asymmetric Bob",
        gender="female",
        length="short",
        summary_tr="Bir taraf diğerinden belirgin uzun; hareketli ve modern bir siluet.",
        summary_en="One side noticeably longer than the other for a modern, dynamic silhouette.",
        barber_brief_tr="Kısa taraf çene hizası, uzun taraf 4-6 cm daha uzun. Arka ense kısa ve içe doğru derecelendirilir (graduation). Ön hat açılı kesilir.",
        barber_brief_en="Short side at the jaw, long side 4-6 cm longer. Graduate the back short and inward. Cut the front line on an angle.",
        prompt_fragment="an asymmetric bob, one side clearly longer than the other with a graduated short back and an angled front line",
        face_shapes=["oval", "round", "square", "heart"],
        hair_types=["straight", "wavy"],
        maintenance="high",
        upkeep_weeks="5-6",
        styling_tr="Düzleştirici ile uzun tarafı öne doğru yönlendir.",
    ),
    HairStyle(
        key="straight_one_length",
        name_tr="Tek Boy Düz Uzun",
        name_en="One-Length Long",
        gender="female",
        length="long",
        summary_tr="Kademesiz, tek hatlı uzun saç. Sağlıklı ve yoğun bir görünüm verir.",
        summary_en="Unlayered long hair on a single line for a dense, healthy look.",
        barber_brief_tr="Kademe yok. Sadece uçlardan 1-2 cm alınır, hat düz veya hafif U şeklinde bitirilir. Uzunluk göğüs altı korunur.",
        barber_brief_en="No layers. Take 1-2 cm off the ends only, finishing on a straight or gentle U line. Keep the length below the chest.",
        prompt_fragment="long one-length straight hair with a solid blunt baseline, glossy and dense",
        face_shapes=["oval", "round", "heart", "diamond"],
        hair_types=["straight", "wavy"],
        maintenance="low",
        upkeep_weeks="12-14",
        styling_tr="Isı koruyucu + düzleştirici; uçlara yağ ile parlaklık ver.",
    ),
]


HAIR_COLORS: List[HairColor] = [
    HairColor(
        key="jet_black",
        name_tr="Siyah",
        name_en="Jet Black",
        level=1,
        tone="neutral",
        hex="#0F0F12",
        prompt_fragment="deep jet black hair with a cool blue-black sheen",
        maintenance="low",
        salon_note_tr="1.0 doğal siyah, 20 vol. Açması en zor renktir; sonradan sarıya dönmek 2-3 seans açma gerektirir.",
        salon_note_en="1.0 natural black with 20 vol. The hardest colour to lift later - going blonde afterwards takes 2-3 lightening sessions.",
        skin_tones=["cool", "olive", "deep", "fair"],
    ),
    HairColor(
        key="soft_black",
        name_tr="Yumuşak Siyah",
        name_en="Soft Black",
        level=2,
        tone="neutral",
        hex="#1C1A1B",
        prompt_fragment="soft natural black hair with warm brown depth in the light",
        maintenance="low",
        salon_note_tr="2.0 veya 1.10 karışımı. Siyahın sertliğini istemeyenler için doğal görünen alternatif.",
        salon_note_en="A 2.0, or a 1.10 blend. The natural-looking alternative for anyone who finds true black too harsh.",
        skin_tones=["cool", "olive", "deep", "neutral"],
    ),
    HairColor(
        key="dark_brown",
        name_tr="Koyu Kahve",
        name_en="Dark Brown",
        level=3,
        tone="neutral",
        hex="#3B2A21",
        prompt_fragment="rich dark brown hair with subtle natural depth",
        maintenance="low",
        salon_note_tr="3.0 doğal koyu kahve, 20 vol. Türkiye'de en sık istenen doğal tonlardan biri, kapatıcılığı yüksektir.",
        salon_note_en="A natural 3.0 with 20 vol. One of the most requested natural shades, with strong grey coverage.",
        skin_tones=["warm", "olive", "neutral", "deep"],
    ),
    HairColor(
        key="chestnut",
        name_tr="Kestane",
        name_en="Chestnut",
        level=4,
        tone="warm",
        hex="#5A3825",
        prompt_fragment="warm chestnut brown hair with soft reddish-golden undertones",
        maintenance="medium",
        salon_note_tr="4.3 veya 4.35, 20 vol. Sıcak ten tonlarında yüzü aydınlatır; kızıla dönmemesi için 2-3 ayda bir tazelenir.",
        salon_note_en="A 4.3 or 4.35 with 20 vol. Brightens warm skin tones; refresh every 2-3 months so it does not pull red.",
        skin_tones=["warm", "olive", "neutral"],
    ),
    HairColor(
        key="mocha_brown",
        name_tr="Mocha Kahve",
        name_en="Mocha Brown",
        level=5,
        tone="ash",
        hex="#6B4A3A",
        prompt_fragment="cool mocha brown hair with neutral ashy depth, no red tones",
        maintenance="medium",
        salon_note_tr="5.1 veya 5.71, 20 vol. Kızıl yansımayı bastırır; sıcaklığa dönen saçlarda tercih edilir.",
        salon_note_en="A 5.1 or 5.71 with 20 vol. Neutralises red reflection - the pick for hair that keeps pulling warm.",
        skin_tones=["cool", "neutral", "olive"],
    ),
    HairColor(
        key="light_brown",
        name_tr="Açık Kahve",
        name_en="Light Brown",
        level=6,
        tone="neutral",
        hex="#8A6244",
        prompt_fragment="light brown hair with natural warm-neutral balance",
        maintenance="medium",
        salon_note_tr="6.0/6.3, koyu tabandan geçiliyorsa önce 1-2 ton açma gerekir.",
        salon_note_en="A 6.0 or 6.3; coming from a dark base needs 1-2 levels of lift first.",
        skin_tones=["warm", "neutral", "fair", "olive"],
    ),
    HairColor(
        key="caramel",
        name_tr="Karamel",
        name_en="Caramel",
        level=7,
        tone="golden",
        hex="#A9743F",
        prompt_fragment="warm caramel hair with golden amber shine",
        needs_bleach=False,
        maintenance="medium",
        salon_note_tr="7.3 + 30 vol veya balyaj üstüne 8.34 toner. Sıcak ışıkta belirgin altın yansıma verir.",
        salon_note_en="A 7.3 with 30 vol, or an 8.34 toner over balayage. Gives a clear golden reflect in warm light.",
        skin_tones=["warm", "olive", "neutral"],
    ),
    HairColor(
        key="honey_blonde",
        name_tr="Bal Sarısı",
        name_en="Honey Blonde",
        level=8,
        tone="golden",
        hex="#C9995A",
        prompt_fragment="honey blonde hair with soft golden warmth",
        needs_bleach=True,
        maintenance="high",
        salon_note_tr="Açma sonrası 8.3/9.3 toner. Koyu tabandan geliniyorsa saç sağlığı için iki seansa yayılmalı.",
        salon_note_en="An 8.3 or 9.3 toner after lifting. From a dark base, split it across two sessions to protect the hair.",
        skin_tones=["warm", "fair", "neutral"],
    ),
    HairColor(
        key="ash_blonde",
        name_tr="Küllü Sarı",
        name_en="Ash Blonde",
        level=9,
        tone="ash",
        hex="#C6BDA8",
        prompt_fragment="cool ash blonde hair with smoky beige tones and no yellow warmth",
        needs_bleach=True,
        maintenance="high",
        salon_note_tr="9 tabana kadar açma + 9.1/10.1 toner. Mor şampuan olmadan 3-4 haftada sarıya döner.",
        salon_note_en="Lift to level 9 then tone with a 9.1 or 10.1. Without purple shampoo it turns yellow in 3-4 weeks.",
        skin_tones=["cool", "fair", "neutral"],
    ),
    HairColor(
        key="platinum_blonde",
        name_tr="Platin Sarı",
        name_en="Platinum Blonde",
        level=10,
        tone="ash",
        hex="#E8E4DA",
        prompt_fragment="icy platinum blonde hair, almost white with a cool silver cast",
        needs_bleach=True,
        maintenance="high",
        salon_note_tr="10 tabana açma + gümüş toner. En yıpratıcı seçenek; bağ güçlendirici (bond builder) ve 4-6 haftada bir dip açma şart.",
        salon_note_en="Lift to level 10 plus a silver toner. The most damaging option - a bond builder and a root touch-up every 4-6 weeks are mandatory.",
        skin_tones=["cool", "fair"],
    ),
    HairColor(
        key="copper",
        name_tr="Bakır",
        name_en="Copper",
        level=7,
        tone="copper",
        hex="#B45A28",
        prompt_fragment="vivid copper hair with bright orange-red saturation",
        needs_bleach=False,
        maintenance="high",
        salon_note_tr="7.4/7.44, 20-30 vol. Bakır molekülü hızlı akar; renk koruyucu şampuan ve soğuk su ile yıkama önerilir.",
        salon_note_en="A 7.4 or 7.44 with 20-30 vol. Copper fades fast - use colour-safe shampoo and rinse cool.",
        skin_tones=["warm", "fair", "olive"],
    ),
    HairColor(
        key="auburn",
        name_tr="Kızıl Kahve",
        name_en="Auburn",
        level=5,
        tone="red",
        hex="#7A3B26",
        prompt_fragment="deep auburn hair, dark reddish brown with warm garnet reflection",
        maintenance="medium",
        salon_note_tr="5.5 veya 5.46, 20 vol. Kızılın en kalıcı ve doğal duran tonlarından biri.",
        salon_note_en="A 5.5 or 5.46 with 20 vol. One of the longest-lasting and most natural-looking reds.",
        skin_tones=["warm", "neutral", "fair", "olive"],
    ),
    HairColor(
        key="burgundy",
        name_tr="Bordo",
        name_en="Burgundy",
        level=4,
        tone="violet-red",
        hex="#5B1F2E",
        prompt_fragment="deep burgundy hair with wine-red violet reflection",
        maintenance="medium",
        salon_note_tr="4.20/4.62, 20 vol. Koyu tabanda bile görünür; güneşte açıldığında pembeye döner.",
        salon_note_en="A 4.20 or 4.62 with 20 vol. Reads even on a dark base; it drifts pink as the sun lifts it.",
        skin_tones=["cool", "olive", "deep"],
    ),
    HairColor(
        key="balayage_bronde",
        name_tr="Balyaj",
        name_en="Bronde Balayage",
        level=7,
        tone="multi",
        hex="#9C7248",
        prompt_fragment="bronde balayage, darker natural roots melting into sun-kissed lighter mid-lengths and ends",
        needs_bleach=True,
        maintenance="low",
        salon_note_tr="Serbest el balyaj + 8.13 toner. Dip uzaması belli olmadığı için 4-5 ayda bir tazelenmesi yeterlidir.",
        salon_note_en="Freehand balayage with an 8.13 toner. Regrowth stays invisible, so a refresh every 4-5 months is enough.",
        skin_tones=["warm", "neutral", "olive", "fair"],
    ),
    HairColor(
        key="silver_gray",
        name_tr="Gri / Gümüş",
        name_en="Silver Grey",
        level=10,
        tone="silver",
        hex="#B9BCC0",
        prompt_fragment="metallic silver grey hair with a smooth cool steel finish",
        needs_bleach=True,
        maintenance="high",
        salon_note_tr="10 tabana açma + gri direkt boya. Sarı kalıntı varsa gri tutmaz; ön açma kalitesi belirleyicidir.",
        salon_note_en="Lift to level 10 then a direct grey dye. Any leftover yellow kills the grey - the pre-lift decides the result.",
        skin_tones=["cool", "fair", "neutral"],
    ),
    HairColor(
        key="pastel_pink",
        name_tr="Pastel Pembe",
        name_en="Pastel Pink",
        level=10,
        tone="pastel",
        hex="#E8AFC0",
        prompt_fragment="soft pastel pink hair with a delicate rose tint",
        needs_bleach=True,
        maintenance="high",
        salon_note_tr="10 tabana açma + kremle seyreltilmiş direkt boya. 6-10 yıkamada solar, pastel tonlar geçicidir.",
        salon_note_en="Lift to level 10 plus a direct dye diluted with conditioner. Pastels are temporary - they fade in 6-10 washes.",
        skin_tones=["cool", "fair"],
    ),
    HairColor(
        key="midnight_blue",
        name_tr="Gece Mavisi",
        name_en="Midnight Blue",
        level=2,
        tone="blue",
        hex="#1E2A4A",
        prompt_fragment="dark midnight blue hair, near-black with a deep blue reflection in the light",
        maintenance="medium",
        salon_note_tr="Direkt mavi + siyah karışımı. Koyu tabanda ışıkta yansır; solurken yeşile kaçmaması için mavi koruyucu şampuan kullanılır.",
        salon_note_en="Direct blue mixed with black. It reflects on a dark base; use a blue-depositing shampoo so it does not fade green.",
        skin_tones=["cool", "olive", "deep"],
    ),
]


COLOR_TECHNIQUES: List[ColorTechnique] = [
    ColorTechnique(
        key="solid",
        name_tr="Tek Ton (Solid)",
        name_en="Solid Colour",
        prompt_fragment="applied as a uniform single-tone colour from roots to ends",
        description_tr="Kökten uca tek renk. En kapatıcı ve en öngörülebilir sonuç.",
        description_en="One colour root to tip - the most opaque and predictable result.",
    ),
    ColorTechnique(
        key="balayage",
        name_tr="Balyaj",
        name_en="Balayage",
        prompt_fragment="applied as a freehand balayage with darker roots melting into lighter mid-lengths and ends",
        description_tr="Serbest el ile uçlara doğru açılan geçiş. Dip uzaması belli olmaz.",
        description_en="Freehand lightening towards the ends - regrowth stays invisible.",
    ),
    ColorTechnique(
        key="ombre",
        name_tr="Ombre",
        name_en="Ombre",
        prompt_fragment="applied as an ombre with a visible horizontal gradient from dark roots to light ends",
        description_tr="Dipten uca belirgin yatay geçiş. Balyajdan daha keskin bir sınır.",
        description_en="A visible horizontal gradient from dark roots to light ends - sharper than balayage.",
    ),
    ColorTechnique(
        key="highlights",
        name_tr="Röfle",
        name_en="Highlights",
        prompt_fragment="applied as fine highlights, thin lighter strands woven throughout the hair",
        description_tr="İnce tutamların açılması. Hacim ve boyut hissi verir.",
        description_en="Fine woven strands lifted lighter - adds depth and dimension.",
    ),
    ColorTechnique(
        key="babylights",
        name_tr="Babylights",
        name_en="Babylights",
        prompt_fragment="applied as very fine babylights creating a subtle sun-kissed effect",
        description_tr="Çok ince röfleler; güneşte açılmış gibi doğal bir etki.",
        description_en="Ultra-fine highlights for a naturally sun-lightened effect.",
    ),
    ColorTechnique(
        key="root_shadow",
        name_tr="Gölge Dip (Root Shadow)",
        name_en="Root Shadow",
        prompt_fragment="applied with a soft shadowed root melting into the lighter length",
        description_tr="Dipte bilinçli koyu bölge. Geçişi yumuşatır, bakımı seyrekleştirir.",
        description_en="A deliberately darker root that softens the transition and stretches out upkeep.",
    ),
]


STYLES_BY_KEY: Dict[str, HairStyle] = {style.key: style for style in HAIR_STYLES}
COLORS_BY_KEY: Dict[str, HairColor] = {color.key: color for color in HAIR_COLORS}
TECHNIQUES_BY_KEY: Dict[str, ColorTechnique] = {
    technique.key: technique for technique in COLOR_TECHNIQUES
}


def _normalize(text: str) -> str:
    """Lower-case and strip Turkish diacritics so 'Küllü' matches 'kullu'."""
    replacements = {
        "ı": "i",
        "İ": "i",
        "ş": "s",
        "Ş": "s",
        "ğ": "g",
        "Ğ": "g",
        "ü": "u",
        "Ü": "u",
        "ö": "o",
        "Ö": "o",
        "ç": "c",
        "Ç": "c",
    }
    text = "".join(replacements.get(char, char) for char in text)
    return text.lower().strip()


def find_style(query: str) -> Optional[HairStyle]:
    """Resolve a style by key, Turkish name, English name or a partial match."""
    if not query:
        return None
    if query in STYLES_BY_KEY:
        return STYLES_BY_KEY[query]

    needle = _normalize(query)
    for style in HAIR_STYLES:
        if needle in (
            _normalize(style.key),
            _normalize(style.name_tr),
            _normalize(style.name_en),
        ):
            return style
    for style in HAIR_STYLES:
        haystack = _normalize(f"{style.key} {style.name_tr} {style.name_en}")
        if needle in haystack:
            return style
    return None


def find_color(query: str) -> Optional[HairColor]:
    """Resolve a colour by key, Turkish name, English name or a partial match."""
    if not query:
        return None
    if query in COLORS_BY_KEY:
        return COLORS_BY_KEY[query]

    needle = _normalize(query)
    for color in HAIR_COLORS:
        if needle in (
            _normalize(color.key),
            _normalize(color.name_tr),
            _normalize(color.name_en),
        ):
            return color
    for color in HAIR_COLORS:
        haystack = _normalize(f"{color.key} {color.name_tr} {color.name_en}")
        if needle in haystack:
            return color
    return None


def find_technique(query: str) -> Optional[ColorTechnique]:
    """Resolve a colouring technique by key or name."""
    if not query:
        return None
    if query in TECHNIQUES_BY_KEY:
        return TECHNIQUES_BY_KEY[query]

    needle = _normalize(query)
    for technique in COLOR_TECHNIQUES:
        haystack = _normalize(
            f"{technique.key} {technique.name_tr} {technique.name_en}"
        )
        if needle in haystack or needle == _normalize(technique.key):
            return technique
    return None


def filter_styles(
    gender: Optional[str] = None,
    length: Optional[str] = None,
    face_shape: Optional[str] = None,
    hair_type: Optional[str] = None,
    maintenance: Optional[str] = None,
) -> List[HairStyle]:
    """Filter the style catalog; unisex styles always survive a gender filter."""
    results = HAIR_STYLES
    if gender and gender != "unisex":
        results = [s for s in results if s.gender in (gender, "unisex")]
    if length:
        results = [s for s in results if s.length == length]
    if face_shape:
        results = [s for s in results if face_shape in s.face_shapes]
    if hair_type:
        results = [s for s in results if hair_type in s.hair_types]
    if maintenance:
        results = [s for s in results if s.maintenance == maintenance]
    return list(results)


def recommend_styles(
    face_shape: Optional[str] = None,
    hair_type: Optional[str] = None,
    gender: Optional[str] = None,
    maintenance: Optional[str] = None,
    limit: int = 5,
) -> List[HairStyle]:
    """Rank styles against the user's face shape, hair type and upkeep appetite.

    Filtering alone tends to return nothing when someone answers every question,
    so this scores instead: a style that matches on two criteria out of three
    still shows up above one that matches on none.
    """
    scored = []
    for style in HAIR_STYLES:
        if gender and gender != "unisex" and style.gender not in (gender, "unisex"):
            continue
        score = 0
        if face_shape and face_shape in style.face_shapes:
            score += 3
        if hair_type and hair_type in style.hair_types:
            score += 3
        if maintenance and style.maintenance == maintenance:
            score += 2
        if style.gender == gender:
            score += 1
        scored.append((score, style))

    scored.sort(key=lambda item: (-item[0], item[1].key))
    return [style for _, style in scored[:limit]]


def filter_colors(
    level_min: Optional[int] = None,
    level_max: Optional[int] = None,
    needs_bleach: Optional[bool] = None,
    maintenance: Optional[str] = None,
    skin_tone: Optional[str] = None,
) -> List[HairColor]:
    """Filter the colour catalog by level range, upkeep and skin tone."""
    results = HAIR_COLORS
    if level_min is not None:
        results = [c for c in results if c.level >= level_min]
    if level_max is not None:
        results = [c for c in results if c.level <= level_max]
    if needs_bleach is not None:
        results = [c for c in results if c.needs_bleach is needs_bleach]
    if maintenance:
        results = [c for c in results if c.maintenance == maintenance]
    if skin_tone:
        results = [c for c in results if skin_tone in c.skin_tones]
    return list(results)
