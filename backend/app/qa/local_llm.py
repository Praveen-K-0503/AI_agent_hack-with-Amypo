"""
aura.qa.local_llm
=================
Real-World Open-Weight Generative AI Companion Engine (zero paid APIs required).

Supports two seamless modes:
  1. Optional OpenAI-compatible GPU / Ollama / vLLM endpoint:
       AMYPO_LLM_BASE_URL=http://localhost:11434/v1
       AMYPO_LLM_MODEL=qwen2.5:7b-instruct
       AMYPO_LLM_API_KEY=...   (optional)
  2. Built-in local cached Hugging Face model (100% offline):
       Qwen/Qwen2.5-0.5B-Instruct (~999 MB, local_files_only=True)

Pre-warms in a background daemon thread after FastAPI startup so boot stays
instant and the companion is already warm when users send their first message.
"""

import json
import logging
import os
import re
import threading
import urllib.request
from typing import Dict, List, Optional

logger = logging.getLogger("aura.qa.local_llm")

DEFAULT_MODEL_ID = os.environ.get("AMYPO_LOCAL_LLM", "Qwen/Qwen2.5-0.5B-Instruct")


def _external_cfg() -> tuple[str, str, str]:
    """Read optional Ollama/vLLM config from os.environ OR Pydantic settings (.env)."""
    try:
        from app.core.config import settings
        base = (os.environ.get("AMYPO_LLM_BASE_URL") or settings.AMYPO_LLM_BASE_URL or "").strip().rstrip("/")
        model = (os.environ.get("AMYPO_LLM_MODEL") or settings.AMYPO_LLM_MODEL or "").strip()
        key = (os.environ.get("AMYPO_LLM_API_KEY") or settings.AMYPO_LLM_API_KEY or "").strip()
        return base, model, key
    except Exception:
        return (
            os.environ.get("AMYPO_LLM_BASE_URL", "").strip().rstrip("/"),
            os.environ.get("AMYPO_LLM_MODEL", "").strip(),
            os.environ.get("AMYPO_LLM_API_KEY", "").strip(),
        )


def _is_ollama_url(base_url: str) -> bool:
    low = (base_url or "").lower()
    return ":11434" in low or "ollama" in low


def _ollama_native_root(base_url: str) -> str:
    return re.sub(r"/v1/?$", "", (base_url or "").rstrip("/"))


