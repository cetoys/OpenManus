"""Tests for the hair style visualization tools."""

import base64
import json
from pathlib import Path

import pytest

from app.tool.hair_style import backends
from app.tool.hair_style import card as card_module
from app.tool.hair_style import tryon as tryon_module
from app.tool.hair_style import visualizer as visualizer_module
from app.tool.hair_style.card import BarberReferenceCard
from app.tool.hair_style.catalog import HairStyleCatalog
from app.tool.hair_style.data import (
    HAIR_COLORS,
    HAIR_STYLES,
    filter_styles,
    find_color,
    find_style,
    find_technique,
    recommend_styles,
)
from app.tool.hair_style.prompts import build_barber_brief, build_image_prompt
from app.tool.hair_style.tryon import MAX_CANDIDATES, HairTryOn
from app.tool.hair_style.visualizer import HairStyleVisualizer


# A 1x1 transparent PNG, enough to exercise the save/embed paths.
TINY_PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="
)


@pytest.fixture
def hair_dir(tmp_path, monkeypatch):
    """Redirect the tools' output directory into a temporary folder."""
    target = tmp_path / "hair_style"
    monkeypatch.setattr(visualizer_module, "HAIR_STYLE_DIR", target)
    monkeypatch.setattr(card_module, "HAIR_STYLE_DIR", target)
    return target


class TestCatalogData:
    def test_keys_are_unique(self):
        style_keys = [style.key for style in HAIR_STYLES]
        color_keys = [color.key for color in HAIR_COLORS]
        assert len(style_keys) == len(set(style_keys))
        assert len(color_keys) == len(set(color_keys))

    def test_lookup_by_key_turkish_and_english_name(self):
        assert find_style("low_fade").key == "low_fade"
        assert find_style("Künt Bob").key == "blunt_bob"
        assert find_style("Blunt Bob").key == "blunt_bob"

    def test_lookup_ignores_turkish_diacritics(self):
        assert find_color("kullu sari").key == "ash_blonde"
        assert find_color("Küllü Sarı").key == "ash_blonde"

    def test_lookup_returns_none_for_unknown(self):
        assert find_style("mohawk-with-lasers") is None
        assert find_color("kirmizi beyaz") is None

    def test_technique_lookup(self):
        assert find_technique("balayage").key == "balayage"
        assert find_technique("Röfle").key == "highlights"

    def test_gender_filter_keeps_unisex_styles(self):
        results = filter_styles(gender="male")
        assert any(style.gender == "unisex" for style in results)
        assert all(style.gender in ("male", "unisex") for style in results)

    def test_recommend_ranks_matching_face_shape_first(self):
        results = recommend_styles(
            face_shape="round", hair_type="wavy", gender="male", limit=3
        )
        assert results
        assert "round" in results[0].face_shapes
        assert "wavy" in results[0].hair_types

    def test_recommend_still_returns_something_when_nothing_matches(self):
        # Every criterion is unusual for one another; scoring must not return an
        # empty list the way strict filtering would.
        results = recommend_styles(face_shape="triangle", hair_type="coily", limit=5)
        assert len(results) == 5

    def test_every_style_carries_a_barber_brief(self):
        for style in HAIR_STYLES:
            assert style.barber_brief_tr.strip()
            assert style.barber_brief_en.strip()
            assert style.prompt_fragment.strip()

    def test_bleach_colours_are_light(self):
        for color in HAIR_COLORS:
            if color.needs_bleach:
                assert (
                    color.level >= 7
                ), f"{color.key} claims bleach at level {color.level}"


class TestPromptBuilding:
    def test_reference_photo_prompt_preserves_identity(self):
        prompt = build_image_prompt(
            style=find_style("low_fade"),
            color=find_color("ash_blonde"),
            view="side",
            has_reference_photo=True,
        )
        assert "same person" in prompt
        assert "full profile" in prompt
        assert "ash blonde" in prompt

    def test_model_prompt_describes_the_subject(self):
        prompt = build_image_prompt(
            style=find_style("pixie_cut"),
            subject={"gender": "female", "age_range": "30s", "hair_type": "wavy"},
        )
        assert "a woman" in prompt
        assert "in their 30s" in prompt
        assert "on wavy hair" in prompt
        assert "same person" not in prompt

    def test_prompt_includes_technique_only_with_a_colour(self):
        style = find_style("long_layers")
        technique = find_technique("balayage")
        with_color = build_image_prompt(
            style=style, color=find_color("caramel"), technique=technique
        )
        without_color = build_image_prompt(style=style, technique=technique)
        assert "balayage" in with_color
        assert "balayage" not in without_color

    def test_barber_brief_turkish_contains_instructions(self):
        brief = build_barber_brief(
            style=find_style("french_crop"),
            color=find_color("platinum_blonde"),
            language="tr",
        )
        assert "Fransız Kesim" in brief
        assert "Kesim talimatı" in brief
        assert "açma (bleach) gerekiyor" in brief

    def test_barber_brief_english(self):
        brief = build_barber_brief(style=find_style("french_crop"), language="en")
        assert "CUT: French Crop" in brief
        assert "Cutting brief" in brief


