param([string]$Path)

Get-Content $Path | Out-File -FilePath 'C:\temp\sql.txt' -Encoding UTF8
"C:\temp\sql.txt"