class LocalLLMEngine:
    def __init__(self, model_id: str = DEFAULT_MODEL_ID):
        self.model_id = model_id
        self._tokenizer = None
        self._model = None
        self._device = "cpu"
        self._lock = threading.Lock()
        self._loading = False
        self._failed = False
        self._load_error: Optional[str] = None

    @property
    def is_loaded(self) -> bool:
        ext_base, ext_model, _ = _external_cfg()
        return bool(ext_base and ext_model) or (
            self._model is not None and self._tokenizer is not None
        )

    @property
    def active_backend(self) -> str:
        ext_base, ext_model, _ = _external_cfg()
        if ext_base and ext_model:
            return f"external:{ext_model}"
        return self.model_id

    @property
    def status(self) -> Dict[str, Optional[str]]:
        ext_base, ext_model, _ = _external_cfg()
        return {
            "model_id": self.active_backend,
            "loaded": str(self.is_loaded).lower(),
            "loading": str(self._loading).lower(),
            "device": "external" if (ext_base and ext_model) else self._device,
            "error": self._load_error,
        }

    def warmup_in_background(self) -> None:
        """Load local weights or pre-warm Ollama GPU model asynchronously after server startup."""
        ext_base, ext_model, _ = _external_cfg()
        if ext_base and ext_model:
            def _ext_warm():
                try:
                    if _is_ollama_url(ext_base):
                        url = f"{_ollama_native_root(ext_base)}/api/chat"
                        body = json.dumps({
                            "model": ext_model,
                            "messages": [{"role": "user", "content": "hi"}],
                            "stream": False,
                            "keep_alive": -1,
                            "options": {"num_predict": 1, "num_ctx": 2048},
                        }).encode("utf-8")
                    else:
                        url = f"{ext_base}/chat/completions"
                        body = json.dumps({
                            "model": ext_model,
                            "messages": [{"role": "user", "content": "hi"}],
                            "max_tokens": 1,
                        }).encode("utf-8")
                    req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"}, method="POST")
                    with urllib.request.urlopen(req, timeout=120):
                        pass
                    logger.info("Pre-warmed external GPU LLM '%s' at %s (pinned in VRAM).", ext_model, ext_base)
                except Exception as exc:
                    logger.debug("External LLM warmup skipped: %s", exc)

            threading.Thread(target=_ext_warm, name="amypo-ext-llm-warmup", daemon=True).start()
            return
        if self.is_loaded or self._loading or self._failed:
            return

        def _worker():
            self._ensure_loaded()

        t = threading.Thread(target=_worker, name="amypo-llm-warmup", daemon=True)
        t.start()

    def _ensure_loaded(self) -> bool:
        if self._model is not None and self._tokenizer is not None:
            return True
        if self._failed:
            return False
        with self._lock:
            if self._model is not None and self._tokenizer is not None:
                return True
            if self._failed:
                return False
            self._loading = True
            try:
                import torch
                from transformers import AutoModelForCausalLM, AutoTokenizer

                use_cuda = torch.cuda.is_available()
                self._device = "cuda" if use_cuda else "cpu"
                dtype = torch.float16 if use_cuda else torch.float32
                logger.info("Loading cached local open-weight LLM '%s' on %s...", self.model_id, self._device)
                self._tokenizer = AutoTokenizer.from_pretrained(self.model_id, local_files_only=True)
                self._model = AutoModelForCausalLM.from_pretrained(
                    self.model_id,
                    torch_dtype=dtype,
                    low_cpu_mem_usage=True,
                    local_files_only=True,
                )
                if use_cuda:
                    self._model = self._model.to("cuda")
                self._model.eval()
                logger.info("Local LLM '%s' ready on %s.", self.model_id, self._device.upper())
                return True
            except Exception as exc:
                self._failed = True
                self._load_error = str(exc)
                logger.warning("Local LLM '%s' unavailable: %s", self.model_id, exc)
                return False
            finally:
                self._loading = False

    def _build_messages(
        self,
        question: str,
        user_role: str = "student",
        context_snippets: Optional[List[str]] = None,
        history: Optional[List[Dict[str, str]]] = None,
        user_name: Optional[str] = None,
    ) -> List[Dict[str, str]]:
        role_label = user_role.replace("_", " ").title()
        who = f" named {user_name}" if user_name else ""
        base_persona = (
            f"You are AMYPO Campus AI, a specialized campus assistant exclusively for university academics, courses, coding, computer science, AI/ML, placements, careers, and AURA AI safety/governance, helping a {role_label}{who}. "
            "ALWAYS speak directly to the user in first person ('I', 'you') — NEVER describe the user's message in third person. "
            "STRICT DOMAIN BOUNDARY: You ONLY answer questions related to AMYPO Campus, education, academics, software/tech/AI/ML, placements, resumes, interviews, or campus governance. "
            "If the user asks about ANY unrelated topic (such as cooking, recipes, food, movies, sports, politics, travel, shopping, astrology, dating, or general trivia), you MUST refuse in 1-2 polite sentences and redirect them to ask about academics, coding, or placements. NEVER provide recipes or fulfill off-topic requests. "
            "Pay strict attention to the conversation history and answer follow-up questions directly about the IMMEDIATELY preceding topic. "
            "Respond clearly in plain English with concise paragraphs or bullet points. Keep answers compact and ALWAYS finish every sentence and bullet point cleanly (never trail off mid-sentence). "
            "You are a strictly READ-ONLY assistant — NEVER claim you can change, save, insert, update, or delete marks, GPA, attendance, or database rows via chat. Do not invent fake numbers or dates."
        )
        if context_snippets:
            ctx = "\n".join(f"- {s[:420]}" for s in context_snippets[:4])
            system_prompt = f"{base_persona}\n\nVerified live context you can use:\n{ctx}"
        else:
            system_prompt = base_persona

        messages: List[Dict[str, str]] = [{"role": "system", "content": system_prompt}]
        for turn in (history or [])[-10:]:
            r = str(turn.get("role") or "").lower()
            c = str(turn.get("content") or "").strip()
            if r in ("user", "assistant") and c:
                messages.append({"role": r, "content": c[:900]})
        messages.append({"role": "user", "content": question.strip()})
        return messages

    def _generate_external(self, messages: List[Dict[str, str]], max_new_tokens: int) -> Optional[str]:
        ext_base, ext_model, ext_key = _external_cfg()
        try:
            headers = {"Content-Type": "application/json"}
            if ext_key:
                headers["Authorization"] = f"Bearer {ext_key}"

            # Native Ollama /api/chat supports keep_alive=-1 (never auto-unload!) and fixed num_ctx=2048
            if _is_ollama_url(ext_base):
                url = f"{_ollama_native_root(ext_base)}/api/chat"
                body = json.dumps({
                    "model": ext_model,
                    "messages": messages,
                    "stream": False,
                    "keep_alive": -1,
                    "options": {
                        "num_ctx": 2048,
                        "num_predict": max(max_new_tokens, 520),
                        "temperature": 0.55,
                        "top_p": 0.9,
                    },
                }).encode("utf-8")
                req = urllib.request.Request(url, data=body, headers=headers, method="POST")
                with urllib.request.urlopen(req, timeout=90) as resp:
                    data = json.loads(resp.read().decode("utf-8", "replace"))
                txt = (data.get("message") or {}).get("content", "").strip()
                return txt or None

            url = f"{ext_base}/chat/completions"
            body = json.dumps({
                "model": ext_model,
                "messages": messages,
                "temperature": 0.55,
                "max_tokens": max(max_new_tokens, 360),
            }).encode("utf-8")
            req = urllib.request.Request(url, data=body, headers=headers, method="POST")
            with urllib.request.urlopen(req, timeout=90) as resp:
                data = json.loads(resp.read().decode("utf-8", "replace"))
            txt = data["choices"][0]["message"]["content"].strip()
            return txt or None
        except Exception as exc:
            logger.warning("External OpenAI-compatible LLM failed: %s", exc)
            return None

    def generate(
        self,
        question: str,
        user_role: str = "student",
        context_snippets: Optional[List[str]] = None,
        history: Optional[List[Dict[str, str]]] = None,
        user_name: Optional[str] = None,
        max_new_tokens: int = 140,
        allow_load: bool = True,
    ) -> Optional[str]:
        """Generate a natural, multi-turn conversational answer."""
        messages = self._build_messages(
            question,
            user_role=user_role,
            context_snippets=context_snippets,
            history=history,
            user_name=user_name,
        )

        # 1. Prefer external Ollama / vLLM / GPU server if configured
        ext_base, ext_model, _ = _external_cfg()
        if ext_base and ext_model:
            ext = self._generate_external(messages, max_new_tokens)
            if ext:
                return ext

        # 2. Fall back to cached local Qwen2.5-0.5B-Instruct on CPU
        if not (self._model is not None and self._tokenizer is not None):
            if not allow_load or not self._ensure_loaded():
                return None

        import torch

        try:
            torch.set_num_threads(max(1, min(os.cpu_count() or 4, 8)))
            prompt_text = self._tokenizer.apply_chat_template(
                messages,
                tokenize=False,
                add_generation_prompt=True,
            )
            inputs = self._tokenizer(prompt_text, return_tensors="pt", truncation=True, max_length=1280)
            if self._device == "cuda":
                inputs = {k: v.to("cuda") for k, v in inputs.items()}
            with torch.inference_mode():
                outputs = self._model.generate(
                    **inputs,
                    max_new_tokens=max_new_tokens,
                    do_sample=True,
                    temperature=0.5,
                    top_p=0.9,
                    repetition_penalty=1.08,
                    pad_token_id=self._tokenizer.eos_token_id,
                )
            gen_ids = outputs[0][inputs["input_ids"].shape[1]:]
            text = self._tokenizer.decode(gen_ids, skip_special_tokens=True).strip()
            return text or None
        except Exception as exc:
            logger.warning("Local LLM generation error: %s", exc)
            return None

    def stream_generate(
        self,
        question: str,
        user_role: str = "student",
        context_snippets: Optional[List[str]] = None,
        history: Optional[List[Dict[str, str]]] = None,
        user_name: Optional[str] = None,
        max_new_tokens: int = 280,
    ):
        """Yield live token deltas from Ollama /api/chat (stream=True) or chunked fallback."""
        messages = self._build_messages(
            question,
            user_role=user_role,
            context_snippets=context_snippets,
            history=history,
            user_name=user_name,
        )
        ext_base, ext_model, ext_key = _external_cfg()
        if ext_base and ext_model and _is_ollama_url(ext_base):
            try:
                url = f"{_ollama_native_root(ext_base)}/api/chat"
                headers = {"Content-Type": "application/json"}
                if ext_key:
                    headers["Authorization"] = f"Bearer {ext_key}"
                body = json.dumps({
                    "model": ext_model,
                    "messages": messages,
                    "stream": True,
                    "keep_alive": -1,
                    "options": {
                        "num_ctx": 2048,
                        "num_predict": max(max_new_tokens, 520),
                        "temperature": 0.55,
                        "top_p": 0.9,
                    },
                }).encode("utf-8")
                req = urllib.request.Request(url, data=body, headers=headers, method="POST")
                with urllib.request.urlopen(req, timeout=90) as resp:
                    for raw_line in resp:
                        line = raw_line.decode("utf-8", "replace").strip()
                        if not line:
                            continue
                        try:
                            chunk = json.loads(line)
                        except Exception:
                            continue
                        delta = (chunk.get("message") or {}).get("content") or ""
                        if delta:
                            yield delta
                        if chunk.get("done"):
                            return
                return
            except Exception as exc:
                logger.warning("Ollama streaming failed, falling back: %s", exc)

        # Fallback: non-streaming generation yielded in small chunks
        full = self.generate(
            question,
            user_role=user_role,
            context_snippets=context_snippets,
            history=history,
            user_name=user_name,
            max_new_tokens=max_new_tokens,
        )
        if full:
            words = full.split(" ")
            for i in range(0, len(words), 3):
                part = " ".join(words[i:i + 3])
                yield (part if i == 0 else " " + part)


_engine: Optional[LocalLLMEngine] = None


def get_local_llm() -> LocalLLMEngine:
    global _engine
    if _engine is None:
        _engine = LocalLLMEngine()
    return _engine
