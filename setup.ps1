# Terra - full setup for Windows. Double-click setup.bat (it runs this file).
# Safe to run again: anything already installed is kept, and an existing backend\.env is never changed.
#   -Unattended   ask nothing (random dashboard password, no Gemini key, no ESP32 tools)
param([switch]$Unattended)

$ErrorActionPreference = 'Stop'
$root     = $PSScriptRoot
$backend  = Join-Path $root 'backend'
$frontend = Join-Path $root 'frontend'
$venv     = Join-Path $backend '.venv'
$venvPy   = Join-Path $venv 'Scripts\python.exe'
$envFile  = Join-Path $backend '.env'

function Step($text) { Write-Host "`n== $text" -ForegroundColor Cyan }
function Ok($text)   { Write-Host "   OK  $text" -ForegroundColor Green }
function Note($text) { Write-Host "   !   $text" -ForegroundColor Yellow }
function Stop-Setup($text) { Write-Host "`nSETUP STOPPED: $text" -ForegroundColor Red; exit 1 }
function Ask-Yes($question) { if ($Unattended) { return $false }; return (Read-Host "   $question (y/N)") -match '^\s*y' }

# Runs a program quietly and returns its output, or $null if it is missing or fails.
function Get-Output($exe, [string[]]$arguments) {
    $ErrorActionPreference = 'SilentlyContinue'
    if (-not (Get-Command $exe -ErrorAction SilentlyContinue)) { return $null }
    $out = & $exe @arguments 2>$null
    if ($LASTEXITCODE -ne 0) { return $null }
    return ($out | Out-String).Trim()
}

# Programs installed a moment ago are not on this window's PATH until it is read again.
function Update-Path {
    $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
}

function Install-App($id, $name, $website) {
    if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
        Stop-Setup "$name is needed, and this PC has no winget to install it. Install $name from $website, then run setup again."
    }
    Write-Host "   Installing $name (Windows may ask for permission)..."
    & winget install --id $id -e --source winget --accept-package-agreements --accept-source-agreements | Out-Host
    Update-Path
}

# The leaf model's package (onnxruntime) exists for 64-bit Python 3.10 to 3.14. It has no version for 3.15 yet.
# First choice first. When onnxruntime supports a newer Python, add it here.
$goodPython = 12, 13, 11, 14, 10

# Returns e.g. '3.12' for a working 64-bit Python, otherwise $null.
function Get-PythonVersion($exe) {
    $out = Get-Output $exe @('-c', "import sys,struct;print(sys.version_info[0],sys.version_info[1],struct.calcsize('P')*8)")
    if ($out -match '^(\d+) (\d+) 64$') { return "$($Matches[1]).$($Matches[2])" }
    return $null
}
function Test-Python($exe) { return (Get-PythonVersion $exe) -in ($goodPython | ForEach-Object { "3.$_" }) }

# Looks for each good version in turn, so a newer Python on the same PC does not get in the way.
function Find-Python {
    foreach ($minor in $goodPython) {
        $places = @(
            foreach ($hive in 'HKCU:\Software', 'HKLM:\Software') {
                (Get-ItemProperty "$hive\Python\PythonCore\3.$minor\InstallPath" -ErrorAction SilentlyContinue).ExecutablePath
            }
            "$env:LOCALAPPDATA\Programs\Python\Python3$minor\python.exe"
            "$env:LOCALAPPDATA\Python\pythoncore-3.$minor-64\python.exe"
            "$env:ProgramFiles\Python3$minor\python.exe"
        )
        foreach ($exe in $places) { if ($exe -and (Test-Path $exe) -and (Test-Python $exe)) { return $exe } }
    }
    if (Test-Python 'python') { return Get-Output 'python' @('-c', 'import sys;print(sys.executable)') }
    return $null
}

function Test-Node {
    $v = Get-Output 'node' @('--version')
    return ($v -match '^v(\d+)\.' -and [int]$Matches[1] -ge 18)
}

function New-Secret {
    $bytes = New-Object byte[] 24
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    return -join ($bytes | ForEach-Object { $_.ToString('x2') })
}