@pytest.mark.asyncio
class TestCatalogTool:
    async def test_list_styles_filters(self):
        result = await HairStyleCatalog().execute(
            action="list_styles", gender="female", length="short"
        )
        assert "blunt_bob" in result.output
        assert "man_bun_undercut" not in result.output

    async def test_list_colors_by_level(self):
        result = await HairStyleCatalog().execute(
            action="list_colors", level_min=9, language="en"
        )
        assert "platinum_blonde" in result.output
        assert "jet_black" not in result.output

    async def test_recommend(self):
        result = await HairStyleCatalog().execute(
            action="recommend", face_shape="oval", hair_type="curly", gender="male"
        )
        assert result.output
        assert "curly_top_fade" in result.output

    async def test_describe_style_needs_a_query(self):
        result = await HairStyleCatalog().execute(action="describe_style")
        assert result.error

    async def test_describe_color(self):
        result = await HairStyleCatalog().execute(
            action="describe_color", query="Bakır", language="tr"
        )
        assert "Bakır" in result.output
        assert "Kuaför notu" in result.output

    async def test_unknown_action(self):
        result = await HairStyleCatalog().execute(action="teleport")
        assert result.error


@pytest.mark.asyncio
class TestVisualizer:
    async def test_unknown_style_fails_with_a_hint(self):
        result = await HairStyleVisualizer().execute(style="space marine buzz")
        assert result.error
        assert "hair_style_catalog" in result.error

    async def test_unknown_view_fails(self, hair_dir):
        result = await HairStyleVisualizer().execute(
            style="low_fade", views=["from_the_moon"], dry_run=True
        )
        assert result.error
        assert "from_the_moon" in result.error

    async def test_dry_run_returns_prompts_without_calling_the_api(self, hair_dir):
        result = await HairStyleVisualizer().execute(
            style="Künt Bob",
            color="Karamel",
            technique="balayage",
            views=["front", "back"],
            language="tr",
            dry_run=True,
        )
        assert result.error is None
        assert "Dry run" in result.output
        assert "KESİM: Künt Bob" in result.output
        assert "caramel" in result.output
        assert not hair_dir.exists(), "dry run must not create output folders"

    async def test_missing_reference_photo_fails(self, hair_dir):
        result = await HairStyleVisualizer().execute(
            style="low_fade", reference_image="/nowhere/selfie.png", dry_run=True
        )
        assert result.error
        assert "not found" in result.error

    async def test_generates_and_saves_images(self, hair_dir, monkeypatch):
        calls = []

        async def fake_generate(prompt, reference_path):
            calls.append({"prompt": prompt, "reference": reference_path})
            return TINY_PNG

        _use_backend(monkeypatch, fake_generate)

        result = await HairStyleVisualizer().execute(
            style="mid_fade",
            color="honey_blonde",
            views=["front", "side"],
            session_name="test-session",
            gender="male",
            hair_type="straight",
        )

        assert result.error is None
        assert len(calls) == 2
        session_dir = hair_dir / "test-session"
        assert (session_dir / "1_front.png").read_bytes() == TINY_PNG
        assert (session_dir / "2_side.png").exists()
        assert result.base64_image == base64.b64encode(TINY_PNG).decode("utf-8")

        metadata = json.loads(
            (session_dir / "session.json").read_text(encoding="utf-8")
        )
        assert metadata["style"] == "mid_fade"
        assert metadata["color"] == "honey_blonde"
        assert metadata["used_reference_photo"] is False
        assert len(metadata["images"]) == 2

    async def test_partial_failure_still_returns_the_successful_view(
        self, hair_dir, monkeypatch
    ):
        async def flaky_generate(prompt, reference_path):
            if "profile" in prompt:
                raise RuntimeError("rate limited")
            return TINY_PNG

        _use_backend(monkeypatch, flaky_generate)

        result = await HairStyleVisualizer().execute(
            style="mid_fade", views=["front", "side"], session_name="flaky"
        )

        assert result.error is None
        assert "Failed views: side" in result.output
        assert (hair_dir / "flaky" / "1_front.png").exists()

    async def test_unconfigured_image_backend_explains_itself(
        self, hair_dir, monkeypatch
    ):
        monkeypatch.setattr(
            visualizer_module.config,
            "_config",
            visualizer_module.config._config.model_copy(
                update={"image_gen_config": None}
            ),
        )
        result = await HairStyleVisualizer().execute(style="low_fade", views=["front"])
        assert result.error
        assert "[imagegen]" in result.error


