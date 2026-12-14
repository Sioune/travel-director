param(
  [Parameter(Mandatory = $true)][string]$File,
  [string]$Culture = 'zh-CN'
)
$ErrorActionPreference = 'Stop'
try {
  Add-Type -AssemblyName System.Speech
  $info = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers() |
    Where-Object { $_.Culture.Name -eq $Culture } | Select-Object -First 1
  if ($null -eq $info) {
    @{ ok = $false; error = "no recognizer for $Culture" } | ConvertTo-Json -Compress
    exit 0
  }
  $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine -ArgumentList $info
  $engine.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))
  $engine.SetInputToWaveFile($File)
  $segments = @()
  while ($true) {
    $result = $engine.Recognize()
    if ($null -eq $result) { break }
    $text = $result.Text.Trim()
    if ($text.Length -gt 0) {
      $segments += @{ text = $text; confidence = [math]::Round($result.Confidence, 3) }
    }
  }
  $engine.Dispose()
  $all = ($segments | ForEach-Object { $_.text }) -join ' '
  @{ ok = $true; text = $all; segments = $segments; engine = 'windows-sapi'; culture = $Culture } | ConvertTo-Json -Compress -Depth 5
} catch {
  @{ ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress
}
