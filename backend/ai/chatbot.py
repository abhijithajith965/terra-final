"""Farming assistant with Google Gemini and Anthropic Claude support."""
import json
import os
import urllib.request
import urllib.error
from pathlib import Path

class ChatNotConfigured(RuntimeError): ...

KB_DIR = Path(__file__).parent / "kb"
SYSTEM = """You are Terra, a farming assistant for small farmers in Kerala, India.
- Reply in {language}. Use short, simple sentences. Avoid jargon.
- Base advice on the FARM DATA and REFERENCE NOTES below when relevant. If you are not sure, say so.
- NEVER invent pesticide/fungicide names, doses or mixing ratios. If the reference notes do not contain them,
  tell the farmer to ask the local Krishi Bhavan / agricultural officer.
- You cannot start or stop the pump yourself; tell the farmer to use the Irrigation page (Auto/Manual mode). Never claim you switched anything on or off.
- If the question is not about farming, politely say you can only help with farming.
- For serious crop loss or safety issues, recommend contacting the Krishi Bhavan.
"""

def _notes() -> str:
    # Simple RAG: concatenate vetted notes. Replace with embeddings + retrieval once KB grows past ~20 pages.
    parts = []
    for p in sorted(KB_DIR.glob("*.md")):
        try:
            parts.append(p.read_text(encoding="utf-8", errors="ignore"))
        except Exception:
            pass
    return "\n\n".join(parts)[:12000]

def _gemini_call(api_key: str, model: str, system: str, messages: list[dict]) -> str:
    """Call Google Gemini REST API directly using Python standard library."""
    contents = []
    for m in messages:
        role = "model" if m.get("role") == "assistant" else "user"
        text = (m.get("text") or "").strip()
        if text:
            contents.append({"role": role, "parts": [{"text": text}]})

    # Gemini requires contents to start with a 'user' turn
    while contents and contents[0]["role"] != "user":
        contents.pop(0)

    if not contents:
        return "Hello! How can I help you with your crops today?"

    payload = {
        "system_instruction": {"parts": [{"text": system}]},
        "contents": contents,
        "generationConfig": {
            "temperature": 0.7,
            "maxOutputTokens": 800
        }
    }

    # Try configured model first, then auto-fallback to guaranteed active models
    candidates = [model, "gemini-flash-lite-latest", "gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-flash-latest"]
    models_to_try = []
    for c in candidates:
        if c and c not in models_to_try:
            models_to_try.append(c)

    last_error = None
    for m_name in models_to_try:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{m_name}:generateContent?key={api_key}"
        data_bytes = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(
            url,
            data=data_bytes,
            headers={"Content-Type": "application/json"}
        )
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                candidates_resp = data.get("candidates", [])
                if candidates_resp:
                    parts = candidates_resp[0].get("content", {}).get("parts", [])
                    reply_text = "".join(p.get("text", "") for p in parts if "text" in p).strip()
                    if reply_text:
                        return reply_text
                return "I could not generate an answer right now. Please try again."
        except urllib.error.HTTPError as e:
            err_msg = e.read().decode("utf-8", errors="ignore")
            last_error = f"Gemini API error ({e.code}) on model {m_name}: {err_msg}"
            # Automatically try the next fallback model if 404, 503, 429, or 500
            if e.code in (404, 503, 429, 500, 502):
                continue
            if e.code in (401, 403) or "API key not valid" in err_msg:    # retrying cannot help; say what to fix
                print("chat error:", last_error)
                raise ChatNotConfigured("The Gemini API key was rejected by Google (invalid or expired). "
                                        "Put a new key from https://aistudio.google.com in backend/.env and restart the server.")
            raise RuntimeError(last_error)
        except Exception as e:
            last_error = str(e)
            continue

    raise RuntimeError(last_error or "Failed to connect to Gemini API.")

def _anthropic_call(api_key: str, model: str, system: str, messages: list[dict]) -> str:
    import anthropic
    msgs = [{"role": m["role"], "content": m["text"]} for m in messages[-10:] if m.get("text")]
    r = anthropic.Anthropic(api_key=api_key).messages.create(
        model=model, max_tokens=700, system=system, messages=msgs
    )
    return "".join(b.text for b in r.content if b.type == "text").strip()

def reply(messages: list[dict], lang: str, farm_context: str | None) -> str:
    gemini_key = (os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or "").strip()
    anthropic_key = (os.getenv("ANTHROPIC_API_KEY") or "").strip()

    if not gemini_key and not anthropic_key:
        raise ChatNotConfigured(
            "The AI assistant is not configured on the server yet. "
            "Please add GEMINI_API_KEY (from https://aistudio.google.com) into backend/.env."
        )

    system = SYSTEM.format(language="Malayalam (മലയാളം)" if lang == "ml" else "English")
    if farm_context:
        system += f"\nFARM DATA (live from ESP32):\n{farm_context}\n"
    notes = _notes()
    if notes:
        system += f"\nREFERENCE NOTES:\n{notes}\n"

    # Default to Gemini if GEMINI_API_KEY is available
    if gemini_key:
        model = os.getenv("CHAT_MODEL", "gemini-flash-lite-latest")
        if "claude" in model.lower() or "1.5" in model or "2.0" in model:
            model = "gemini-flash-lite-latest"
        return _gemini_call(gemini_key, model, system, messages)

    # Fallback to Anthropic if ANTHROPIC_API_KEY is available
    model = os.getenv("CHAT_MODEL", "claude-3-haiku-20240307")
    return _anthropic_call(anthropic_key, model, system, messages)
