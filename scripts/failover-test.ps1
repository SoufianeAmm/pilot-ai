# Failover test (backlog H7): the app keeps answering while one replica stops and comes back.
# Needs the stack running:  docker compose up -d --build
#   powershell -ExecutionPolicy Bypass -File scripts/failover-test.ps1
param(
    [string]$BaseUrl = "http://localhost:8090",
    [string]$Replica = "flowpilot-app-2",
    [int]$Requests = 150
)
$ErrorActionPreference = "Stop"

# a throwaway user, so the test reads a real authenticated endpoint
$email = "failover-$([guid]::NewGuid().ToString('N').Substring(0, 8))@example.com"
$password = "failover test password 123"
$body = @{ email = $email; password = $password; displayName = "Failover test" } | ConvertTo-Json
Invoke-RestMethod "$BaseUrl/api/v1/auth/register" -Method Post -ContentType "application/json" -Body $body | Out-Null
$login = Invoke-RestMethod "$BaseUrl/api/v1/auth/login" -Method Post -ContentType "application/json" `
    -Body (@{ email = $email; password = $password } | ConvertTo-Json)
$headers = @{ Authorization = "Bearer $($login.accessToken)" }

# stop the replica after ~5 s, start it again ~8 s later, while requests keep coming
$job = Start-Job -ArgumentList $Replica -ScriptBlock {
    param($name)
    Start-Sleep -Seconds 5; docker stop $name | Out-Null
    Start-Sleep -Seconds 8; docker start $name | Out-Null
}

$codes = @{}; $slowest = 0.0
for ($i = 0; $i -lt $Requests; $i++) {
    $watch = [Diagnostics.Stopwatch]::StartNew()
    try {
        $r = Invoke-WebRequest "$BaseUrl/api/v1/orgs" -Headers $headers -UseBasicParsing -TimeoutSec 30
        $code = [int]$r.StatusCode
    } catch {
        $code = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 0 }
    }
    $watch.Stop()
    $slowest = [Math]::Max($slowest, $watch.Elapsed.TotalSeconds)
    $codes[$code] = 1 + [int]$codes[$code]
    Start-Sleep -Milliseconds 150
}
Wait-Job $job | Out-Null; Remove-Job $job

Write-Host "Requests: $Requests while $Replica was stopped and restarted"
$codes.GetEnumerator() | Sort-Object Name | ForEach-Object { Write-Host ("  HTTP {0}: {1}" -f $_.Name, $_.Value) }
Write-Host ("  slowest: {0:N2} s" -f $slowest)
$failed = $Requests - [int]$codes[200]
if ($failed -eq 0) { Write-Host "PASS: no request failed" } else { Write-Host "FAIL: $failed request(s) failed"; exit 1 }