Write-Host 'TERRA SETUP' -ForegroundColor White
foreach ($need in 'backend\main.py', 'backend\requirements.txt', 'backend\requirements-ai.txt', 'backend\.env.example', 'frontend\package.json') {
    if (-not (Test-Path (Join-Path $root $need))) { Stop-Setup "$need is missing. Keep setup.bat and setup.ps1 inside the terra-final folder." }
}

# ---------------------------------------------------------------- 1. software
Step '1/6  Python and Node.js'
$python = Find-Python
if (-not $python) {
    $other = Get-PythonVersion 'python'
    if ($other) { Note "Python $other is on this PC, but the leaf model needs 3.10 to 3.14. Adding Python 3.12 next to it." }
    Install-App 'Python.Python.3.12' 'Python 3.12' 'https://www.python.org/downloads/release/python-31210/'
    $python = Find-Python
}
if (-not $python) { Stop-Setup 'Python 3.12 did not install. Restart the PC and run setup again.' }
Ok "Python $(Get-PythonVersion $python): $python"
if (-not (Test-Node)) { Install-App 'OpenJS.NodeJS.LTS' 'Node.js' 'https://nodejs.org/' }
if (-not (Test-Node)) { Stop-Setup 'Node.js did not install. Restart the PC and run setup again.' }
Ok "Node.js: $(Get-Output 'node' @('--version'))"

# ---------------------------------------------------------------- 2. Python packages
Step '2/6  Python packages (server + leaf analysis)'
if ((Test-Path $venv) -and -not (Test-Python $venvPy)) {
    # A .venv only works on the PC that made it, and only with a Python version the packages support.
    if (-not (Test-Path (Join-Path $venv 'pyvenv.cfg'))) { Stop-Setup 'backend\.venv is not a Python environment. Move that folder away and run setup again.' }
    Note 'backend\.venv is from another PC or an unsupported Python version. Rebuilding it.'
    & cmd /c rmdir /s /q "$venv"
    if (Test-Path $venv) { Stop-Setup 'Could not remove the old backend\.venv. Close any running Terra window and run setup again.' }
}
if (-not (Test-Path $venvPy)) {
    & $python -m venv "$venv"
    if ($LASTEXITCODE -ne 0) { Stop-Setup 'Could not create backend\.venv.' }
}
Write-Host '   Installing packages, this can take a few minutes...'
& $venvPy -m pip install -q --disable-pip-version-check -r (Join-Path $backend 'requirements.txt') -r (Join-Path $backend 'requirements-ai.txt')
if ($LASTEXITCODE -ne 0) { Stop-Setup 'Python packages did not install. The message above says why. If it is about the network, check the internet and run setup again.' }
Ok 'Python packages'

# ---------------------------------------------------------------- 3. dashboard
Step '3/6  Dashboard'
$envLocal = Join-Path $frontend '.env.local'
if (-not (Test-Path $envLocal)) { [IO.File]::WriteAllText($envLocal, "VITE_API_URL=`r`n") }   # empty value = use the real server, not demo data
Push-Location $frontend
try {
    & npm.cmd install --no-audit --no-fund --loglevel=error
    if ($LASTEXITCODE -ne 0) { Stop-Setup 'Dashboard packages did not install. Check the internet connection and run setup again.' }
    & npm.cmd run build --silent
    if ($LASTEXITCODE -ne 0) { Stop-Setup 'The dashboard did not build. The message above says why.' }
} finally { Pop-Location }
Ok 'Dashboard built'

