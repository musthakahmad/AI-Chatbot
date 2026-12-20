"""FastAPI backend serving the shared frontend and streaming Groq replies."""
import json
import os
from pathlib import Path
from typing import Any

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles

ROOT = Path(__file__).parent
PUBLIC = ROOT / "public"
GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
MODEL = "openai/gpt-oss-20b"
app = FastAPI(title="Chatbot Container")
@app.post("/chat")
async def chat(request: Request) -> StreamingResponse:
    """Pass the conversation to Groq and forward its server-sent events."""
    api_key = os.getenv("GROQ_API_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="Server is missing GROQ_API_KEY.")
    try:
        payload: dict[str, Any] = await request.json()
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Request body must be JSON.") from exc
    messages = payload.get("messages")
    if not isinstance(messages, list) or not messages:
        raise HTTPException(status_code=400, detail="Send a non-empty messages array.")
    safe_messages = [
        {"role": item["role"], "content": item["content"][:12000]}
        for item in messages[-40:]
        if isinstance(item, dict) and item.get("role") in ("user", "assistant") and isinstance(item.get("content"), str)
    ]
    if not safe_messages or safe_messages[-1]["role"] != "user":
        raise HTTPException(status_code=400, detail="The last message must be from the user.")
    try:
        temperature = min(2.0, max(0.0, float(payload.get("temperature", 0.7))))
        max_tokens = min(8192, max(64, int(payload.get("maxTokens", 1024))))
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Temperature or maxTokens is invalid.")
    body = {
        "model": MODEL,
        "messages": [{"role": "system", "content": str(payload.get("systemPrompt", "study buddy"))[:2000]}, *safe_messages],
        "temperature": temperature,
        "max_tokens": max_tokens,
        "stream": True,
    }

    async def stream_events():
        """Read Groq's SSE stream and send only generated text to the browser."""
        try:
            async with httpx.AsyncClient(timeout=None) as client:
                async with client.stream("POST", GROQ_URL, headers={"Authorization": f"Bearer {api_key}"}, json=body) as response:
                    if response.status_code != 200:
                        detail = (await response.aread()).decode("utf-8", errors="replace")[:300]
                        message = "Groq rate limit reached. Wait a moment and try again." if response.status_code == 429 else f"Groq request failed ({response.status_code}): {detail}"
                        yield f"data: {json.dumps({'error': message})}\n\n"
                        return
                    async for line in response.aiter_lines():
                        if not line.startswith("data:"):
                            continue
                        data = line[5:].strip()
                        if not data or data == "[DONE]":
                            continue
                        try:
                            chunk = json.loads(data)
                            text = chunk.get("choices", [{}])[0].get("delta", {}).get("content")
                            if text:
                                yield f"data: {json.dumps({'text': text})}\n\n"
                        except (json.JSONDecodeError, IndexError, AttributeError):
                            continue
                    yield "data: [DONE]\n\n"
        except httpx.HTTPError:
            yield f"data: {json.dumps({'error': 'Could not connect to Groq. Check the server network.'})}\n\n"

    return StreamingResponse(stream_events(), media_type="text/event-stream", headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"})


# Mount the frontend last so its catch-all route cannot shadow /chat.
app.mount("/", StaticFiles(directory=PUBLIC, html=True), name="public")
