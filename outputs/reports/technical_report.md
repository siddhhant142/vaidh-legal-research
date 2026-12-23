# Vaidh Technical Report

## Approach
Vaidh processes exact required PDF pages, preserves source links and hashes, builds 244-document BM25 and TF-IDF indexes, and provides a 12-role meeting classifier. The app applies public-corpus filters and client matter scope.

## Training and evaluation
The reranker used 68 checked pairs, 50 training rows and 18 held-out validation rows across two dev families. Validation MRR was 0.6667 for the baseline and 0.6667 for the 500-feature ablation; the 2000-feature configuration was preferred.

The meeting baseline macro-F1 was 0.0245; the fine-tuned 12-label head reached 0.3926 on public_eval.

## Limits
No paid API or GPU is used. OCR/Tesseract and pretrained contextual embeddings may be unavailable on the supplied Python runtime. Synthetic meeting templates limit generalisation, and the supplied source law is not current-law certification.
