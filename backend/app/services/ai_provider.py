import json
from typing import Any, List, Optional
import httpx

from app.core.config import Settings, get_settings
from app.core.exceptions import AIProviderError, ServiceNotConfiguredError


class AIProviderClient:
    """Unified, backend-only client for Embeddings and Chat Completions."""

    def __init__(self, settings: Optional[Settings] = None) -> None:
        self.settings = settings or get_settings()

    def _resolve_openai_compatible(self, provider: str) -> tuple[str, str]:
        if provider == "openai":
            key = self.settings.OPENAI_API_KEY.strip()
            if not key:
                raise ServiceNotConfiguredError(
                    "OPENAI_API_KEY is not configured on the backend.",
                    code="AI_KEY_MISSING",
                )
            return "https://api.openai.com/v1", key

        if provider == "openai_compatible":
            base_url = self.settings.OPENAI_COMPATIBLE_BASE_URL.strip().rstrip("/")
            key = self.settings.OPENAI_COMPATIBLE_API_KEY.strip() or "none"
            if not base_url:
                raise ServiceNotConfiguredError(
                    "OPENAI_COMPATIBLE_BASE_URL is not configured on the backend.",
                    code="AI_KEY_MISSING",
                )
            return base_url, key

        raise AIProviderError(f"Unsupported OpenAI-compatible provider: {provider}")

    def embed_texts(
        self,
        texts: List[str],
        provider: str,
        embedding_model: str,
    ) -> List[List[float]]:
        if not texts:
            return []

        if provider == "gemini":
            return self._embed_gemini(texts, embedding_model)

        base_url, api_key = self._resolve_openai_compatible(provider)
        try:
            with httpx.Client(timeout=30.0) as client:
                resp = client.post(
                    f"{base_url}/embeddings",
                    headers={
                        "Authorization": f"Bearer {api_key}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "model": embedding_model,
                        "input": texts,
                    },
                )
        except httpx.RequestError as exc:
            raise AIProviderError(f"Embedding provider network error: {exc}") from exc

        if resp.status_code >= 400:
            raise AIProviderError(
                f"Embedding API error ({resp.status_code}): {resp.text[:300]}"
            )

        data = resp.json()
        items = sorted(data.get("data", []), key=lambda item: item.get("index", 0))
        embeddings = [item["embedding"] for item in items]
        if len(embeddings) != len(texts):
            raise AIProviderError("Embedding provider returned mismatched vector count.")
        return embeddings

    def _embed_gemini(self, texts: List[str], embedding_model: str) -> List[List[float]]:
        api_key = self.settings.GEMINI_API_KEY.strip()
        if not api_key:
            raise ServiceNotConfiguredError(
                "GEMINI_API_KEY is not configured on the backend.",
                code="AI_KEY_MISSING",
            )
        model_name = embedding_model if embedding_model.startswith("models/") else f"models/{embedding_model}"
        endpoint = f"https://generativelanguage.googleapis.com/v1beta/{model_name}:batchEmbedContents"
        requests_payload = [
            {
                "model": model_name,
                "content": {"parts": [{"text": t}]},
                "outputDimensionality": self.settings.EMBEDDING_DIMENSION,
            }
            for t in texts
        ]
        try:
            with httpx.Client(timeout=30.0) as client:
                resp = client.post(
                    endpoint,
                    params={"key": api_key},
                    json={"requests": requests_payload},
                )
        except httpx.RequestError as exc:
            raise AIProviderError(f"Gemini embedding network error: {exc}") from exc

        if resp.status_code >= 400:
            raise AIProviderError(
                f"Gemini embedding API error ({resp.status_code}): {resp.text[:300]}"
            )

        data = resp.json()
        embeddings = [item["values"] for item in data.get("embeddings", [])]
        if len(embeddings) != len(texts):
            raise AIProviderError("Gemini returned mismatched embedding count.")
        return embeddings

    def complete_json(
        self,
        provider: str,
        model: str,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.1,
    ) -> dict[str, Any]:
        if provider == "gemini":
            return self._complete_gemini_json(model, system_prompt, user_prompt, temperature)

        base_url, api_key = self._resolve_openai_compatible(provider)
        payload = {
            "model": model,
            "temperature": temperature,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        try:
            with httpx.Client(timeout=45.0) as client:
                resp = client.post(
                    f"{base_url}/chat/completions",
                    headers={
                        "Authorization": f"Bearer {api_key}",
                        "Content-Type": "application/json",
                    },
                    json=payload,
                )
        except httpx.RequestError as exc:
            raise AIProviderError(f"LLM provider network error: {exc}") from exc

        if resp.status_code >= 400:
            raise AIProviderError(f"LLM API error ({resp.status_code}): {resp.text[:300]}")

        data = resp.json()
        try:
            content = data["choices"][0]["message"]["content"]
            return _parse_json_response(content)
        except (KeyError, IndexError, ValueError) as exc:
            raise AIProviderError(f"Invalid JSON response from LLM provider: {exc}") from exc

    def _complete_gemini_json(
        self,
        model: str,
        system_prompt: str,
        user_prompt: str,
        temperature: float,
    ) -> dict[str, Any]:
        api_key = self.settings.GEMINI_API_KEY.strip()
        if not api_key:
            raise ServiceNotConfiguredError(
                "GEMINI_API_KEY is not configured on the backend.",
                code="AI_KEY_MISSING",
            )
        clean_model = model.removeprefix("models/")
        endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{clean_model}:generateContent"
        payload = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": {
                "temperature": temperature,
                "responseMimeType": "application/json",
            },
        }
        try:
            with httpx.Client(timeout=45.0) as client:
                resp = client.post(endpoint, params={"key": api_key}, json=payload)
        except httpx.RequestError as exc:
            raise AIProviderError(f"Gemini LLM network error: {exc}") from exc

        if resp.status_code >= 400:
            raise AIProviderError(f"Gemini LLM API error ({resp.status_code}): {resp.text[:300]}")

        data = resp.json()
        try:
            text = data["candidates"][0]["content"]["parts"][0]["text"]
            return _parse_json_response(text)
        except (KeyError, IndexError, ValueError) as exc:
            raise AIProviderError(f"Invalid JSON response from Gemini: {exc}") from exc


def _parse_json_response(raw: str) -> dict[str, Any]:
    cleaned = raw.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.strip("`")
        if cleaned.startswith("json"):
            cleaned = cleaned[4:].strip()
    parsed = json.loads(cleaned)
    if not isinstance(parsed, dict):
        raise ValueError("Expected JSON object from model.")
    return parsed
