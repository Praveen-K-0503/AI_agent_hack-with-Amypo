"""
aura.qa.local_llm
=================
100% Local, Open-Weight Generative AI Engine (zero paid third-party APIs).
Loads `Qwen/Qwen2.5-0.5B-Instruct` via Hugging Face `transformers` lazily on
first general-knowledge query (caches locally under ~/.cache/huggingface/hub)
so server startup remains instant and total RAM stays well under 8 GB.
"""

import logging
import os
import threading
from typing import Dict, List, Optional

logger = logging.getLogger("aura.qa.local_llm")

DEFAULT_MODEL_ID = os.environ.get("AMYPO_LOCAL_LLM", "Qwen/Qwen2.5-0.5B-Instruct")


class LocalLLMEngine:
    def __init__(self, model_id: str = DEFAULT_MODEL_ID):
        self.model_id = model_id
        self._tokenizer = None
        self._model = None
        self._lock = threading.Lock()
        self._failed = False
        self._load_error: Optional[str] = None

    @property
    def is_loaded(self) -> bool:
        return self._model is not None and self._tokenizer is not None

    @property
    def status(self) -> Dict[str, Optional[str]]:
        return {
            "model_id": self.model_id,
            "loaded": str(self.is_loaded).lower(),
            "error": self._load_error,
        }

    def _ensure_loaded(self) -> bool:
        if self.is_loaded:
            return True
        if self._failed:
            return False
        with self._lock:
            if self.is_loaded:
                return True
            if self._failed:
                return False
            try:
                import torch
                from transformers import AutoModelForCausalLM, AutoTokenizer

                logger.info("Loading cached local open-weight LLM '%s'...", self.model_id)
                self._tokenizer = AutoTokenizer.from_pretrained(self.model_id, local_files_only=True)
                self._model = AutoModelForCausalLM.from_pretrained(
                    self.model_id,
                    torch_dtype=torch.float32,
                    low_cpu_mem_usage=True,
                    local_files_only=True,
                )
                self._model.eval()
                logger.info("Local LLM '%s' ready on CPU.", self.model_id)
                return True
            except Exception as exc:
                self._failed = True
                self._load_error = str(exc)
                logger.warning("Local LLM '%s' unavailable: %s", self.model_id, exc)
                return False

    def generate(
        self,
        question: str,
        user_role: str = "student",
        context_snippets: Optional[List[str]] = None,
        max_new_tokens: int = 220,
    ) -> Optional[str]:
        """Generate a concise, helpful answer locally on CPU."""
        if not self._ensure_loaded():
            return None

        import torch

        role_label = user_role.replace("_", " ").title()
        if context_snippets:
            ctx = "\n".join(f"- {s[:400]}" for s in context_snippets[:3])
            system_prompt = (
                f"You are the AMYPO Campus AI Assistant helping a {role_label}. "
                "Answer clearly, concisely, and accurately using the provided AMYPO context. "
                "Do not invent fake campus policies or student grades.\n\n"
                f"Context:\n{ctx}"
            )
        else:
            system_prompt = (
                f"You are the AMYPO Campus AI Assistant helping a {role_label}. "
                "Answer the user's question helpfully, concisely, and accurately in plain English. "
                "If they ask for private AMYPO campus policies or student records you don't have, say so honestly."
            )

        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": question.strip()},
        ]

        try:
            prompt_text = self._tokenizer.apply_chat_template(
                messages,
                tokenize=False,
                add_generation_prompt=True,
            )
            inputs = self._tokenizer(prompt_text, return_tensors="pt")
            with torch.no_grad():
                outputs = self._model.generate(
                    **inputs,
                    max_new_tokens=max_new_tokens,
                    do_sample=True,
                    temperature=0.6,
                    top_p=0.9,
                    pad_token_id=self._tokenizer.eos_token_id,
                )
            gen_ids = outputs[0][inputs["input_ids"].shape[1]:]
            text = self._tokenizer.decode(gen_ids, skip_special_tokens=True).strip()
            return text or None
        except Exception as exc:
            logger.warning("Local LLM generation error: %s", exc)
            return None


_engine: Optional[LocalLLMEngine] = None


def get_local_llm() -> LocalLLMEngine:
    global _engine
    if _engine is None:
        _engine = LocalLLMEngine()
    return _engine
