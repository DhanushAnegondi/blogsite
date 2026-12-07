---
term: Label smoothing
summary: The training target is softened, with (1 - eps) on the gold token and eps / V spread over every token. It stops the model becoming over-confident, which trades perplexity for BLEU. A pad target adds nothing to the loss and is not counted.
source: research_papers/attention:topics/03-training/topic.md
---