# ---------------------------------------------------------------- 4. password and keys
Step '4/6  Password and keys (backend\.env)'
if (Test-Path $envFile) {
    Ok 'backend\.env already exists, nothing changed'
    $text = [IO.File]::ReadAllText($envFile)
    if ($text -match '(?m)^(DASHBOARD_PASSWORD=change-me|DEVICE_KEY=long-random-string|SECRET=another-long-random-string)') {
        Note 'It still has the example password or keys. Open backend\.env and change them.'
    }
} else {
    $password = New-Secret; $gemini = ''
    if (-not $Unattended) {
        do { $password = (Read-Host '   Choose a dashboard password (8+ letters or numbers, no spaces)').Trim() } until ($password -match '^[\x21\x22\x24-\x7E]{8,}$')
        $gemini = (Read-Host '   Gemini API key for the chat, from https://aistudio.google.com/apikey (Enter to skip)').Trim()
    }
    $values = @{ DASHBOARD_PASSWORD = $password; DEVICE_KEY = (New-Secret); SECRET = (New-Secret); GEMINI_API_KEY = $gemini }
    $lines = foreach ($line in [IO.File]::ReadAllLines((Join-Path $backend '.env.example'))) {
        if ($line -match '^([A-Z_]+)=' -and $values.ContainsKey($Matches[1])) { $Matches[1] + '=' + $values[$Matches[1]] } else { $line }
    }
    [IO.File]::WriteAllLines($envFile, [string[]]$lines)
    Ok 'backend\.env created with new random keys'
    Note 'Never upload backend\.env to GitHub.'
    if ($Unattended) { Note 'The dashboard password is in backend\.env (DASHBOARD_PASSWORD).' }
}
if ([IO.File]::ReadAllText($envFile) -notmatch '(?m)^GEMINI_API_KEY=[^\s#]') { Note 'No Gemini key yet, so the chat will not answer. Add GEMINI_API_KEY in backend\.env later.' }

# ---------------------------------------------------------------- 5. leaf model
Step '5/6  Leaf disease model'
if (-not (Test-Path (Join-Path $backend 'ai\models\disease.onnx')) -or -not (Test-Path (Join-Path $backend 'ai\models\labels.json'))) {
    & $venvPy (Join-Path $backend 'ai\setup_disease_model.py')
    if ($LASTEXITCODE -ne 0) { Stop-Setup 'The leaf model did not download. Check the internet connection and run setup again.' }
}
Push-Location $backend
try {
    $result = Get-Output $venvPy @('-c', "from ai import disease; r=disease.predict(open('test_images/tomato_healthy.JPG','rb').read()); print(r['plant'], r['condition'], r['confidence'])")
} finally { Pop-Location }
if ($result -notmatch '^Tomato Healthy') { Stop-Setup "The leaf model test failed (result: '$result')." }
Ok "Test photo: $result%"

# ---------------------------------------------------------------- 6. ESP32 (optional)
Step '6/6  ESP32 tools (optional)'
if (Ask-Yes 'Will you connect the ESP32 to this PC? Installs Arduino IDE') {
    Install-App 'ArduinoSA.IDE.stable' 'Arduino IDE' 'https://www.arduino.cc/en/software'
    Write-Host '   In Arduino IDE, install these two, then follow docs\HARDWARE_AND_API.md section 3:'
    Write-Host '     Boards Manager  ->  esp32 by Espressif Systems'
    Write-Host '     Library Manager ->  ArduinoJson (version 7)'
    Note 'In terra_esp32.ino, DEVICE_KEY must be the same as DEVICE_KEY in backend\.env.'
}
if (Ask-Yes 'Let the ESP32 and phones on your Wi-Fi reach Terra (opens port 8000 in Windows Firewall)?') {
    $rule = "if (-not (Get-NetFirewallRule -DisplayName 'Terra' -ErrorAction SilentlyContinue)) { New-NetFirewallRule -DisplayName 'Terra' -Direction Inbound -Protocol TCP -LocalPort 8000 -RemoteAddress LocalSubnet -Action Allow }"
    try {
        Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile', '-Command', "`"$rule`""
        if (Get-NetFirewallRule -DisplayName 'Terra' -ErrorAction SilentlyContinue) { Ok 'Port 8000 open for your own network only' } else { Note 'The firewall rule was not added.' }
    } catch { Note 'Firewall not changed (permission was not given).' }
}

Write-Host "`nSETUP DONE" -ForegroundColor Green
Write-Host 'Start Terra: double-click run_local.bat, then open http://localhost:8000'
exit 0
