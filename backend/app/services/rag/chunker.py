import re

try:
    import tiktoken
    ENC = tiktoken.get_encoding("cl100k_base")
    def count_tokens(text: str) -> int:
        return len(ENC.encode(text, disallowed_special=()))
except Exception:
    def count_tokens(text: str) -> int:
        # Fallback estimation ~4 chars per token
        return max(1, len(text) // 4)

def split_into_sentences(text: str) -> list[str]:
    # Split on sentence terminals while keeping punctuation
    parts = re.split(r"(?<=[.?!])\s+", text)
    return [p.strip() for p in parts if p.strip()]

def chunk_text(text: str, chunk_size: int = 350, overlap: int = 50) -> list[dict]:
    if not text or not text.strip():
        return []

    sentences = split_into_sentences(text)
    if not sentences:
        return []

    chunks: list[dict] = []
    current_sentences: list[str] = []
    current_tokens = 0

    for sent in sentences:
        sent_tokens = count_tokens(sent)
        
        # If single sentence is longer than chunk_size, split by word count
        if sent_tokens > chunk_size:
            words = sent.split()
            sub_chunk: list[str] = []
            sub_tokens = 0
            for w in words:
                w_tok = count_tokens(w + " ")
                if sub_tokens + w_tok > chunk_size and sub_chunk:
                    chunk_str = " ".join(sub_chunk)
                    chunks.append({"text": chunk_str, "token_count": sub_tokens})
                    sub_chunk = []
                    sub_tokens = 0
                sub_chunk.append(w)
                sub_tokens += w_tok
            if sub_chunk:
                chunks.append({"text": " ".join(sub_chunk), "token_count": sub_tokens})
            continue

        if current_tokens + sent_tokens > chunk_size and current_sentences:
            chunk_str = " ".join(current_sentences)
            chunks.append({
                "text": chunk_str,
                "token_count": current_tokens
            })

            # Overlap: keep trailing sentences that fit within overlap budget
            overlap_sentences: list[str] = []
            overlap_tokens = 0
            for prev_sent in reversed(current_sentences):
                p_tok = count_tokens(prev_sent)
                if overlap_tokens + p_tok <= overlap:
                    overlap_sentences.insert(0, prev_sent)
                    overlap_tokens += p_tok
                else:
                    break

            current_sentences = overlap_sentences
            current_tokens = overlap_tokens

        current_sentences.append(sent)
        current_tokens += sent_tokens

    if current_sentences:
        chunk_str = " ".join(current_sentences)
        chunks.append({
            "text": chunk_str,
            "token_count": current_tokens
        })

    return chunks