class TestReferencePhotoPreparation:
    def test_accepts_supported_formats(self, tmp_path):
        photo = tmp_path / "selfie.jpg"
        photo.write_bytes(TINY_PNG)
        assert HairStyleVisualizer._prepare_reference(str(photo)) == photo

    def test_rejects_oversized_photo(self, tmp_path, monkeypatch):
        photo = tmp_path / "huge.png"
        photo.write_bytes(TINY_PNG)
        monkeypatch.setattr(visualizer_module, "MAX_REFERENCE_BYTES", 1)
        with pytest.raises(ValueError, match="larger than"):
            HairStyleVisualizer._prepare_reference(str(photo))

    def test_converts_unsupported_format_to_png(self, tmp_path, hair_dir):
        from PIL import Image

        source = tmp_path / "selfie.bmp"
        Image.new("RGB", (4, 4), "red").save(source, format="BMP")

        converted = HairStyleVisualizer._prepare_reference(str(source))
        assert converted.suffix == ".png"
        assert converted.exists()


@pytest.mark.asyncio
class TestBarberCard:
    async def test_card_from_a_generated_session(self, hair_dir):
        session_dir = hair_dir / "session-1"
        session_dir.mkdir(parents=True)
        image_path = session_dir / "1_front.png"
        image_path.write_bytes(TINY_PNG)
        (session_dir / "session.json").write_text(
            json.dumps(
                {
                    "style": "french_crop",
                    "color": "ash_blonde",
                    "technique": "solid",
                    "subject": {"hair_type": "wavy", "face_shape": "oval"},
                    "notes": "perçem biraz uzun kalsın",
                    "language": "tr",
                    "images": [{"view": "front", "path": str(image_path)}],
                },
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )

        result = await BarberReferenceCard().execute(session="session-1")

        assert result.error is None
        card = (session_dir / "berber_karti.html").read_text(encoding="utf-8")
        assert "data:image/png;base64," in card
        assert "Fransız Kesim" in card
        assert "Küllü Sarı" in card
        assert "perçem biraz uzun kalsın" in card
        # Bleach-requiring colour must warn on the card itself, not only in chat.
        assert "açma (bleach)" in card

    async def test_text_only_card_without_images(self, hair_dir):
        result = await BarberReferenceCard().execute(style="buzz_cut", language="en")
        assert result.error is None
        card_path = hair_dir / "cards" / "berber_karti.html"
        assert card_path.exists()
        card = card_path.read_text(encoding="utf-8")
        assert "Buzz Cut" in card
        assert "Natural colour kept" in card
        assert "data:image/png;base64," not in card

    async def test_card_needs_a_session_or_a_style(self, hair_dir):
        result = await BarberReferenceCard().execute()
        assert result.error
        assert "hair_style_visualizer" in result.error

    async def test_unknown_session_fails(self, hair_dir):
        result = await BarberReferenceCard().execute(session="does-not-exist")
        assert result.error
        assert "not found" in result.error

    async def test_html_escapes_user_notes(self, hair_dir):
        result = await BarberReferenceCard().execute(
            style="buzz_cut", notes="<script>alert(1)</script>", output_name="xss.html"
        )
        assert result.error is None
        card = (hair_dir / "cards" / "xss.html").read_text(encoding="utf-8")
        assert "<script>alert(1)</script>" not in card
        assert "&lt;script&gt;" in card


def _fake_image_settings():
    from app.config import ImageGenSettings

    return ImageGenSettings(api_key="test-key", model="gpt-image-1")


class TestBilingualLabels:
    def test_label_collapses_when_both_names_match(self):
        style = find_style("modern_mullet")
        assert style.name_tr == style.name_en
        assert style.bilingual() == "Modern Mullet"

    def test_label_pairs_distinct_names(self):
        assert find_style("low_fade").bilingual() == "Alçak Fade (Low Fade)"
        assert find_color("ash_blonde").bilingual() == "Küllü Sarı (Ash Blonde)"

    def test_no_turkish_name_repeats_its_english_name(self):
        for entry in (*HAIR_STYLES, *HAIR_COLORS):
            assert entry.name_en not in entry.name_tr or entry.name_en == entry.name_tr


class TestClientCompatibility:
    """The installed openai client decides which image parameters exist."""

    def test_unsupported_parameters_are_dropped(self):
        def old_edit(*, image=None, prompt=None, model=None, n=None, size=None):
            """Mimics openai 1.66, whose images.edit has no `quality`."""

        filtered = backends._supported(
            old_edit,
            {
                "model": "gpt-image-1",
                "prompt": "p",
                "size": "1024x1024",
                "quality": "high",
            },
        )
        assert "quality" not in filtered
        assert filtered["model"] == "gpt-image-1"

    def test_kwargs_signature_passes_everything_through(self):
        def new_edit(**kwargs):
            """Mimics a client that forwards arbitrary parameters."""

        params = {"model": "gpt-image-1", "quality": "high"}
        assert backends._supported(new_edit, params) == params


class _FakeImages:
    """Records the parameters the tool sends to the image API."""

    def __init__(self, payload):
        self.payload = payload
        self.calls = []

    async def generate(self, **kwargs):
        self.calls.append(("generate", kwargs))
        return self.payload

    async def edit(self, **kwargs):
        self.calls.append(("edit", kwargs))
        return self.payload


class _FakeClient:
    def __init__(self, payload):
        self.images = _FakeImages(payload)


def _payload(b64=None, url=None):
    from types import SimpleNamespace

    return SimpleNamespace(data=[SimpleNamespace(b64_json=b64, url=url)])


def _openai_backend(client, settings=None):
    """A real OpenAIImageBackend wired to a fake client."""
    backend = backends.OpenAIImageBackend(settings or _fake_image_settings())
    backend.client = client
    return backend


@pytest.mark.asyncio
class TestImageRequest:
    async def test_gpt_image_request_asks_for_quality_not_response_format(self):
        client = _FakeClient(_payload(b64=base64.b64encode(TINY_PNG).decode()))
        settings = _fake_image_settings()

        data = await _openai_backend(client, settings).render(
            prompt="p", reference_path=None
        )

        assert data == TINY_PNG
        method, kwargs = client.images.calls[0]
        assert method == "generate"
        assert kwargs["quality"] == settings.quality
        assert "response_format" not in kwargs

    async def test_dalle_request_asks_for_base64(self):
        client = _FakeClient(_payload(b64=base64.b64encode(TINY_PNG).decode()))
        settings = _fake_image_settings()
        settings.model = "dall-e-3"

        await _openai_backend(client, settings).render(prompt="p", reference_path=None)

        _, kwargs = client.images.calls[0]
        assert kwargs["response_format"] == "b64_json"
        assert "quality" not in kwargs

    async def test_reference_photo_uses_the_edit_endpoint(self, tmp_path):
        photo = tmp_path / "selfie.png"
        photo.write_bytes(TINY_PNG)
        client = _FakeClient(_payload(b64=base64.b64encode(TINY_PNG).decode()))

        await _openai_backend(client).render(prompt="p", reference_path=photo)

        method, kwargs = client.images.calls[0]
        assert method == "edit"
        assert kwargs["image"] is not None

    async def test_url_response_is_downloaded(self, monkeypatch):
        class _Response:
            content = TINY_PNG

            def raise_for_status(self):
                return None

        class _HttpClient:
            def __init__(self, *args, **kwargs):
                pass

            async def __aenter__(self):
                return self

            async def __aexit__(self, *args):
                return False

            async def get(self, url):
                assert url == "https://example.test/image.png"
                return _Response()

        monkeypatch.setattr(backends.httpx, "AsyncClient", _HttpClient)
        client = _FakeClient(_payload(url="https://example.test/image.png"))

        data = await _openai_backend(client).render(prompt="p", reference_path=None)
        assert data == TINY_PNG

    async def test_empty_response_raises(self):
        from types import SimpleNamespace

        client = _FakeClient(SimpleNamespace(data=[]))
        with pytest.raises(ValueError, match="no image"):
            await _openai_backend(client).render(prompt="p", reference_path=None)


@pytest.fixture
def tryon_dir(tmp_path, monkeypatch):
    """Point every hair-style module at one temporary output directory."""
    target = tmp_path / "hair_style"
    monkeypatch.setattr(visualizer_module, "HAIR_STYLE_DIR", target)
    monkeypatch.setattr(tryon_module, "HAIR_STYLE_DIR", target)
    monkeypatch.setattr(card_module, "HAIR_STYLE_DIR", target)
    return target


def _fake_backend(render):
    """A stand-in backend whose render() is the supplied coroutine."""

    class _Backend:
        def __init__(self, settings):
            self.settings = settings

        async def render(self, prompt, reference_path):
            return await render(prompt, reference_path)

    return _Backend


def _use_backend(monkeypatch, render, settings=None):
    """Configure image generation and swap in a backend that does not call out."""
    monkeypatch.setattr(
        visualizer_module.config,
        "_config",
        visualizer_module.config._config.model_copy(
            update={"image_gen_config": settings or _fake_image_settings()}
        ),
    )
    backend = _fake_backend(render)
    monkeypatch.setattr(visualizer_module, "build_backend", backend)
    monkeypatch.setattr(tryon_module, "build_backend", backend)


def _photo(tmp_path, name="selfie.png"):
    photo = tmp_path / name
    photo.write_bytes(TINY_PNG)
    return photo


class TestCandidateSelection:
    def test_named_styles_are_paired_with_every_colour(self):
        pairs, truncated = HairTryOn._build_candidates(
            styles=["low_fade", "french_crop"],
            colors=["ash_blonde", "caramel"],
            count=6,
            gender=None,
            hair_type=None,
            face_shape=None,
            maintenance=None,
        )
        assert truncated == 0
        assert [(s.key, c.key) for s, c in pairs] == [
            ("low_fade", "ash_blonde"),
            ("low_fade", "caramel"),
            ("french_crop", "ash_blonde"),
            ("french_crop", "caramel"),
        ]

    def test_no_colour_means_natural_colour(self):
        pairs, _ = HairTryOn._build_candidates(
            styles=["pixie_cut"],
            colors=None,
            count=6,
            gender=None,
            hair_type=None,
            face_shape=None,
            maintenance=None,
        )
        assert [(s.key, c) for s, c in pairs] == [("pixie_cut", None)]

    def test_truncation_is_reported_not_silent(self):
        pairs, truncated = HairTryOn._build_candidates(
            styles=["low_fade", "french_crop", "pixie_cut"],
            colors=["ash_blonde", "caramel", "copper"],
            count=4,
            gender=None,
            hair_type=None,
            face_shape=None,
            maintenance=None,
        )
        assert len(pairs) == 4
        assert truncated == 5

    def test_count_is_capped(self):
        pairs, _ = HairTryOn._build_candidates(
            styles=None,
            colors=None,
            count=99,
            gender="female",
            hair_type=None,
            face_shape=None,
            maintenance=None,
        )
        assert len(pairs) <= MAX_CANDIDATES

    def test_candidates_are_recommended_when_no_style_named(self):
        pairs, _ = HairTryOn._build_candidates(
            styles=None,
            colors=None,
            count=3,
            gender="male",
            hair_type="curly",
            face_shape="oval",
            maintenance=None,
        )
        assert len(pairs) == 3
        assert all("curly" in style.hair_types for style, _ in pairs)

    def test_unknown_style_is_rejected(self):
        with pytest.raises(ValueError, match="Unknown hair style"):
            HairTryOn._build_candidates(
                styles=["laser mohawk"],
                colors=None,
                count=3,
                gender=None,
                hair_type=None,
                face_shape=None,
                maintenance=None,
            )


@pytest.mark.asyncio
class TestTryOnFlow:
    async def test_generate_without_a_photo_asks_for_one(self, tryon_dir):
        result = await HairTryOn().execute(action="generate", styles=["low_fade"])
        assert result.error
        assert "reference_image" in result.error

    async def test_missing_photo_file_fails(self, tryon_dir):
        result = await HairTryOn().execute(
            action="generate", reference_image="/nowhere/selfie.png", dry_run=True
        )
        assert result.error
        assert "not found" in result.error

    async def test_dry_run_lists_candidates_without_generating(
        self, tmp_path, tryon_dir
    ):
        result = await HairTryOn().execute(
            action="generate",
            reference_image=str(_photo(tmp_path)),
            styles=["low_fade", "french_crop"],
            colors=["Küllü Sarı"],
            dry_run=True,
        )
        assert result.error is None
        assert "Dry run" in result.output
        assert "Alçak Fade — Küllü Sarı" in result.output
        assert not tryon_dir.exists()

    async def test_generate_rate_and_shortlist(self, tmp_path, tryon_dir, monkeypatch):
        async def fake_generate(prompt, reference_path):
            assert reference_path is not None, "try-on must edit the user's photo"
            assert "same person" in prompt
            return TINY_PNG

        _use_backend(monkeypatch, fake_generate)
        tool = HairTryOn()

        generated = await tool.execute(
            action="generate",
            reference_image=str(_photo(tmp_path)),
            styles=["low_fade", "french_crop", "textured_quiff"],
            session_name="my-tryon",
            hair_type="wavy",
        )
        assert generated.error is None
        assert generated.base64_image == base64.b64encode(TINY_PNG).decode("utf-8")

        session_dir = tryon_dir / "my-tryon"
        data = json.loads((session_dir / "tryon.json").read_text(encoding="utf-8"))
        assert len(data["candidates"]) == 3
        assert all(candidate["liked"] is None for candidate in data["candidates"])
        assert Path(data["candidates"][0]["path"]).exists()

        rated = await tool.execute(
            action="rate", session="my-tryon", liked=[2], disliked=[1, 3]
        )
        assert rated.error is None
        assert "♥ 2." in rated.output

        shortlist = await tool.execute(action="shortlist", session="my-tryon")
        assert shortlist.error is None
        assert "Fransız Kesim" in shortlist.output
        assert "Alçak Fade" not in shortlist.output

    async def test_rate_rejects_unknown_id(self, tmp_path, tryon_dir, monkeypatch):
        async def fake_generate(prompt, reference_path):
            return TINY_PNG

        _use_backend(monkeypatch, fake_generate)
        tool = HairTryOn()
        await tool.execute(
            action="generate",
            reference_image=str(_photo(tmp_path)),
            styles=["low_fade"],
            session_name="ids",
        )

        result = await tool.execute(action="rate", session="ids", liked=[7])
        assert result.error
        assert "Unknown candidate id" in result.error

    async def test_rate_rejects_contradictory_input(
        self, tmp_path, tryon_dir, monkeypatch
    ):
        async def fake_generate(prompt, reference_path):
            return TINY_PNG

        _use_backend(monkeypatch, fake_generate)
        tool = HairTryOn()
        await tool.execute(
            action="generate",
            reference_image=str(_photo(tmp_path)),
            styles=["low_fade"],
            session_name="both",
        )

        result = await tool.execute(
            action="rate", session="both", liked=[1], disliked=[1]
        )
        assert result.error
        assert "both liked and disliked" in result.error

    async def test_shortlist_before_rating_explains_the_next_step(
        self, tmp_path, tryon_dir, monkeypatch
    ):
        async def fake_generate(prompt, reference_path):
            return TINY_PNG

        _use_backend(monkeypatch, fake_generate)
        tool = HairTryOn()
        await tool.execute(
            action="generate",
            reference_image=str(_photo(tmp_path)),
            styles=["low_fade"],
            session_name="unrated",
        )

        result = await tool.execute(action="shortlist", session="unrated")
        assert result.error is None
        assert "rate" in result.output

    async def test_unknown_session_fails(self, tryon_dir):
        result = await HairTryOn().execute(action="list", session="nope")
        assert result.error
        assert "not found" in result.error

    async def test_failed_candidates_do_not_sink_the_gallery(
        self, tmp_path, tryon_dir, monkeypatch
    ):
        async def flaky_generate(prompt, reference_path):
            if "French crop" in prompt or "French" in prompt:
                raise RuntimeError("content filter")
            return TINY_PNG

        _use_backend(monkeypatch, flaky_generate)
        result = await HairTryOn().execute(
            action="generate",
            reference_image=str(_photo(tmp_path)),
            styles=["low_fade", "french_crop"],
            session_name="partial",
        )
        assert result.error is None
        assert "Failed candidates:" in result.output
        data = json.loads(
            (tryon_dir / "partial" / "tryon.json").read_text(encoding="utf-8")
        )
        assert [c["style"] for c in data["candidates"]] == ["low_fade"]


@pytest.mark.asyncio
class TestCardFromTryOn:
    async def _make_session(self, tryon_dir, liked):
        session_dir = tryon_dir / "picked"
        session_dir.mkdir(parents=True)
        candidates = []
        for index, (style, color, is_liked) in enumerate(liked, start=1):
            image = session_dir / f"{index}_{style}.png"
            image.write_bytes(TINY_PNG)
            candidates.append(
                {
                    "id": index,
                    "style": style,
                    "color": color,
                    "technique": None,
                    "label": style,
                    "path": str(image),
                    "liked": is_liked,
                }
            )
        (session_dir / "tryon.json").write_text(
            json.dumps(
                {
                    "session": "picked",
                    "language": "tr",
                    "subject": {"hair_type": "wavy"},
                    "notes": "",
                    "candidates": candidates,
                },
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        return session_dir

    async def test_card_uses_the_liked_candidate(self, tryon_dir):
        session_dir = await self._make_session(
            tryon_dir,
            [("low_fade", None, False), ("french_crop", "ash_blonde", True)],
        )

        result = await BarberReferenceCard().execute(session="picked")

        assert result.error is None
        card = (session_dir / "berber_karti.html").read_text(encoding="utf-8")
        assert "Fransız Kesim" in card
        assert "Küllü Sarı" in card
        assert "Alçak Fade" not in card

    async def test_card_refuses_an_unrated_try_on(self, tryon_dir):
        await self._make_session(tryon_dir, [("low_fade", None, None)])
        result = await BarberReferenceCard().execute(session="picked")
        assert result.error
        assert "rate" in result.error


def _fal_settings(**overrides):
    from app.config import ImageGenSettings

    values = {
        "provider": "fal",
        "api_key": "fal-test-key",
        "base_url": "https://queue.fal.run",
        "model": "fal-ai/flux/dev",
        "edit_model": "fal-ai/flux-pro/kontext",
        "timeout": 30,
    }
    values.update(overrides)
    return ImageGenSettings(**values)


class _FalTransport:
    """Stands in for httpx.AsyncClient, scripting fal's queue responses."""

    def __init__(self, posts, gets):
        self.posts = list(posts)
        self.gets = dict(gets)
        self.requests = []

    def __call__(self, *args, **kwargs):
        return self

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False

    async def post(self, url, json=None, headers=None):
        self.requests.append(
            {"method": "POST", "url": url, "json": json, "headers": headers}
        )
        return self.posts.pop(0)

    async def get(self, url, headers=None):
        self.requests.append({"method": "GET", "url": url, "headers": headers})
        response = self.gets[url]
        return response.pop(0) if isinstance(response, list) else response


class _FalResponse:
    def __init__(self, body=None, status_code=200, content=b"", text=""):
        self.status_code = status_code
        self._body = body
        self.content = content
        self.text = text or (str(body) if body is not None else "")

    def json(self):
        if self._body is None:
            raise ValueError("no json")
        return self._body

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError(f"HTTP {self.status_code}")


IMAGE_URL = "https://v3.fal.media/files/rabbit/tryon.png"


@pytest.mark.asyncio
class TestFalBackend:
    async def test_photo_goes_to_the_edit_model_as_a_data_uri(
        self, tmp_path, monkeypatch
    ):
        photo = tmp_path / "selfie.png"
        photo.write_bytes(TINY_PNG)
        transport = _FalTransport(
            posts=[_FalResponse({"images": [{"url": IMAGE_URL}]})],
            gets={IMAGE_URL: _FalResponse(content=TINY_PNG)},
        )
        monkeypatch.setattr(backends.httpx, "AsyncClient", transport)

        data = await backends.FalImageBackend(_fal_settings()).render(
            prompt="restyle this", reference_path=photo
        )

        assert data == TINY_PNG
        submit = transport.requests[0]
        assert submit["url"] == "https://queue.fal.run/fal-ai/flux-pro/kontext"
        assert submit["headers"]["Authorization"] == "Key fal-test-key"
        assert submit["json"]["prompt"] == "restyle this"
        assert submit["json"]["image_url"].startswith("data:image/png;base64,")
        assert (
            base64.b64decode(submit["json"]["image_url"].split(",", 1)[1]) == TINY_PNG
        )

    async def test_without_a_photo_the_plain_model_is_called(self, monkeypatch):
        transport = _FalTransport(
            posts=[_FalResponse({"images": [{"url": IMAGE_URL}]})],
            gets={IMAGE_URL: _FalResponse(content=TINY_PNG)},
        )
        monkeypatch.setattr(backends.httpx, "AsyncClient", transport)

        await backends.FalImageBackend(_fal_settings()).render(
            prompt="a portrait", reference_path=None
        )

        submit = transport.requests[0]
        assert submit["url"] == "https://queue.fal.run/fal-ai/flux/dev"
        assert "image_url" not in submit["json"]

    async def test_models_taking_a_list_get_a_list(self, tmp_path, monkeypatch):
        photo = tmp_path / "selfie.png"
        photo.write_bytes(TINY_PNG)
        transport = _FalTransport(
            posts=[_FalResponse({"images": [{"url": IMAGE_URL}]})],
            gets={IMAGE_URL: _FalResponse(content=TINY_PNG)},
        )
        monkeypatch.setattr(backends.httpx, "AsyncClient", transport)

        settings = _fal_settings(
            image_field="image_urls", edit_model="fal-ai/nano-banana/edit"
        )
        await backends.FalImageBackend(settings).render(
            prompt="restyle", reference_path=photo
        )

        payload = transport.requests[0]["json"]
        assert isinstance(payload["image_urls"], list)
        assert len(payload["image_urls"]) == 1

    async def test_extra_inputs_are_merged(self, monkeypatch):
        transport = _FalTransport(
            posts=[_FalResponse({"images": [{"url": IMAGE_URL}]})],
            gets={IMAGE_URL: _FalResponse(content=TINY_PNG)},
        )
        monkeypatch.setattr(backends.httpx, "AsyncClient", transport)

        settings = _fal_settings(extra={"aspect_ratio": "3:4", "output_format": "png"})
        await backends.FalImageBackend(settings).render(prompt="p", reference_path=None)

        payload = transport.requests[0]["json"]
        assert payload["aspect_ratio"] == "3:4"
        assert payload["output_format"] == "png"

    async def test_queue_ticket_is_polled_until_it_completes(self, monkeypatch):
        status_url = "https://queue.fal.run/fal-ai/flux/dev/requests/abc/status"
        response_url = "https://queue.fal.run/fal-ai/flux/dev/requests/abc"
        transport = _FalTransport(
            posts=[
                _FalResponse(
                    {
                        "status": "IN_QUEUE",
                        "request_id": "abc",
                        "status_url": status_url,
                        "response_url": response_url,
                    }
                )
            ],
            gets={
                status_url: [
                    _FalResponse({"status": "IN_QUEUE"}),
                    _FalResponse({"status": "IN_PROGRESS"}),
                    _FalResponse({"status": "COMPLETED"}),
                ],
                response_url: _FalResponse({"images": [{"url": IMAGE_URL}]}),
                IMAGE_URL: _FalResponse(content=TINY_PNG),
            },
        )
        monkeypatch.setattr(backends.httpx, "AsyncClient", transport)
        monkeypatch.setattr(backends, "FAL_POLL_SECONDS", 0)

        data = await backends.FalImageBackend(_fal_settings()).render(
            prompt="p", reference_path=None
        )

        assert data == TINY_PNG
        polls = [r for r in transport.requests if r["url"] == status_url]
        assert len(polls) == 3
        assert transport.requests[-1]["url"] == IMAGE_URL

    async def test_failed_queue_status_is_surfaced(self, monkeypatch):
        status_url = "https://queue.fal.run/fal-ai/flux/dev/requests/abc/status"
        transport = _FalTransport(
            posts=[
                _FalResponse(
                    {
                        "status": "IN_QUEUE",
                        "status_url": status_url,
                        "response_url": status_url.replace("/status", ""),
                    }
                )
            ],
            gets={status_url: _FalResponse({"status": "FAILED", "error": "nsfw"})},
        )
        monkeypatch.setattr(backends.httpx, "AsyncClient", transport)
        monkeypatch.setattr(backends, "FAL_POLL_SECONDS", 0)

        with pytest.raises(ValueError, match="FAILED"):
            await backends.FalImageBackend(_fal_settings()).render(
                prompt="p", reference_path=None
            )

    async def test_polling_stops_at_the_timeout(self, monkeypatch):
        status_url = "https://queue.fal.run/fal-ai/flux/dev/requests/abc/status"
        transport = _FalTransport(
            posts=[
                _FalResponse(
                    {
                        "status": "IN_QUEUE",
                        "status_url": status_url,
                        "response_url": status_url.replace("/status", ""),
                    }
                )
            ],
            gets={status_url: _FalResponse({"status": "IN_QUEUE"})},
        )
        monkeypatch.setattr(backends.httpx, "AsyncClient", transport)
        monkeypatch.setattr(backends, "FAL_POLL_SECONDS", 0)

        with pytest.raises(ValueError, match="did not finish"):
            await backends.FalImageBackend(_fal_settings(timeout=0)).render(
                prompt="p", reference_path=None
            )

    async def test_http_error_names_what_fal_complained_about(self, monkeypatch):
        transport = _FalTransport(
            posts=[_FalResponse({"detail": "Unauthorized"}, status_code=401)],
            gets={},
        )
        monkeypatch.setattr(backends.httpx, "AsyncClient", transport)

        with pytest.raises(ValueError, match="401.*Unauthorized"):
            await backends.FalImageBackend(_fal_settings()).render(
                prompt="p", reference_path=None
            )

    async def test_result_without_an_image_is_an_error(self, monkeypatch):
        transport = _FalTransport(posts=[_FalResponse({"images": []})], gets={})
        monkeypatch.setattr(backends.httpx, "AsyncClient", transport)

        with pytest.raises(ValueError, match="no image"):
            await backends.FalImageBackend(_fal_settings()).render(
                prompt="p", reference_path=None
            )

    async def test_singular_image_shape_is_accepted(self, monkeypatch):
        transport = _FalTransport(
            posts=[_FalResponse({"image": {"url": IMAGE_URL}})],
            gets={IMAGE_URL: _FalResponse(content=TINY_PNG)},
        )
        monkeypatch.setattr(backends.httpx, "AsyncClient", transport)

        data = await backends.FalImageBackend(_fal_settings()).render(
            prompt="p", reference_path=None
        )
        assert data == TINY_PNG


class TestBackendSelection:
    def test_provider_picks_the_backend(self):
        assert isinstance(
            backends.build_backend(_fal_settings()), backends.FalImageBackend
        )
        assert isinstance(
            backends.build_backend(_fake_image_settings()), backends.OpenAIImageBackend
        )

    def test_openai_stays_the_default(self):
        from app.config import ImageGenSettings

        assert ImageGenSettings(api_key="k").provider == "openai"


@pytest.mark.asyncio
class TestToolsUseTheConfiguredBackend:
    async def test_try_on_renders_through_fal(self, tmp_path, tryon_dir, monkeypatch):
        photo = tmp_path / "selfie.png"
        photo.write_bytes(TINY_PNG)
        transport = _FalTransport(
            posts=[_FalResponse({"images": [{"url": IMAGE_URL}]})],
            gets={IMAGE_URL: _FalResponse(content=TINY_PNG)},
        )
        monkeypatch.setattr(backends.httpx, "AsyncClient", transport)
        monkeypatch.setattr(
            visualizer_module.config,
            "_config",
            visualizer_module.config._config.model_copy(
                update={"image_gen_config": _fal_settings()}
            ),
        )

        result = await HairTryOn().execute(
            action="generate",
            reference_image=str(photo),
            styles=["low_fade"],
            session_name="fal-run",
        )

        assert result.error is None
        assert (tryon_dir / "fal-run" / "1_low_fade.png").read_bytes() == TINY_PNG
        assert transport.requests[0]["url"].endswith("fal-ai/flux-pro/kontext")
