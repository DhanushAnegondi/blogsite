---
term: Scaled dot-product attention
summary: Attention scores are dot products of queries and keys. Divided by sqrt(d_k), the scores keep variance 1. Without the divisor their standard deviation is sqrt(d_k), one key takes almost all the weight, and the softmax passes no gradient.
source: research_papers/attention:topics/06-beyond-the-paper/topic.md
---
