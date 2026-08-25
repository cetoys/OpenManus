"""Image generation backends for the hair style tools.

Two providers speak very different dialects. OpenAI has one endpoint per
operation (`images.generate` / `images.edit`) and answers with the picture in
the response. fal.ai has one endpoint per model, takes the reference photo as
a URL or a base64 data URI inside the JSON body, and normally answers with a
queue ticket you poll before downloading the result.

Everything above the backend only needs `render(prompt, reference_path)`, so
the difference stops here.
"""

import asyncio
import base64
import inspect
import mimetypes
from abc import ABC, abstractmethod
from pathlib import Path
from typing import Any, Dict, Optional

import httpx
from openai import AsyncAzureOpenAI, AsyncOpenAI

from app.config import ImageGenSettings
from app.logger import logger


# fal returns a queue ticket long before the picture exists; this is how often
# we ask whether it is done.
FAL_POLL_SECONDS = 1.5

# fal's queue statuses. Anything else is treated as a failure.
FAL_PENDING = {"IN_QUEUE", "IN_PROGRESS"}
FAL_DONE = "COMPLETED"


class ImageBackend(ABC):
    """Renders one prompt into one image."""

    def __init__(self, settings: ImageGenSettings):
        self.settings = settings

    @abstractmethod
    async def render(self, prompt: str, reference_path: Optional[Path]) -> bytes:
        """Return the raw bytes of a single generated image.

        Args:
            prompt: The instruction for the image model.
            reference_path: The user's photo when the look is being tried on
                them, or None to generate a model portrait.
        """


class OpenAIImageBackend(ImageBackend):
    """gpt-image / dall-e through the OpenAI (or Azure OpenAI) images API."""

    def __init__(self, settings: ImageGenSettings):
        super().__init__(settings)
        if settings.api_type == "azure":
            self.client: AsyncOpenAI = AsyncAzureOpenAI(
                api_key=settings.api_key,
                azure_endpoint=settings.base_url,
                api_version=settings.api_version,
                timeout=settings.timeout,
            )
        else:
            self.client = AsyncOpenAI(
                api_key=settings.api_key,
                base_url=settings.base_url,
                timeout=settings.timeout,
            )

    async def render(self, prompt: str, reference_path: Optional[Path]) -> bytes:
        settings = self.settings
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
            call = self.client.images.edit
            with reference_path.open("rb") as image_file:
                response = await call(image=image_file, **_supported(call, request))
        else:
            call = self.client.images.generate
            response = await call(**_supported(call, request))

        if not response.data:
            raise ValueError("The image API returned no image.")

        payload = response.data[0]
        if getattr(payload, "b64_json", None):
            return base64.b64decode(payload.b64_json)

        url = getattr(payload, "url", None)
        if not url:
            raise ValueError("The image API returned neither image data nor a URL.")
        return await _download(url, settings.timeout)


class FalImageBackend(ImageBackend):
    """Any fal.ai model endpoint, over its documented REST contract.

    Submit to `{base_url}/{model}`; the queue host answers with a ticket, the
    synchronous host answers with the result directly, and both are handled.
    """

    async def render(self, prompt: str, reference_path: Optional[Path]) -> bytes:
        settings = self.settings
        model = settings.model
        payload: Dict[str, Any] = {"prompt": prompt}

        if reference_path is not None:
            model = settings.edit_model or settings.model
            data_uri = _data_uri(reference_path)
            # Edit models differ on whether they take one image or a list.
            payload[settings.image_field] = (
                [data_uri] if settings.image_field.endswith("s") else data_uri
            )

        payload.update(settings.extra)

        headers = {
            "Authorization": f"Key {settings.api_key}",
            "Content-Type": "application/json",
        }
        endpoint = f"{settings.base_url.rstrip('/')}/{model.strip('/')}"

        async with httpx.AsyncClient(timeout=settings.timeout) as client:
            response = await client.post(endpoint, json=payload, headers=headers)
            _raise_for_fal_status(response)
            result = await self._settle(client, response.json(), headers)

        return await _download(_first_image_url(result), settings.timeout)

    async def _settle(
        self,
        client: httpx.AsyncClient,
        submission: Dict[str, Any],
        headers: Dict[str, str],
    ) -> Dict[str, Any]:
        """Follow a queue ticket to its result; pass a direct result through."""
        if "status_url" not in submission and "response_url" not in submission:
            return submission

        status_url = submission.get("status_url")
        response_url = submission.get("response_url")
        deadline = self.settings.timeout
        waited = 0.0

        while status_url:
            status_response = await client.get(status_url, headers=headers)
            _raise_for_fal_status(status_response)
            body = status_response.json()
            status = body.get("status")

            if status == FAL_DONE:
                break
            if status not in FAL_PENDING:
                raise ValueError(
                    f"fal.ai returned status {status!r}: {body.get('error') or body}"
                )
            if waited >= deadline:
                raise ValueError(
                    f"fal.ai did not finish within {deadline}s (last status: {status})."
                )
            await asyncio.sleep(FAL_POLL_SECONDS)
            waited += FAL_POLL_SECONDS

        if not response_url:
            raise ValueError("fal.ai reported completion without a response URL.")
        result_response = await client.get(response_url, headers=headers)
        _raise_for_fal_status(result_response)
        return result_response.json()


def build_backend(settings: ImageGenSettings) -> ImageBackend:
    """Pick the backend the configuration asks for."""
    if settings.provider == "fal":
        return FalImageBackend(settings)
    return OpenAIImageBackend(settings)


def _supported(method, params: Dict[str, Any]) -> Dict[str, Any]:
    """Drop parameters the installed openai client does not accept.

    The image API keeps gaining parameters (`quality` only reached
    `images.edit` with gpt-image-1), so filtering against the actual signature
    keeps this working on both older and newer clients instead of raising
    TypeError on one of them.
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


def _data_uri(path: Path) -> str:
    """Inline the photo, so no image ever has to be hosted publicly first."""
    mime = mimetypes.guess_type(path.name)[0] or "image/png"
    encoded = base64.b64encode(path.read_bytes()).decode("ascii")
    return f"data:{mime};base64,{encoded}"


def _first_image_url(result: Dict[str, Any]) -> str:
    """Read the image URL out of a fal result, tolerating both shapes."""
    images = result.get("images")
    if isinstance(images, list) and images:
        first = images[0]
        url = first.get("url") if isinstance(first, dict) else first
        if url:
            return url

    single = result.get("image")
    if isinstance(single, dict) and single.get("url"):
        return single["url"]
    if isinstance(single, str) and single:
        return single

    raise ValueError(f"fal.ai returned no image in its result: {result}")


def _raise_for_fal_status(response: httpx.Response) -> None:
    """Turn an HTTP error into a message that names what fal complained about."""
    if response.status_code < 400:
        return
    detail = response.text
    try:
        body = response.json()
        detail = body.get("detail") or body.get("error") or body
    except ValueError:
        pass
    raise ValueError(f"fal.ai returned HTTP {response.status_code}: {detail}")


async def _download(url: str, timeout: int) -> bytes:
    async with httpx.AsyncClient(timeout=timeout) as client:
        response = await client.get(url)
        response.raise_for_status()
        return response.content
