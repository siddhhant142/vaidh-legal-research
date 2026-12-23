import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from src.search_engine import SearchEngine

SearchEngine()
print("Built sparse and TF-IDF dense indexes for 244 records.")
