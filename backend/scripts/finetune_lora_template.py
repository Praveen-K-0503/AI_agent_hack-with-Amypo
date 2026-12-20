"""
AMYPO Campus — Production LoRA Fine-Tuning Template (Qwen/Qwen2.5-7B-Instruct)
================================================================================
Consumes the anonymized JSONL dataset exported from:
    GET /api/v1/qa/feedback/export-jsonl?rating=up

Run on a GPU machine (Colab A100/L4, RunPod, AWS g5, or GCP L4):
    pip install torch transformers datasets peft trl accelerate bitsandbytes
    python backend/scripts/finetune_lora_template.py \
        --data amypo_qa_finetune.jsonl \
        --base-model Qwen/Qwen2.5-7B-Instruct \
        --out-dir ./amypo-campus-lora-v1

Deploy the resulting adapter behind vLLM / TGI / Ollama and point your backend
API workers to it via an OpenAI-compatible internal endpoint.
"""
import argparse
import json
from pathlib import Path


def build_prompt(row: dict) -> str:
    return (
        "<|im_start|>system\n"
        f"{row.get('instruction', 'Answer accurately using verified institutional records.')}\n"
        "<|im_end|>\n"
        f"<|im_start|>user\n{row['input']}\n<|im_end|>\n"
        f"<|im_start|>assistant\n{row['output']}\n<|im_end|>"
    )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", required=True, help="Exported JSONL from /api/v1/qa/feedback/export-jsonl")
    parser.add_argument("--base-model", default="Qwen/Qwen2.5-7B-Instruct")
    parser.add_argument("--out-dir", default="./amypo-campus-lora-v1")
    parser.add_argument("--epochs", type=int, default=3)
    parser.add_argument("--lr", type=float, default=2e-4)
    args = parser.parse_args()

    raw_rows = [
        json.loads(line)
        for line in Path(args.data).read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    if len(raw_rows) < 20:
        raise SystemExit(
            f"Only {len(raw_rows)} sample(s) found — collect at least 20+ verified thumbs-up examples before fine-tuning."
        )

    from datasets import Dataset
    from peft import LoraConfig, get_peft_model
    from transformers import AutoModelForCausalLM, AutoTokenizer, TrainingArguments
    from trl import SFTTrainer

    ds = Dataset.from_list([{"text": build_prompt(r)} for r in raw_rows])
    tok = AutoTokenizer.from_pretrained(args.base_model)
    tok.pad_token = tok.eos_token
    model = AutoModelForCausalLM.from_pretrained(args.base_model, device_map="auto", load_in_4bit=True)

    lora_cfg = LoraConfig(
        r=16,
        lora_alpha=32,
        lora_dropout=0.05,
        target_modules=["q_proj", "k_proj", "v_proj", "o_proj"],
        task_type="CAUSAL_LM",
    )
    model = get_peft_model(model, lora_cfg)

    trainer = SFTTrainer(
        model=model,
        train_dataset=ds,
        dataset_text_field="text",
        tokenizer=tok,
        max_seq_length=1024,
        args=TrainingArguments(
            output_dir=args.out_dir,
            num_train_epochs=args.epochs,
            per_device_train_batch_size=2,
            gradient_accumulation_steps=4,
            learning_rate=args.lr,
            bf16=True,
            logging_steps=10,
            save_strategy="epoch",
            report_to="none",
        ),
    )
    trainer.train()
    model.save_pretrained(args.out_dir)
    tok.save_pretrained(args.out_dir)
    print(f"Saved LoRA adapter & tokenizer to {args.out_dir} ({len(raw_rows)} samples)")


if __name__ == "__main__":
    main()
