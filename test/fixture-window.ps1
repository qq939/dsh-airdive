Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$form = New-Object System.Windows.Forms.Form
$form.Text = 'air-dive E2E Fixture'
$form.Width = 720
$form.Height = 420
$form.StartPosition = 'Manual'
$form.Location = New-Object System.Drawing.Point(600, 260)
$form.TopMost = $true
$tb = New-Object System.Windows.Forms.TextBox
$tb.Multiline = $true
$tb.Dock = 'Fill'
$tb.Font = New-Object System.Drawing.Font('Consolas', 16)
$tb.Text = ''
$form.Controls.Add($tb)
$outFile = Join-Path $env:TEMP 'airdive-fixture.txt'
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 300
$timer.Add_Tick({ try { [IO.File]::WriteAllText($outFile, $tb.Text) } catch {} })
$timer.Start()
$form.Add_Shown({ $tb.Focus() })
[void]$form.ShowDialog()
