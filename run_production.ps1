param(
    [int]$Port = 8501
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

if (-not (Test-Path (Join-Path $root "data\clean_corpus\documents.jsonl"))) {
    throw "Dataset missing: expected data\clean_corpus\documents.jsonl under $root"
}

python -c "import streamlit, pymupdf, sklearn" 2>$null
if ($LASTEXITCODE -ne 0) {
    throw "Dependencies are missing. Run: python -m pip install -r requirements.txt"
}

Write-Host "Starting Vaidh on http://127.0.0.1:$Port"
Write-Host "This binds to localhost. Put an authenticated TLS reverse proxy in front before remote access."
python -m streamlit run app.py `
    --server.headless true `
    --server.address 127.0.0.1 `
    --server.port $Port `
    --server.enableCORS true `
    --server.enableXsrfProtection true `
    --browser.gatherUsageStats false
exit $LASTEXITCODE
